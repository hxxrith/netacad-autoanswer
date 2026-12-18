importScripts("provider.js");

const SECRET_KEY = "geminiApiKey";
let initPromise;
function initSecrets() {
  return initPromise ??= (async () => {
    // local is not encrypted; only extension pages and the service worker may read it.
    await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
    const local = await chrome.storage.local.get(SECRET_KEY);
    const synced = await chrome.storage.sync.get(SECRET_KEY);
    if (typeof synced[SECRET_KEY] !== "undefined") {
      if (typeof local[SECRET_KEY] === "undefined" &&
          typeof synced[SECRET_KEY] === "string" && synced[SECRET_KEY].trim()) {
        await chrome.storage.local.set({ [SECRET_KEY]: synced[SECRET_KEY].trim() });
      }
      // Copy first; retry next time if any storage operation fails.
      await chrome.storage.sync.remove(SECRET_KEY);
    }
  })().catch((error) => { initPromise = undefined; throw error; });
}
function isNetAcad(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && (u.hostname === "netacad.com" || u.hostname.endsWith(".netacad.com"));
  } catch { return false; }
}
function isContent(sender) {
  return sender.id === chrome.runtime.id && Number.isInteger(sender.tab?.id) &&
    isNetAcad(sender.url) && isNetAcad(sender.tab.url);
}
function isPopup(sender) {
  return sender.id === chrome.runtime.id && !sender.tab && sender.url === chrome.runtime.getURL("popup.html");
}
function validModel(model) {
  return typeof model === "string" && /^gemini-[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(model);
}
function validItem(item) {
  return typeof item?.question === "string" && item.question.length > 0 &&
    item.question.length <= 24000 && Array.isArray(item.answers) && item.answers.length <= 40 &&
    item.answers.every((text) => typeof text === "string" && text.length <= 4000);
}
async function handle(request, sender) {
  const settingsAction = request.action === "saveProviderKey";
  if (settingsAction ? !isPopup(sender) : !isContent(sender) && !(isPopup(sender) && request.action === "providerStatus")) {
    return { error: "Error: This extension context is not allowed to use the provider." };
  }
  await initSecrets();
  if (settingsAction) {
    if (typeof request.key !== "string" || request.key.length > 512 ||
        (request.key && !/^[A-Za-z0-9_-]+$/.test(request.key)) || !validModel(request.model)) {
      return { error: "Error: Invalid API key or model." };
    }
    if (request.key) await chrome.storage.local.set({ [SECRET_KEY]: request.key });
    await chrome.storage.sync.set({ geminiModel: request.model });
    return { saved: true };
  }
  if (request.action === "providerStatus") {
    const local = await chrome.storage.local.get(SECRET_KEY);
    return { configured: Boolean(local[SECRET_KEY]) };
  }
  if (request.action === "providerQuestion") {
    if (!validItem(request)) return { error: "Error: Invalid question." };
    return { answer: await getAiAnswer(request.question, request.answers) };
  }
  if (request.action === "providerBatch") {
    if (!Array.isArray(request.questions) || request.questions.length < 1 ||
        request.questions.length > 100 || !request.questions.every(validItem) ||
        JSON.stringify(request.questions).length > 180000) return { error: "Error: Invalid question batch." };
    return getAiAnswersForBatch(request.questions.map(({ question, answers }) => ({ question, answers })));
  }
  return { error: "Error: Unknown provider action." };
}
chrome.runtime.onInstalled.addListener(() => { initSecrets().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { initSecrets().catch(() => {}); });
chrome.storage.onChanged.addListener((updates, area) => {
  if (area === "sync" && updates[SECRET_KEY]?.newValue !== undefined) {
    (async () => { await initSecrets(); await chrome.storage.sync.remove(SECRET_KEY); })().catch(() => {});
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "process-page-command") {
    console.log("Command received: process-page-command");
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0 && tabs[0].id) {
        const tabId = tabs[0].id;
        chrome.storage.sync.get(["showAnswers"], (result) => {
          let showAnswers = true;
          if (typeof result.showAnswers === "boolean") {
            showAnswers = result.showAnswers;
          }

          chrome.tabs.sendMessage(
            tabId,
            { action: "processPage", showAnswers: showAnswers },
            (response) => {
              if (chrome.runtime.lastError) {
                console.error(
                  "Background Error: Could not send message to tab.",
                  chrome.runtime.lastError.message,
                );
              } else {
                console.log(
                  "Background: Message sent to tab, response:",
                  response,
                );
              }
            },
          );
        });
      } else {
        console.warn("Background: No active tab found.");
      }
    });
  }
});

// Floating-button broadcast: top-frame content script asks background to fan
// the processPage message out to every frame in the same tab (since app-root
// lives in an iframe, not the top frame).
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (["providerStatus", "saveProviderKey", "providerQuestion", "providerBatch"].includes(request?.action)) {
    handle(request, sender).then(sendResponse, () => sendResponse({ error: "Error: Extension storage or provider request failed." }));
    return true;
  }
  if (request?.action === "broadcastProcessPage" && isContent(sender) && sender.frameId === 0) {
    const tabId = sender.tab && sender.tab.id;
    if (!tabId) {
      sendResponse({ success: false, error: "no tab id" });
      return false;
    }
    chrome.storage.sync.get(["showAnswers"], (result) => {
      const showAnswers =
        typeof result.showAnswers === "boolean" ? result.showAnswers : true;
      chrome.tabs.sendMessage(
        tabId,
        { action: "processPage", showAnswers },
        () => {
          // Suppress lastError for frames without listeners.
          void chrome.runtime.lastError;
        },
      );
      sendResponse({ success: true });
    });
    return true; // async response
  }
  return false;
});

