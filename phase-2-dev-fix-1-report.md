# Phase 2 Fix Report (Cycle 1)

**Failures addressed:** App crashes with `require is not defined`; pokersolver CJS in Vite ESM
**Files modified:** `vite.config.ts`

## What Changed and Why

**Root cause:** `src/engine/handEvaluator.ts` imports `pokersolver` using a CommonJS `require()` call. `pokersolver` v2.1.4 ships only a CJS bundle (no `"module"` or `"exports"` field). Vite's dev server serves project source as ESM, where `require` is not defined. This caused a `ReferenceError: require is not defined` at module evaluation time - before any React component could render - leaving the app completely blank in the browser.

**Fix applied (Option A):** Added `optimizeDeps: { include: ['pokersolver'] }` to `vite.config.ts`. Vite's dependency pre-bundler (esbuild) runs before the dev server starts and converts CJS packages into ESM-compatible bundles. With `pokersolver` listed under `optimizeDeps.include`, Vite pre-bundles it into a proper ESM module. The `require()` call in `handEvaluator.ts` is resolved at pre-bundle time and no longer reaches the browser as a raw CJS call.

No changes were made to `src/engine/handEvaluator.ts` or any other source file. The fix is confined to the Vite config.

**Verification:**
- `npx tsc --noEmit` - passes with zero errors
- `npm test -- --run` - 175 / 175 tests pass across 8 test files
