# paude

Claude Code sessions you can reach from anywhere and work in together: the real `claude` CLI, running on your machine or a server, shared between terminals and browsers.

![A session in the browser: Claude's finished change, and comments beside it, one on a line of a file](docs/web-session.png)

## Why

Claude Code runs in one terminal, on one machine, for one person. Walk away from that terminal and the session is out of reach. Nobody else can see what Claude is doing, or help steer it.

paude keeps the real `claude` running where your work is, and lets you and the people you invite into it from anywhere:

|  | Claude Code on its own | with paude |
| --- | --- | --- |
| Where you reach a session | the terminal it started in | any terminal or browser, phones included |
| Who is in it | you | anyone you invite, to watch, review or pair |
| While you are away | it waits at the prompt | it can be kept warm, or keep working, and tells you when it needs you |
| Many sessions at once | a terminal each, checked one by one | one list, and one view, of what needs you |

Sessions are ordinary Claude Code sessions, stored under `~/.claude/projects`; `claude --resume <id>` opens one directly, though not while paude has it open.

## What it does

- **One session, many screens.** Every session is `claude` in a pseudo-terminal. Everyone attached sees the same screen, from a terminal (the `paude` command) or a browser, phones included. Walk away from one device and pick up on another; the session keeps running.
- **Company.** Invite people by link to look in, review or pair, or only to try the app a session serves or play its arcade game. Review and Pair get a chat, comments on selected output, and emoji reactions, all between people unless someone presses **Ask Claude**: then it's typed into Claude, and Claude's answer comes back to the chat or the comment's thread.
- **The project at hand.** Browse, search and read the session's files, with syntax highlighting and rendered markdown, and attach a file or a few lines to the prompt.
- **Reviewing work.** Start a worktree on someone's branch or pull request, comment on lines of code and post them to the pull request as one review (or bring its threads in), see only what's new since you last reviewed, and get walked through a file, a function or a change, its files read in an order that makes sense of it.
- **What needs you.** Watched sessions show whether Claude is working, waiting on you, or ready, and how much happened since you last looked, across every paude you use. The universe shows all of it as one ship: each session a worker at its desk, each project a machine, each paude a reactor. Press anything aboard to act on it. A watch keeps an eye on your pull requests and the reviews asked of you, and looks into a failing check or a reviewer's words before you hear of them.
- **Work that goes on without you.** Keep a session warm while you're away, or let it keep going: paude suggests the next step each time Claude stops, and waits for you only when the next step is yours.
- **Sessions that start sessions.** Claude can start a session of its own for a separate piece of work, here or on another paude, once someone in the session says yes.
- **Tidying up.** A short session goes over a project's old sessions, worktrees and branches with you, and makes sure nothing they left open is lost.
- **What a session serves.** A dev server Claude starts, a file or a built site opens from any device logged in to paude.
- **Arcade.** A game built with Claude by tapping and talking, in big type, read aloud, with no terminal anywhere.

## Get it

Needs [Bun](https://bun.sh) and Claude Code, logged in.

On your machine:

```sh
git clone https://github.com/fatlard1993/paude && cd paude
bun install && bun link   # puts `paude` on your PATH
cd ~/work/my-app
paude add                 # this folder becomes a project; this machine's paude starts in the background
paude                     # the picker: sessions and projects here and on every paude you're logged into
```

![The picker: what needs you and what you watch first, then every session by day, with Running, Watching and Archived to narrow it](docs/terminal-picker.png)

`paude web` opens the same in a browser, already logged in.

On a server, kept running as a service, on Linux with a systemd user session, or macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/fatlard1993/paude/main/scripts/install.sh | sh
cd ~/.paude-server && bun run set-password
```

Logins need HTTPS. On a [Tailscale](https://tailscale.com) tailnet, `paude tailscale` sets that up. Without one, put a TLS proxy such as Caddy in front: [On a server](docs/servers.md) has the Caddyfiles. Then log in from any machine with `paude login https://<server>`.

## Learn more

These are also a site, at [fatlard1993.github.io/paude](https://fatlard1993.github.io/paude/).

- [On your machine](docs/getting-started.md): projects, the local owner token, and adding and removing folders.
- [On a server](docs/servers.md): the service, its options, HTTPS with Tailscale or Caddy, phones, and logging in from elsewhere.
- [In the terminal](docs/terminal.md): the box over a session, its keys, and the reader.
- [In the browser](docs/browser.md): git, activity, links, decisions, artifacts, tasks, files, comments, tours, and the rest of a session's page.
- [Watching](docs/watching.md): the home page and the picker, notifications, and keeping a session warm, keeps going and fabled.
- [The universe](docs/universe.md): your work as one ship, and what each part of it shows.
- [Who can do what](docs/people.md): the owner, invites and their roles, and other servers.
- [Sharing](docs/sharing.md): services, files and sites a session shares, and who can open them.
- [Worktrees](docs/worktrees.md): where a new session works, worktrees from a branch or a pull request, and a repo's own worktree tool.
- [A session starting another](docs/starting-sessions.md): `paude start`, `paude lineage` and `paude ask`.
- [Tidying up](docs/tidying-up.md): the tidy-up, the daily sweep, and the signals deleted sessions leave.
- [Arcade](docs/arcade.md): building a game by tapping and talking, its voice, and hosting its games.

## Working on paude

Working on paude itself? `sh scripts/install.sh --dev` from your checkout runs that checkout as this machine's paude service (systemd, or launchd on macOS): it restarts itself as you save and rebuilds the web client, and open pages offer the new version to reload into when you choose, and sessions carry on through it. Running the installer without `--dev` goes back to an installed copy. With the service stopped, `bun run dev` runs the checkout in the foreground instead: type `b` (or `build`) to rebuild the web client, `stop` to end it.

`bun test` runs the unit tests (the pre-push hook does too). `bun run test:e2e` drives the web client in Chrome against a fake Claude that draws the way Claude Code does, in three browsers: xterm's DOM renderer, its GPU renderer, and a Mac. `bun run test:claude` does the same against the real Claude Code, at the cost of a few tokens. Both look for Chrome in the usual places, or `CHROME`. When one fails, `PAUDE_E2E_SERVER_LOG` and `PAUDE_E2E_FAKE_LOG` name files that take the test server's output and what the fake Claude heard and was asked.

## License

MIT, see [LICENSE](LICENSE).
