---
name: prd-pm
description: PM ↔ User iterative loop for drafting a PRD. PM (main session) proposes sections, asks clarifying questions, and incorporates user feedback until both parties sign off on a complete draft. All state tracked via status marker in PRD.md header. Read workflow.md in this skill folder for architectural context.
---

# /prd-pm - PM ↔ User PRD Drafting Loop

## Usage

- `/prd-pm` - begin or resume the PM ↔ User drafting loop for PRD.md

## Before Starting

1. Look for `PRD.md` in the project root. If it exists, read the status marker in the header to determine where to resume. If it does not exist, begin from scratch.
2. Read `workflow.md` in this skill folder for the full rationale behind the PM-in-main-session design and status marker resumability.

---

## Status Markers

The PRD header contains a status line that is the single source of truth for loop state:

```
**Status:** DRAFTING | AWAITING-SIGNOFF | SA-REVIEW-<N> | PM-RESPONSE-<N> | COMPLETE
```

This skill owns `DRAFTING` and `AWAITING-SIGNOFF`. The `/prd-sa` skill owns `SA-REVIEW-<N>` and `PM-RESPONSE-<N>`. `COMPLETE` is terminal.

Update the status marker in PRD.md and commit + push after every action that changes loop state.

---

## Resumability

Read the status marker before doing anything:

| Status on disk | Resume from |
|---|---|
| No PRD.md | Start fresh - Step 1 |
| `DRAFTING` | Re-read PRD.md in full, continue the drafting conversation |
| `AWAITING-SIGNOFF` | Re-present the closing question to the user |
| `SA-REVIEW-<N>` or `PM-RESPONSE-<N>` or `COMPLETE` | This skill's loop has ended - do not re-enter |

---

## Loop

### Step 1 - Open the PRD

If PRD.md does not exist, create it with this header and set status to `DRAFTING`:

```markdown
# Product Requirements Document
**Project:** <project name>
**Status:** DRAFTING
**Version:** 0.1
**Last Updated:** <date>
```

If PRD.md exists with status `DRAFTING`, read it in full before continuing.

Commit + push with message `PRD: begin draft`.

---

### Step 2 - PM Drafting Turn

On each turn, the PM (you, in main session) does one of the following:

**A. Propose a new section or subsection:**
- Write it directly into PRD.md.
- After writing, ask the user one focused clarifying question or present the section for review.
- Do not ask multiple questions at once. One question per turn.

**B. Incorporate user feedback:**
- Update PRD.md to reflect what the user said.
- Confirm the change briefly, then either ask the next question or propose the next section.

**C. Raise an open question:**
- If a decision is genuinely the user's to make (scope, priority, policy), surface it explicitly.
- Frame it as: "I need your call on X: option A is [description], option B is [description]."
- Record the decision in PRD.md once the user answers.

After every turn that modifies PRD.md:
1. Update `**Last Updated:**` and increment `**Version:**` in the header.
2. Git commit PRD.md with message `PRD v<version>: <one-line summary of change>`.
3. Push.

---

### Step 3 - Closing Question

When you judge the PRD to be complete (all major sections drafted, all open questions resolved), ask the user:

> "I believe the PRD covers everything we've discussed. Are you satisfied with the current draft, or is there anything you'd like to add, change, or clarify before we pass it to the Solution Architect?"

Set status to `AWAITING-SIGNOFF` in the PRD header. Commit + push with message `PRD: awaiting user signoff`.

---

### Step 4 - Signoff

- **User approves:** Set status to `SA-REVIEW-1` in the PRD header. Increment version. Commit + push with message `PRD v<version>: signed off - ready for SA review`. Loop ends.
- **User requests changes:** Return to Step 2 with status back to `DRAFTING`. Commit + push.

---

## Writing Guidelines

- Each section should be precise enough that a Solution Architect can identify ambiguities and a developer can implement without guessing.
- Prefer concrete, testable language over vague goals. "The system shall compute equity..." not "the system should handle equity..."
- Mark items explicitly deferred as `[EXTENSION]` so scope is unambiguous.
- Do not pad. A short, complete PRD is better than a long, vague one.
