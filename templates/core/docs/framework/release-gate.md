# Gate 6 · Release authorization

<!-- forja:core id=release version={{framework.version}} -->
No push to the production branch and no deployment{{#if release.target}} ({{release.target}}){{/if}} happens without completing this gate:

1. Run `security-auditor` on the **exact commit** to be released (full SHA).
2. Get `VERDICT: AUTHORIZED` for that commit. `REJECTED` or `BLOCKED` prevent the release.
3. Record the verdict and the auditor session in `TASKS.md`.

Any later change to code, dependencies, configuration or artifacts invalidates the authorization and requires a new audit. Recording the verdict is administrative and does not invalidate it.

The agent's authorization does not replace human approval: the person does the push and the deployment.

## Verdict format

```text
VERDICT: AUTHORIZED | REJECTED | BLOCKED
SCOPE: <full SHA>, <branch>, <target>
FINDINGS:
- [severity] file:line — evidence, impact and remediation
RESIDUAL RISKS:
TESTS RUN:
SESSION: <auditor session id>
```
<!-- /forja:core -->
