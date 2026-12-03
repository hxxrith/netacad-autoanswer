// UI rendering. Keeps the original inline NetAcad answer cards and adds
// inline cards for Wayground / Google Forms plus the shared edge dock.

const SS_ANSWER_PREFIX = "ss-ai-q-";

function uiPalette() {
  return {
    bg: "#e7f3ff", border: "#007bff", title: "#0056b3",
    btn: "#007bff", btnHover: "#0056b3", text: "#333",
  };
}

function createAiAssistantUI(uiContainerId, index) {
  const p = uiPalette();
  const uiContainer = document.createElement("div");
  uiContainer.id = uiContainerId;
  uiContainer.className = "netacad-ai-assistant-ui ss-answer-host";
  Object.assign(uiContainer.style, {
    marginTop: "15px", padding: "10px", border: `1px solid ${p.border}`,
    borderRadius: "5px", backgroundColor: p.bg, color: p.text,
    fontFamily: "system-ui, sans-serif", fontSize: "13px",
  });

  const titleElement = document.createElement("h5");
  titleElement.textContent = "AI Assistant";
  Object.assign(titleElement.style, {
    margin: "0 0 5px", color: p.title,
  });
  uiContainer.appendChild(titleElement);

  const aiAnswerDisplay = document.createElement("p");
  aiAnswerDisplay.className = "ai-answer-display";
  Object.assign(aiAnswerDisplay.style, { margin: "5px 0", fontStyle: "italic" });
  aiAnswerDisplay.textContent = "Initializing...";
  uiContainer.appendChild(aiAnswerDisplay);

  const refreshButton = document.createElement("button");
  refreshButton.className = "ai-refresh-button";
  refreshButton.textContent = "Refresh AI Answer";
  Object.assign(refreshButton.style, {
    padding: "6px 12px", border: "none", borderRadius: "4px",
    backgroundColor: p.btn, color: "white", cursor: "pointer",
  });
  refreshButton.onmouseover = () => (refreshButton.style.backgroundColor = p.btnHover);
  refreshButton.onmouseout = () => (refreshButton.style.backgroundColor = p.btn);
  uiContainer.appendChild(refreshButton);

  return { uiContainer, aiAnswerDisplay, refreshButton };
}

function formatAnswerText(raw) {
  if (!raw) return "No answer received.";
  if (/^error/i.test(raw)) return raw;
  if (raw.includes(" /// ")) {
    const parts = raw.split(" /// ").map((s) => s.trim()).filter(Boolean);
    return "AI Suggestions:\n- " + parts.join("\n- ");
  }
  if (raw.includes("\n")) {
    const parts = raw.split("\n").map((s) => s.trim()).filter(Boolean);
    if (parts.length > 1) return "AI Suggestions:\n- " + parts.join("\n- ");
  }
  return "AI Suggestion: " + raw.trim();
}

function applyAnswerText(displayEl, raw) {
  if (!displayEl) return;
  const text = formatAnswerText(raw);
  displayEl.textContent = text; // textContent preserves newlines via white-space
  displayEl.style.whiteSpace = "pre-wrap";
}

function extractQuestionAndAnswers(mcqViewElement, index) {
  let questionText = "Question text not found";
  let answerElements = [];
  let questionTextElement = null;

  try {
    if (mcqViewElement && mcqViewElement.shadowRoot) {
      const baseView = mcqViewElement.shadowRoot.querySelector('base-view[type="component"]');
      const sr = baseView && baseView.shadowRoot ? baseView.shadowRoot : mcqViewElement.shadowRoot;
      questionTextElement =
        sr.querySelector("div.component__body-inner.mcq__body-inner") ||
        sr.querySelector(".mcq__prompt") ||
        sr.querySelector(".prompt");
      if (questionTextElement) questionText = questionTextElement.innerText.trim();
      if (!questionTextElement) {
        for (const el of sr.querySelectorAll("div, p, span")) {
          const t = el.innerText.trim();
          if (t.length > 20) { questionText = t; questionTextElement = el; break; }
        }
      }
      answerElements = mcqViewElement.shadowRoot.querySelectorAll(".mcq__item-label.js-item-label");
    } else {
      questionText = "Error: MCQ View element not accessible.";
    }
  } catch (e) {
    console.error(`UI: Error extracting Q&A for question ${index + 1}:`, e);
    questionText = "Error extracting data. Check console.";
  }
  return { questionText, answerElements, questionTextElement };
}

function extractMatchingQuestion(omvElement, index) {
  let questionText = "Question text not found";
  const categories = [];
  const options = [];
  let questionTextElement = null;
  try {
    if (!omvElement || !omvElement.shadowRoot) {
      return { questionText: "Error: object-matching-view shadowRoot missing.", categories, options, questionTextElement };
    }
    const sr = omvElement.shadowRoot;
    const baseView = sr.querySelector('base-view[type="component"]');
    if (baseView && baseView.shadowRoot) {
      questionTextElement =
        baseView.shadowRoot.querySelector("div.component__body-inner") ||
        baseView.shadowRoot.querySelector(".objectMatching__prompt") ||
        baseView.shadowRoot.querySelector(".prompt");
      if (questionTextElement) questionText = questionTextElement.innerText.trim();
    }
    if (!questionTextElement) {
      questionTextElement =
        sr.querySelector(".objectMatching__title") ||
        sr.querySelector(".component__title") ||
        sr.querySelector(".objectMatching__widget");
      if (questionTextElement && questionText === "Question text not found") {
        const t = questionTextElement.innerText.trim();
        if (t) questionText = t.split("\n")[0];
      }
    }
    sr.querySelectorAll(".objectMatching-category-item").forEach((btn) => {
      categories.push({
        dataId: btn.dataset.id,
        text: btn.querySelector(".category-item-text")?.innerText.trim() || "",
        letter: btn.querySelector(".category-item-number")?.innerText.trim() || "",
      });
    });
    sr.querySelectorAll(".objectMatching-option-item").forEach((btn) => {
      options.push({ dataId: btn.dataset.id, text: btn.innerText.trim() });
    });
  } catch (e) {
    console.error(`UI: Error extracting matching Q ${index + 1}:`, e);
    questionText = "Error extracting matching data. Check console.";
  }
  return { questionText, categories, options, questionTextElement };
}

function processAnswerElements(answerElements, index) {
  const texts = [];
  if (answerElements && answerElements.length) {
    answerElements.forEach((a) => {
      const t = a.innerText.trim();
      if (t) texts.push(t);
    });
  }
  return texts;
}

function updateUiAndLogsPostExtraction(display, questionText, answerTexts, index) {
  if (!answerTexts.length && questionText !== "Question text not found" && !questionText.startsWith("Error:")) {
    display.textContent = "Question found, but no answer options detected. Treating as open-ended.";
  }
  if (questionText.startsWith("Error:") || questionText === "Question text not found") {
    display.textContent = questionText;
  }
}

// Inject inline UI next to the question; falls back through several hosts.
function injectUi(uiContainer, questionTextElement, hostElement, uiContainerId, index) {
  if (questionTextElement && questionTextElement.parentNode) {
    try {
      const old = questionTextElement.parentNode.querySelector(`#${uiContainerId}`);
      if (old) old.remove();
      questionTextElement.parentNode.insertBefore(uiContainer, questionTextElement.nextSibling);
      return true;
    } catch (e) { console.warn("UI: inline inject failed", e); }
  }
  if (hostElement && hostElement.shadowRoot) {
    const old = hostElement.shadowRoot.querySelector(`#${uiContainerId}`);
    if (old) old.remove();
    hostElement.shadowRoot.appendChild(uiContainer);
    return true;
  }
  const root = hostElement ? hostElement.getRootNode() : null;
  const host = root instanceof ShadowRoot ? root.host : null;
  if (host && host.parentElement) {
    const old = host.parentElement.querySelector(`#${uiContainerId}`);
    if (old) old.remove();
    host.parentElement.insertBefore(uiContainer, host.nextSibling);
    return true;
  }
  const old = document.body.querySelector(`#${uiContainerId}`);
  if (old) old.remove();
  document.body.appendChild(uiContainer);
  return true;
}

function getFriendlyGeminiErrorMessage(errorString) {
  if (!errorString) return null;
  const s = errorString.toLowerCase();
  if (s.includes("503") && s.includes("overload")) return "AI Suggestion: Gemini API is overloaded. Try again shortly.";
  if (s.includes("503") && s.includes("unavailable")) return "AI Suggestion: Gemini API is unavailable (503). Try again shortly.";
  if (s.includes("quota")) return "AI Suggestion: Gemini API quota exceeded. Check usage or try later.";
  if (s.includes("invalid") && s.includes("key")) return "AI Suggestion: Invalid Gemini API Key. Check the popup.";
  return null;
}

async function handleRefreshAction(questionText, answerTexts, apiKey, display, index, meta = {}) {
  if (!display) return;
  if (!apiKey) { display.textContent = "API Key not set. Set it in the extension popup."; return; }
  if (!questionText || questionText.startsWith("Error:")) { display.textContent = questionText; return; }

  display.textContent = "Asking Gemini AI…";
  const raw = await getAiAnswer(questionText, answerTexts, apiKey, meta);
  if (/^error/i.test(raw)) {
    display.textContent = getFriendlyGeminiErrorMessage(raw) || raw;
  } else {
    applyAnswerText(display, raw);
  }
}

async function processGenericQuestion(item, index, apiKey, meta, prefetched = null) {
  const id = `${SS_ANSWER_PREFIX}${index}`;
  const { uiContainer, aiAnswerDisplay, refreshButton } = createAiAssistantUI(id, index);
  const host = item.questionTextElement || document.body;
  injectUi(uiContainer, item.questionTextElement, host, id, index);

  refreshButton.addEventListener("click", () =>
    handleRefreshAction(item.question, item.answers, apiKey, aiAnswerDisplay, index, meta)
  );

  if (prefetched === "BATCH_PROCESSING_STARTED") {
    aiAnswerDisplay.textContent = "Batch processing…";
  } else if (prefetched) {
    applyAnswerText(aiAnswerDisplay, prefetched);
  } else {
    await handleRefreshAction(item.question, item.answers, apiKey, aiAnswerDisplay, index, meta);
  }
  return { uiContainer, aiAnswerDisplay };
}

async function processSingleQuestion(mcqViewElement, index, apiKey, preFetchedAiAnswer = null, meta = {}) {
  const uiContainerId = `netacad-ai-q-${index}`;
  if (mcqViewElement && mcqViewElement.shadowRoot) {
    const old = mcqViewElement.shadowRoot.querySelector(`#${uiContainerId}`);
    if (old) old.remove();
  }

  const { uiContainer, aiAnswerDisplay, refreshButton } = createAiAssistantUI(uiContainerId, index);
  const isMatching = mcqViewElement && mcqViewElement.tagName && mcqViewElement.tagName.toLowerCase() === "object-matching-view";
  let questionText, answerElements, questionTextElement, answerTexts;
  if (isMatching) {
    const m = extractMatchingQuestion(mcqViewElement, index);
    questionText = m.questionText; questionTextElement = m.questionTextElement;
    answerTexts = [
      ...m.categories.map((c) => `[CATEGORY ${c.letter}] ${c.text}`),
      ...m.options.map((o, i) => `[OPTION ${i + 1}] ${o.text}`),
    ];
    answerElements = [];
    if (m.categories.length && m.options.length && !questionText.startsWith("Error")) {
      questionText = `MATCHING QUESTION. ${questionText}\nCategories: ${m.categories.map((c) => `${c.letter}=${c.text}`).join(" | ")}\nOptions: ${m.options.map((o, i) => `${i + 1}=${o.text}`).join(" | ")}`;
    }
  } else {
    const ex = extractQuestionAndAnswers(mcqViewElement, index);
    questionText = ex.questionText; answerElements = ex.answerElements;
    questionTextElement = ex.questionTextElement;
    answerTexts = processAnswerElements(answerElements, index);
  }

  updateUiAndLogsPostExtraction(aiAnswerDisplay, questionText, answerTexts, index);
  injectUi(uiContainer, questionTextElement, mcqViewElement, uiContainerId, index);
  refreshButton.addEventListener("click", () =>
    handleRefreshAction(questionText, answerTexts, apiKey, aiAnswerDisplay, index, meta)
  );

  if (preFetchedAiAnswer === "BATCH_PROCESSING_STARTED") {
    aiAnswerDisplay.textContent = "Batch processing… Please wait.";
  } else if (preFetchedAiAnswer) {
    if (/^error/i.test(preFetchedAiAnswer)) {
      aiAnswerDisplay.textContent = getFriendlyGeminiErrorMessage(preFetchedAiAnswer) || preFetchedAiAnswer;
    } else {
      applyAnswerText(aiAnswerDisplay, preFetchedAiAnswer);
    }
  } else if (apiKey && answerTexts.length && !questionText.startsWith("Error:")) {
    await handleRefreshAction(questionText, answerTexts, apiKey, aiAnswerDisplay, index, meta);
  }
}

window.ssCreateAnswerUI = createAiAssistantUI;
window.ssProcessGenericQuestion = processGenericQuestion;
window.ssApplyAnswerText = applyAnswerText;
