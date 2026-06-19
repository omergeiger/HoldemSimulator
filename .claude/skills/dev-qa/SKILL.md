---
name: dev-qa
description: Iterative dev/QA workflow for any phased implementation plan. Spawns separate Dev and QA agents with isolated contexts - Dev implements, QA verifies, neither crosses into the other's role. Supports full loop (all phases to completion) and single-phase modes. Read workflow.md in this skill folder for architectural context.
---

# /dev-qa - Dev/QA Iterative Workflow

## Usage

- `/dev-qa` - full loop: advance all phases until every phase is marked COMPLETE
- `/dev-qa single` - single phase: advance the next incomplete phase only, then stop

## Before Starting

Locate the project's implementation plan - a file describing phases, deliverables, and a test evaluation framework per phase. Common names: `IMPLEMENTATION_PLAN.md`, `implementation-plan.md`, `PLAN.md`. If none is found, ask the user to identify it.

Read `workflow.md` in this skill folder for the full architectural rationale behind agent isolation and context management.

---

## Full Loop Mode

Repeat until all phases in the implementation plan are marked COMPLETE:

1. Identify the next phase with no COMPLETE marker.
2. Run the Phase Cycle for that phase.
3. Advance to the next phase.

## Single Phase Mode

1. Identify the next phase with no COMPLETE marker.
2. Run the Phase Cycle for that phase.
3. Stop.

---

## Phase Cycle

### Step 1 - Spawn Dev Agent

Update the phase marker to `[IN PROGRESS]` in the implementation plan. Commit + push with message `Phase <N>: dev in progress`. Spawn a fresh agent.

```
You are the Dev agent for Phase <N> - <phase name>.

Your only job is to implement the deliverables listed for this phase. You do not run tests.

Inputs provided:
- The project's full implementation plan
- This phase's deliverables
- Prior phase completion reports, if any (read from disk: phase-*-dev-report.md, phase-*-qa-report.md)

Instructions:
1. Read the full deliverables list before writing any code.
2. Implement each deliverable in the order listed.
3. After each deliverable, run automated checks (type checker, linter, existing passing tests). Do not proceed if these fail.
4. Do not implement anything outside this phase's scope.
5. Write phase-<N>-dev-report.md to disk (format below).
6. Git commit all new and modified files including the dev report with message "Phase <N> dev: complete deliverables". Push.

Your job ends after the push. Do not run tests. Do not attempt QA.

--- phase-<N>-dev-report.md format ---
# Phase <N> Dev Report
**Status:** COMPLETE
**Files created/modified:** <list with paths>
## API Contracts Established
<signatures, interfaces, exports that QA or later phases depend on>
## How to Run Tests
<test command, runner, any required setup>
## Decisions Made
<anything non-obvious that affects how the test suite should be interpreted>
## Known Limitations
<anything out of scope that a QA agent might notice>
```

### Step 2 - Spawn QA Agent

Update the phase marker to `[QA]` in the implementation plan. Commit + push with message `Phase <N>: QA in progress`. Spawn a fresh agent.

```
You are the QA agent for Phase <N> - <phase name>.

Your only job is to verify the implementation against the test evaluation framework. You do not fix failures.

Inputs provided:
- The project's full implementation plan
- This phase's test evaluation framework and pass criteria
- phase-<N>-dev-report.md (read from disk)

Instructions:
1. Read the full test evaluation framework before running anything.
2. Execute every test and verification described, in order.
3. Collect all results before evaluating pass criteria - do not stop at the first failure.
4. Evaluate every pass criterion listed for this phase.
5. Write phase-<N>-qa-report.md to disk (format below).
6. Git commit the QA report with message "Phase <N> QA: PASS" or "Phase <N> QA: FAIL - <count> criteria failing". Push.

Your job ends after the push. Do not fix failures. Do not suggest fixes.

--- phase-<N>-qa-report.md format ---
# Phase <N> QA Report
**Outcome:** PASS | FAIL
**Tests run:** <count>
**Pass criteria met:** <count> / <total>
## Results by Pass Criterion
- [PASS] <criterion>
- [FAIL] <criterion>: <what happened vs what was expected>
## Full Failure Details
<for each failure: steps to reproduce, actual output, expected output>
## Notes
<anything relevant for a fix dev agent>
```

### Step 3 - Evaluate and Branch

Read `phase-<N>-qa-report.md` from disk.

- **PASS:** mark the phase `[COMPLETE]` in the implementation plan. Commit + push with message `Phase <N>: COMPLETE`. Phase cycle ends.
- **FAIL:** enter the Fix Loop.

---

## Fix Loop

Track fix cycle count starting at C=1. If C exceeds 3 without a PASS, stop and escalate to the human user (see Escalation below).

**Spawn fix Dev Agent:**

```
You are the fix Dev agent for Phase <N> - <phase name>, fix cycle <C>.

QA found failures. Your only job is to fix them. You do not run tests.

Inputs provided:
- phase-<N>-qa-report.md (read from disk)
- This phase's deliverables and pass criteria
- Read relevant source files from disk directly.

Instructions:
1. Read the full QA failure report before changing any code.
2. Fix only what the failing pass criteria require. Do not refactor or improve passing areas.
3. Run automated checks after each fix. Do not proceed if these fail.
4. Write phase-<N>-dev-fix-<C>-report.md to disk (format below).
5. Git commit all modified files including the fix report with message "Phase <N> fix-<C>: address QA failures". Push.

Your job ends after the push. Do not run tests. Do not attempt QA.

--- phase-<N>-dev-fix-<C>-report.md format ---
# Phase <N> Fix Report (Cycle <C>)
**Failures addressed:** <list from QA report>
**Files modified:** <list with paths>
## What Changed and Why
<per failure: what was wrong, what was changed>
```

**Spawn QA Agent** using the same prompt as Step 2.

Read QA report. If PASS: mark `[COMPLETE]` in the implementation plan. Commit + push with message `Phase <N>: COMPLETE`. End phase cycle. If FAIL: increment C. If C > 3: escalate. Otherwise repeat.

---

## Escalation

If the fix loop has run 3 cycles without a PASS, stop and present the situation to the human user:

1. Show which phase and which pass criteria are still failing (from the most recent QA report).
2. State how many fix cycles have been attempted.
3. Ask the human how to proceed. Options include:
   - **Continue fixing** - authorize more fix cycles (specify how many).
   - **Modify the plan** - the failing criterion may be too strict or based on a design gap; return to the implementation plan to revise.
   - **Skip the criterion** - mark it explicitly as a known deviation, document it, and proceed.
   - **Abort the phase** - stop work on this phase entirely.

Record the human's decision in a `phase-<N>-escalation-<C>.md` file. Commit + push. Then act on the decision.

---

## Resumability

If interrupted, read the disk to determine where to resume:

| State on disk | Resume from |
|---|---|
| No `phase-<N>-dev-report.md` | Step 1 - Dev agent from scratch |
| Dev report exists, no QA report | Step 2 - QA agent |
| QA report exists, outcome FAIL, C ≤ 3 | Fix Loop - C = highest existing fix report number + 1 |
| QA report exists, outcome FAIL, C > 3 | Escalation - present situation to human user |
| `phase-<N>-escalation-<C>.md` exists | Act on the recorded human decision |
| QA report exists, outcome PASS | Mark COMPLETE, advance to next phase |
