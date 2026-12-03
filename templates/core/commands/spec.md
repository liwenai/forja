---
id: spec
description: Classifies a request and, if it is Feature or Critical, produces the spec and plan before implementing.
agent: orchestrator
argument-hint: <request in natural language>
---
New request: $ARGUMENTS

Run the feature protocol from `AGENTS.md` §8:

1. Classify it (Fast Track / Feature / Critical), justify the level and announce it.
2. Fast Track: implement the minimal change with its test, run Gate 2 and record the evidence in `TASKS.md`.
3. Feature or Critical: delegate the spec to `requirement-analyst` and the plan to `architect`. Present the spec, plan and questions, and **stop at Gate 1** until the person approves.
