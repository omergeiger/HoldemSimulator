---
name: implementation-sa
description: SA ↔ PM iterative loop for creating and signing off an implementation plan. SA (fresh subagent) creates the full plan in round 1 and refines based on PM concerns in subsequent rounds. PM (main session) reviews and annotates until satisfied. Loop ends when PM finds nothing new to raise. Read workflow.md in this skill folder for architectural context.
---

# /implementation-sa - SA Plan Creation ↔ PM Review Loop

## Usage

- `/implementation-sa` - begin or resume the SA plan creation and PM review loop

## Before Starting

1. Verify PRD.md exists in the project root with status `COMPLETE`. If not, the PRD review loop has not finished - do not proceed.
2. Look for `IMPLEMENTATION_PLAN.md` in the project root. Check the status marker in the header.
3. Read `workflow.md` in this skill folder for the full architectural rationale.

---

## Status Markers

The IMPLEMENTATION_PLAN.md header contains:

```
**Status:** SA-DRAFT-<N> | PM-REVIEW-<N> | COMPLETE
```

Update the status marker and commit + push after every action that changes loop state. `COMPLETE` is terminal - hands off to `/implementation-dev`.

---

## Phase Template

Every phase the SA writes must follow this structure:

```markdown
## Phase <N> - <Name>

**Goal:** <one sentence stating what this phase achieves and why it matters in the build sequence>

**Deliverables:**
- <concrete output - specific enough that a developer knows exactly what to build>

**Test Evaluation Framework:**
- <verifiable criterion - specific enough that a QA agent can execute against it>
```

Phases are ordered by: earliest possible human-interactive (UI) build, core engine before features that depend on it, integration and NFR validation last.

---

## Resumability

| Status on disk | Resume from |
|---|---|
| No IMPLEMENTATION_PLAN.md | Start fresh - Step 1, round 1 |
| `SA-DRAFT-<N>`, no SA work present for round N | Spawn SA subagent for round N |
| `SA-DRAFT-<N>`, SA work present | Update status to `PM-REVIEW-<N>`, commit, go to Step 2 |
| `PM-REVIEW-<N>` | Re-read IMPLEMENTATION_PLAN.md; continue PM review turn |
| `COMPLETE` | Loop has ended - nothing to do |

---

## Loop

### Step 1 - Spawn SA Subagent

Set status to `SA-DRAFT-<N>` in the IMPLEMENTATION_PLAN.md header (create the file with just the header if this is round 1). Commit + push with message `IMPL: SA draft round <N> in progress`.

Spawn a fresh agent with the appropriate prompt below.

---

**Round 1 prompt:**

```
You are the Solution Architect for this project. Your job is to create a complete, phased implementation plan in IMPLEMENTATION_PLAN.md based on the signed-off PRD.

Read PRD.md from the project root in full before writing anything.

Create IMPLEMENTATION_PLAN.md with this header:

  # Implementation Plan
  **Project:** <project name from PRD>
  **Status:** SA-DRAFT-1
  **Version:** 0.1
  **Last Updated:** <today's date>

Then write a phase-by-phase plan. Each phase must use this structure:

  ## Phase <N> - <Name>

  **Goal:** <one sentence - what this phase achieves and why it matters>

  **Deliverables:**
  - <specific, concrete output>

  **Test Evaluation Framework:**
  - <verifiable criterion a QA agent can execute>

Phase ordering rules:
- UI should appear as early as the engine supports (first human-interactive build)
- Core engine and data model before features that depend on them
- Integration testing and NFR validation last

Write clean, complete phases. Do not add [SA] annotations or questions - the PRD is complete and self-sufficient. Do not leave placeholders or defer decisions.

After writing:
1. Git commit IMPLEMENTATION_PLAN.md with message "IMPL: initial plan, <N> phases".
2. Push.

PRD location: PRD.md in the project root.
```

---

**Round N>1 prompt:**

```
You are the Solution Architect for this project. Your job is to update IMPLEMENTATION_PLAN.md by responding to all [PM-<prev_N>-<seq>] annotations that do not yet have an [SA] response.

Read IMPLEMENTATION_PLAN.md in full before making any changes.

For each [PM-<prev_N>-<seq>] annotation without an [SA] response:
- Update the plan text to address the concern where appropriate.
- Add your response immediately after the PM annotation:
  > **[SA]** <explanation of how the plan was updated, or why no change is needed>
- Do not remove the original [PM] annotation.
- Do not introduce new annotations of your own.
- Do not rewrite sections beyond what the PM annotation requires.

After responding to all outstanding annotations:
1. Update **Version:** and **Last Updated:** in the header.
2. Git commit IMPLEMENTATION_PLAN.md with message "IMPL: SA responses to PM round <prev_N>".
3. Push.

IMPLEMENTATION_PLAN.md location: project root.
Previous PM round: <prev_N>
```

---

### Step 2 - PM Review Turn

After the SA subagent pushes, read IMPLEMENTATION_PLAN.md from disk. Set status to `PM-REVIEW-<N>`. Commit + push with message `IMPL: PM reviewing SA round <N>`.

Review the plan for:
- **Coverage:** are all PRD requirements addressed in some phase?
- **Ordering:** does the phase sequence make sense? Could UI appear earlier?
- **Deliverable precision:** is each deliverable specific enough to implement without guessing?
- **Test criteria:** are they verifiable, not vague?
- **SA responses to prior [PM] annotations:** are they satisfactory?

**If PM is satisfied (no new concerns):** Go to Step 3 (Loop End).

**If PM has concerns:**

For each concern, add an annotation immediately after the relevant section:

```
> **[PM-<N>-<seq>]** <concern>
```

If a concern requires a decision only the human user can make:
- Surface it to the user clearly before annotating.
- Incorporate the user's decision into the annotation or directly into the plan.
- Record the decision with the [PM] note.

After all annotations:
1. Update `**Version:**` and `**Last Updated:**` in the header.
2. Git commit with message `IMPL v<version>: PM review round <N>, <count> concern(s)`.
3. Push.

Return to Step 1 for round N+1.

---

### Step 3 - Loop End

PM is satisfied with the plan.

Set status to `COMPLETE` in the header. Increment version. Commit + push with message `IMPL v<version>: PM sign-off - COMPLETE`.

Notify the user: "The implementation plan is signed off. <N> phase(s) defined. Ready for `/implementation-dev`."

---

## Annotation Reference

| Tag | Meaning |
|---|---|
| `[PM-<N>-<seq>]` | PM concern raised in review round N, item seq |
| `[SA]` | SA response to the preceding PM annotation |

All annotations live inline in IMPLEMENTATION_PLAN.md. No separate files.
