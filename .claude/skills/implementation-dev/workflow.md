# Implementation-Dev Workflow: Dev Verification ↔ SA Response Loop

## Overview

This skill takes a signed-off implementation plan (status `COMPLETE`) and verifies it through the eyes of a developer about to implement it. Each round: a fresh Dev subagent reads both the plan and the PRD, annotates any gaps or questions that would block implementation; the SA (main session) responds inline, escalating to the human user what it cannot resolve. The loop ends when the Dev finds nothing new to raise.

```
[IMPLEMENTATION_PLAN.md status = COMPLETE]
        |
        v
  ┌─── DEV SUBAGENT (fresh context) ───────────┐
  │  Read IMPLEMENTATION_PLAN.md + PRD.md       │
  │  Add [Dev-N-seq] annotations inline         │
  │  Git commit + push                          │
  └─────────────────────────────────────────────┘
        |
        v (coordinator reads IMPLEMENTATION_PLAN.md from disk)
        |
   [Dev-N-CLEAR] present?
   /                   \
 YES                    NO
  |                      |
  |          Dev Status → SA-RESPONSE-<N>
  |          Commit + push
  |                      |
  |          SA reads each annotation
  |                      |
  |          Can SA resolve it?
  |          /                   \
  |        YES                    NO
  |         |                      |
  |    SA updates plan        SA escalates to user
  |    adds [SA-Dev] response  incorporates decision
  |         |                      |
  |         └──────────┬───────────┘
  |                    |
  |          All annotations have [SA-Dev] responses?
  |          /                              \
  |        NO                              YES
  |         |                               |
  |    Continue                    Commit + push
  |    next annotation             Round N+1 → Step 1
  |
  v
Dev Status → DEV-COMPLETE
Commit + push
Loop ends
```

---

## Why Dev Is a Fresh Subagent

The developer's job is to encounter the plan as a document, without memory of the design decisions that produced it. A developer who was present during planning knows the intent behind every clause - they are the worst possible reviewer for whether those clauses are clear enough to execute on.

Fresh context means the Dev cannot be satisfied by remembered intent. Only what is written in the plan - and in the PRD as supporting context - matters. If a decision is in someone's head but not on the page, the Dev will surface it.

---

## Why SA Stays in Main Session

The SA holds the accumulated context of the PRD review and plan creation loops. It is best positioned to answer technical implementation questions directly, without escalation. Most Dev annotations should be resolvable by the SA alone.

When escalation is needed - scope decisions, product trade-offs, constraints only the user can weigh - the SA can surface them to the human user in real time. A subagent SA cannot do this.

---

## Dev's Role vs. Other Critics

The Dev's job is distinct from other review roles in this workflow:

- **SA critic in `/prd-sa`:** stress-tests the PRD for correctness, completeness, and contradictions
- **PM in `/implementation-sa`:** ensures the plan covers all PRD requirements with appropriate structure and rigor
- **Dev here:** asks "can I build from this?" - surfaces missing technical decisions, ambiguous deliverables, unverifiable test criteria, and implicit dependencies

The Dev does not evaluate whether the plan is the right plan. It evaluates whether the plan is complete enough to execute without further clarification.

---

## PRD as Supporting Context

The Dev reads PRD.md alongside IMPLEMENTATION_PLAN.md. The PRD provides intent that the plan may not fully repeat. If a Dev question is answered in the PRD but not in the plan, the SA response should either add the relevant detail to the plan or explicitly confirm that the PRD reference is sufficient for implementation. The goal is that a developer working from the plan alone - without the PRD in front of them - could still succeed.

---

## Termination Condition

The loop ends when the Dev, reading the full current plan and PRD, has no questions it would need answered before writing the first line of code. This is a stronger bar than "the SA has responded to everything." It means an independent developer, cold, could pick up the plan and start.

---

## Commit Discipline

Every state change is committed and pushed:
- Before spawning Dev: Dev Status → `DEV-REVIEW-<N>` → commit
- Dev annotations done: Dev commits + pushes
- SA responding: Dev Status → `SA-RESPONSE-<N>` → commit
- SA responses done: commit
- Loop end: Dev Status → `DEV-COMPLETE` → commit

The Dev Status marker is the worst-case recovery point after any interruption.

---

## Handoff

This skill ends with IMPLEMENTATION_PLAN.md at Dev Status `DEV-COMPLETE`. At this point the plan and PRD together constitute the full verified specification. Development can begin. The `/dev-qa` skill (or equivalent) governs the implementation phase itself.
