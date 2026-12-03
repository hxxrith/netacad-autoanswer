// Top-level orchestrator. Routes extraction and answer display by platform.
// NetAcad keeps its original deep-shadow-DOM path; other platforms and custom
// mode use the generic visible-screen extractor.

const MAX_SCRAPE_ATTEMPTS = 10;
const SCRAPE_RETRY_DELAY_MS = 1500;
let ssScrapeInFlight = false;

function ssRemoveInlineUIs() {
  document
    .querySelectorAll(".ss-answer-host[id^='netacad-ai-q-'], .ss-answer-host[id^='ss-ai-q-']")
    .forEach((el) => el.remove());
  for (const el of ssDeepQueryAll(document, "*")) {
    if (!el.shadowRoot) continue;
    el.shadowRoot
      .querySelectorAll(".ss-answer-host[id^='netacad-ai-q-'], .ss-answer-host[id^='ss-ai-q-']")
      .forEach((x) => x.remove());
  }
}

async function ssGetMeta() {
  const platformId = await ssGetEffectivePlatform();
  const placement = await ssGetPlacement(platformId);
  return {
    platformId,
    platformLabel: SS_PLATFORMS[platformId]?.label || platformId,
    ...placement,
  };
}

function ssNetacadFindMcqViews() {
  const views = [];
  try {
    const appRoot = document.querySelector("app-root");
    if (!appRoot || !appRoot.shadowRoot) return views;
    const pageView = appRoot.shadowRoot.querySelector("page-view");
    if (!pageView || !pageView.shadowRoot) return views;
    pageView.shadowRoot.querySelectorAll("article-view").forEach((article) => {
      if (!article.shadowRoot) return;
      article.shadowRoot.querySelectorAll("block-view").forEach((block) => {
        if (!block.shadowRoot) return;
        const mcq = block.shadowRoot.querySelector("mcq-view");
        if (mcq) views.push(mcq);
        const omv = block.shadowRoot.querySelector("object-matching-view");
        if (omv) views.push(omv);
      });
    });
  } catch (e) {
    console.error("Scraper: shadow DOM traversal error", e);
  }
  return views;
}

async function scrapeData(currentAttempt = 1) {
  if (ssScrapeInFlight) {
    console.debug("Scraper: scrape already in flight, skipping.");
    return false;
  }
  ssScrapeInFlight = true;
  try {
    const meta = await ssGetMeta();
    const stored = await chrome.storage.sync.get(["geminiApiKey"]);
    const apiKey = stored.geminiApiKey;
    console.debug(`Scraper: platform=${meta.platformId} placement=${meta.placement} attempt=${currentAttempt}`);

    if (currentAttempt === 1) {
      ssRemoveInlineUIs();
      if (meta.placement === "edge") ssClearDock();
    }

    // ---- NetAcad native path ----
    if (meta.platformId === "netacad") {
      const views = ssNetacadFindMcqViews();
      if (!views.length && currentAttempt < MAX_SCRAPE_ATTEMPTS) {
        ssScrapeInFlight = false;
        setTimeout(() => window.scrapeData && window.scrapeData(currentAttempt + 1), SCRAPE_RETRY_DELAY_MS);
        return false;
      }
      if (!views.length) return false;

      const data = [];
      for (const [i, view] of views.entries()) {
        const isMatching = view.tagName && view.tagName.toLowerCase() === "object-matching-view";
        if (isMatching) {
          const m = extractMatchingQuestion(view, i);
          if (m.questionText && !m.questionText.startsWith("Error") && m.categories.length && m.options.length) {
            const q = `MATCHING QUESTION. ${m.questionText}\nCategories: ${m.categories.map((c) => `${c.letter}=${c.text}`).join(" | ")}\nOptions: ${m.options.map((o, i) => `${i + 1}=${o.text}`).join(" | ")}`;
            data.push({
              question: q,
              answers: [...m.categories.map((c) => `[CATEGORY ${c.letter}] ${c.text}`), ...m.options.map((o, i) => `[OPTION ${i + 1}] ${o.text}`)],
              view, index: i, questionTextElement: m.questionTextElement,
            });
          } else {
            await processSingleQuestion(view, i, apiKey, m.questionText, meta);
          }
          continue;
        }
        const ex = extractQuestionAndAnswers(view, i);
        const answers = processAnswerElements(ex.answerElements, i);
        if (ex.questionText && !ex.questionText.startsWith("Error") && answers.length) {
          data.push({ question: ex.questionText, answers, view, index: i, questionTextElement: ex.questionTextElement });
        } else {
          await processSingleQuestion(view, i, apiKey, ex.questionText, meta);
        }
      }

      if (!data.length) return true;
      for (const d of data) await processSingleQuestion(d.view, d.index, apiKey, "BATCH_PROCESSING_STARTED", meta);
      const res = await getAiAnswersForBatch(data.map((d) => ({ question: d.question, answers: d.answers })), apiKey, meta);
      const batchError = res.error || null;
      const answers = res.answers || [];
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        const answer = batchError || answers[i] || "Error: No answer in batch response.";
        if (meta.placement === "edge") {
          await renderEdgeAnswer(d.question, answer, i, meta);
        } else {
          await processSingleQuestion(d.view, d.index, apiKey, answer, meta);
        }
      }
      return true;
    }

    // ---- Wayground / Google Forms / Custom ----
    const items = (await ssExtractForPlatform(meta.platformId)) || [];
    if (!items.length) {
      if (meta.placement === "edge") ssSetDockAnswers([], meta);
      return false;
    }

    const concise = items.slice(0, 60);
    if (meta.placement === "edge") {
      ssSetDockAnswers(concise.map((x) => ({ question: x.question, answer: "Processing…" })), meta);
      ssApplyDockPlacement(meta.edgeSide, meta.edgeWidth);
    } else {
      for (const [i, item] of concise.entries()) {
        await processGenericQuestion(item, i, apiKey, meta, "BATCH_PROCESSING_STARTED");
      }
    }

    const res = await getAiAnswersForBatch(
      concise.map((x) => ({ question: x.question, answers: x.answers })),
      apiKey,
      meta,
    );
    const err = res.error;
    const answers = res.answers || [];

    if (meta.placement === "edge") {
      const rendered = concise.map((x, i) => ({
        question: x.question,
        answer: err || answers[i] || "Error: no answer.",
      }));
      ssSetDockAnswers(rendered, meta);
      ssApplyDockPlacement(meta.edgeSide, meta.edgeWidth);
      // Keep hidden inline nodes so refresh buttons still work if user toggles placement.
      for (const [i, item] of concise.entries()) {
        const holder = await processGenericQuestion(item, i, apiKey, meta, answers[i] || err || "");
        holder.uiContainer.style.display = "none";
      }
    } else {
      for (let i = 0; i < concise.length; i++) {
        const el = document.getElementById(`${SS_ANSWER_PREFIX}${i}`);
        if (!el) continue;
        const display = el.querySelector(".ai-answer-display");
        const answer = err || answers[i] || "Error: no answer.";
        if (/^error/i.test(answer)) display.textContent = getFriendlyGeminiErrorMessage(answer) || answer;
        else ssApplyAnswerText(display, answer);
      }
    }
    return true;
  } finally {
    ssScrapeInFlight = false;
  }
}

async function renderEdgeAnswer(question, answer, index, meta) {
  const dock = ssEnsureDock(meta.platformLabel);
  const body = dock.querySelector(".ss-dock-body");
  const card = document.createElement("div");
  Object.assign(card.style, {
    margin: index === 0 ? "0 0 10px" : "10px 0", padding: "9px 10px",
    background: "#222c3c", border: "1px solid #35435a", borderRadius: "7px",
  });
  const q = document.createElement("div");
  q.textContent = `${index + 1}. ${String(question).slice(0, 160)}`;
  q.style.cssText = "color:#9fb3cf;margin-bottom:6px;font-size:12px";
  const a = document.createElement("div");
  a.textContent = answer;
  a.style.cssText = "color:" + (/^error/i.test(answer) ? "#ff9b9b" : "#7ee2a8") + ";font-weight:600;white-space:pre-wrap";
  card.appendChild(q); card.appendChild(a);
  body.appendChild(card);
  ssApplyDockPlacement(meta.edgeSide, meta.edgeWidth);
}

window.scrapeData = scrapeData;
window.ssScrapeMeta = ssGetMeta;
