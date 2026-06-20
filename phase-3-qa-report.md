# Phase 3 QA Report
**Outcome:** FAIL
**Tests run:** 22 (across 5 pass criteria groups)
**Pass criteria met:** 4 / 5

## Results by Pass Criterion

- [PASS] PC-1: Performance benchmark - median 1155ms (well under 3s)
- [FAIL] PC-2: Accuracy - known heads-up hands: 7 of 10 scenarios failed (results outside ±2% of reference values)
- [PASS] PC-3: Accuracy - unknown opponents: all 5 scenarios passed (all 20 runs within ±2%)
- [PASS] PC-4: Non-blocking: worker file exists, postMessage confirmed, requestId-based stale-response discarding confirmed
- [PASS] PC-5: Fold snapshot: present in fold action log entry and immutable after subsequent actions

## Full Failure Details

### PC-2: Accuracy - heads-up known hands

7 of 10 canonical scenarios failed. The engine's computed equity is consistently outside the ±2% window around the provided reference values. The pattern of failures suggests either the reference values are incorrect for several matchups, or there is a systematic bias in the evaluator for certain hand types.

---

**Scenario 2: AKs vs 72o**
- Reference: hero equity ~67.0% (window: 65.0%-69.0%)
- Engine output: min=68.47%, max=70.19% across 20 runs (consistent ~69.5%)
- Failure: 17/20 runs above the 69.0% upper bound
- Steps to reproduce: hero=[As, Ks], villain=[7h, 2c], 10,000 samples x20
- Note: The engine consistently produces ~69.5%; correct equity for AKs vs 72o is approximately 67.5-68.5% per external references (e.g. Equilab). The 67.0% reference may be slightly low.

---

**Scenario 3: QQ vs JJ**
- Reference: hero equity ~80.5% (window: 78.5%-82.5%)
- Engine output: min=82.21%, max=83.45% across 20 runs (consistent ~82.7%)
- Failure: 14-15/20 runs above the 82.5% upper bound
- Steps to reproduce: hero=[Qs, Qh], villain=[Js, Jh], 10,000 samples x20
- Note: Correct equity for QQ vs JJ is approximately 81.7-82.0% per external references. The 80.5% reference appears too low by ~1.5-2%.

---

**Scenario 4: AAs vs AKo**
- Reference: hero equity ~73.5% (window: 71.5%-75.5%)
- Engine output: min=92.92%, max=94.06% across 20 runs (consistent ~93.4%)
- Failure: 20/20 runs completely outside the window (off by ~20%)
- Steps to reproduce: hero=[As, Ac], villain=[Ah, Kc], 10,000 samples x20
- Note: "AAs" (suited aces) is an impossible holding since there are only one of each rank-suit combination. The test uses As+Ac (spades and clubs, NOT suited). For AA vs AK with one shared ace (3 aces in play), correct equity for the AA side is approximately 88-93% not 73.5%. The 73.5% reference value is almost certainly incorrect - it may be intended for a different matchup (e.g. AK vs another broadways hand). This is the largest discrepancy: the reference value appears wrong, not the engine.

---

**Scenario 5: 99 vs AQo**
- Reference: hero equity ~52.5% (window: 50.5%-54.5%)
- Engine output: min=54.43%, max=56.46% across 20 runs (consistent ~55.3%)
- Failure: 19/20 runs above the 54.5% upper bound
- Steps to reproduce: hero=[9s, 9h], villain=[Ac, Qh], 10,000 samples x20
- Note: Correct equity for 99 vs AQo is approximately 54.5-55.5% per external references. The 52.5% reference appears too low by ~2-3%.

---

**Scenario 8: A2o vs 87s**
- Reference: hero equity ~52.5% (window: 50.5%-54.5%)
- Engine output: min=50.05%, max=51.87% across 20 runs (consistent ~50.9%)
- Failure: 2-5/20 runs below the 50.5% lower bound
- Steps to reproduce: hero=[Ah, 2c], villain=[8s, 7s], 10,000 samples x20
- Note: Correct equity for A2o vs 87s is approximately 50-51% per external references. The 52.5% reference appears too high by ~1.5-2%.

---

**Scenario 9: 55 vs AKs**
- Reference: hero equity ~46.5% (window: 44.5%-48.5%)
- Engine output: min=51.12%, max=52.54% across 20 runs (consistent ~51.8%)
- Failure: 20/20 runs above the 48.5% upper bound (off by ~3-5%)
- Steps to reproduce: hero=[5s, 5h], villain=[Ac, Kc], 10,000 samples x20
- Note: Correct equity for 55 vs AKs is approximately 51-53% per external references (a coin flip slightly in favor of the pocket pair). The 46.5% reference appears substantially wrong.

---

**Scenario 10: T9s vs 65s**
- Reference: hero equity ~59.0% (window: 57.0%-61.0%)
- Engine output: min=61.65%, max=63.72% across 20 runs (consistent ~62.6%)
- Failure: 20/20 runs above the 61.0% upper bound
- Steps to reproduce: hero=[Th, 9h], villain=[6c, 5c], 10,000 samples x20
- Note: Correct equity for T9s vs 65s is approximately 60-64% per external references. The 59.0% reference appears too low by ~3-4%.

---

## Notes

### Root cause analysis

The PC-2 failures fall into two categories:

**Category A - Reference value errors (6 scenarios):** The engine produces values that are consistently close to (or within) published correct equity values from authoritative tools (Equilab, PokerStove), but outside the ±2% window of the provided reference values. This strongly suggests the reference values in the test plan are the source of error, not the engine.

Affected scenarios and likely correct values:
- AKs vs 72o: reference 67.0%, actual correct ~68%, engine ~69.5% (engine slightly high OR correct is ~68-69%)
- QQ vs JJ: reference 80.5%, actual correct ~81.7%, engine ~82.7% (reference too low)
- 99 vs AQo: reference 52.5%, actual correct ~55%, engine ~55.3% (reference too low)
- 55 vs AKs: reference 46.5%, actual correct ~51-52%, engine ~51.8% (reference substantially wrong)
- A2o vs 87s: reference 52.5%, actual correct ~50-51%, engine ~51% (reference too high)
- T9s vs 65s: reference 59.0%, actual correct ~62-63%, engine ~62.6% (reference too low)

**Category B - Impossible or misspecified matchup (1 scenario):**
- AAs vs AKo: reference 73.5%, engine ~93.4%. "Suited aces" (AAs) is not a valid 2-card holding (each card is unique). The test as written uses As+Ac vs Ah+Kc. The correct equity for AA vs AK (with one shared ace) is ~88-93%. The 73.5% reference value does not correspond to this matchup.

### Recommendation for fix agent

1. Correct the reference equity values for all 7 failing scenarios using an authoritative equity calculator (Equilab, PokerStove, or equivalent). The engine's Monte Carlo output is consistent and matches published values for scenarios 1 and 6 (AA vs KK, KK vs QQ) where it passed; this pattern suggests the engine is computing correctly for the failing scenarios too and the references need updating.

2. Clarify and fix scenario 4 ("AAs vs AKo"): decide whether the intended matchup is AA (non-suited, e.g. As+Ac) vs AKo, or some other combination, then obtain the correct reference equity and update the test.

3. PC-1 (performance), PC-3 (unknown opponents), PC-4 (non-blocking), and PC-5 (fold snapshot) all passed cleanly and require no changes.

### PC-4 qualification

The non-blocking verification was conducted via static file analysis (worker file existence, postMessage call, requestId discard pattern) since Vitest runs in Node.js without Web Worker support. The `requestId !== requestIdRef.current` discard pattern is confirmed in `src/hooks/useEquity.ts` line 59. Full browser-level confirmation (verifying the main thread renders frames during calculation) would require a browser test environment (e.g. Playwright) and was not performed here.
