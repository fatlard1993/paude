# paude

Claude Code sessions you can reach from anywhere and work in together: the real `claude` CLI, running on your machine or a server, shared between terminals and browsers.

<p align="center"><a href="https://fatlard1993.github.io/paude/"><img src="docs/read-the-docs.svg" alt="Read the docs at fatlard1993.github.io/paude" width="360"></a></p>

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

### One session, on every screen

Each session is the real `claude`, running in a terminal paude keeps. Open it with the `paude` command from any terminal, or in a browser, phones included. Everyone in it sees the same screen. Walk away and it keeps running; pick it up from another device. On a phone, Claude's questions and permission prompts are buttons to tap.

![The box over a session in a terminal: how long it lasts and its cache, who's here, the chat, an open comment, and its keys](docs/terminal-box.png)

More in [In the terminal](docs/terminal.md) and [In the browser](docs/browser.md).

### Work in it together

Invite people by link, for an hour or a year. They can look in, review, or pair: chat, comment on Claude's output or on lines of code, react, and with Pair, type to Claude. Talk stays between people until someone presses **Ask Claude**, and then Claude's answer comes back to the chat or the comment's thread. A dev server Claude starts, a file or a built site opens from any device that can see the session.

![A session's People panel: Alex, the owner, and Sam, on Review, here now; Sam's and Priya's invites with their roles and when they end; and the form to invite someone](docs/people.png)

More in [Who can do what](docs/people.md) and [Sharing](docs/sharing.md).

### See what needs you

Watch the sessions you care about. Home and the picker put the ones waiting on you first, answerable right there, then the ones with something going on, across every paude you're logged into. A notification says when one needs you. A watch keeps an eye on your pull requests and the reviews asked of you, and looks into a failing check or a reviewer's words before you hear of them.

![Home: what needs you on top, answerable there, then the watched sessions with something going on, then every session by day or by project](docs/web-home.png)

More in [Watching](docs/watching.md).

### The universe

![The universe: the ship under way, its engine firing at the stern, a machine for each project along the spine, workers at their desks on the bridge, two of them asking, and the bridge card listing who's aboard and what needs you](docs/universe.png)

All your work as one ship, in 8-bit pixels. Each paude is a reactor, each project a machine along the spine, each session a worker at its desk, its monitor the session's live screen. Lamps, smoke and steam show what every session is doing, and a deck pulses amber while one asks you something. It's played, not only watched: press anything aboard, and the bar along the bottom says what you can do to it.

More in [The universe](docs/universe.md).

### Review the work

Start a worktree on a branch or a pull request. A diff reads in the order that explains it: what's used before what uses it, each file's tests right after it. Comment on lines and post them to the pull request as one review, or bring its threads in. Your review remembers where you got to, so next time shows only what's new. **Walk me through** tours a file, a function or a change.

![A commit in reading order: what's used first, each file's tests after it](docs/web-git.png)

More in [In the browser](docs/browser.md) and [Worktrees](docs/worktrees.md).

### Know what a session did

The record shows every turn: what Claude read, edited and ran, and whether what changed was tested since. **Catch me up** tours what happened while you were away. What the session decided is filed into the commit it explains, so `git blame` answers why. Links that came up, and files Claude made along the way, are gathered and described.

![A session's Record, on its Turns: tests passed after the last change, then Claude's turns with the tools each used](docs/web-activity.png)

More in [In the browser](docs/browser.md).

### Keep it going while you're away

**Keep warm** holds Claude's cache for 12 hours, so coming back costs a cached read rather than a fresh one. **Keeps going** suggests the next step each time Claude stops, and waits for you only when the next step is yours. A usage limit doesn't end that: it carries on after the reset. **Fabled** has one Fable conversation follow the whole run, checking each reply against the code.

More in [Watching](docs/watching.md#keeping-a-session-warm).

### Many machines, one place

Run paude on your laptop and on servers. The picker and home page list the sessions on every paude you're logged into, and `paude update` brings them all up to date. Claude can start a session of its own for a separate piece of work, on this paude or another, once someone in the session says yes. **Tidy up** goes over old sessions, worktrees and branches with you, so nothing they left open is lost.

More in [On a server](docs/servers.md), [A session starting another](docs/starting-sessions.md) and [Tidying up](docs/tidying-up.md).

### Arcade

![The arcade: Frog Hop on one side, and on the other Claude asking what should happen next, with three choices to tap: a frog, a star, or more ideas](docs/arcade.png)

A game built with Claude by tapping and talking, in big type, read aloud, with no terminal anywhere. Every turn is a commit, so **Put it back** undoes Claude's last change in one tap. Each game is a small multiplayer game anyone on the network can join from a phone.

More in [Arcade](docs/arcade.md).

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

Every page, also as a site at [fatlard1993.github.io/paude](https://fatlard1993.github.io/paude/):

- [On your machine](docs/getting-started.md): projects, the local owner token, and adding and removing folders.
- [On a server](docs/servers.md): the service, its options, HTTPS with Tailscale or Caddy, phones, and logging in from elsewhere.
- [In the terminal](docs/terminal.md): the box over a session, its keys, and the reader.
- [In the browser](docs/browser.md): git, activity, links, decisions, artifacts, tasks, files, comments, tours, and the rest of a session's page.
- [Watching](docs/watching.md): the home page and the picker, notifications, and keeping a session warm, keeps going and fabled.
- [The universe](docs/universe.md): your work as one ship, and what each part of it shows.
- [Who can do what](docs/people.md): the owner, invites and their roles, and other servers.
- [Sharing](docs/sharing.md): services, files and sites a session shares, and who can open them.
- [Worktrees](docs/worktrees.md): where a new session works, worktrees from a branch or a pull request, and a repo's own worktree tool.
- [A session starting another](docs/starting-sessions.md): `paude start`, `paude lineage`, `paude screen`, `paude ask` and `paude answer`.
- [Tidying up](docs/tidying-up.md): the tidy-up, the daily sweep, and the signals deleted sessions leave.
- [Arcade](docs/arcade.md): building a game by tapping and talking, its voice, and hosting its games.

## Working on paude

Working on paude itself? `sh scripts/install.sh --dev` from your checkout runs that checkout as this machine's paude service (systemd, or launchd on macOS): it restarts itself as you save and rebuilds the web client, and open pages offer the new version to reload into when you choose, and sessions carry on through it. Running the installer without `--dev` goes back to an installed copy. With the service stopped, `bun run dev` runs the checkout in the foreground instead: type `b` (or `build`) to rebuild the web client, `stop` to end it.

`bun test` runs the unit tests (the pre-push hook does too). `bun run test:e2e` drives the web client in Chrome against a fake Claude that draws the way Claude Code does, in three browsers: xterm's DOM renderer, its GPU renderer, and a Mac. `bun run test:claude` does the same against the real Claude Code, at the cost of a few tokens. Both look for Chrome in the usual places, or `CHROME`. When one fails, `PAUDE_E2E_SERVER_LOG` and `PAUDE_E2E_FAKE_LOG` name files that take the test server's output and what the fake Claude heard and was asked. `bun run screenshots` retakes the docs' pictures from a throwaway paude of made-up projects and sessions; `bun run screenshots universe` retakes only that one.

## License

MIT, see [LICENSE](LICENSE).
