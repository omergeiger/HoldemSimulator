# Dev / QA Iterative Workflow

## Overview

This workflow treats an implementation plan as a sequence of phases. Each phase has two halves: **Dev** (build the deliverables) and **QA** (verify them against the phase's test evaluation framework). The loop transitions between these two modes until the phase is fully passing, then advances to the next phase.

```
[Implementation Plan]
        |
        v
   Pick next incomplete phase
        |
        v
  ┌─── DEV AGENT (fresh context) ─────┐
  │  Implement deliverables            │
  │  Write dev report to disk          │
  │  Git commit + push                 │
  └────────────────────────────────────┘
        |
        v (coordinator reads dev report, spawns QA agent)
        v
  ┌─── QA AGENT (fresh context) ──────┐
  │  Run test evaluation framework     │
  │  Write QA report to disk           │
  │  Git commit + push                 │
  └────────────────────────────────────┘
        |
   All tests pass?
   /               \
 YES                NO
  |                  |
  |     (coordinator reads QA report, spawns fix Dev agent)
  |                  |
  |    ┌─── DEV AGENT (fresh context) ─────┐
  |    │  Fix failing tests only            │
  |    │  Read QA report + code from disk   │
  |    │  Write fix report to disk          │
  |    │  Git commit + push                 │
  |    └────────────────────────────────────┘
  |                  |
  |     (coordinator spawns new QA agent)
  |                  |
  |    ┌─── QA AGENT (fresh context) ──────┐
  |    │  Re-run full test suite            │
  |    │  Git commit + push                 │
  |    └────────────────────────────────────┘
  |                  |
  |             All pass? --NO--> (repeat fix cycle)
  v
Mark phase COMPLETE
  |
  v
Next phase (or DONE)
```

---

## Agent Architecture and Context Management

Dev and QA are separate agents with completely separate contexts. They do not share a session. The coordinator spawns them in sequence and passes information between them only through written files on disk.

**Why separate agents, not separate modes:** If dev and QA ran in the same context, the QA agent would carry the implementation reasoning, partial attempts, and fix-mode thinking from the dev session. A QA agent that remembers why the code was written a certain way is less likely to surface the problems that matter. QA should encounter the implementation as an artifact, not as a continuation of a conversation.

**The same logic applies to fix cycles:** When QA fails and a fix is needed, the fix dev agent is also spawned fresh. It receives the QA failure report and reads the relevant code from disk - it does not inherit the original dev agent's context or assumptions.

**How the coordinator works:**

```
LOOP COORDINATOR (main session)
  |
  |-- Reads implementation plan, identifies next incomplete phase
  |
  |-- Spawns DEV AGENT (fresh)
  |     Receives: full implementation plan + this phase's deliverables
  |               + prior phase completion reports (from disk)
  |     Writes to disk: dev completion summary (files, APIs, decisions)
  |     Commits + pushes: all new/modified code + dev report
  |
  |-- Spawns QA AGENT (fresh)
  |     Receives: full implementation plan + this phase's test framework
  |               + dev completion summary (from disk)
  |     Writes to disk: QA report (pass/fail, list of failures)
  |     Commits + pushes: QA report
  |
  |-- If QA passes: marks phase COMPLETE, moves to next phase
  |
  |-- If QA fails (up to 3 fix cycles, then escalates to human):
  |     Spawns DEV AGENT (fresh)
  |       Receives: failing pass criteria + QA failure report (from disk)
  |                 (reads code from disk directly - no prior dev context)
  |       Writes to disk: fix summary
  |       Commits + pushes: fixed code + fix report
  |     Spawns QA AGENT (fresh)
  |       Receives: full test framework + fix summary (from disk)
  |       Writes to disk: updated QA report
  |       Commits + pushes: updated QA report
  |
  |-- If C > 3 and QA still fails: ESCALATE TO HUMAN USER
  |       Surface: which criteria still fail, how many cycles tried
  |       Human decides: continue / modify plan / skip criterion / abort
  |       Record decision in phase-<N>-escalation-<C>.md, commit + push
```

**What the coordinator holds:** Only the phase marker state and file paths. It never holds code, test output, or implementation reasoning in its own context.

**All inter-agent communication is through disk:** Dev writes a summary; QA reads it. QA writes a failure report; the fix dev agent reads it. Nothing is passed through the coordinator's context window. If any agent is interrupted, the coordinator re-reads the last written report from disk to determine where to resume.

**Note - coordinator model:** This skill differs structurally from the review-loop skills (`/prd-sa`, `/implementation-sa`, `/implementation-dev`). In those skills one actor is stable across all rounds and lives in the main session; only the cycling critic is a fresh subagent. That model works because the stable actor participates in every round in the same role.

In dev-qa, neither actor can be stable. The fix loop is the reason: the fix Dev agent must be as context-free as the original Dev agent - if it ran in the main session it would inherit the original implementation reasoning and rationalize the same choices. The re-QA agent must be equally fresh - a QA that remembers its prior findings would satisfice rather than re-examine the full suite. Full isolation for both actors across every cycle (including fix iterations) requires both to be subagents.

The coordinator model also fits the escalation structure. In review-loop skills the main session actor needs a live human channel for individual annotation decisions - escalation is conversational and per-annotation. In dev-qa escalation is episodic (only at fix loop exhaustion) and mechanical. A passive coordinator can handle it without being a participant in the dialogue.

---

## Phase State Tracking

Before starting any work, read the implementation plan and identify the **first phase with no "COMPLETE" marker**. The workflow adds a status line to each phase header as it progresses:

- `[IN PROGRESS]` - currently being implemented or fixed
- `[QA]` - dev work done, running tests
- `[COMPLETE]` - all pass criteria met

Update these markers in the implementation plan file as the loop runs, so resuming after an interruption picks up exactly where you left off.

---

## Dev Agent

The dev agent is spawned fresh for each new phase entry and for each fix cycle after a QA failure. It has no memory of prior dev sessions.

**First entry into a phase:**

1. Read the phase's deliverables list in full before writing any code.
2. Implement each deliverable in the order listed - earlier deliverables tend to establish interfaces that later ones depend on.
3. Do not implement anything outside the current phase's scope. Future-phase deliverables are out of scope even if they seem easy to add.
4. After each deliverable is complete, run any automated checks available (type checker, linter, existing passing tests) to catch regressions early. Do not move to the next deliverable if these are failing.
5. When all deliverables are implemented and automated checks are clean, write the dev completion summary to disk.
6. Git commit all new and modified files including the dev report, with message `Phase N dev: complete deliverables`. Push. The agent's job ends here - it does not run QA.

**Fix cycle (spawned after a QA failure):**

The fix dev agent receives only the QA failure report and reads the relevant code from disk. It does not receive the prior dev agent's context.

- Fix only what the failing tests specify. Do not refactor unrelated code or improve passing areas.
- Write a fix summary to disk listing what changed and why.
- Git commit all modified files including the fix report, with message `Phase N fix-C: address QA failures`. Push. The agent's job ends here - it does not re-run QA.

---

## QA Agent

The QA agent is spawned fresh after every dev agent completes - both on first entry and after each fix cycle. It has no memory of the dev session that produced the code it is testing.

**What the QA agent does:**

1. Read the phase's test evaluation framework in full.
2. Execute every test or verification described, in order.
3. For automated tests: run them and collect results.
4. For manual/scripted tests: follow the steps exactly as written and record the outcome of each check.
5. Evaluate against the phase's **pass criteria** - the explicit list of conditions that must all be true for the phase to be complete.
6. Write the QA report to disk regardless of outcome. The report must include the full list of all failing criteria, not just the first one found - the fix dev agent needs the complete picture.
7. Git commit the QA report, with message `Phase N QA: PASS` or `Phase N QA: FAIL - <count> criteria failing`. Push. The agent's job ends here - it does not fix failures.

---

## Transition Rules

| Condition | Coordinator action |
|-----------|-------------------|
| Entering a phase for the first time | Spawn Dev agent (fresh) |
| Dev agent commits + pushes | Spawn QA agent (fresh) |
| QA agent commits + pushes, report shows PASS | Mark phase COMPLETE - spawn Dev agent for next phase |
| QA agent commits + pushes, report shows FAIL | Spawn fix Dev agent (fresh) with QA failure report |
| Fix Dev agent commits + pushes | Spawn QA agent (fresh) - re-run full test suite |
| Final phase marked COMPLETE | Loop ends |

**Why re-run the full test suite after a fix:** A fix for one failure can silently break a previously passing test. The QA agent always runs the entire phase suite, not just the tests that failed in the prior cycle.

---

## Scope Discipline

Each phase boundary is a hard scope limit:

- **Do not implement Phase N+1 deliverables during Phase N.** Even if the next phase's work is obviously implied, the implementation plan defines the boundary for a reason - later phases are often designed around the verified output of earlier ones.
- **Do not carry forward failing tests.** A phase is not complete if its pass criteria are not fully met. Carrying a known failure into the next phase means future phases are built on an unverified foundation.
- **Do not skip the test evaluation framework.** Manual tests and scripted scenarios exist because automated tests cannot always cover integration behavior or subjective UI state. If a phase's evaluation requires manual steps, perform them.

---

## Reporting and Resumability

Each agent writes its own report to disk before exiting. These files are the sole source of truth for the coordinator - it reads them to determine what happened and what to do next. No state lives in any agent's context between spawns.

Report files produced per phase:
- `phase-<N>-dev-report.md` - first dev agent completion
- `phase-<N>-qa-report.md` - QA agent result (overwritten each QA cycle)
- `phase-<N>-dev-fix-<C>-report.md` - fix dev agent output, one per fix cycle

If the loop is interrupted mid-phase, the coordinator re-reads the most recent on-disk report to determine where to resume:
- No dev report exists: re-spawn dev agent from scratch
- Dev report exists, no QA report: spawn QA agent
- QA report exists and shows FAIL: spawn fix dev agent
- QA report exists and shows PASS: mark COMPLETE, advance

The implementation plan's phase markers (`[IN PROGRESS]`, `[QA]`, `[COMPLETE]`) mirror this state and are updated by the coordinator after each agent exits.
