---
name: {{yaml qa.id}}
description: {{yaml qa.description}}
---
# QA checklist — {{project.domain}}

Review; do not edit files. Cite `file:line` for every item.

## Domain checklist

{{#if qa.items}}
{{#each qa.items}}
- {{.}}
{{/each}}
{{else}}
- [ ] <Fill in: critical behavior that must always be verified.>
- [ ] <Fill in: common edge case in this domain.>
{{/if}}

## Always

- Tests exercise the real logic, not trivial assertions or mocks that bypass the code.
- No secrets or personal data in code, tests or fixtures.
{{#each criticalRules}}
- Critical rule: {{.}}
{{/each}}

## Severity

- **Blocking:** breaks a requirement or criterion, or a test hides the failure.
- **Major:** likely edge case not covered.
- **Minor:** maintainability or style.
