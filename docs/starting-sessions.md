# A session starting another

Claude in one session can start another, for work that should go on beside it rather than inside it (a separate concern, another project, a long job of its own), with `paude start`. This page covers `paude start` and its flags, starting a session on another paude, how sessions find each other with `paude lineage`, seeing what one shows with `paude screen`, sending one a prompt with `paude ask`, and choosing how one resumes with `paude answer`.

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

The command waits for the answer (give it a long timeout), then for the new session to take its prompt, and prints the session's id, page and transcript, or who said no.

A yes takes what typing into the session takes, the owner or a Pair guest. The new session runs on the machine as the owner's, as anything Claude is let run from there does. It belongs to the owner, not to whoever said yes, and a guest's invite doesn't reach it.

### Flags

| Flag | What it does |
| --- | --- |
| `--project` | The project to start in. Without it, it's the asking session's project. |
| `--worktree` | Makes a new worktree for it, on a branch of its own. |
| `--from` | With `--worktree`, the worktree is on a pull request (`#12`, `12` or its link) or someone's branch, as a review worktree is. |
| `--model` | Picks its model. |
| no prompt words | The prompt is read from stdin. |

### When Claude Code asks something first

In a folder nobody has told it to trust, Claude Code asks whether to before it takes a prompt. `paude start` then says the session is started but hasn't taken its prompt, with the question and the page to answer it on, and exits with 2 (0 is started and on its prompt, 1 is refused, turned down or failed). The Claude that ran it can tell the person.

- The session shows as waiting, on its page, in session lists and in `paude lineage`, which says what it asks.
- It keeps its prompt, however long that takes, and starts on it once the folder is trusted. It isn't to be started again.
- Answering takes a person who may type in the session, in its terminal or with the question's buttons. A yes lets the folder's files run code, so no session can give it: `paude answer` refuses.
- "No, exit" ends the session, and its prompt with it.

The same goes for the other questions Claude Code asks in that place: a project's MCP server, starting with permissions bypassed, or an API key it found. Several new MCP servers at once are ticked in the terminal, not with buttons. One paude can't read, such as Claude Code's first run on a machine, isn't shown as waiting; `paude start` says after a minute and a half that no prompt box has shown, and exits with 2.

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

It says "Sent" once the prompt is in. Until then it says "Not delivered yet" and what holds it up, and exits with 2 (0 is sent, 1 is refused, turned down or failed):

- Claude Code is asking how to resume the session (below)
- the session waits on something only the person can answer
- someone's own words are in its prompt box
- it's still opening

paude keeps a prompt held up this way and types it in once that's settled, even after `paude ask` has exited, so it isn't to be sent again. The same words sent again meanwhile are still the one prompt. Only a session that ends first takes its prompt with it.

One on another paude is named `<paude>:<id>`, or by its id alone when the asking session started it or was started from it. It's sent the prompt by this paude on its login there.

### When Claude Code asks how to resume

Opening an old, large session, Claude Code may ask whether to resume it from a summary or in full, which uses more of the usage limits, before it takes anything. The session shows as waiting, on its page and in `paude lineage`, and the question can be answered on the page like any other.

The session that sent the prompt is shown the question as Claude Code words it, with the session's age and size, and can choose:

```sh
paude answer <session-id>     # what it asks
paude answer <session-id> 2   # choose, then wait for the prompt to go in
```

Who may choose follows `paude ask`: at once for the session it was started from or one it started, on the same paude, and otherwise on a yes from the people in the asking session. Nothing is chosen unless someone, or some session, chooses it.

It reaches that question only. "Don't ask again" is left to the person, since it changes a setting that lasts, and so is everything else a session asks: a permission, or a question Claude puts to the person, is never another session's to answer.

A tidy-up uses `paude ask` to hand a loose end back to the session that has the context for it, such as pushing what it left unpushed. See [Tidying up](tidying-up.md).
