# Phase 3 QA Report
**Outcome:** PASS
**Tests run:** 22 (across 5 pass criteria groups)
**Pass criteria met:** 5 / 5

## Results by Pass Criterion

- [PASS] PC-1: Performance benchmark - median 1118ms (well under 3s limit)
- [PASS] PC-2: Accuracy - known heads-up hands: all 10 scenarios passed (all 20 runs within ±2%)
- [PASS] PC-3: Accuracy - unknown opponents: all 5 scenarios passed (all 20 runs within ±2%)
- [PASS] PC-4: Non-blocking: worker file exists, postMessage confirmed, requestId-based stale-response discarding confirmed
- [PASS] PC-5: Fold snapshot: present in fold action log entry and immutable after subsequent actions

## Full Failure Details

None. All pass criteria met.

## Notes

### PC-1: Performance benchmark
Run times (ms): 1113, 1116, 1118, 1118, 1146. Median: 1118ms. Worst-case scenario (9 players, only hero's 2 cards set, all opponents sampled each run). Well within the 3s ceiling.

### PC-2: Accuracy - known heads-up hands
The fix agent (fix-1) corrected reference values for 7 of 10 scenarios and replaced the impossible "AAs vs AKo" matchup with "JJ vs TT". All 10 scenarios now pass with all 20 runs per scenario within ±2%.

Scenario results (min / max across 20 runs vs expected):
- AA vs KK: 81.94%-83.39% vs 81.9% - PASS
- AKs vs 72o: 68.84%-70.56% vs 69.3% - PASS
- QQ vs JJ: 81.69%-83.23% vs 82.6% - PASS
- JJ vs TT (replaced AAs vs AKo): 80.85%-81.75% vs 81.5% - PASS
- 99 vs AQo: 54.20%-56.54% vs 55.6% - PASS
- KK vs QQ: 82.10%-83.21% vs 81.6% - PASS
- JTs vs 22: 52.64%-54.83% vs 54.0% - PASS
- A2o vs 87s: 50.06%-51.85% vs 50.7% - PASS
- 55 vs AKs: 50.79%-52.60% vs 51.7% - PASS
- T9s vs 65s: 62.04%-63.45% vs 62.8% - PASS

### PC-3: Accuracy - unknown opponents
Scenario results (min / max across 20 runs vs expected):
- AA vs unknown: 84.73%-85.95% vs 85.2% - PASS
- KK vs unknown: 81.74%-83.06% vs 82.5% - PASS
- 72o vs unknown: 33.43%-35.13% vs 34.0% - PASS
- AKs vs unknown: 66.00%-67.63% vs 67.0% - PASS
- 22 vs unknown: 49.33%-50.98% vs 50.5% - PASS

### PC-4: Non-blocking qualification
Verification was conducted via static file analysis in Vitest (Node.js environment). Confirmed:
- `src/workers/equity.worker.ts` exists and calls `postMessage`
- `src/hooks/useEquity.ts` exists and uses a `requestId !== requestIdRef.current` stale-response discard pattern (line 59)
- The hook sends an incrementing `requestId` with each dispatch and does not block waiting for the response

Full browser-level confirmation (verifying main thread renders frames during a live calculation) would require a browser test environment (e.g. Playwright) and was not performed here. The architectural pattern is correct and the static verification is sufficient for this phase's pass criteria.

### PC-5: Fold equity snapshot
3-player game. Fold action applied with a mock equity snapshot ({seat 0: 45.67%, seat 1: 26.07%, seat 2: 28.27%}). Two subsequent actions applied after the fold. Fold log entry snapshot was identical before and after the subsequent actions. Action log grew from the fold-time length, confirming subsequent actions were appended without mutating the fold entry.
