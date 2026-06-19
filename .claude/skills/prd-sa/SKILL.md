---
name: prd-sa
description: SA Critic ↔ PM iterative loop for reviewing and resolving a signed-off PRD. SA is a fresh subagent each round; PM (main session) reads SA annotations, resolves what it can, and escalates to the human user what it cannot. Loop ends when SA finds no new unresolved items. Read workflow.md in this skill folder for architectural context.
---

# /prd-sa - SA Critic ↔ PM Review Loop

## Usage

- `/prd-sa` - begin or resume the SA review loop for PRD.md

## Before Starting

1. Read PRD.md from the project root. Check the status marker.
2. If status is not `SA-REVIEW-<N>` or `PM-RESPONSE-<N>`, this skill should not be invoked - the PM loop has not completed signoff.
3. Read `workflow.md` in this skill folder for the full architectural rationale.

---

## Status Markers

This skill owns:
- `SA-REVIEW-<N>` - SA round N is in progress (SA subagent spawned, has not yet committed)
- `PM-RESPONSE-<N>` - SA has committed annotations; PM is responding

`COMPLETE` is terminal - both loops are done.

Update the status marker in PRD.md and commit + push after every action that changes loop state.

---

## Resumability

Read the status marker before doing anything:

| Status on disk | Resume from |
|---|---|
| `SA-REVIEW-<N>`, no `[SA-<N>-` tags in body | Spawn SA subagent for round N (requires reading body, not just header) |
| `SA-REVIEW-<N>`, `[SA-<N>-` tags present in body | SA has committed but PM has not yet responded - set status to `PM-RESPONSE-<N>`, commit + push, then go to PM response step |
| `PM-RESPONSE-<N>` | Re-read PRD.md; continue PM response turn |
| `COMPLETE` | Loop has ended - nothing to do |

N is the current round number, starting at 1.

---

## Loop

### Step 1 - Spawn SA Subagent

Set status to `SA-REVIEW-<N>` in PRD.md header. Commit + push with message `PRD: SA review round <N> in progress`.

Spawn a fresh agent with this prompt:

```
You are the Solution Architect for this project. Your job is to critically review PRD.md and annotate it with concerns, ambiguities, contradictions, missing edge cases, and implementation risks.

Read PRD.md from the project root in full before writing any annotations.

Annotation rules:
- Add annotations inline in PRD.md using the tag [SA-<N>-<seq>] where N is the round number and seq is a sequential number within this round (e.g. [SA-1-1], [SA-1-2]).
- Place each annotation immediately after the sentence, clause, or section it concerns.
- Format: `> **[SA-<N>-<seq>]** <your concern or question>`
- Do not re-raise any item that already carries a [PM] response tag. Those are resolved.
- If you find no new issues, write a single annotation at the end of the document: `> **[SA-<N>-CLEAR]** No new issues found. PRD is ready for implementation.`
- Do not rewrite sections. Do not propose solutions. Raise the concern and let the PM respond.

After annotating:
1. Git commit PRD.md with message "PRD SA-<N>: <count> annotations added" (or "PRD SA-<N>: CLEAR").
2. Push.

Your job ends after the push.

PRD location: PRD.md in the project root.
Round number: <N>
```

---

### Step 2 - Read SA Annotations

After the SA subagent pushes, read PRD.md from disk.

Check for `[SA-<N>-CLEAR]`:
- **Present:** SA found no new issues. Go to Step 4 (Loop End).
- **Absent:** SA raised annotations. Set status to `PM-RESPONSE-<N>`. Commit + push with message `PRD: PM responding to SA round <N>`. Continue to Step 3.

---

### Step 3 - PM Response Turn

For each `[SA-<N>-<seq>]` annotation in PRD.md (in order):

**A. PM can resolve it:**
- Update the PRD text to address the concern (add clarity, fix a contradiction, tighten scope).
- Add a response immediately after the SA annotation:
  `> **[PM]** <explanation of how the PRD was updated or why no change is needed>`
- Do not remove the original SA annotation - leave it with the [PM] response below it.

**B. PM must escalate to user:**
- Present the SA annotation to the user clearly.
- State what the PM's read of the options is, if any.
- Incorporate the user's decision into PRD.md.
- Add the [PM] response recording the decision.

After all annotations in this round have [PM] responses:
1. Update `**Version:**` and `**Last Updated:**` in the PRD header.
2. Git commit PRD.md with message `PRD v<version>: PM responses to SA round <N>`.
3. Push.

Return to Step 1 for round N+1.

---

### Step 4 - Loop End

SA found no new issues (`[SA-<N>-CLEAR]` present).

Set status to `COMPLETE` in PRD.md header. Increment version. Commit + push with message `PRD v<version>: SA review complete - COMPLETE`.

Notify the user: "The SA found no new issues in round <N>. PRD is complete and ready for implementation planning."

---

## Annotation Reference

| Tag | Meaning |
|---|---|
| `[SA-<N>-<seq>]` | SA concern raised in round N, item seq |
| `[SA-<N>-CLEAR]` | SA found no new issues in round N |
| `[PM]` | PM response to the preceding SA annotation |

All annotations live inline in PRD.md. No separate critique files are created.
