# Skill Pipeline: Flow and Interaction

## Overview

Five skills form a sequential pipeline from idea to running code. Each skill is user-triggered: no skill calls the next one. The handoff signal is a status marker written to disk by the outgoing skill; the incoming skill checks that marker before proceeding.

```
prd-pm  →  prd-sa  →  implementation-sa  →  implementation-dev  →  dev-qa
  PRD        PRD            IMPL PLAN            IMPL PLAN           Code
 drafting   review          creation             dev review        execution
```

The pipeline has one artifact per stage:
- `PRD.md` - created by `prd-pm`, refined by `prd-sa`
- `IMPLEMENTATION_PLAN.md` - created by `implementation-sa`, refined by `implementation-dev`
- Source code + phase reports - produced by `dev-qa`

---

## Skill-by-Skill Description

### 1. prd-pm - PM + Human Owner

**Actors:** PM (main session) | Human User  
**Artifact:** `PRD.md`

The PM proposes PRD sections one at a time and asks one focused clarifying question per turn. The human makes scope and policy decisions. All state is stored in the PRD header status marker.

Status lifecycle owned by this skill: `DRAFTING` → `AWAITING-SIGNOFF` → `SA-REVIEW-1`

The `SA-REVIEW-1` status is the handoff signal. The PM sets it on user approval and stops. The user then triggers `/prd-sa`.

This is the only skill where both active parties are human-interactive. There is no subagent. The PM is Claude in the main session; the human is the only decision-maker.

---

### 2. prd-sa - SA Critic + PM (main session)

**Actors:** SA (fresh subagent each round) | PM (main session)  
**Human escalation:** PM escalates to human when a SA annotation requires a scope or policy decision  
**Artifact:** `PRD.md` (annotated inline)

Precondition: `PRD.md` status = `SA-REVIEW-<N>` (set by `prd-pm` or by the previous PM response).

Each round:
1. PM spawns a fresh SA subagent, which reads the PRD and adds `[SA-<N>-<seq>]` annotations inline.
2. SA commits and pushes.
3. PM reads annotations. For each: either resolves it (adds `[PM]` response) or escalates to the human, then records the decision with a `[PM]` tag.
4. If all annotations are resolved, PM spawns the next SA round.

The loop ends when the SA adds `[SA-<N>-CLEAR]` - no new issues found. Status advances to `COMPLETE`.

Status markers owned: `SA-REVIEW-<N>` (PM sets before spawning), `PM-RESPONSE-<N>` (PM sets before responding), `COMPLETE` (PM sets at loop end).

Annotation convention:
- Critic tags: `[SA-<N>-<seq>]` (round-qualified, sequential within round)
- Clear signal: `[SA-<N>-CLEAR]`
- Responder tags: `[PM]` (flat, placed after each SA annotation)

---

### 3. implementation-sa - SA Creator + PM Reviewer (main session)

**Actors:** SA (fresh subagent each round) | PM (main session)  
**Human escalation:** PM escalates to human when a concern requires a decision the PM cannot make alone  
**Artifact:** `IMPLEMENTATION_PLAN.md`

Precondition: `PRD.md` status = `COMPLETE`.

Round 1 is unique: the SA subagent creates the full IMPLEMENTATION_PLAN.md from scratch using the PRD. It does not ask questions - the PRD is considered complete and self-sufficient after the `prd-sa` loop.

Subsequent rounds: the SA reads the plan and responds to all `[PM-<prev_N>-<seq>]` annotations that do not yet have an `[SA]` response.

The PM reviews each SA round and either approves (loop ends) or adds `[PM-<N>-<seq>]` concerns.

Status markers owned (in IMPLEMENTATION_PLAN.md header):  
`SA-DRAFT-<N>` → `PM-REVIEW-<N>` → `COMPLETE`

Annotation convention:
- Critic tags: `[PM-<N>-<seq>]` (PM is the critic here, round-qualified)
- Responder tags: `[SA]` (flat, placed after each PM annotation)

Note the inversion from `prd-sa`: here PM is the critic and SA is the responder, so the round-qualified tag belongs to the PM.

Phase template enforced: every phase must have **Goal**, **Deliverables**, and **Test Evaluation Framework**. Phase ordering principle: UI as early as the engine allows, core engine before dependent features, integration/NFR last.

---

### 4. implementation-dev - Dev Verifier + SA Responder (main session)

**Actors:** Dev (fresh subagent each round) | SA (main session)  
**Human escalation:** SA escalates to human when a Dev annotation requires a scope, product, or constraint decision  
**Artifact:** `IMPLEMENTATION_PLAN.md` (annotated inline, secondary status field added)

Precondition: `IMPLEMENTATION_PLAN.md` status = `COMPLETE` (from `implementation-sa`).

This skill adds a second status field to the header: `**Dev Status:**`, leaving the existing `**Status:** COMPLETE` line untouched.

Each round: a fresh Dev subagent reads the full plan AND PRD.md (for intent context), then annotates anything that would block implementation. It does not critique design - only asks "can I build from this?"

The SA (main session) responds inline to each Dev annotation. SA holds accumulated context from prior loops and can answer most technical questions directly.

Status markers owned (Dev Status field):  
`DEV-REVIEW-<N>` → `SA-RESPONSE-<N>` → `DEV-COMPLETE`

Annotation convention:
- Critic tags: `[Dev-<N>-<seq>]` (Dev is the critic, round-qualified)
- Clear signal: `[Dev-<N>-CLEAR]`
- Responder tags: `[SA]` (flat, placed after each Dev annotation)

Loop ends when Dev finds `[Dev-<N>-CLEAR]` - the termination condition is "a cold developer could start without asking anything."

---

### 5. dev-qa - Dev/QA Iterative Execution

**Actors:** Dev (fresh subagent) | QA (fresh subagent)  
**Coordinator:** Main session (pure orchestrator - spawns agents, reads reports, updates markers)  
**Artifacts:** Source code, `phase-<N>-dev-report.md`, `phase-<N>-qa-report.md`, `phase-<N>-dev-fix-<C>-report.md`

Precondition: IMPLEMENTATION_PLAN.md with `DEV-COMPLETE` dev status (plan verified).

Phase cycle for each phase:
1. Coordinator spawns a fresh Dev subagent. Dev implements all deliverables, writes `phase-<N>-dev-report.md`, commits and pushes.
2. Coordinator spawns a fresh QA subagent. QA runs the full test evaluation framework, writes `phase-<N>-qa-report.md`, commits and pushes.
3. PASS: coordinator marks phase `[COMPLETE]`, advances. FAIL: enter fix loop.

Fix loop: spawn fresh fix Dev agent (reads QA failure report + code from disk), spawn fresh QA agent, re-run full suite. Repeat until PASS.

Phase markers updated by coordinator in IMPLEMENTATION_PLAN.md: `[IN PROGRESS]`, `[QA]`, `[COMPLETE]`.

All inter-agent communication is through disk files only. The coordinator's context window holds only the current phase state and file paths.

Supports two modes: full loop (all phases) and single-phase (`/dev-qa single`).

---

## Handoff Model

Each handoff is explicit and user-triggered. No skill invokes the next.

| Outgoing skill | Signal written to disk | Incoming skill |
|---|---|---|
| `prd-pm` | `PRD.md` status → `SA-REVIEW-1` | `prd-sa` |
| `prd-sa` | `PRD.md` status → `COMPLETE` | `implementation-sa` |
| `implementation-sa` | `IMPLEMENTATION_PLAN.md` status → `COMPLETE` | `implementation-dev` |
| `implementation-dev` | `IMPLEMENTATION_PLAN.md` Dev Status → `DEV-COMPLETE` | `dev-qa` |

Each incoming skill checks its precondition before starting and refuses to proceed if not met.

---

## Actor Model Summary

| Skill | Actor 1 (main session) | Actor 2 (fresh subagent) | Human escalation |
|---|---|---|---|
| `prd-pm` | PM | - (human is the other party) | PM escalates to human directly |
| `prd-sa` | PM (coordinator + responder) | SA (critic) | Yes - PM escalates |
| `implementation-sa` | PM (coordinator + critic) | SA (creator/responder) | Yes - PM escalates |
| `implementation-dev` | SA (coordinator + responder) | Dev (critic) | Yes - SA escalates |
| `dev-qa` | Coordinator only (passive) | Dev + QA (both subagents) | Not defined |

The first four skills follow a consistent model: main session is one active actor, fresh subagent is the other, human escalation path exists. `dev-qa` breaks this pattern in two ways: the main session is passive (coordinator only, not an actor in the dialogue), and there are two subagent actors, not one.

---

## Annotation Convention Summary

All annotations live inline in the artifact. No separate critique files are created.

| Skill | Critic tag (round-qualified) | Clear signal | Responder tag (flat) |
|---|---|---|---|
| `prd-sa` | `[SA-<N>-<seq>]` | `[SA-<N>-CLEAR]` | `[PM]` |
| `implementation-sa` | `[PM-<N>-<seq>]` | _(loop ends when PM approves)_ | `[SA]` |
| `implementation-dev` | `[Dev-<N>-<seq>]` | `[Dev-<N>-CLEAR]` | `[SA]` |

The structural rule is consistent: the critic's tag is round-qualified; the responder's tag is flat. The critic's clear signal is also round-qualified.

---

## Flags

### F1 - [SA] tag collision between implementation-sa and implementation-dev

Both `implementation-sa` and `implementation-dev` use `[SA]` as the responder tag on the same file (`IMPLEMENTATION_PLAN.md`). After both loops have run, the file contains two populations of `[SA]` tags:
- SA responses to PM critiques (from `implementation-sa`)
- SA responses to Dev questions (from `implementation-dev`)

These are indistinguishable in the document. More critically, the Dev subagent in `implementation-dev` is instructed: "Do not re-raise any item that already has an [SA] response." This rule is intended to prevent re-raising resolved Dev questions, but it also silences Dev questions about plan sections where the SA happened to already respond to a PM concern. A Dev might have a legitimate, distinct implementation question about a section that already carries a `[PM-N-seq]` + `[SA]` pair from the prior loop.

**Recommendation:** Change the responder tag in `implementation-dev` to `[SA-Dev]` (or `[SA-R<N>]`) to distinguish it from `[SA]` responses in `implementation-sa`. Update the Dev subagent instruction to match: "Do not re-raise any item that already has an `[SA-Dev]` response."

---

### F2 - dev-qa has no human escalation path

All skills after `prd-pm` define a clear path by which the main-session actor can escalate a decision to the human user. `dev-qa` defines no such path.

If the fix loop is stuck (a QA failure that the Dev agent cannot resolve, perhaps because it reveals a design gap in the plan), there is no mechanism to surface this to the user. The loop would cycle indefinitely or terminate abnormally.

**Recommendation:** Add an escalation condition to the fix loop. After a configurable number of fix cycles (e.g., 3), the coordinator should surface the unresolved QA failures to the human user with a summary and ask how to proceed (modify the plan, skip the criterion, abort the phase, etc.).

---

### F3 - dev-qa fix loop has no termination condition

Related to F2 but distinct: the fix loop specification says "Repeat until QA passes" with no exit condition other than a PASS outcome. There is no maximum number of cycles, no time limit, and no human check-in point.

**Recommendation:** Add either (a) a maximum cycle count after which the loop halts and escalates, or (b) explicitly state that the loop is unbounded and the coordinator must use judgment. Either is defensible but the current silence is an undefined gap.

---

### F4 - dev-qa breaks the two-actor + human escalation convention

Every skill except `prd-pm` is defined as: one main-session actor + one fresh-subagent actor + human escalation path. `dev-qa` has:
- A passive coordinator in the main session (not an active actor in the dialogue)
- Two fresh subagent actors (Dev and QA)
- No human escalation path

This is structurally different from all other skills and the convention stated in the skill descriptions ("SA (main session)" in implementation-dev, "PM (main session)" in prd-sa, etc.) does not hold here - the coordinator in dev-qa makes no decisions and issues no responses.

This may be intentional (the implementation phase genuinely needs two separate agent roles without a human-proxy in the loop), but it should be documented explicitly rather than implied. The skill description should note that this skill breaks the two-actor model by design and explain why.

---

### F5 - Resumability check in prd-sa requires content inspection, not just a header read

The prd-sa resumability table includes the case:
> `SA-REVIEW-<N>`, no SA annotations present for round N → Spawn SA subagent for round N

This requires reading the document body to determine whether the SA has added annotations, not just reading the header status marker. The other resumability states in all skills can be determined purely from the status marker. This one cannot.

**Minor issue:** The table entry should clarify that "no SA annotations present" means scanning the document for `[SA-<N>-` tags, not relying on the header alone. Consider updating the status to `PM-RESPONSE-<N>` immediately after the SA commits (before the coordinator reads annotations) to make the header the single source of truth for all states.

---

### F6 - Phase marker commits in dev-qa are implicit

The coordinator in `dev-qa` updates phase markers in IMPLEMENTATION_PLAN.md (`[IN PROGRESS]`, `[QA]`, `[COMPLETE]`) before spawning each subagent, but no explicit commit is specified for these marker-only changes.

The Dev agent commits "all new and modified files" - which would pick up the `[IN PROGRESS]` marker set by the coordinator. But this is implicit: the Dev agent prompt does not mention the implementation plan or the marker. If the Dev agent only stages files it created or edited, the coordinator's marker update would not be committed.

**Recommendation:** Either (a) have the coordinator commit the marker update before spawning the subagent (consistent with commit discipline in all other skills), or (b) explicitly instruct the Dev agent to include the implementation plan in its commit. The current wording is ambiguous.

---

### F7 - implementation-dev SA response prompt omits the [SA] response tag format

In `implementation-dev` Step 3, the SA response instructions say:
> Add response immediately after the Dev annotation: `> **[SA]** <explanation...>`

But unlike the Dev subagent prompt (which specifies the annotation format in full detail, including "Format: `> **[Dev-<N>-<seq>]** <your concern or question>`"), the SA response format is defined only in the SKILL.md for the main-session coordinator. The SA operating as the main-session actor knows this format, so it is not a broken instruction - but the asymmetry is notable for readability.

No change required; noting for completeness.

---

### F8 - No project-specific information found

All five skills are fully project-agnostic. They reference generic file names (`PRD.md`, `IMPLEMENTATION_PLAN.md`, `phase-<N>-*.md`), use placeholder text for project names (`<project name from PRD>`), and make no reference to any specific technology, domain, or codebase. This is correct.
