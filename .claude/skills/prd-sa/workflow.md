# PRD-SA Workflow: SA Critic ↔ PM Review Loop

## Overview

The SA review loop takes a PM/user-signed-off PRD and stress-tests it through rounds of structured critique. Each round: a fresh SA subagent annotates the document; the PM (main session) reads the annotations, resolves what it can, escalates what it cannot, and records all decisions inline. The loop terminates when the SA finds nothing new to raise.

```
[PRD.md status = SA-REVIEW-N]
        |
        v
  ┌─── SA SUBAGENT (fresh context) ───────┐
  │  Read PRD.md in full                   │
  │  Add [SA-N-seq] annotations inline     │
  │  Git commit + push                     │
  └────────────────────────────────────────┘
        |
        v (coordinator reads PRD.md from disk)
        |
   [SA-N-CLEAR] present?
   /                \
 YES                 NO
  |                   |
  |         Status → PM-RESPONSE-N
  |         Commit + push
  |                   |
  |         PM reads each annotation
  |                   |
  |         Can PM resolve it?
  |         /               \
  |        YES               NO
  |         |                 |
  |    PM updates PRD    PM escalates to user
  |    adds [PM] tag     incorporates decision
  |         |                 |
  |         └────────┬────────┘
  |                  |
  |         All annotations have [PM] responses?
  |         /                               \
  |        NO                               YES
  |         |                               |
  |    Continue                    Commit + push PRD
  |    next annotation             Round N+1 → Step 1
  |
  v
Status → COMPLETE
Commit + push
Loop ends
```

---

## Why SA is a Fresh Subagent

The SA's job is to encounter the PRD as a document, not as the continuation of the conversation that produced it. A reviewer who remembers the design debates that shaped each clause is less likely to surface the problems that matter to someone seeing it for the first time.

This is the same rationale as the QA agent in the dev-qa skill: a QA agent that remembers why the code was written a certain way is less likely to catch what's wrong with it. The same bias applies to document review.

Fresh context also means the SA cannot be subtly steered by PM framing in the current session. The document speaks for itself.

---

## Why PM Stays in the Main Session

The PM must be able to escalate SA annotations to the human user in real time. Some SA concerns will require a scope decision, a policy call, or a trade-off that only the user can make. The PM surfaces these, incorporates the answer, and records the decision inline.

A subagent PM cannot do this. It operates with a fixed prompt and no live channel to the user. Every escalation would require a new subagent spawn, losing the thread of which annotations had already been handled.

The PM holds only coordination state: which round is in progress, which annotations have been processed in this turn. All substantive state is in PRD.md on disk.

---

## Inline Annotation Model

All SA critique and PM responses live in PRD.md. There are no separate critique files.

Advantages:
- A single document tells the full story: original text, critique, response, and resolution.
- The SA subagent in round N+1 can see all prior [PM] responses and know not to re-raise resolved items.
- The document history in git shows exactly when each concern was raised and when it was addressed.

The instruction to the SA is explicit: **do not re-raise items that already carry a [PM] response.** This prevents the loop from cycling on already-resolved issues and ensures each round only surfaces genuinely new concerns.

---

## Termination Condition

The loop ends when the SA, after reading the full current PRD including all prior [SA] annotations and [PM] responses, finds nothing new to raise. It signals this with `[SA-<N>-CLEAR]`.

This is a stronger condition than "the PM has responded to all annotations." It means an independent reviewer, reading the current document fresh, has no further concerns. That is the bar for a PRD ready to hand off to implementation.

---

## Commit Discipline

Every action that changes loop state is committed and pushed:
- SA subagent spawned, status → `SA-REVIEW-N` → commit before spawning
- SA annotations added → SA commits + pushes
- PM responding, status → `PM-RESPONSE-N` → commit
- PM responses complete → commit
- Loop end, status → `COMPLETE` → commit

This means the worst-case recovery point after any interruption is the last successful commit. The status marker tells the coordinator exactly where to resume.

---

## Round Numbering

Rounds are numbered starting from 1. The SA annotation tags within a round are numbered sequentially: `[SA-1-1]`, `[SA-1-2]`, etc. Round N+1 begins only after all annotations from round N carry [PM] responses.

This numbering is preserved in the PRD header status marker (`SA-REVIEW-1`, `PM-RESPONSE-1`, `SA-REVIEW-2`, etc.) and in git commit messages, making the review history easy to read in `git log`.

---

## Handoff from PM Loop

The PM loop (`/prd-pm`) ends by setting the PRD status to `SA-REVIEW-1` and committing. This is the signal that the document is ready. The user then invokes `/prd-sa` to begin SA review. The two skills do not call each other - the handoff is explicit and user-triggered.
