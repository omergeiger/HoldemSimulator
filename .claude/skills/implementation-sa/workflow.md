# Implementation-SA Workflow: SA Plan Creation ↔ PM Review Loop

## Overview

This skill takes a signed-off PRD (status `COMPLETE`) and produces a signed-off implementation plan. The SA creates the full plan in one pass in round 1; the PM reviews and raises concerns; the SA responds and refines; the loop repeats until the PM finds nothing new to raise.

```
[PRD.md status = COMPLETE]
        |
        v
  ┌─── SA SUBAGENT (fresh context) ─────────────────────┐
  │  Round 1: read PRD, create full IMPLEMENTATION_PLAN  │
  │  Round N>1: read plan, respond to [PM-prev-seq] tags │
  │  Git commit + push                                    │
  └──────────────────────────────────────────────────────┘
        |
        v (coordinator reads IMPLEMENTATION_PLAN.md from disk)
        |
   PM satisfied?
   /            \
 YES              NO
  |                |
  |      Status → PM-REVIEW-<N>
  |      Commit + push
  |                |
  |      PM reviews plan
  |                |
  |      Can PM resolve concern alone?
  |      /                        \
  |    YES                         NO
  |     |                           |
  |  PM annotates              PM escalates to user
  |  [PM-N-seq]                incorporates decision
  |     |                           |
  |     └──────────────┬────────────┘
  |                    |
  |      All concerns annotated?
  |      /                     \
  |    NO                      YES
  |     |                       |
  |  Continue              Commit + push
  |  next concern          Round N+1 → Step 1
  |
  v
Status → COMPLETE
Commit + push
Loop ends
```

---

## Why SA Is a Fresh Subagent

The SA's job is to produce the plan from the PRD alone, without context from the drafting conversations that preceded it. A fresh subagent encounters the PRD as a specification document - the same way a developer who joined after the PRD was written would read it. This produces a plan grounded in what the PRD actually says, not in what participants intended during the drafting process.

Fresh context also means the SA cannot be steered by PM framing in the current session. The PRD speaks for itself.

---

## Why PM Stays in Main Session

The PM may need to escalate concerns to the human user - for scope decisions, priority calls, or constraints only the user can weigh in on. A subagent PM has no live channel to the user.

The PM holds coordination state (which round, which annotations have been processed) and the escalation path. All substantive state is in IMPLEMENTATION_PLAN.md on disk.

---

## Why SA Has No Questions in Round 1

The PRD has gone through the full `/prd-sa` review cycle before this skill runs. All ambiguities, contradictions, and missing specifications were resolved there. The SA starts with a complete, unambiguous PRD and has everything it needs to write a clean plan. SA annotations in round 1 would signal a failure of the PRD review process, not a gap in this skill.

In subsequent rounds, the SA only responds to PM concerns - it does not raise new concerns of its own.

---

## Phase Template Rationale

Each phase = **Goal + Deliverables + Test Evaluation Framework**.

**Goal:** one sentence stating the phase's purpose and why it matters in the build sequence. Prevents phases from becoming arbitrary groupings of tasks with no stated purpose.

**Deliverables:** concrete outputs. Not "implement the equity engine" but the specific modules, screens, APIs, or behaviors that will exist after this phase. Specificity is what makes the test criteria actionable.

**Test Evaluation Framework:** how to verify the deliverables, stated precisely enough that a QA agent can execute against them. Unit test counts, named integration scenarios, performance thresholds, manual walkthrough steps.

---

## UI-First Principle

UI should appear as early in the phase sequence as the engine supports. An early human-interactive build surfaces integration issues sooner and validates the plan against real usage rather than spec compliance alone.

---

## Termination Condition

The loop ends when the PM, after reading the current plan including all prior SA responses, finds nothing new to raise. This is a stronger condition than "SA has responded to all annotations." It means an independent reviewer finds the plan complete and ready to hand to a developer.

---

## Commit Discipline

Every state change is committed and pushed:
- Before spawning SA: status → `SA-DRAFT-<N>` → commit
- SA work done: SA commits + pushes
- PM reviewing: status → `PM-REVIEW-<N>` → commit
- PM done annotating: commit
- Loop end: status → `COMPLETE` → commit

The status marker is the worst-case recovery point after any interruption.

---

## Handoff

This skill ends with IMPLEMENTATION_PLAN.md at status `COMPLETE`. The user then invokes `/implementation-dev` to run the Dev verification loop. The two skills do not call each other - the handoff is explicit and user-triggered.
