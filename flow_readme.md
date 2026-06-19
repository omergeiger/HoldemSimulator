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
- Responder tags: `[SA-Dev]` (flat, placed after each Dev annotation - distinct from `[SA]` tags left by `implementation-sa` on the same file)

Loop ends when Dev finds `[Dev-<N>-CLEAR]` - the termination condition is "a cold developer could start without asking anything."

---

### 5. dev-qa - Dev/QA Iterative Execution

**Actors:** Dev (fresh subagent) | QA (fresh subagent)  
**Coordinator:** Main session (pure orchestrator - spawns agents, reads reports, updates markers)  
**Human escalation:** Yes - coordinator surfaces to human after 3 failed fix cycles  
**Artifacts:** Source code, `phase-<N>-dev-report.md`, `phase-<N>-qa-report.md`, `phase-<N>-dev-fix-<C>-report.md`

Precondition: IMPLEMENTATION_PLAN.md with `DEV-COMPLETE` dev status (plan verified).

Phase cycle for each phase:
1. Coordinator updates phase marker to `[IN PROGRESS]`, commits + pushes, then spawns a fresh Dev subagent. Dev implements all deliverables, writes `phase-<N>-dev-report.md`, commits and pushes.
2. Coordinator updates phase marker to `[QA]`, commits + pushes, then spawns a fresh QA subagent. QA runs the full test evaluation framework, writes `phase-<N>-qa-report.md`, commits and pushes.
3. PASS: coordinator marks phase `[COMPLETE]`, commits + pushes, advances. FAIL: enter fix loop.

Fix loop: spawn fresh fix Dev agent (reads QA failure report + code from disk), spawn fresh QA agent, re-run full suite. After 3 failed cycles, coordinator stops and escalates to the human: presents which criteria are still failing, how many cycles were attempted, and asks how to proceed (continue fixing, modify the plan, skip the criterion, or abort the phase). The human's decision is recorded in `phase-<N>-escalation-<C>.md` and committed.

All inter-agent communication is through disk files only. The coordinator's context window holds only the current phase state and file paths.

Supports two modes: full loop (all phases) and single-phase (`/dev-qa single`).

**Why both actors are subagents:** In the other pipeline skills, one actor is stable across all rounds and lives in the main session; only the cycling critic is fresh. In dev-qa, the fix loop requires both Dev and QA to be fresh at every invocation. The fix Dev must not carry the original implementation reasoning; the re-QA must not carry prior findings. Putting either in the main session would break that isolation. The passive coordinator is the only model that preserves full context separation for both actors across all cycles, including fix iterations.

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
| `prd-sa` | PM (coordinator + responder) | SA (critic) | Yes - PM escalates per annotation |
| `implementation-sa` | PM (coordinator + critic) | SA (creator/responder) | Yes - PM escalates per annotation |
| `implementation-dev` | SA (coordinator + responder) | Dev (critic) | Yes - SA escalates per annotation |
| `dev-qa` | Coordinator only (passive) | Dev + QA (both subagents) | Yes - after 3 failed fix cycles |

Skills 1-4 share a consistent model: one stable main-session actor, one fresh subagent, human escalation available at each annotation. `dev-qa` differs by design: both actors are subagents because the fix loop requires both Dev and QA to spawn fresh at every cycle. The escalation point is the fix loop boundary rather than individual annotations, which a passive coordinator can handle without being an active dialogue participant.

---

## Annotation Convention Summary

All annotations live inline in the artifact. No separate critique files are created.

| Skill | Critic tag (round-qualified) | Clear signal | Responder tag (flat) |
|---|---|---|---|
| `prd-sa` | `[SA-<N>-<seq>]` | `[SA-<N>-CLEAR]` | `[PM]` |
| `implementation-sa` | `[PM-<N>-<seq>]` | _(loop ends when PM approves)_ | `[SA]` |
| `implementation-dev` | `[Dev-<N>-<seq>]` | `[Dev-<N>-CLEAR]` | `[SA-Dev]` |

The structural rule is consistent: the critic's tag is round-qualified; the responder's tag is flat. The `[SA-Dev]` tag in `implementation-dev` is intentionally distinct from the `[SA]` tag in `implementation-sa` - both skills annotate the same file (`IMPLEMENTATION_PLAN.md`), so the tags must be distinguishable.
