# Screen Answerer

Fork of [netacad-autoanswer](https://github.com/vbatecan/netacad-autoanswer), extended to answer **any question on screen**, not just Cisco NetAcad.

Same idea, wider scope: scrape what is actually visible, batch it to Gemini, show the suggested answers where you want them.

## What changed from the original

| Original | This fork |
|---|---|
| NetAcad only (`*://*.netacad.com/*`) | All pages (`<all_urls>`) |
| One scraper (NetAcad shadow DOM) | 4 platform adapters + generic screen extractor |
| Answers only inline under each question | Inline **or** a draggable edge dock at screen edge |
| Fixed placement | Per-platform defaults + user override |
| Multiple choice + matching only | Multiple choice, matching, **and open-ended questions** |

## Platforms

| Mode | Hosts | Answer placement (default) | Scraper |
|---|---|---|---|
| **NetAcad** | `*.netacad.com` | Inline, under each question | Original deep shadow-DOM traversal (`app-root → page-view → article-view → mcq-view`) |
| **Wayground** | `*.wayground.com`, `*.quizizz.com` | Inline | Question/option selectors, falls back to generic |
| **Google Forms** | `docs.google.com/forms/*` | Inline | Question/option selectors, falls back to generic |
| **Custom** | any page | **Edge dock** — all answers listed at screen edge | Generic visible-text extractor (`role`, headings, labels, options, open shadow roots) |

`Auto-detect` picks by hostname. `Force a platform` overrides it. In the popup you can also set placement independently of the platform default.

## Placement

- **Platform default** — NetAcad/Wayground/Forms: inline next to the question. Custom: edge dock.
- **Inline** — an answer card is inserted directly after each question element.
- **Edge dock** — one fixed panel lists every answer found on screen. Draggable by header, collapsible, configurable side (left/right) and width (260–640 px).

The blue **AI** floating button is also draggable and persisted across sessions.

## Install

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/app/apikey).
2. `chrome://extensions/` → Developer mode → **Load unpacked** → select this folder.
3. Click the extension icon, paste the key, choose platform/placement, **Save Settings**.
4. Open a page with questions, then:
   - click the floating **AI** button, or
   - press **Alt+Shift+Q**, or
   - click **Answer Questions on this Screen** in the popup.

Answers appear inline or in the edge dock depending on configuration. Auto-process on page change is on by default; turn it off in the popup if you want manual control only.

## How extraction works

- `platforms.js` — host detection and per-platform defaults.
- `generic.js` — visible-screen extractor: walks light and open shadow DOM, finds question-like text (`?`, `which`, `what`, `select`, `choose`, …), then looks nearby for labels/radios/checkboxes/options. No options → open-ended question.
- `platforms_impl.js` — Wayground and Google Forms selectors, generic fallback.
- `dock.js` — edge dock rendering, drag, collapse, placement.
- `api.js` — Gemini prompts: batch JSON for all questions, exact option text for MCQ, `A: … /// B: …` for matching, short direct answer for open-ended.
- `scraper.js` — orchestrator: picks platform, extracts, batches, renders inline or edge.
- `ui.js` — inline answer cards.
- `content.js` / `background.js` — activation, floating button, iframe fan-out, keyboard command.

Batch calls keep API usage low: all questions on a screen go in one Gemini request. Each card has a **Refresh AI Answer** button for a single-question retry.

## Notes

- The key is stored in `chrome.storage.sync`, only sent to Google's Gemini endpoint.
- The edge dock uses `z-index: 2147483646`; the floating button uses `2147483647`.
- MutationObserver auto-re-runs extraction (debounced 1.2 s) when the page changes.
- Custom mode on arbitrary pages is heuristic — it reads visible text and nearby option elements. Some sites may need a tailored selector; add one in `platforms_impl.js`.

## License

MIT — inherited from the original project.
