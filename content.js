// Content script. Runs on all pages (manifest <all_urls>) but only activates
// where the user's platform config points.

const FLOATING_BTN_ID = "ss-floating-process-btn";

function ssTopFrame() {
  return window.top === window;
}

function injectFloatingButton() {
  if (!ssTopFrame()) return;
  if (document.getElementById(FLOATING_BTN_ID)) return;
  if (!document.body) {
    document.addEventListener("DOMContentLoaded", injectFloatingButton, { once: true });
    return;
  }

  const btn = document.createElement("button");
  btn.id = FLOATING_BTN_ID;
  btn.type = "button";
  btn.textContent = "AI";
  btn.title = "Answer everything on this screen (drag to move)";
  Object.assign(btn.style, {
    position: "fixed", left: "10px", top: "50%", zIndex: "2147483647",
    width: "38px", height: "38px", padding: "0", fontSize: "12px",
    fontWeight: "700", color: "#fff", backgroundColor: "#007bff",
    border: "none", borderRadius: "50%", boxShadow: "0 2px 8px rgba(0,0,0,.3)",
    cursor: "grab", fontFamily: "Arial, sans-serif", lineHeight: "38px",
    textAlign: "center", userSelect: "none", touchAction: "none",
  });
  btn.addEventListener("mouseover", () => (btn.style.backgroundColor = "#0056b3"));
  btn.addEventListener("mouseout", () => (btn.style.backgroundColor = "#007bff"));

  let drag = null;
  let suppressClick = false;
  const clamp = (x, y) => [
    Math.max(0, Math.min(x, window.innerWidth - btn.offsetWidth)),
    Math.max(0, Math.min(y, window.innerHeight - btn.offsetHeight)),
  ];
  const place = (x, y) => {
    const [cx, cy] = clamp(x, y);
    btn.style.left = cx + "px"; btn.style.top = cy + "px";
    btn.style.right = "auto"; btn.style.bottom = "auto";
  };

  chrome.storage.sync.get(["floatingBtnPos"], (res) => {
    const p = res.floatingBtnPos;
    if (p && typeof p.x === "number" && typeof p.y === "number") place(p.x, p.y);
    else place(10, Math.round(window.innerHeight / 2 - 19));
  });

  btn.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const r = btn.getBoundingClientRect();
    drag = { sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false };
    btn.setPointerCapture && e.pointerId != null && btn.setPointerCapture(e.pointerId);
    btn.style.cursor = "grabbing";
  });
  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    place(e.clientX - drag.ox, e.clientY - drag.oy);
    e.preventDefault();
  });
  window.addEventListener("pointerup", () => {
    if (!drag) return;
    btn.style.cursor = "grab";
    if (drag.moved) {
      suppressClick = true;
      const r = btn.getBoundingClientRect();
      chrome.storage.sync.set({ floatingBtnPos: { x: r.left, y: r.top } });
    }
    drag = null;
  });
  window.addEventListener("resize", () => {
    const r = btn.getBoundingClientRect();
    place(r.left, r.top);
  });

  btn.addEventListener("click", async (ev) => {
    if (suppressClick) { suppressClick = false; ev.preventDefault(); return; }
    const original = btn.textContent;
    btn.disabled = true; btn.textContent = "…";
    try {
      const stored = await chrome.storage.sync.get(["geminiApiKey"]);
      if (!stored.geminiApiKey) {
        btn.textContent = "!"; btn.title = "Set API Key in popup";
        setTimeout(() => { btn.textContent = original; btn.title = "Answer everything on this screen"; }, 2500);
        return;
      }
      const meta = await ssScrapeMeta();
      const canLocal = meta.platformId === "netacad"
        ? !!document.querySelector("app-root")
        : meta.platformId === "custom" || meta.platformId === "wayground" || meta.platformId === "googleform";
      if (canLocal && typeof window.scrapeData === "function") {
        await window.scrapeData();
      } else {
        chrome.runtime.sendMessage({ action: "broadcastProcessPage" }, () => {
          void chrome.runtime.lastError;
        });
      }
      btn.textContent = "✓";
    } catch (e) {
      console.error("Screen answerer: button error", e);
      btn.textContent = "✗";
    } finally {
      setTimeout(() => { btn.textContent = original; btn.disabled = false; }, 1400);
    }
  });

  document.body.appendChild(btn);
}

async function ssShouldAutoRun() {
  const stored = await chrome.storage.sync.get([
    "geminiApiKey", "showAnswers", "processOnSwitch", "platformMode", "platformOverride",
  ]);
  if (!stored.geminiApiKey) return { run: false, reason: "no api key" };
  if (stored.showAnswers === false) return { run: false, reason: "answers hidden" };
  const detected = ssPlatformForHost(location.hostname);
  const effective = stored.platformMode === "auto"
    ? detected
    : (stored.platformOverride && SS_PLATFORMS[stored.platformOverride] ? stored.platformOverride : detected);
  // Auto-run on all configured platforms; manual trigger always available.
  return { run: true, platformId: effective };
}

let debounceTimer = null;
function debouncedScrape() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(async () => {
    const state = await ssShouldAutoRun();
    if (!state.run) return;
    if (typeof window.scrapeData === "function") await window.scrapeData();
  }, 1200);
}

function initMutationObserver() {
  if (window.ssObserverInstalled) return;
  window.ssObserverInstalled = true;
  const targets = [document.body];
  const appRoot = document.querySelector("app-root");
  if (appRoot && appRoot.shadowRoot) {
    const pageView = appRoot.shadowRoot.querySelector("page-view");
    if (pageView && pageView.shadowRoot) targets.push(pageView.shadowRoot);
  }
  for (const t of targets) {
    if (!t) continue;
    try {
      new MutationObserver(() => debouncedScrape()).observe(t, { childList: true, subtree: true });
    } catch (e) {
      console.debug("Screen answerer: observer skipped", e);
    }
  }
}

async function autoRun() {
  const state = await ssShouldAutoRun();
  console.debug(`Screen answerer active on ${location.hostname} platform=${state.platformId || "n/a"} run=${state.run}`);
  if (!state.run) return;
  if (document.readyState !== "complete") {
    await new Promise((r) => window.addEventListener("load", r, { once: true }));
  }
  await new Promise((r) => setTimeout(r, 400));
  if (typeof window.scrapeData === "function") await window.scrapeData();
  initMutationObserver();
}

autoRun();
injectFloatingButton();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "processPage") {
    if (request.showAnswers === false) {
      sendResponse({ success: true, result: false, message: "AI answers hidden by setting." });
      return false;
    }
    if (typeof window.scrapeData === "function") {
      window.scrapeData()
        .then((result) => sendResponse({ success: true, result }))
        .catch((error) => sendResponse({ success: false, error: String(error) }));
      return true;
    }
    sendResponse({ success: false, error: "scrapeData_unavailable" });
  }
  return false;
});
