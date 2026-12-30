# Watching

This page covers how home and the `paude` picker list your sessions, watching a session and being told when it needs you, how long a session lasts (kept warm, keeps going, fabled, short-lived), and watching your pull requests.

## Home

![Home: what needs you on top, answerable there, then the watched sessions with something going on, then every session by day or by project](web-home.png)

Home heads its lists with:

1. the watched sessions that need you, always in sight
2. then the watched ones with something going on: running, or with news since you looked
3. under them every session, newest first

Every session can be searched (name, first prompt, project, branch), and chips pick the ones **Running**, **Watching** or **Archived**.

With neither, they're grouped by the day they last changed, or **By project**: each project a heading with its sessions, how many are running and when it was last busy, opening to its newest sessions (the watched and running ones open to begin with). Adding a folder is at the end.

### Acting on sessions

Every card and project has a **⋯** menu, also on a right-click or a press and hold: watch or stop, rename, archive, copy its link, delete. **Select** picks several to archive, watch or delete at once.

An archived session leaves the lists but not a search or the Archived chip, and opening it again brings it back. A project's page lists its sessions the same way.

### Sessions on your other servers

Opened from this machine (the `paude` command, or `paude web`), the home page also lists the sessions on every server your `paude` command is logged into, and opens them there already logged in.

## The terminal picker

The `paude` picker in the terminal lists them the same way, across every paude you're logged into: what needs you, what's going on among the watched, then every session by day or by project.

| Key         | What it does                                                 |
| ----------- | ------------------------------------------------------------ |
| **g**       | switches between by day and by project (remembered)          |
| **/**       | searches all of them                                         |
| **Tab**     | steps through Running, Watching and Archived                 |
| **w**       | watches or stops the session under the cursor                |
| **a**       | archives or brings back the session under the cursor         |
| **r**       | renames the session under the cursor                         |
| **d**       | deletes the session under the cursor (after asking)          |
| **u**       | undoes a watch or an archive                                 |
| **Space**   | picks several for **w**, **a** or **d** at once              |
| **→** **←** | by project, open and close one                               |
| **Enter**   | by project, opens its own list with a new session at the top |

## Watching a session

A watched session says what it's doing:

- **working**
- **needs you**, when Claude is asking for a permission or an answer
- **ready**, for the next prompt

It also says how many turns, chat messages and comments landed since you last looked.

Watching starts on its own the first time you join a session by invite, post in it, or prompt it. The eye in the session's bar, or **w** in the picker, turns it off and on.

### Notifications

When a watched session starts waiting on you or has news, you get a notification:

- in the browser, once the bell in the chat panel is on (the tab title also counts the sessions waiting on you)
- in the terminal, through kitty, iTerm2, WezTerm and others that show them

#### On a phone, with paude closed

Turn on the bell in the chat panel on the phone. From then on what your watched sessions need reaches it with paude closed: a question of Claude's with its words, or how much is new. Pressing one opens the session. It works the same in a computer's browser.

- **What it needs.** paude opened over HTTPS with a certificate the phone trusts. On an iPhone or iPad, add paude to the Home Screen (Share, then **Add to Home Screen**) and turn the bell on there. If alerts can't come with paude closed, the bell says why.
- **When it comes.** About ten seconds after it happens, so a question answered at once at your desk doesn't buzz the phone. News in a session you have open somewhere counts as seen; a question comes either way.
- **Which sessions.** Those on the paude you turned it on at. For another machine's, open that paude on the phone and turn on its bell.
- **Who sees it.** The alert goes through the push service of the browser's maker (Google, Apple, Mozilla or Microsoft), encrypted for the phone, so the service sees that something was sent and when, and not what it says.
- **When it ends.** With the bell turned off, or with the phone's login: logged out, or its password changed. Opening paude on the phone while logged in keeps it going.

These alerts are the owner's. A guest's come while their page is open.

## How long a session lasts

A session's bar shows how long it lasts by name, as does the start of its title in session lists, and its menu changes that whenever:

| Lifetime | In the session's bar | In session lists | What it does |
| --- | --- | --- | --- |
| Ordinary | ∞ | no mark | exits an hour after everyone has left (later if Claude is still working or [hasn't come to its first prompt](starting-sessions.md#when-claude-code-asks-something-first)); opening it again resumes it |
| Kept warm | the coffee cup | ☕ | held as it was for 12 hours, [pinged](#keeping-a-session-warm) when Claude is quiet |
| Keeps going | a green fast-forward | ⏩ | keeps [working while you're away](#keeps-going) |
| Fabled | purple binoculars | 🔭 | keeps going with [a monitor of its own](#fabled) |
| Short-lived | an amber hourglass | ⏳ | for one quick thing, [ended and deleted](#short-lived-sessions) after |

For an hour after a switch, what it was before stays on show, struck through, and the menu's **Put back** returns it.

The gauge beside it is the cache, not the switch: it reads _cached 42m_ or _not cached_.

### Starting a session kept warm or short-lived

A new session can start either way: the project page's lifetime chip, set to **Kept warm**, starts it with keep warm on, and **Short-lived** marks it for one quick thing.

Home's prompt box suggests one for a new session from what the prompt asks, already picked on the project page it opens:

- a quick question starts short-lived
- deep work you'll come back to starts kept warm

## Keeping a session warm

Claude Code keeps a conversation in its prompt cache for an hour after Claude last did anything. 54 minutes in, it compacts an idle conversation of 200k tokens or more down to a summary, rather than reread all of it uncached when you come back (`"idleCompaction": false` in Claude Code's settings turns that off).

**Keep warm** (the lifetime button in the session's bar, for the owner) holds it as it was for 12 hours: whenever Claude has been quiet for 50 minutes, paude types in a ping that Claude answers with a dot, which reads the conversation from the cache and keeps it there.

A ping waits while Claude is working, asking something, or has something typed in its prompt box, and its turn isn't counted as news for anyone watching.

In the session's terminal in the browser, a ping and Claude's dot answering it are folded under one band that says the session was kept warm.

Each ping costs a cached read of the whole conversation (about a tenth of reading it fresh), so it's worth it for deep work you'll come back to, not for every session.

A session kept warm isn't closed for sitting unattended, and stops being kept warm when it ends.

### What a compaction keeps

Whenever any session compacts, paude tells Claude Code's summary what to keep, from everything the session settled since it began (not only lately):

- your corrections and what you turned down
- decisions with what they rejected
- work put off
- questions waiting on you

The questions and work put off come first. The turns it hadn't read yet are read then (for up to half a minute, while compacting goes on).

## Keeps going

**Keeps going** is keep warm that keeps working while you're away, never sitting idle while anything useful is left that needs nothing from you.

### What it suggests next

Each time Claude ends a turn, Haiku reads:

- the reply
- your last few prompts
- the thoughts you dropped in while Claude worked (each one work left until a reply shows it done)
- what the session settled: its decisions and directions, the work it put off, the questions waiting on you

and names what to do next:

1. the goal's next step: what's left, rough edges it noticed, a step it offered, work put off that's still undone
2. if that waits on you or on work running in the background, another part of the goal that doesn't
3. if the goal looks done, something that makes it better done: checking it end to end and against what was decided, edge cases, the same fault elsewhere

A question waiting on you stays yours.

paude types that in as a suggestion Claude weighs against all it knows, in a nudge marked as paude's, so it's never read as you agreeing to what was proposed.

### When it waits for you

It waits for you only when Claude is stuck, or when every way forward needs:

- your answer
- your credentials
- something that reaches past this machine or can't be undone (a push, a deploy, posting, deleting, running anything against other machines or people)

A nudge goes in under the same rules as a ping: not while Claude works or asks, and not over anything in the prompt box or a message waiting to go in.

### How long it lasts

- A usage limit doesn't end it: it carries on by itself once the limit resets, unless you've switched it off by then.
- It stops after 50 nudges in a row, or two nudged turns in a row where Claude did next to nothing.
- Its 12 hours count from your last real prompt.

paude's log says what each turn was sent to do, or why it waited.

### In the terminal

In the session's terminal in the browser, each nudge is folded under a band of its own. The band says it was paude's, with the suggestion the nudge passed on (and what a monitor decided, for a fabled session), rather than showing the same paragraph again. Press the band to read what was sent, and its **Fold** chip to put it away again. Claude Code lays out its own rows, so a folded nudge keeps its height, hatched.

### In the universe

While Haiku has the reply its grey drinks from its giant cup and its terminal shows the reply going out, so a session at rest between nudges reads differently from one waiting on you. Its card says paude is reading its reply (its monitor, for a fabled session) rather than that it's waiting, and how much of its hours is left.

## Fabled

**Fabled** is keeps going with a monitor of its own in place of Haiku: one Fable conversation that follows the whole run.

### How the monitor follows the run

It's briefed once on the goal, what the session settled and how the run went so far. After each turn it's told only what happened since:

- your prompts and the thoughts you dropped in
- how each nudged turn ended and how much it did
- the latest reply

So each verdict reads what it already knows from Claude's cache plus the delta.

### What it checks

It may read the project (within a fixed number of tool rounds per verdict, enough to sweep and not to investigate) and is given the checkout's latest commits and uncommitted changes with each ask. So it can check a reply's claims against what's actually there, and look where a reader of the reply alone can't:

- a fault fixed in one place whose siblings elsewhere were missed
- a new kind of thing that didn't reach every place that lists its kind
- a change the README, CLAUDE.md, design documents, comments or tests beside it no longer tell the truth about
- a change without a test, or with a test bent to pass
- what it left behind: orphaned code, stale names, debug output, a commit message its diff outgrew

It reads the project's CLAUDE.md and AGENTS.md at its first look for the conventions the work is held to. It runs nothing and changes nothing itself: the session's Claude is editing the same checkout.

### Where it runs

It runs in a folder of paude's own, so its conversation is never listed among the project's sessions or read for decisions, and is deleted when the session stops being kept.

Its conversation is kept warm as the session's is, pinged on its own clock once it has gone 50 minutes without a read (even while the session itself can't be pinged), since a verdict after an idle hour would otherwise read all of it fresh.

### Nudges and limits

- Its nudges follow the same rules as Haiku's, marked as a monitor's.
- It has more room: 100 nudges in a row, three nudged turns in a row that did next to nothing.
- It lasts 24 hours from your last real prompt.
- Each verdict is a Fable turn on your usage.

Switching it to kept warm or keeps going keeps the monitor's conversation on the record, so **Put back** finds the monitor as it was. Ordinary or short-lived lets it go. A server restarting while the monitor was asked answers that turn end once it's up.

### When Claude's context is compacted

The monitor's conversation never is. When Claude's is, the monitor writes Claude a handover of what a summary loses:

- what you're still waiting on
- your corrections and what you turned down
- what was decided and rejected
- approaches that failed

It's given to Claude beside the summary as it carries on, if it's ready within two minutes. The monitor's next verdict is told of the compaction too, so its suggestion can carry back what Claude lost.

### Deciding for you

It holds the vision of the work. A question Claude leaves for you that isn't really a choice (the options come out about the same, or one is clearly better for the goal, for what the session settled and for how the project is written) it decides and sends Claude on with. It says in the session's chat, as the Steward, what it decided and why, for you to turn around when you're back.

What's truly yours it leaves for you:

- taste or priorities with no clear better
- a trade-off you might weigh differently
- a credential
- anything past this machine or that can't be undone

When it's unsure whether a choice is clear, it isn't.

### In the universe

Its monitor stands pointing at the terminal the whole time it has the reply.

## Short-lived sessions

A short-lived session is ended and deleted (transcript, chat and comments, and its worktree once nothing else uses it) once Claude's cache has let go of it: about an hour after its last answer, with nobody in it and Claude neither working nor asking. One never prompted goes an hour after it started, unless it's waiting on a question Claude Code asks first.

## The list of watches

A watch looks at something for you, on a schedule or as your sessions go on, and brings what it finds to a session of its own. paude has two built in, one on [your pull requests](#watching-your-pull-requests) and one on [the reviews asked of you](#watching-for-reviews-asked-of-you), and lists [the ones you define](#watches-of-your-own) beside them. Each has a switch and a session of its own.

The binoculars on the home page's bar open the list. In the universe it's the **Watches** tab at the ship's side, from the bridge's menu or **w**. Opening it turns nothing on. The box under it [makes a new watch from a description](#describing-one).

Opened from a machine logged into your other paudes, it lists each machine's watches under the machine's name, and what you press acts on that machine: a watch runs, and its session starts, where you turned it on. Watching the same thing on two machines tells you of it twice. In the universe a reactor's **Watches** (**w**) shows its machine's alone.

Each watch's row says whether it's on, what it holds (or, off, what turning it on would do) and anything that stops it working, with a button to turn it on or off and one to open its session. If a watch is on but its session was deleted, **New session** starts another. Pressing the row opens what the watch found and its settings: the pull request watch's ignored logins, or the values a watch of your own still needs and the sessions it [follows by hand](#following-sessions).

## Watching your pull requests

`paude watch on` watches the open pull requests you wrote, in a session of the machine's own (in your home folder, as a tidy-up of every project is). It's watched by you, so what it says reaches you as any watched session's news does.

### Turning it on and off

Turn it on from the [list of watches](#the-list-of-watches), with the power button on its [panel](#the-watch-panel), or with `paude watch on`. Turned on, it reads GitHub every five minutes and starts a Claude session, kept warm. Turned off, it stops reading GitHub and keeps its session and its ignored logins; its Claude session isn't stopped.

### How it reads GitHub

paude reads GitHub itself every five minutes with `gh`, and compares each read with the last, so a read that finds nothing new costs no Claude at all.

The first read is only where changes count from, so ones already sitting with unresolved threads or failing checks are listed once in the session's opening brief, not announced.

GitHub can say whether a pull request conflicts only once it has worked it out again; until then the last answer stands.

When paude can't read GitHub (gh not logged in, say), it says so in the session's chat once, and again once it can.

### What it says, and what it hands to Claude

| Said by paude in the session's chat (needs no looking into) | Typed into the session once Claude is idle, marked as paude's and not yours |
| --- | --- |
| checks passing again | a check failing (and later another one failing) |
| a conflict cleared | a conflict |
| an approval | changes requested |
| ready to merge (approved, checks passing, no conflicts) | anything new a person other than you said on it |
| merged or closed |  |

Under each, paude says where work on it would go: the session already on its branch, in a project whose origin is its repository (one running first, then the latest), or failing that the project that is its repository.

### Whose words count

What counts as feedback is a person's. GitHub's own bots aren't, but GitHub counts an account a team runs as a bot as a person. Name those under **Ignored logins** in the watch's row, or with `paude watch ignore <login>...`. A change to the list counts from the next read.

### What Claude does with it

Claude:

- reads the failed check's log and says whether it looks like a flake
- sizes the conflict
- says what a reviewer asks and drafts a reply

It does nothing on GitHub or in any checkout: merging, pushing, commenting, re-running and changing code wait for you.

### What it isn't allowed to do

Its permissions hold it to that, whatever it's told. It reads pull requests, checks, logs and git freely, and Claude Code refuses it:

- any `gh` command that posts, merges, re-runs or edits
- `gh api` with a method, fields or a body
- any git command that changes a checkout or pushes
- editing files

A permission prompt it would raise is turned back at once, since nobody sits at the watch to answer one. Those rules are part of its system prompt, so a compaction can't lose them.

### Handing work on

Work that needs code it hands on by proposing it with:

- `paude ask`: the fix, with what it found, to the session on the branch
- `paude start --worktree ... --from <pull request>`: a new session in a worktree on the pull request, for a fix no session works on

As from any session, paude asks you in the watch's session before anything is started, or sent to a session the watch didn't start, so your yes or no there is the decision. The session waits on you meanwhile, holding what paude has for it until you answer.

Only sessions and projects on this machine's paude are known to it.

### The Watch panel

Most of that never reaches the session, so the watch's session has a panel of its own beside it, **Watch** (the binoculars), open when the session is. It shows what the watch's row in the list opens to:

- the pull requests that need you: checks failing, a conflict, changes requested
- the rest that are open
- the latest changes, saying which still wait for the session to be idle
- the ignored logins

Its power button turns the watch on and off, and it reads itself again every half minute while it's open.

### From the command line

- `paude watch` says what it's watching, when it last read, what waits for the session to be idle, any trouble, and whether its session was deleted.
- `--json` gives the same for a script or a Claude, with every pull request as last read and the latest changes.
- `paude watch on` turns it on, and `paude watch off` stops reading and leaves the session as it is.
- `paude watch ignore <login>...` names the logins that aren't feedback: the whole list, in place of the one before. With no login it empties the list.
- Turning it on again starts the same session again while it still starts, under the watch's rules as they are now.

## Watching for reviews asked of you

The **Reviews** watch reads the open pull requests waiting on your review: those asking for it, and those you've reviewed whose author has pushed since, whether or not they asked again. Turn it on from the [list of watches](#the-list-of-watches), with its panel's power button, or with `paude watch reviews on`; `paude watch reviews off` stops it, and `paude watch reviews` says how it stands.

It works as the pull request watch does: the same reads every five minutes, the same [limits on its session](#what-it-isnt-allowed-to-do), and what's already waiting listed once in its opening brief.

- A review newly asked of you is typed into its session, with the project here that is its repository. Claude says what it is, how big, and where to look first, and may propose a session in a worktree on it (`paude start --worktree ... --from <pull request>`), which paude asks you about first.
- One you reviewed comes back when its author pushes: Claude reads what you asked for and what changed since, and says what's settled and what isn't. Each push after your review is told, not only the first. One you approved doesn't come back unless GitHub dismisses the approval, nor does a draft. A rebase counts as a push, and Claude says when that's all it was.
- When a session here is on the pull request's branch, as one the watch started to review it is, the watch passes both kinds on to that session, which has the review's conversation. To a session the watch started, that goes at once, waking it if it's stopped; to any other, paude asks you first.
- New commits on one that waits for a first review are said by paude in the session's chat.

## Watches of your own

A watch of your own runs checks you write, each on a schedule of its own or [as sessions go on](#following-sessions), and brings what they find to a session of the machine's own, kept warm when it starts, as the pull request watch does. An on-call week is the kind of thing it's for: sweeps of the alert channels every half hour, a quieter watch for pages overnight, a check on ship days, a brief each morning.

### Describing one

Say what you want watched in the box under the [list of watches](#the-list-of-watches), or with `paude watch new "<what to watch>"`: what to look at, how often, and what should reach you, and which machine it's on when there are several (`paude watch new` is always this one). A session starts there, in your home folder, that asks what it can't work out, writes the watch's folder, tries its checks and says what they found. The watch is listed once its folder is written, and stays off until you turn it on or tell that session to.

To change a watch later, ask in the same session, or edit its files: paude reads them afresh for each run.

### Defining one

Each watch is a folder in `~/.config/paude/watches/`, named in lower case letters, digits and dashes, and not `pull-requests` or `reviews`, which are paude's own, or a word `paude watch` takes (`list`, `new`, `set`, `on`, `off`, `ignore`). Its `watch.json` names the rest:

```json
{
	"title": "On call",
	"rules": "rules.md",
	"brief": "brief.md",
	"notify": "text.sh",
	"allow": [
		"mcp__claude_ai_Slack__slack_read_channel",
		"mcp__claude_ai_Datadog__search_*",
		"Bash(git -C {{REPO}} log *)"
	],
	"deny": ["Bash(gh workflow *)"],
	"checks": {
		"day-sweep": { "cron": "4,34 6-17 * * 1-5", "prompt": "day-sweep.md" },
		"morning-brief": { "cron": "10 6 * * 1-5", "prompt": "morning-brief.md", "model": "haiku" }
	}
}
```

| Field | What it is |
| --- | --- |
| `checks` | Each check's schedule, as cron writes it in this machine's local time, or [the sessions it follows](#following-sessions), its prompt's file, and its model (Sonnet unless it says) |
| `rules` | What the watch's session is told, added to Claude's own rules |
| `brief` | What the session starts on when the watch is turned on: a read-in, say |
| `allow`, `deny` | What the checks and the session may and may not do, as Claude Code's permission rules have them |
| `notify` | A command in the folder that reaches you when something is urgent, given one line |
| `settingSources` | Which of Claude Code's settings a check loads; none unless it says, so a check pays for nothing it doesn't use |

Anything written `{{NAME}}` in those files is filled in from the watch's values, set per machine with `paude watch <name> set NAME value`. `{{WATCH_DIR}}` is always the watch's folder. A check whose values aren't all set fails, and says which.

### How a check runs

On its schedule paude runs the check's prompt in a Claude of its own, in the home folder, with nobody there to answer it: a permission it wasn't given is refused. paude tells it when the last run that worked began, so it looks only at what came since, and what that run left open, with when each was first seen. The check answers with the items it sees, each under a key that stays the same while the item lasts, and nothing for what is settled.

paude compares the answer with the last one:

- A new or changed item that needs looking into is typed into the watch's session when its Claude is idle, marked as paude's, as the pull request watch's are.
- One that needs no looking into is said in the session's chat, which counts as news.
- One that turns urgent goes to the `notify` command once, however many runs it stays urgent. The command is given only the line the check wrote for it, or else just the watch's and the check's names, since a phone push may leave through a public service.
- A run that finds nothing new reaches no one.

A run that fails (Claude Code failing, an answer paude can't read, or a check that says it couldn't look because a tool was refused) is said in the session once, and its recovery once. The next run looks again from where the last good one began, so nothing between is missed.

### Following sessions

A check can look at your Claude sessions instead of the world outside: which one is stuck, going in circles, about to do something you said not to, or done and waiting for the next thing. Give it `sessions` in place of `cron`, and a prompt that says what to look for:

```json
"checks": {
	"stuck": {
		"sessions": { "project": ["app", "api-*"], "on": ["turn", "question", "silence"], "silence": 20 },
		"prompt": "stuck.md"
	}
}
```

| Field | What it is |
| --- | --- |
| `project`, `title`, `branch` | The rule: a name or a list of them, `*` standing for anything. A session has to match each one given |
| `on` | What wakes the check: `turn` (a turn ended), `question` (Claude asks you something), `error` (a turn stopped on one), `silence`. All four unless it says |
| `silence` | How many minutes without a word, from a session at work or waiting on you, count as a silence: 30 unless it says, 5 at least |

With no rule (`"sessions": {}`) it follows only the sessions you choose by hand: from the watch's row or panel, or with `paude watch <name> follow <session>`. Ones chosen by hand are followed beside any the rule takes in, by every check of the watch that follows sessions.

Each run looks at one session, on Haiku unless the check's `model` says. paude gives it what came in that session since the check last looked there: the prompts, what Claude did and said, and what it's asking. What it answers is compared, and told, as any check's is, with the session's name, and what it left open is kept apart for each session.

- A run starts a few seconds after what woke it, and a session's turns wake a check at most once in two minutes. Every run is a Claude turn on your usage, so a rule that takes in busy sessions costs more than one that names a few.
- A question you answer within those seconds wakes nothing, and a silence is told once.
- Only running sessions of this machine's paude are followed, and never a watch's own session.
- The watch only reports. Its session sends a followed one nothing unless you say yes to a `paude ask` it proposes.

### From the command line

- `paude watch list` shows every watch, those built in too, with each check's last run and what it left open.
- `paude watch <name>` shows one, and `--json` gives it for a script or a Claude.
- `paude watch <name> on` starts its session on the watch's brief and runs its checks on their schedules. `off` stops the checks and leaves the session.
- `paude watch <name> set NAME value` sets a value.
- `paude watch <name> follow <session>` follows a session by hand, given its id, and `unfollow` stops.
- `paude watch <name> run <check>` runs a check now, which is how to try one. A check that follows sessions looks at each running one it follows. It exits non-zero if the check failed.

Inside the watch's session, its Claude sets the watch's values with `paude watch set NAME value`, through the session's own `$PAUDE_START`, so it holds no login. The on-call brief uses this to record who is on call after hours once it has found out. The session may hand work on with `paude ask` and `paude start` as the pull request watch's does, asking you first, and is never allowed to edit a file.

It's in the [list of watches](#the-list-of-watches) to turn on and off, and its session has the same **Watch** panel. Both show the values it still needs, and each check's schedule, last run and open items.
