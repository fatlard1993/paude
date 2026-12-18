# paude

Shared Claude Code sessions: a Bun server, a terminal client in `cli/`, a web client in `client/`, and what both use in `shared/`. ESM, tabs, formatted by prettier. Tests sit beside their code as `*.test.js`. `bun test` and `bun run lint` before you push; the pre-push hook runs both.

## Guards, strongest first: type, test, name, comment

Only the last one is unchecked, so the urge to explain is the signal to reach for one of the first three. Rename it, extract it, or pin it with a test. The commit owns the story of how the code got here.

A comment earns its place when it records a constraint from outside this repository that no guard can hold. `server/utils/gitEnvironment.js` is the example: a git hook leaves `GIT_DIR` and its kin set, so paude's git clears them and finds the repository from its folder. That is a present-tense fact about git. A narrated history of what the code used to do is not one.

## Output is an interface

When a script or a Claude needs to branch on what paude knows, give it something it can parse, not prose. `paude signals --json` exists for this.

## Failure

Say what failed and to whom. A step that could not do its job does not return quietly: an exit status nothing reads and a message nothing prints are the same defect. A session that won't start says why rather than waiting. A start another paude would refuse is refused with its reason before anyone is asked. If a wait is longer than a second or two, say so before it starts, as `paude start` says it is waiting for a yes.

## Logins

A session's Claude never holds a login. It gets `$PAUDE_START`, which names that one session with a token of its own, and paude acts on its own logins on the session's behalf. No token goes into anything paude prints, logs or hands to a session. Files that hold one are owner-only.

## Docs

The README is a front page: what paude is, why, what it does, how to get it, and where to read more. The reference lives in `docs/`, one file to an area. A change to what paude does changes its doc in the same commit. The same files are the site at https://fatlard1993.github.io/paude/, built from `site/` by `bun run build:site` and deployed by `.github/workflows/site.yml` on each push that touches them; link between docs by their relative `.md` paths, which work on GitHub and which the site's build rewrites to its pages.
