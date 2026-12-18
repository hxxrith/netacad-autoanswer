document.addEventListener("DOMContentLoaded", () => {
  const apiKeyInput = document.getElementById("apiKey");
  const geminiModelSelect = document.getElementById("geminiModel");
  const saveKeyButton = document.getElementById("saveKey");
  const processPageButton = document.getElementById("processPage");
  const statusDiv = document.getElementById("status");
  const showAnswersToggle = document.getElementById("showAnswersToggle");
  const processOnSwitchToggle = document.getElementById("processOnSwitchToggle");

  chrome.storage.sync.get(
    [
      "geminiModel",
      "showAnswers",
      "processOnSwitch",
    ],
    async (result) => {
      let configured = false;
      try { configured = (await chrome.runtime.sendMessage({ action: "providerStatus" })).configured === true; } catch {}
      if (configured) apiKeyInput.placeholder = "Key saved on this device";
      if (result.geminiModel) {
        // Make sure stored value exists in dropdown; if not, append it.
        if (![...geminiModelSelect.options].some((o) => o.value === result.geminiModel)) {
          const opt = document.createElement("option");
          opt.value = result.geminiModel;
          opt.textContent = result.geminiModel + " (custom)";
          geminiModelSelect.appendChild(opt);
        }
        geminiModelSelect.value = result.geminiModel;
      }

      statusDiv.textContent = configured ? "Settings loaded." : "API Key not set.";

      if (typeof result.showAnswers === "boolean") {
        showAnswersToggle.checked = result.showAnswers;
      } else {
        showAnswersToggle.checked = true;
      }
      if (typeof result.processOnSwitch === "boolean") {
        processOnSwitchToggle.checked = result.processOnSwitch;
      } else {
        processOnSwitchToggle.checked = true;
      }

      setTimeout(() => {
        if (
          statusDiv.textContent === "Settings loaded." ||
          statusDiv.textContent === "API Key not set."
        )
          statusDiv.textContent = "";
      }, 2000);
    },
  );

  showAnswersToggle.addEventListener("change", () => {
    chrome.storage.sync.set({ showAnswers: showAnswersToggle.checked });
  });

  processOnSwitchToggle.addEventListener("change", () => {
    chrome.storage.sync.set({ processOnSwitch: processOnSwitchToggle.checked });
  });

  saveKeyButton.addEventListener("click", async () => {
    const apiKey = apiKeyInput.value.trim();
    const model = geminiModelSelect.value;
    try {
      const result = await chrome.runtime.sendMessage({ action: "saveProviderKey", key: apiKey, model });
      if (!result?.saved) { statusDiv.textContent = result?.error || "Unable to save."; return; }
      if (apiKey) {
        apiKeyInput.value = "";
        apiKeyInput.placeholder = "Key saved on this device";
      }
      statusDiv.textContent = "Settings saved!";
    } catch { statusDiv.textContent = "Unable to save."; }
  });

  processPageButton.addEventListener("click", () => {
    statusDiv.textContent = "Sending command to page...";
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs.length > 0 && tabs[0].id) {
        const tabId = tabs[0].id;
        chrome.tabs.sendMessage(
          tabId,
          { action: "processPage", showAnswers: showAnswersToggle.checked },
          (response) => {
            if (chrome.runtime.lastError) {
              console.error(
                "Popup Error: Error sending message to content script: ",
                chrome.runtime.lastError.message,
              );
              statusDiv.textContent = `Error: Could not communicate with page. Details: ${chrome.runtime.lastError.message}`;
            } else if (response) {
              if (response.success) {
                if (response.result === true) {
                  statusDiv.textContent = "Processing started on page.";
                } else if (response.result === false) {
                  statusDiv.textContent =
                    "Processed: No questions found on page or Show Answers is disabled.";
                } else {
                  statusDiv.textContent =
                    "Page responded, but with an unexpected result from scrapeData.";
                }
              } else {
                statusDiv.textContent = `Error on page: ${response.error || "Unknown error"}`;
              }
            } else {
              statusDiv.textContent =
                "No response from page. Is it a NetAcad quiz page with questions?";
            }
            setTimeout(() => {
              if (statusDiv.textContent !== "") statusDiv.textContent = "";
            }, 4000);
          },
        );
      } else {
        statusDiv.textContent = "Error: Could not find active tab.";
      }
    });
  });
});
