// Generic screen question extractor. Reads what is actually visible on screen.
// Used directly in custom mode and as fallback when a platform adapter finds nothing.

const SS_SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "SVG", "CANVAS", "VIDEO", "AUDIO",
  "NAV", "FOOTER", "HEADER", "BUTTON", "SELECT", "TEXTAREA", "OPTION",
]);
const SS_UI_MARK = "ss-answer-host";

function ssIsVisible(el) {
  if (!el || !el.getClientRects || el.getClientRects().length === 0) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 6) return false;
  if (r.bottom < 0 || r.top > window.innerHeight * 2) return false;
  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
  return true;
}

function ssCleanText(el) {
  if (!el) return "";
  return (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
}

function ssHasOwnText(el) {
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0) return true;
  }
  return false;
}

function ssIsOurUi(el) {
  return !!el.closest && !!el.closest("." + SS_UI_MARK);
}

// Walk open shadow roots to find real elements behind web components.
function ssDeepQueryAll(root, selector) {
  const out = [];
  const walk = (node) => {
    if (!node) return;
    try {
      out.push(...node.querySelectorAll(selector));
    } catch (_) {}
    const all = node.querySelectorAll ? node.querySelectorAll("*") : [];
    for (const el of all) {
      if (el.shadowRoot) walk(el.shadowRoot);
    }
  };
  walk(root);
  return out;
}

function ssFindQuestionCandidates(root) {
  const selectors = [
    '[role="heading"]', "h1", "h2", "h3", "h4", "h5", "h6",
    ".question-text", ".question__text", ".question-prompt", ".q-text",
    "[data-question]", "[data-testid*=question]", "[class*=question]",
    "p", "li", "span", "div",
  ];
  const found = new Set();
  for (const sel of selectors) {
    for (const el of ssDeepQueryAll(root, sel)) {
      if (found.has(el) || SS_SKIP_TAGS.has(el.tagName) || ssIsOurUi(el)) continue;
      const text = ssCleanText(el);
      if (text.length < 12 || text.length > 600) continue;
      if (!/\?|:|_|\bwhich\b|\bwhat\b|\bchoose\b|\bselect\b|\btrue\b|\bfalse\b/i.test(text)) continue;
      if (!ssHasOwnText(el)) continue;
      if (text.split("\n").length > 6) continue;
      if (!ssIsVisible(el)) continue;
      found.add(el);
    }
  }
  return [...found].filter((el) => {
    // Drop candidates nested inside another candidate with the same text.
    for (const other of found) {
      if (other !== el && other.contains(el) && ssCleanText(other) === ssCleanText(el)) return false;
    }
    return true;
  });
}

function ssFindOptionsFor(questionEl) {
  const opts = [];
  let scope = questionEl.parentElement;
  for (let i = 0; i < 4 && scope; i++) {
    const nodes = ssDeepQueryAll(scope, 'label, [role="radio"], [role="checkbox"], input[type="radio"], input[type="checkbox"], li, .option, [class*=option], [class*=answer], [class*=choice], button');
    for (const el of nodes) {
      if (SS_SKIP_TAGS.has(el.tagName) || ssIsOurUi(el) || el.contains(questionEl)) continue;
      if (!ssIsVisible(el)) continue;
      let text = ssCleanText(el);
      if (!text && el.value) text = el.value.trim();
      if (!text || text.length > 300) continue;
      if (text === ssCleanText(questionEl)) continue;
      if (!opts.some((o) => o.text === text)) opts.push({ text, element: el });
    }
    if (opts.length >= 2) break;
    scope = scope.parentElement;
  }
  return opts;
}

function ssExtractGeneric() {
  const questions = [];
  const roots = [document];
  for (const el of ssDeepQueryAll(document, "*")) {
    if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  const seenText = new Set();
  for (const root of roots) {
    for (const el of ssFindQuestionCandidates(root)) {
      const question = ssCleanText(el);
      if (seenText.has(question)) continue;
      const options = ssFindOptionsFor(el);
      seenText.add(question);
      questions.push({
        question,
        answers: options.map((o) => o.text),
        optionElements: options.map((o) => o.element),
        questionTextElement: el,
        type: options.length > 0 ? "choice" : "open",
      });
    }
  }
  return questions;
}

window.ssExtractGeneric = ssExtractGeneric;
window.ssIsVisible = ssIsVisible;
window.ssCleanText = ssCleanText;
window.SS_UI_MARK = SS_UI_MARK;
