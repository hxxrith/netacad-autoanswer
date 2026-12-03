const KEYS = [
  "geminiApiKey", "geminiModel", "platformMode", "platformOverride",
  "placement", "edgeSide", "edgeWidth", "showAnswers", "processOnSwitch",
];

document.addEventListener("DOMContentLoaded", () => {
  const el = (id) => document.getElementById(id);
  const apiKeyInput = el("apiKey");
  const modelSel = el("geminiModel");
  const modeSel = el("platformMode");
  const overrideSel = el("platformOverride");
  const placementSel = el("placement");
  const sideSel = el("edgeSide");
  const widthInput = el("edgeWidth");
  const showToggle = el("showAnswersToggle");
  const autoToggle = el("processOnSwitchToggle");
  const status = el("status");

  chrome.storage.sync.get(KEYS, (result) => {
    if (result.geminiApiKey) apiKeyInput.value = result.geminiApiKey;
    if (result.geminiModel) {
      if (![...modelSel.options].some((o) => o.value === result.geminiModel)) {
        const opt = document.createElement("option");
        opt.value = result.geminiModel;
        opt.textContent = result.geminiModel + " (custom)";
        modelSel.appendChild(opt);
      }
      modelSel.value = result.geminiModel;
    }
    modeSel.value = result.platformMode === "manual" ? "manual" : "auto";
    overrideSel.value = result.platformOverride || "custom";
    placementSel.value = result.placement || "platform-default";
    sideSel.value = result.edgeSide || "right";
    widthInput.value = result.edgeWidth || 360;
    showToggle.checked = typeof result.showAnswers === "boolean" ? result.showAnswers : true;
    autoToggle.checked = typeof result.processOnSwitch === "boolean" ? result.processOnSwitch : true;

    status.textContent = result.geminiApiKey ? "Settings loaded." : "Set your Gemini API key.";
    setTimeout(() => { if (status.textContent.includes("loaded") || status.textContent.includes("Set your")) status.textContent = ""; }, 2200);
  });

  el("saveKey").addEventListener("click", () => {
    const apiKey = apiKeyInput.value.trim();
    if (!apiKey) { status.textContent = "Enter a Gemini API key first."; return; }
    chrome.storage.sync.set({
      geminiApiKey: apiKey,
      geminiModel: modelSel.value,
      platformMode: modeSel.value,
      platformOverride: overrideSel.value,
      placement: placementSel.value,
      edgeSide: sideSel.value,
      edgeWidth: Math.max(260, Math.min(640, Number(widthInput.value) || 360)),
      showAnswers: showToggle.checked,
      processOnSwitch: autoToggle.checked,
    }, () => {
      status.textContent = "Settings saved.";
      setTimeout(() => (status.textContent = ""), 1800);
    });
  });

  showToggle.addEventListener("change", () => chrome.storage.sync.set({ showAnswers: showToggle.checked }));
  autoToggle.addEventListener("change", () => chrome.storage.sync.set({ processOnSwitch: autoToggle.checked }));
  modeSel.addEventListener("change", () => chrome.storage.sync.set({ platformMode: modeSel.value }));
  overrideSel.addEventListener("change", () => chrome.storage.sync.set({ platformOverride: overrideSel.value }));
  placementSel.addEventListener("change", () => chrome.storage.sync.set({ placement: placementSel.value }));
  sideSel.addEventListener("change", () => chrome.storage.sync.set({ edgeSide: sideSel.value }));

  el("processPage").addEventListener("click", () => {
    status.textContent = "Answering screen…";
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs.length || !tabs[0].id) { status.textContent = "No active tab."; return; }
      chrome.tabs.sendMessage(
        tabs[0].id,
        { action: "processPage", showAnswers: showToggle.checked },
        (response) => {
          if (chrome.runtime.lastError) {
            status.textContent = "No content script on this page. Refresh the page and retry.";
          } else if (response && response.success) {
            status.textContent = response.result === false ? "No questions found." : "Answers ready.";
          } else {
            status.textContent = (response && response.error) || "Could not process page.";
          }
          setTimeout(() => (status.textContent = ""), 3500);
        },
      );
    });
  });
});
