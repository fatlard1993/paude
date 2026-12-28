# A session starting another

Claude in one session can start another, for work that should go on beside it rather than inside it (a separate concern, another project, a long job of its own), with `paude start`. This page covers `paude start` and its flags, starting a session on another paude, how sessions find each other with `paude lineage`, seeing what one shows with `paude screen`, and sending one a prompt with `paude ask`.

## paude start

```sh
paude start --project shop --worktree release-notes -- "Write the release notes for 2.4 from the merged pull requests"
```

It works from inside a paude session only. Every Claude session paude starts has `$PAUDE_START` in its environment, an address naming that session with a token of its own, so no login, least of all the owner's token, is handed to a session. `paude start` asks there.

### Asking first

paude doesn't start anything yet: it asks the people in the session first. The question shows:

- on the session's page (over the terminal, on any screen)
- in the universe's reply card

The session is shown as waiting on you meanwhile.

The command waits for the answer (give it a long timeout), then prints the new session's id, page and transcript, or who said no.

A yes takes what typing into the session takes, the owner or a Pair guest. The new session runs on the machine as the owner's, as anything Claude is let run from there does. It belongs to the owner, not to whoever said yes, and a guest's invite doesn't reach it.

### Flags

| Flag | What it does |
| --- | --- |
| `--project` | The project to start in. Without it, it's the asking session's project. |
| `--worktree` | Makes a new worktree for it, on a branch of its own. |
| `--from` | With `--worktree`, the worktree is on a pull request (`#12`, `12` or its link) or someone's branch, as a review worktree is. |
| `--model` | Picks its model. |
| no prompt words | The prompt is read from stdin. |

## Starting on another paude

A project on another paude this machine is logged into is named `<paude>:<project>`. The paude is named, as `paude update` matches them, by:

- its login's name here
- the name it gives itself (`paude name` there)
- its address

For example, `paude start --project vps:minecraft -- "Read ~/area-mod-brief.md and build what it describes."` is asked in the session the same way. On a yes, this paude starts it there on its own login, so the session never holds that login either.

It runs on the other paude as that paude's owner's. The reply gives its id as `vps:<id>`, with its page at the address this machine reaches that paude by and its transcript there.

Before anyone is asked, the other paude is asked whether it would take it. It's refused with the reason instead for:

- a name this machine isn't logged into
- a paude that doesn't answer, or whose login has ended
- a project it doesn't have
- a paude too old to take a start from another

## Lineage

The new session is told where it came from every time Claude starts in it.

From either side, `paude lineage` lists the session it was started from and the ones it started, each with its status, transcript and page. That's on this paude or another: asked of that paude when this machine is logged into it, and otherwise shown as it was when it asked. In the universe, a session that has started others wears a comm unit at its temple in its own color, and each it started has an antenna on its terminal, its lamp lit in that color while the one that started it is aboard and dark once it isn't; a started session's card and its terminal's say which session started it, and whether that one has since been deleted; its card shows the one that started it and those it started, each drawn and pressed to go to it, and pointing at a session lights up the comm unit of the one that started it and the antennas of those it started; that's within one paude.

## paude screen

`paude screen <session-id>` prints what another session's screen shows right now, such as a question it has stopped at. It reads the copy of the screen paude keeps, so it doesn't attach to the session, resize it or type in it, and nobody is asked.

- Any session on this paude can be looked at.
- On another paude, only one the asking session started or was started from can be, by its id or as `<paude>:<id>`.
- A session that isn't running has no screen: the command fails and names its transcript.
- `--json` prints `{ session, cols, rows, lines }` for a script.

Use it rather than `dtach`, which resizes the session for everyone in it.

## paude ask

What one needs to know of the other is in the other's work and transcript. Sending one a prompt goes past that: `paude ask <session-id> -- "<prompt>"` types the prompt into the other session, telling it which session sent it.

| Sent to | What happens |
| --- | --- |
| The session it was started from, or one it started, on the same paude | It goes at once. |
| Any other session | The question is put to the people in the asking session first, and the prompt says on whose yes it went. |

- A stopped session is opened to take it.
- A working one takes it when its turn ends.

One on another paude is named `<paude>:<id>`, or by its id alone when the asking session started it or was started from it. It's sent the prompt by this paude on its login there.

A tidy-up uses it to hand a loose end back to the session that has the context for it, such as pushing what it left unpushed. See [Tidying up](tidying-up.md).
