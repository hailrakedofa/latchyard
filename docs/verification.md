# Verification

## Reproduce locally

The browser application is one HTML file with no runtime dependencies. Its development inputs are `src/engine.js`, `src/app.js`, `src/style.css`, `src/shell.html` and the synthetic example. The Node build inlines them. No bundler or package installation is needed to build or run unit tests.

```sh
npm test
npm run build
```

The separate browser suite uses **Python Playwright, Chromium**, and optionally a local copy of **axe-core**. These tools are not bundled with Latchyard. With those development tools already installed, run:

```sh
LATCH_CHROMIUM=/path/to/chromium \
LATCH_AXE=/path/to/axe.min.js \
python test/browser.py --screenshot docs/yard.jpg --pdf /tmp/latchyard-run-sheet.pdf
```

The screenshot and PDF parameters are optional. Set `LATCH_CHROMIUM` for a custom local executable; otherwise Playwright uses its installed Chromium. Set `LATCH_AXE` to enable accessibility scans. With Poppler’s `pdftotext` installed, the tests also extract the 200-operation PDF and check its complete order. The normal app does not need any of these tools.

## Checks on the standalone build

- **12 Node test cases:** fixed minimum, second-exact time boundaries, predecessor-first equal timestamps, all binding constraints in ties, slack absorption, zero delays, cycles, missing dependencies, input bounds, upper calendar overflow, formula-safe CSV and JSON round trips. One independent test runs a separate second-by-second executor on **180 generated dependency plans × 6 hold values** (1,080 comparisons). A maximum-length chain has 200 operations.
- **155 checks in offline Chromium**, with the optional scan and PDF tools enabled. Includes a real file chooser, downloaded CSV matching the documented artifact, saved plan opened by a second page without original inputs, timeline and keyboard inspection, long labels, search and pagination, rejecting malformed plans without losing the current view, inert markup, formula-safe exports, and restoration of focus after dismissing the editor.
- **22 widths from 320–1,440 px** for the demo and a 200-step plan; **Pixel 7 touch emulation**; **six axe-core scans** covering the board, dialogs, mobile layout, empty search and expanded scope note. No WCAG 2 A/AA or 2.1 AA violations reported by those automated checks. No page errors or HTTP(S) requests from the app during the offline run.
- Actual Chromium print output: **one A4 page** for the five-operation example. The deliberately long 200-step plan prints **all 200 labels in order** even when the on-screen run sheet is collapsed. The sample and stress PDFs are test outputs, not required project assets.

## Manual spot-check

Choose **Open route**, set the exact UTC time to **2026-05-04 10:59:59**, and press **Set time**: the clock is **Ready**, the gate is **Predecessor pending**. At **11:00:00**, it becomes **Simulated done**. The run sheet puts **Publish registry** first, then **Open route**, then **Release notice** at that same second.

No deployment, wallet, RPC, contract, physical phone, paper printer, screen reader, Firefox or Safari was used for these checks. The timeline is a rehearsal under the documented assumptions, not evidence of actual chain state.
