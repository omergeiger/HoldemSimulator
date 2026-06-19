# Phase 2 QA Report

**Outcome:** FAIL
**Tests run:** 6
**Pass criteria met:** 0 / 4

---

## Results by Pass Criterion

- [FAIL] Manual step-through of a complete 6-player hand completes correctly with balanced stacks: app does not load; no UI is reachable.
- [FAIL] Community card change test passes (entries deleted, preflop preserved, new card shown): app does not load; no UI is reachable.
- [FAIL] Deal Random Hand produces no duplicate cards in 10 trials: app does not load; no UI is reachable.
- [FAIL] Action validator binding is correct for all three tested edge states: app does not load; no UI is reachable.

---

## Full Failure Details

### Critical blocker: app crashes on load - `require is not defined`

**Steps to reproduce:**

1. Run `npm run dev` in the project root.
2. Open `http://localhost:5173` in any browser.
3. Open the browser console.

**Actual output:**

```
PAGEERROR: require is not defined
  ReferenceError: require is not defined
    at http://localhost:5173/src/engine/handEvaluator.ts:3:18
```

The page root `<div id="root">` remains empty. No React component ever renders. The entire application is blank and non-interactive.

**Expected output:** A functional poker table UI is rendered.

**Root cause:**

`src/engine/handEvaluator.ts` uses a CommonJS `require()` call to import `pokersolver`:

```ts
// src/engine/handEvaluator.ts, line ~19
const { Hand } = require('pokersolver') as { ... };
```

`pokersolver` v2.1.4 ships only a CommonJS bundle (`pokersolver.js`, `"main"` field only, no `"module"` or `"exports"` field). Vite's dev server serves all project source as ESM. `require` is not defined in ESM scope; calling it throws at module evaluation time, which causes React's root render to never execute.

The vite.config.ts has no `optimizeDeps` or `commonjsOptions` configuration to shim the CJS dependency into the ESM bundle. Without `vite-plugin-commonjs` or equivalent, the `require` call cannot succeed in the browser.

**All six test scenarios are therefore untestable via browser interaction.** No tests were skipped - the blocker is at the application entry point. Every test scenario depends on the UI rendering, which requires the engine module (including `handEvaluator.ts`) to load without errors.

---

## Notes

The following is provided to inform a fix agent - not a fix recommendation, just a characterization of the failure.

- **File:** `src/engine/handEvaluator.ts`, line 19 (`const { Hand } = require('pokersolver')`)
- **Package:** `pokersolver` v2.1.4 - CJS-only, no ESM build
- **Config gap:** `vite.config.ts` has no `optimizeDeps.include` or CommonJS plugin configured for `pokersolver`
- Possible fixes (for a fix agent to evaluate): replace `require()` with a dynamic `import()` or default import; add `vite-plugin-commonjs`; switch to an ESM-compatible hand evaluator library; or configure Vite's `optimizeDeps` to pre-bundle `pokersolver`.
- All Phase 2 component files were created (`src/components/`) and all Phase 1 engine tests pass per the dev report - the failure is isolated to the CJS/ESM incompatibility at the browser runtime boundary.
- The Playwright screenshot at load (`/tmp/qa-screenshots/000-01-initial.png`) confirms a fully white page with zero rendered content.
