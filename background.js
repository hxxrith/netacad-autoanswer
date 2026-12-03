function sendToActiveTab(payload) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs.length || !tabs[0].id) return;
    chrome.tabs.sendMessage(tabs[0].id, payload, () => {
      void chrome.runtime.lastError;
    });
  });
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== "process-page-command") return;
  chrome.storage.sync.get(["showAnswers"], (result) => {
    sendToActiveTab({
      action: "processPage",
      showAnswers: typeof result.showAnswers === "boolean" ? result.showAnswers : true,
    });
  });
});

// Top-frame button asks us to fan out to every frame (NetAcad app lives in an iframe).
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request && request.action === "broadcastProcessPage") {
    const tabId = sender.tab && sender.tab.id;
    if (!tabId) { sendResponse({ success: false, error: "no tab id" }); return false; }
    chrome.storage.sync.get(["showAnswers"], (result) => {
      chrome.tabs.sendMessage(
        tabId,
        {
          action: "processPage",
          showAnswers: typeof result.showAnswers === "boolean" ? result.showAnswers : true,
        },
        () => { void chrome.runtime.lastError; },
      );
      sendResponse({ success: true });
    });
    return true;
  }
  return false;
});
