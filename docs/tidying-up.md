# Tidying up

A tidy-up goes over a project's sessions, worktrees and branches with you, and deletes only what you agree to. This page covers the tidy-up, what it brings back and deletes, the daily sweep paude runs itself, the `cleanupPeriodDays` setting it needs, and the signals deleted sessions leave, read on the **Signals** page.

## The tidy-up

**Tidy up** on a project's machine in the universe (or on the bridge, for every project at once) starts a short-lived session that goes over the project's sessions, worktrees and branches with you.

paude hands it each session's state and, under it, what the session left open:

- questions it put to you
- work it put off
- what it settled that is written down nowhere
- turns not yet read for those
- its own unpushed commits

Claude checks each against git and the code.

## What it brings back

It brings back one list:

| Heading    | What goes there                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| **done**   | what's done                                                                                             |
| **close**  | finished there, handed back to its own session with `paude ask`, or a question quoted for you to answer |
| **bigger** | started: its own session carries on, or a new one takes it with `paude start`; never filed as an issue  |
| **stays**  | what stays                                                                                              |

See [A session starting another](starting-sessions.md) for `paude ask` and `paude start`.

## What it deletes

It deletes only what you agree to, and a session with open items only once each one is done, taken on by another session, or you said to drop it.

paude won't delete a session that is working, asking, or has someone attached unless the delete is forced. The page's and picker's deletes, which you confirm, force it.

## The daily sweep

paude also sweeps old sessions itself. Once a day it deletes each session that has been idle 30 days and has nothing left open. It reads any of its turns not yet read for what they settled first (up to two minutes a session).

One that's archived, or still has anything open, is held for a tidy-up to settle, with the reasons.

## The cleanupPeriodDays setting

For the sweep to work, Claude Code must not delete old transcripts first, so set `"cleanupPeriodDays": 3650` in `~/.claude/settings.json`. `paude doctor` checks it.

## Signals

Each deleted session leaves a line in `~/.paude/session-signals.jsonl`: counts and sizes only, never what was said.

It records:

- what the session reached for: tools, programs, skills, agents, commands, hooks that pushed back
- what it cost, and how long it was active
- how often you stopped it or turned a step down
- what it left open when it went
- who deleted it: you, a tidy-up's Claude, the sweep, or its own short life

Each tidy-up's start is kept beside them in `tidy-runs.jsonl`.

A session a tidy-up deletes with something still open counts as let go, not lost: going over it there was your call to drop the rest.

## The Signals page

`paude signals` reads them together (`--json` for a script or a Claude), as does the **Signals** page (from Home's bar, or the bridge's **Signals**). They show:

- how many sessions went while something was still open, and what kinds
- what each tidy-up was handed and what it deleted
- what the last sweep held and why
- what gets used

A tidy brief opens with what went open outside a tidy-up and what the sweep holds, so each tidy-up looks hardest where things slipped.
