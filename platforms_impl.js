// Platform-specific adapters. Each returns the same shape as generic extraction.
// Falls back to the generic extractor when its own selectors find nothing.

function ssMatchHost(...fragments) {
  const host = location.hostname.toLowerCase();
  return fragments.some((f) => host.includes(f));
}

function ssExtractWayground() {
  const out = [];
  const selectors = [
    ".question-text", ".question__text", ".question-prompt",
    "[data-testid*=question]", "[class*=questionText]", "[class*=question-text]",
    ".q-text", "[class*=prompt]",
  ];
  const seen = new Set();
  for (const sel of selectors) {
    for (const el of ssDeepQueryAll(document, sel)) {
      const text = ssCleanText(el);
      if (!text || seen.has(text) || !ssIsVisible(el)) continue;
      seen.add(text);
      const opts = [];
      let scope = el.parentElement;
      for (let i = 0; i < 4 && scope; i++) {
        for (const o of ssDeepQueryAll(scope, '[role="radio"], [role="checkbox"], label, [class*=answer], [class*=option], [class*=choice], li')) {
          const t = ssCleanText(o);
          if (!t || t === text || !ssIsVisible(o)) continue;
          if (!opts.some((x) => x.text === t)) opts.push({ text: t, element: o });
        }
        if (opts.length > 0) break;
        scope = scope.parentElement;
      }
      out.push({
        question: text,
        answers: opts.map((o) => o.text),
        optionElements: opts.map((o) => o.element),
        questionTextElement: el,
        type: opts.length ? "choice" : "open",
      });
    }
  }
  return out.length ? out : ssExtractGeneric();
}

function ssExtractGoogleForm() {
  const out = [];
  // Google Forms renders each block as .Qr7ZDa (question wrapper), but the
  // exact hashed class changes; prefer role + text-heavy containers.
  const candidates = ssDeepQueryAll(
    document,
    '.Qr7ZDa, [role="group"], [data-question-id], [class*=freebird]',
  );
  const seen = new Set();
  for (const el of candidates) {
    const text = ssCleanText(el);
    if (!text || seen.has(text) || !ssIsVisible(el)) continue;
    if (text.length > 600) continue;
    seen.add(text);

    const opts = [];
    for (const o of ssDeepQueryAll(el, '[role="radio"], [role="checkbox"], label, [class*=docssharedWizToggleLabeled], input[type="text"], textarea')) {
      let t = ssCleanText(o) || o.value || o.placeholder || "";
      t = t.trim();
      if (!t || t === text) continue;
      if (!opts.some((x) => x.text === t)) opts.push({ text: t, element: o });
    }
    out.push({
      question: text,
      answers: opts.map((o) => o.text),
      optionElements: opts.map((o) => o.element),
      questionTextElement: el,
      type: opts.length ? "choice" : "open",
    });
  }
  return out.length ? out : ssExtractGeneric();
}

async function ssExtractForPlatform(platformId) {
  switch (platformId) {
    case "netacad":
      return null; // handled by the original NetAcad pipeline
    case "wayground":
      return ssExtractWayground();
    case "googleform":
      return ssExtractGoogleForm();
    default:
      return ssExtractGeneric();
  }
}

window.ssExtractWayground = ssExtractWayground;
window.ssExtractGoogleForm = ssExtractGoogleForm;
window.ssExtractForPlatform = ssExtractForPlatform;
