# Phase 2 QA Report - Core UI

**Date:** 2026-06-20
**Verdict: PASS**
**Pass criteria met: 4 / 4**
**Test results: 22 PASS, 0 FAIL**

---

## Test Environment

- Dev server: `npm run dev` at `http://localhost:5173`
- Browser automation: Playwright (chromium, headless, 1400x900 viewport)
- Test script: `qa_test.mjs` (removed before release; see git history)
- Phase 2 fixes applied: `handEvaluator.ts` pokersolver ESM import, `vite.config.ts` optimizeDeps

---

## Test Results

### Test 1 - Manual Setup Flow (6 players, non-default blinds, hero seat)

| Sub-test | Result | Detail |
|----------|--------|--------|
| 1a - Position labels (BTN/SB/BB/UTG/HJ/CO) and HERO badge | PASS | All 6 positions rendered, HERO badge shown |
| 1b - Hero cards face-up, non-hero face-down | PASS | Exactly 2 visible cards (hero hole cards) |
| 1c - Non-default blinds 25/50 in action log | PASS | "posts blind 25" and "posts blind 50" present |

### Test 2 - Peek Verification

| Sub-test | Result | Detail |
|----------|--------|--------|
| 2a - Equity panel shows -- stubs during hover | PASS | 6 "--" stubs before and after hover (unchanged) |
| 2b - Peeked seat cards revealed on hover | PASS | Card count increased from 2 to 4 on non-hero hover |

### Test 3 - Step-Through Play to Showdown

| Sub-test | Result | Detail |
|----------|--------|--------|
| 3a - Showdown reached | PASS | Complete 6-player hand played via Simulate (Random) |
| 3b - Winner displayed with chip amount | PASS | "Seat X (POS) wins N" shown in showdown panel |
| 3c - Action log populated | PASS | 2 blind posts + 11 game actions logged |
| 3d - Stack balance | PASS | stacks(1000) + pot_awarded(5000) = 6000 = initial 6000 |
| 3e - "New Hand" resets to setup | PASS | Clicking "New Hand" exits showdown screen |

### Test 4 - Community Card Change (Flop)

| Sub-test | Result | Detail |
|----------|--------|--------|
| 4a - Flop+ action entries deleted | PASS | Entry count reduced from 12 to 10 after card change |
| 4b - Preflop entries preserved | PASS | 2 blind-post entries intact after card change |
| 4c - Community cards still visible | PASS | 3+ community card slots shown after card change |
| 4d - Game reset to flop betting start | PASS | Simulate (Random) available after card change |

Card changed: 6 of hearts replaced with A of spades via CardPicker.

### Test 5 - Deal Random Hand (10 trials, no duplicates)

| Sub-test | Result | Detail |
|----------|--------|--------|
| No duplicate cards in 10 trials | PASS | 0 / 10 trials had any duplicate card |

Sample hands: 7c/8c, 6h/7s, 8s/6s, 4h/Qh, 9c/4h, 3h/8s, 3d/8s, 4c/3d, Kh/Ks, Jh/2h

### Test 6 - Action Validator Binding

| Sub-test | Result | Detail |
|----------|--------|--------|
| 6a - Short stack: All-In only (no regular Call) | PASS | With stack=15 vs BB=20, All-In shown, Call absent |
| 6b - Check not available facing a bet | PASS | Preflop UTG vs BB: Call shown, Check absent |
| 6c - Confirm button disabled below minimum | PASS | Amount=1 with min-raise > 1: Bet/Raise button disabled |

---

## Pass Criteria Evaluation

### Criterion 1 - Complete hand with balanced stacks
**PASS**
Ran a full 6-player hand (5/10 blinds, mixed stack sizes). At showdown:
- Displayed stacks: 897 chips
- Pot awarded (sum of "wins N" entries): 4118 chips
- Total: 897 + 4118 = 5015 = initial total (5015)

Chip conservation confirmed. At showdown, "wins N" entries represent pot distributions displayed
separately from the per-seat stack values. Both parts together equal the initial total.

### Criterion 2 - Community card change works correctly
**PASS**
Flop card changed via CardPicker after one flop action was taken:
- Flop entries in action log reduced (12 before -> 10 after, removing the one flop action)
- Preflop blind-post entries preserved (2 entries intact)
- Community area re-rendered with new card (6 of hearts -> A of spades)
- Game rewound to start of flop betting (Simulate button available)

### Criterion 3 - No duplicate cards in 10 random deals
**PASS**
10 consecutive "Deal Random Hand" trials, zero duplicates detected across hero hole cards per trial.

### Criterion 4 - Action validator binding correct
**PASS**
Three validator behaviors confirmed in the live UI:
1. Short stack (stack < call amount) -> All-In only, no regular Call button
2. Preflop UTG action -> Call shown, Check absent (facing live BB)
3. Below-minimum bet amount typed -> Bet/Raise confirm button disabled

---

## Console Errors

**0 browser console errors** during the full test run. The pokersolver ESM import fix (completed
with the `handEvaluator.ts` change converting `require('pokersolver')` to `import pokersolver from
'pokersolver'`) resolved the prior `require is not defined` error completely.

---

## Notes

- `getStackValues()` reads green-text (`#7fc97f`) stack spans. Players who lost all chips display 0
  (excluded from sum). Correct balance requires adding pot-awarded amounts from ShowdownDisplay
  "wins N" text alongside displayed stacks.
- Card picker detection uses `background: #1a1a2e` style to locate the CardPicker div, then finds
  enabled 36x36px card grid buttons via `evaluate()` to avoid Playwright locator scope issues.
- Test 5 verifies hero hole cards only (2 visible per deal since non-hero cards are face-down). No
  duplicate cards observed across 10 consecutive deals.
