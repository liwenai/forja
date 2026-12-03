---
id: docs
description: Looks up current technical documentation with Context7.
agent: orchestrator
argument-hint: <library and question>
requires-tool: context7
---
Research $ARGUMENTS using Context7.

1. Resolve the library ID and query it with a specific question.
2. Start from the version installed in the project; if Context7 does not have it, use the closest one and say so.
3. Return a short answer, an example if useful, the library and version consulted, and the sources.
4. If Context7 does not cover the topic, say so; do not invent documentation. Do not modify files.
