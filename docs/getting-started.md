# On your machine

Needs [Bun](https://bun.sh) and Claude Code, logged in.

```sh
git clone https://github.com/fatlard1993/paude && cd paude
bun install && bun link   # puts `paude` on your PATH
cd ~/work/my-app
paude add                 # this folder becomes a project; this machine's paude starts in the background
paude                     # the picker: sessions and projects here and on every paude you're logged into
```

![The picker: what needs you and what you watch first, then every session by day, with Running, Watching and Archived to narrow it](terminal-picker.png)

Locally there is no password: the server keeps an owner token in `~/.paude/local-token`, readable only by you, and the `paude` command uses it. `paude web` opens this machine's paude in a browser, already logged in. Folders under `~/Projects` are projects without being added. `paude add` takes several folders, or a pattern: `paude add '~/Projects/minecraft/*'` makes each folder in there a project of its own. `paude remove <name>...` takes projects off the list: an added folder is forgotten, one under `~/Projects` is hidden until you add it again. Nothing on disk changes either way, and the home page's project cards do the same. A project can be begun from nothing in the browser: Add a folder (on the home page, or the universe's bridge) shows the machine's folders as a tree to pick one from, or to name a new one in, which is made when it's added, ready for its first session. A path typed in that isn't there yet is offered to be made the same way. The `paude` command looks for this machine's paude at `http://127.0.0.1:8044` and its token in `~/.paude`; `PAUDE_LOCAL_URL` and `PAUDE_DATA` point it elsewhere. `paude stop` stops the background server (after pulling an update, say); the next `paude` starts it again. The first session in a folder Claude Code hasn't seen asks, in the session, whether you trust it. Your home folder, where the machine's own sessions run (a tidy-up of every project), would ask at every start, since Claude Code never remembers trusting it; paude says yes there for the sessions it runs.
