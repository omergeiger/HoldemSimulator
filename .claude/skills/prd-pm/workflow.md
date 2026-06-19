# PRD-PM Workflow: PM ↔ User Drafting Loop

## Overview

The PM ↔ User loop is a conversation-driven drafting process. The PM (Claude, in the main session) proposes content, asks focused questions, and incorporates feedback. The user makes scope and policy decisions. Together they produce a PRD ready for Solution Architect review.

```
[PRD.md does not exist, or status = DRAFTING]
        |
        v
   PM proposes section / asks question
        |
        v
   User responds
        |
        v
   PM updates PRD.md, commits + pushes
        |
        v
   More to draft?
   /            \
 YES             NO
  |               |
  |          PM asks closing question
  |          Status → AWAITING-SIGNOFF
  |          Commit + push
  |               |
  |          User satisfied?
  |          /           \
  |        YES            NO
  |         |              |
  | Status → SA-REVIEW-1   |
  | Commit + push          |
  | Loop ends     Status → DRAFTING
  |               Commit + push
  v               (return to loop)
(next iteration)
```

---

## Why PM Stays in the Main Session

The PM must be able to escalate decisions to the human user in real time. A subagent cannot do this - it operates with a fixed prompt and no interactive channel back to the user.

The PM's job is not just to write text. It is to:
- Judge when a decision is the user's to make vs. something the PM can resolve alone
- Adapt tone and focus based on user feedback in the same conversation
- Know when the document is complete enough for the next stage

These require live interaction. If the PM were a subagent, every escalation would require spawning a new subagent, losing context each time. The main session is the right host for the PM role.

Contrast with `/prd-sa`: the SA's job is a structured critique pass over a static document. It does not need to interact with the user mid-pass. A fresh subagent is appropriate there for the same reason dev and QA are isolated in the dev-qa skill: the reviewer should encounter the artifact without inheriting the author's reasoning.

---

## PRD.md as the Shared State

PRD.md is the only artifact produced by this loop and the only state shared between turns. There are no separate status files, no report files, no side channels.

The status marker in the PRD header (`**Status:** DRAFTING | AWAITING-SIGNOFF | ...`) is the resumability anchor. On any restart:
1. Read PRD.md.
2. Check the status marker.
3. Resume from the correct step.

This means the PM's entire loop state is recoverable from disk. A subscription credit exhaustion or system failure mid-turn at worst leaves PRD.md in a partially-updated state. Because the PM commits + pushes after every completed action, the worst-case recovery point is the last successful commit.

---

## Commit Discipline

Every action that changes PRD.md is committed and pushed immediately:
- A new section draft → commit
- A user feedback incorporation → commit
- A status marker update → commit

This is not just a backup strategy. It creates a readable history of how the PRD evolved, which is useful for the SA when they see a decision and want to understand what prompted it.

Commit message convention: `PRD v<version>: <one-line description of what changed>`

---

## One Question Per Turn

The PM asks one focused question per turn. This is a deliberate constraint.

Presenting multiple questions at once forces the user to context-switch and often produces partial, abbreviated answers. A single question per turn gets a complete answer and allows the PM to incorporate it before framing the next question - producing a tighter, more coherent PRD.

---

## When to Use [EXTENSION]

Mark scope items `[EXTENSION]` when:
- The user explicitly deferred something to a future version
- The feature is plausible but out of scope for the current effort
- Including it in scope would complicate the core design

Never silently omit deferred items. Marking them `[EXTENSION]` keeps the PRD honest about what was considered and what was consciously left out.

---

## Handoff to SA Review

When the user approves the closing question, the PM sets status to `SA-REVIEW-1` and commits + pushes. This is the signal for the `/prd-sa` skill to begin. The two loops do not call each other - the user decides when to invoke `/prd-sa`.
