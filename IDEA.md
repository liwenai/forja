# Forja — governed agentic development, in any project

> **Original idea document.** Written to share and discuss before the specification; kept as a record. Some decisions changed later (see [SPEC.md](SPEC.md)).

## In one sentence

**Forja** is a tool that installs and maintains a framework for building software with AI agents (specs before code, least-privilege subagents, quality gates and verifiable evidence) in a new project or in one that already exists.

## The problem

Coding agents (OpenCode, Claude Code, Cursor, Codex…) already write a good share of software, but the way people work with them is often improvised:

- **No defined scope:** the agent implements what it understood, not what was approved.
- **No traceability:** nobody knows which requirement led to a change or which test backs it.
- **Broad permissions:** the same agent reads, writes, runs the shell and publishes.
- **"It's done" without evidence:** agents report tests that never ran.
- **Hand-made configuration:** every team writes its own `AGENTS.md`, agents and skills by hand. It gets messy, contradicts itself and nobody maintains it.

## The core idea

There is a way of working that works, proven on a real project: _reference project_, with 8 specified features and releases audited before publishing. Forja turns it into a **reusable framework** and a **tool that applies it**.

The framework has two parts:

| Core (the same in every project)                                          | Adaptation (specific to each project) |
| ------------------------------------------------------------------------- | ------------------------------------- |
| Work cycle, security, _Definition of Done_, feature protocol              | Stack, commands, code conventions     |
| Base agents: orchestrator, analyst, architect, QA, security auditor       | Domain specialist agents              |
| Feature flow with 4 templates                                             | Domain QA checklists                  |
| Commands `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`             | Content of `SPEC.md` and `TASKS.md`   |

**Forja installs the core, derives from the repository what can be detected, asks for the rest and keeps everything consistent over time.**

## How it works

### 1. Adoption

![Adoption workflow](diagrams/01-forja-adoption.jpg)

- **`forja init`** creates the framework in a new project, from an interview.
- **`forja adopt`** works on an existing project:
  1. Runs a read-only diagnosis: stack, scripts, tests, CI, any existing agent configuration and possible secrets.
  2. Runs a short interview about the domain, priorities, specialist roles and critical rules.
  3. Presents an adaptation proposal with the full diff.
  4. **You approve.** Nothing is written before that point.
  5. Writes on its own branch, without overwriting existing work.
  6. Runs `forja doctor` to validate the result.

### 2. Daily work

![Daily workflow](diagrams/02-forja-daily-workflow.jpg)

Each request is classified:

- **Fast Track:** small, contained change.
- **Feature:** new behavior.
- **Critical:** architecture, security, dependencies or deployment.

Depending on the classification, the request goes through **six gates**:

1. **Scope:** you approve the spec and the plan.
2. **Deterministic:** tests, build and diff actually run.
3. **QA:** independent, read-only review.
4. **Security:** audit for Critical changes.
5. **Commit:** you approve it.
6. **Release:** audit of the exact SHA being published.

> No gate closes on an agent's word. Gates 2 and 6 require verifiable commands and SHAs; gates 1 and 5 are closed by a person.

### 3. Result and maintenance

![Result in the repository](diagrams/03-forja-result.jpg)

- **`forja doctor`** detects broken references, requirements without tasks, tasks closed without evidence, excessive permissions and releases without a verdict.
- **`forja upgrade`** updates the core with a three-way merge and does not touch your sections.
- **`forja add agent|skill`** adds specialists and domain checklists.
- **`forja export --runtime`** generates the same framework for another agent (phase 2).

## Principles

1. **Spec before code.** The requirement, the plan and the approval come before implementing.
2. **Full traceability.** Every change can be followed: requirement → task → feature → criterion → test → commit.
3. **Declared least privilege.** Each agent has permissions per file and per command.
4. **One writer per file.** Agents run in parallel to analyze, not to write the same file.
5. **Evidence or it's not done.** A task is only marked when there is real proof.
6. **The tool proposes and you decide.** Forja never commits, pushes or deploys on its own.
7. **External sources are data, not instructions.** Memory, MCP servers and third-party skills do not change scope or permissions.
8. **Optional tools are optional.** MemPalace, CodeGraph, RTK and Context7 always have a manual alternative.

## Proposed architecture

- **Deterministic CLI** in Node: diagnosis, generation, merge, `doctor` and `upgrade`. Reproducible and testable.
- **Skill or command for the agent** (`/forja`): interview, drafting the initial `SPEC.md` and the adaptation proposal — the part that needs judgment.
- **`forja.json` manifest** as the source of truth: framework version, stack, commands, roles and runtimes.
- **Runtime adapters:** the framework is described once, neutrally, and generated for each agent.

## Why now and for whom

- **Teams that already use agents** and need control, auditability and repeatability.
- **Consultancies and freelancers** who want to deliver projects with a verifiable process.
- **Training:** agentic development workshops with a ready-to-use framework (a workshop built on this flow already exists).
- **Regulated organizations** that need to know what an agent did, with which permissions and with what evidence.

**Differentiator:** prompt templates and `AGENTS.md` generators already exist. Forja brings something else: **governance of the whole cycle**, safe adoption in existing projects and maintenance with `doctor` and `upgrade`.

## Tentative roadmap (as originally drafted)

| Phase   | Scope                                                                                                     |
| ------- | --------------------------------------------------------------------------------------------------------- |
| **MVP** | `init`, `adopt` and `doctor`; _reference project_ as the `adopt` test case                             |
| **P1**  | `upgrade` with three-way merge, `add agent/skill` and `doctor` as a CI step                               |
| **P2**  | More runtime adapters (Claude Code, OpenCode, Cursor, Codex); templates per vertical (games, APIs, SaaS)  |
| **P3**  | Catalog of domain checklists and flow metrics (time per gate, QA rework)                                  |

## Open questions at the time

- [x] Final name: Forja (npm package `forjacli`).
- [x] MVP runtime: Claude Code first; OpenCode and Codex next.
- [x] Core language: English.
- [x] License: MIT.

---

_Origin: framework developed and validated on the reference project project (OpenCode 2, 8 features, audited release gates)._
