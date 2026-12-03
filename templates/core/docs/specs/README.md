# Feature specs

<!-- forja:core id=specs version={{framework.version}} -->
One folder per Feature or Critical change: `FEAT-NNNN-slug/`, numbered sequentially.

```text
FEAT-NNNN-slug/
├── SPEC.md          # what is needed (requirement-analyst)
├── PLAN.md          # how it is built (architect)
├── TASKS.md         # FT-NN tasks and status (orchestrator)
└── VERIFICATION.md  # real evidence and verdict (orchestrator)
```

Fast Track changes do not create a folder: they are recorded in the root `TASKS.md`. Templates are in the `feature-development` skill.
<!-- /forja:core -->
