@AGENTS.md

## Project memory (keep this short; details live in docs/)

**Session start.** Read the *Current state* block at the top of `docs/HANDOVER.md`, the rows of `docs/SITE-MAP.md` for the area you will touch, and the active item in `docs/BACKLOG.md`. Check `git branch --show-current`, `git status`, and what changed since the map was verified (`git log -1 --format=%h\ %ad -- docs/SITE-MAP.md`, then `git diff --stat <that>..HEAD -- src`). If a row looks stale, verify it against the source before relying on it.

**Session end (same PR as the work).** Update the affected `docs/SITE-MAP.md` rows, the decisions list and the *Current state* block in `docs/HANDOVER.md`, and tick or add `docs/BACKLOG.md` items. Owner approvals go in `docs/content-todo.md`. Use `git diff --name-only <base>..HEAD` to reconcile changed routes, fields, dependencies, behaviour and tests with the docs. Never store secrets, signed URLs, personal enquiry data or full logs in docs.

- [ ] PR checklist: SITE-MAP rows, HANDOVER current state and BACKLOG updated for this change.
