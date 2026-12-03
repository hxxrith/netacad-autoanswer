// Edge dock: one floating panel listing every answer found on screen.
// Used by custom mode and whenever placement = edge.

const SS_DOCK_ID = "ss-answer-edge-dock";

function ssEnsureDock(platformLabel) {
  let dock = document.getElementById(SS_DOCK_ID);
  if (dock) return dock;
  dock = document.createElement("aside");
  dock.id = SS_DOCK_ID;
  dock.className = SS_UI_MARK;
  dock.setAttribute("role", "complementary");
  dock.setAttribute("aria-label", "AI answers");
  Object.assign(dock.style, {
    position: "fixed",
    top: "12px",
    right: "12px",
    width: "360px",
    maxHeight: "calc(100vh - 24px)",
    overflow: "auto",
    zIndex: "2147483646",
    background: "rgba(16,20,28,0.96)",
    color: "#e8edf5",
    border: "1px solid #3a4a63",
    borderRadius: "10px",
    boxShadow: "0 10px 35px rgba(0,0,0,0.45)",
    fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
    fontSize: "13px",
    lineHeight: "1.45",
  });

  const header = document.createElement("div");
  header.className = "ss-dock-header";
  header.textContent = "AI answers · " + (platformLabel || "Custom");
  Object.assign(header.style, {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "9px 12px",
    cursor: "move",
    background: "#1d2635",
    borderBottom: "1px solid #3a4a63",
    fontWeight: "600",
    position: "sticky",
    top: "0",
    zIndex: "1",
    userSelect: "none",
  });

  const count = document.createElement("span");
  count.className = "ss-dock-count";
  count.textContent = "";
  header.appendChild(count);

  const collapse = document.createElement("button");
  collapse.textContent = "–";
  collapse.title = "Collapse";
  Object.assign(collapse.style, {
    background: "transparent", color: "#9fb3cf", border: "none",
    fontSize: "18px", cursor: "pointer", lineHeight: "1",
  });
  header.appendChild(collapse);

  const body = document.createElement("div");
  body.className = "ss-dock-body";
  body.style.padding = "10px 12px";

  dock.appendChild(header);
  dock.appendChild(body);
  (document.body || document.documentElement).appendChild(dock);

  let collapsed = false;
  collapse.addEventListener("click", (e) => {
    e.stopPropagation();
    collapsed = !collapsed;
    body.style.display = collapsed ? "none" : "block";
    collapse.textContent = collapsed ? "+" : "–";
  });

  ssMakeDraggable(dock, header);
  return dock;
}

function ssMakeDraggable(panel, handle) {
  let drag = null;
  handle.addEventListener("pointerdown", (e) => {
    if (e.target.tagName === "BUTTON") return;
    const r = panel.getBoundingClientRect();
    drag = { sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
    handle.setPointerCapture && handle.setPointerCapture(e.pointerId);
    handle.style.cursor = "grabbing";
  });
  handle.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const x = Math.max(0, Math.min(e.clientX - drag.ox, window.innerWidth - panel.offsetWidth));
    const y = Math.max(0, Math.min(e.clientY - drag.oy, window.innerHeight - 30));
    panel.style.left = x + "px";
    panel.style.top = y + "px";
    panel.style.right = "auto";
  });
  handle.addEventListener("pointerup", () => {
    drag = null;
    handle.style.cursor = "move";
  });
}

function ssApplyDockPlacement(side, width) {
  const dock = document.getElementById(SS_DOCK_ID);
  if (!dock) return;
  dock.style.width = width + "px";
  if (side === "left") {
    dock.style.left = "12px";
    dock.style.right = "auto";
  } else {
    dock.style.right = "12px";
    dock.style.left = "auto";
  }
  dock.style.top = "12px";
}

function ssSetDockAnswers(answers, meta) {
  const dock = ssEnsureDock(meta && meta.platformLabel);
  const body = dock.querySelector(".ss-dock-body");
  const count = dock.querySelector(".ss-dock-count");
  body.innerHTML = "";
  count.textContent = answers.length ? `${answers.length} question${answers.length === 1 ? "" : "s"}` : "no answers";

  answers.forEach((item, i) => {
    const card = document.createElement("div");
    Object.assign(card.style, {
      margin: i === 0 ? "0 0 10px" : "10px 0",
      padding: "9px 10px",
      background: "#222c3c",
      border: "1px solid #35435a",
      borderRadius: "7px",
    });

    const q = document.createElement("div");
    q.textContent = `${i + 1}. ${(item.question || "").slice(0, 160)}`;
    Object.assign(q.style, { color: "#9fb3cf", marginBottom: "6px", fontSize: "12px" });

    const a = document.createElement("div");
    a.textContent = item.answer || "(no answer)";
    Object.assign(a.style, { color: item.answer && !/^error/i.test(item.answer) ? "#7ee2a8" : "#ff9b9b", fontWeight: "600", whiteSpace: "pre-wrap" });

    card.appendChild(q);
    card.appendChild(a);
    body.appendChild(card);
  });
  return dock;
}

function ssClearDock() {
  const dock = document.getElementById(SS_DOCK_ID);
  if (dock) dock.remove();
}

window.ssEnsureDock = ssEnsureDock;
window.ssSetDockAnswers = ssSetDockAnswers;
window.ssApplyDockPlacement = ssApplyDockPlacement;
window.ssClearDock = ssClearDock;
