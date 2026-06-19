---
name: implementation-dev
description: Dev ↔ SA iterative loop for verifying the implementation plan before coding begins. Dev (fresh subagent each round) reads the plan and PRD, annotates gaps and questions that would block implementation. SA (main session) responds to what it can resolve, escalates to the human user what it cannot. Loop ends when Dev finds no new concerns. Read workflow.md in this skill folder for architectural context.
---

# /implementation-dev - Dev Verification ↔ SA Response Loop

## Usage

- `/implementation-dev` - begin or resume the Dev verification loop

## Before Starting

1. Verify IMPLEMENTATION_PLAN.md exists with status `COMPLETE`. If not, the SA/PM loop has not finished - do not proceed.
2. Verify PRD.md exists with status `COMPLETE`.
3. Check the `**Dev Status:**` field in IMPLEMENTATION_PLAN.md header to determine where to resume.
4. Read `workflow.md` in this skill folder for the full architectural rationale.

---

## Status Markers

This skill adds a second status line to the IMPLEMENTATION_PLAN.md header:

```
**Dev Status:** DEV-REVIEW-<N> | SA-RESPONSE-<N> | DEV-COMPLETE
```

The existing `**Status:** COMPLETE` line is not modified by this skill. `DEV-COMPLETE` is terminal - the plan is verified and ready for implementation.

Update `**Dev Status:**` and commit + push after every action that changes loop state.

---

## Resumability

| Dev Status on disk | Resume from |
|---|---|
| No `**Dev Status:**` field | Start fresh - add the field, Step 1, round 1 |
| `DEV-REVIEW-<N>`, no Dev annotations for round N | Spawn Dev subagent for round N |
| `DEV-REVIEW-<N>`, Dev annotations present | Update to `SA-RESPONSE-<N>`, commit, go to Step 2 |
| `SA-RESPONSE-<N>` | Re-read IMPLEMENTATION_PLAN.md; continue SA response turn |
| `DEV-COMPLETE` | Loop has ended - nothing to do |

---

## Loop

### Step 1 - Spawn Dev Subagent

Add or update `**Dev Status:** DEV-REVIEW-<N>` in the IMPLEMENTATION_PLAN.md header. Commit + push with message `IMPL: Dev review round <N> in progress`.

Spawn a fresh agent with this prompt:

```
You are a developer about to implement this project. Your job is to read the implementation plan and the PRD, then annotate any gaps, ambiguities, or missing information that would prevent you from starting implementation.

Read both documents in full before writing any annotations:
- IMPLEMENTATION_PLAN.md (primary)
- PRD.md (supporting context - use it to understand intent behind plan decisions)

Your goal is not to critique the plan's design. Your goal is to surface anything you would need answered before writing the first line of code.

Annotation rules:
- Add annotations inline in IMPLEMENTATION_PLAN.md using the tag [Dev-<N>-<seq>] where N is the round number and seq is a sequential number within this round.
- Place each annotation immediately after the relevant phase, deliverable, or test criterion.
- Format: `> **[Dev-<N>-<seq>]** <your question or gap>`
- Do not re-raise any item that already has an [SA-Dev] response. Those are resolved.
- Look specifically for:
  - Missing technical decisions (data types, library choices, algorithms, APIs)
  - Ambiguous deliverables that could be implemented in more than one way
  - Test criteria that cannot be verified as written
  - Phase dependencies or sequencing assumptions that aren't made explicit
  - Anything the plan defers that must be decided before implementation begins
- If you find no new issues, write a single annotation at the end of the document:
  `> **[Dev-<N>-CLEAR]** No new concerns. Plan is ready for implementation.`
- Do not rewrite sections. Do not propose solutions. Raise the question and let the SA respond.

After annotating:
1. Git commit IMPLEMENTATION_PLAN.md with message "IMPL Dev-<N>: <count> annotations" (or "IMPL Dev-<N>: CLEAR").
2. Push.

IMPLEMENTATION_PLAN.md location: project root.
PRD.md location: project root.
Round number: <N>
```

---

### Step 2 - Read Dev Annotations

After the Dev subagent pushes, read IMPLEMENTATION_PLAN.md from disk.

Check for `[Dev-<N>-CLEAR]`:
- **Present:** Dev found no new concerns. Go to Step 4 (Loop End).
- **Absent:** Dev raised annotations. Set Dev Status to `SA-RESPONSE-<N>`. Commit + push with message `IMPL: SA responding to Dev round <N>`. Continue to Step 3.

---

### Step 3 - SA Response Turn

For each `[Dev-<N>-<seq>]` annotation in IMPLEMENTATION_PLAN.md that does not yet have an `[SA-Dev]` response, in order:

**A. SA can resolve it:**
- Update the plan text if the annotation reveals a genuine gap (add detail, specify a data type, tighten a deliverable, make a dependency explicit).
- Add response immediately after the Dev annotation:
  `> **[SA-Dev]** <explanation, or pointer to where in the plan or PRD this is addressed>`
- Do not remove the Dev annotation.

**B. SA must escalate to user:**
- Present the Dev annotation to the user clearly.
- State your read of the options, if any.
- Incorporate the user's decision into the plan.
- Add the [SA-Dev] response recording the decision.

After all annotations in this round have [SA] responses:
1. Update `**Last Updated:**` and `**Version:**` in the IMPLEMENTATION_PLAN.md header.
2. Git commit with message `IMPL v<version>: SA responses to Dev round <N>`.
3. Push.

Return to Step 1 for round N+1.

---

### Step 4 - Loop End

Dev found no new concerns (`[Dev-<N>-CLEAR]` present).

Set Dev Status to `DEV-COMPLETE` in the header. Commit + push with message `IMPL: Dev verification complete - DEV-COMPLETE`.

Notify the user: "The developer found no new concerns in round <N>. The implementation plan is verified and ready for development."

---

## Annotation Reference

| Tag | Meaning |
|---|---|
| `[Dev-<N>-<seq>]` | Dev question or gap raised in round N, item seq |
| `[Dev-<N>-CLEAR]` | Dev found no new concerns in round N |
| `[SA-Dev]` | SA response to the preceding Dev annotation (distinct from `[SA]` tags left by `/implementation-sa`) |

All annotations live inline in IMPLEMENTATION_PLAN.md. No separate files are created.
