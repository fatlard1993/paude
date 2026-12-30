# On your machine

This page covers running paude on your own machine: installing it, how the `paude` command logs in, adding and removing projects, and stopping the server.

## What you need

- [Bun](https://bun.sh)
- Claude Code, logged in

## Installing

```sh
git clone https://github.com/fatlard1993/paude && cd paude
bun install && bun link   # puts `paude` on your PATH
cd ~/work/my-app
paude add                 # this folder becomes a project; this machine's paude starts in the background
paude                     # the picker: sessions and projects here and on every paude you're logged into
```

![The picker: what needs you and what you watch first, then every session by day, with Running, Watching and Archived to narrow it](terminal-picker.png)

## No password on this machine

Locally there is no password. The server keeps an owner token in `~/.paude/local-token`, readable only by you, and the `paude` command uses it.

`paude web` opens this machine's paude in a browser, already logged in.

## Adding and removing projects

- Folders under `~/Projects` are projects without being added.
- `paude add` takes several folders, or a pattern: `paude add '~/Projects/minecraft/*'` makes each folder in there a project of its own.
- `paude remove <name>...` takes projects off the list: an added folder is forgotten, and one under `~/Projects` is hidden until you add it again.

Nothing on disk changes either way, and the home page's project cards do the same.

## Beginning a project in the browser

A project can be begun from nothing in the browser. **Add a folder** (on the home page, or the universe's bridge) shows the machine's folders as a tree:

- pick one from it, or
- name a new one in it, which is made when it's added, ready for its first session.

A path typed in that isn't there yet is offered to be made the same way.

## Trusting a folder

The first session in a folder Claude Code hasn't seen asks whether you trust it. It shows as waiting on you until you answer, in its terminal or with the question's buttons, and keeps the prompt it was started with. A yes lets the folder's files run code, so it's yours to give: [another session can't](starting-sessions.md#when-claude-code-asks-something-first).

Your home folder is where the machine's own sessions run (a tidy-up of every project). It would ask at every start, since Claude Code never remembers trusting it, so paude says yes there for the sessions it runs.

## Where the paude command looks

| Variable          | Default                 | What it points to    |
| ----------------- | ----------------------- | -------------------- |
| `PAUDE_LOCAL_URL` | `http://127.0.0.1:8044` | this machine's paude |
| `PAUDE_DATA`      | `~/.paude`              | where its token is   |

## Stopping

`paude stop` stops the background server (after pulling an update, say). The next `paude` starts it again.
