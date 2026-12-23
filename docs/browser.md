# In the browser

Open the server's address and log in, or follow an invite link.

This page goes through what you'll find there: the home and project pages, a session's screen, and the panels a session's bar opens, from its files, comments and git to the record of what Claude did, what it made, its tasks and its tours.

## Home and project pages

### Where a prompt goes

Home's box takes what Claude should do before it goes anywhere. **Find where it goes** has Haiku weigh it against the conversations going (running, or touched in the last three days: their titles, latest prompts and the files they changed) and say:

- which it carries on, if any, and why, with what sending it there costs (cached, or the whole conversation cached again), or
- which project a new session belongs in, whose page it then opens with the prompt in its box, to pick a worktree.

![Where a prompt from home goes: on in the conversation it carries on, with why, or else a new session in its project](web-prompt-home.png)

A project's page has the same, kept to its own sessions, beside **Start session**. The chips along the box's bottom pick where the new session works (the project folder, a worktree, or a new one) and how long it lasts. Below it, the project's sessions, the links they brought up and what they made each have a tab.

![A project's page: the prompt box with its worktree and lifetime chips, and its sessions, links and artifacts in tabs](web-project.png)

### Finding a session

Home's search box looks through every session, and a project's through its own: each word you type has to appear in the title, the prompt it began with, the project, branch or worktree. **Show more** pages on. In the terminal, **/** in the picker does the same as you type.

### Names

Click a session's title to pin a name; **Use automatic name** goes back to Claude's.

### Breadcrumbs

Every page's bar says where it sits: the paint bucket (paude, home) / the project / the session, each a link up.

Beside the bucket, a badge counts the other watched sessions waiting for you, on any server, and pressing it lists them to open.

### Colors

Each session has a color of its own, from its id: its screen's background, the edge of its bar, and a stripe on its card, so sessions in one project tell apart at a glance.

A project's color is its brand's where it has one:

1. the hue its icon (a favicon in its folder) is mostly filled with (what it's outlined in, only when nothing in it is filled in a color),
2. else a theme color of its own from its web app manifest, never a component library's stock button color. A theme color that's a white or a black (a grey, or a tint too faint to call a hue) is the project's color as one: it's drawn near white or near black, in place of a hue.
3. Otherwise its folder's color, moved to the nearest free hue when another project has it.

The hues and tints are those of kitty-bg, which tints a kitty window by its folder.

A project of the same name on several machines is one color, its oldest folder's (a brand still comes first), so a folder of that name made on another machine later doesn't recolor it. A paude too old to say when its folders were made counts as the newest.

A project is the same color wherever it's named: its group on the home page, its name on each session's card, its crumb at the top of its page and its sessions' pages, the universe's projects list, and its machine and cards aboard. Its icon goes with its name in each of those places.

## A session's screen

- **Size.** A session has one size, set by whoever typed last; everyone else sees it scaled to fit.
- **Scrolling.** The wheel scrolls Claude's transcript, for everyone, since there is one screen.
- **Dropping files.** Drop a file on the terminal, or paste a screenshot, and it's saved on the session's machine (in `~/.paude/attachments`, outside the project) and its path put in Claude's prompt; an image's path becomes an attached image. It takes Pair.
- **Copy.** Copying from Claude's screen, by its **Copy** button, Ctrl+C with something selected, or the browser's own copy, joins the lines Claude wrapped to fit the screen and drops the indents it gave them, so a paragraph or a command pastes as it was written. **Shell** beside it puts the selection on the shell's command line.
- **Start over from a point.** Each `done` line Claude prints after a turn is a link that starts a new session holding the conversation up to there.

The side panels float over the terminal and resize from their inner edge.

### Answering from a phone

When Claude asks for a permission or asks a question, its question and each answer show as buttons over the terminal on a phone, and on the session's card on the home page: a tap presses that answer's number, as long as Claude still asks that.

Answers that need typing (Claude's "Type something") are left to the terminal. The notification that a session needs you says what Claude asks.

### Usage limits

When a usage limit stops Claude's turn, a card says when it resets (as Claude said it) with **Continue when reset**, or **Continue** once it has.

Claude Code carries on by itself at the reset unless that's turned off, or the reset came while the machine slept; paude waits two minutes past it and carries on only if Claude hasn't. When Claude didn't say when, paude tries every half hour, a try that's still limited costing nothing.

### Cache and cost

The gauge in a session's bar (the owner's) shows how big the conversation is and how long Claude's prompt cache still holds it. Its menu says:

- what the next message costs
- what the session has spent and how much came from the cache, in input-token equivalents (what the tokens would cost as plain input)

with **Compact now** and **Keep warm**.

Coming back to a big conversation the cache has let go of, a card says what the next message costs and offers to compact first.

## Files

### The reader

The reader, from the folder button in the bar:

- search by name or contents with the same options as the terminal
- read highlighted code, rendered markdown, images, audio, video and PDFs

Click a line number and Shift+click another (on a phone, tap another) to attach those lines.

![The browser's reader, full screen: a walk-through's stop on a line someone commented on](web-files.png)

### Managing files

The files panel manages the project's files as an editor's explorer does. Right-click a file or folder (press and hold on a phone), or the list's empty space for the project itself:

- new files and folders
- rename (F2)
- duplicate
- cut, copy and paste into another folder (Ctrl+X, Ctrl+C, Ctrl+V)
- delete (Delete)
- upload files or a whole folder
- download
- copy its path
- attach it to the prompt
- compare it
- search inside a folder

Ctrl+click (Cmd+click) and Shift+click pick several, as do Shift and the arrow keys. Drag them onto a folder to move them, holding Ctrl or Alt to copy, or drop files from your computer onto one to upload them.

- A move or a delete can be undone for a moment after: what's deleted waits a day in `~/.paude/trash`.
- A new path's folders are made with it.
- Nothing is ever written over without asking, and nothing goes outside the project.

Managing files takes Pair.

### Search and replace

The files panel's Contents search has a Replace box: every match across the project replaced at once, after asking (a regular expression's replacement can use its groups, `$1`). Regular expressions, in search and replace, are JavaScript's.

With nothing typed, it offers the project's to-dos: TODO, FIXME, HACK and XXX.

### Finding your way

| To | Press |
| --- | --- |
| Find a file | Ctrl+P (Cmd+P), from anywhere on the session's page but its terminals |
| Look for a symbol | `#` first in Ctrl+P |
| Search inside the files | Ctrl+Shift+F |
| List the open file's outline | Ctrl+Shift+O |
| Step back and forward through what you've read | the arrows by the file's name, Alt+Left and Alt+Right, Ctrl+- and Ctrl+Shift+- on a Mac, or a mouse's own buttons |
| Go where a name is defined | Ctrl+click (Cmd+click) the name in a file |
| List everywhere a name is used | the same, with Shift |

In the files panel, **Symbols** finds functions, classes and types across the project, and **Outline** lists the open file's. On a phone, select the name and **Definition** and **Uses** appear.

It reads each language's declarations (JavaScript and TypeScript, Python, Go, Rust, Ruby, Java, Kotlin, C#, PHP, C, shell and more) without a language server, so it works in any project at once, if less exactly than a compiler would.

### A file's past

In the files panel, **History** lists the commits that changed the file open, and **Blame** shows beside each line who last changed it; either opens that commit.

### Editing

**Edit** on a file you're reading; Ctrl+S saves. **New file...** (the **+** in the reader's bar, or the empty reader) opens the editor at once on a file that isn't there yet, made when it's first saved.

The editor takes the keys VS Code and Sublime use:

| Key                         | Does                                                                 |
| --------------------------- | -------------------------------------------------------------------- |
| Ctrl+F                      | finds, with case, whole-word and regular-expression toggles          |
| Ctrl+H (Cmd+Alt+F on a Mac) | replaces, with the same toggles (the magnifier does both on a phone) |
| Ctrl+D                      | picks the next occurrence, to edit them all at once                  |
| Ctrl+Shift+L                | picks every occurrence                                               |
| Alt+click                   | adds a cursor                                                        |
| Ctrl+Alt+Up and Down        | adds a cursor a line away                                            |
| Shift+Alt+drag              | selects a column                                                     |
| Alt+Up and Down             | moves the line                                                       |
| Ctrl+/                      | comments lines out and back in                                       |
| Ctrl+G                      | goes to a line                                                       |
| Alt+Z                       | wraps long lines (and remembers it)                                  |
| Tab                         | indents the way the file already does, with tabs or spaces           |

Brackets and quotes close themselves.

An edit not yet saved is kept in your browser as you type, so a reload or a dropped connection doesn't lose it: opening the file again offers it back.

If the file changed since you opened it (Claude saved it, most likely), saving stops and asks whether to save yours anyway or load theirs.

### Changes and diffs

The reader's **Changes** lists:

- what Claude proposes while it waits on a permission prompt
- what changed since the last commit (staged or not, and marked in the tree)
- what each of Claude's turns changed

**Compare...** on a file you're reading diffs it against another.

Every diff reads the same way, side by side where there's room (**Unified** switches, and the choice is remembered): attach a hunk, the lines you pick, or all of it.

A turn shows what Claude's own edit tools changed; changes made by commands it ran (`sed`, `rm`) aren't recorded by Claude Code, so they show only against the last commit.

#### The order a diff reads in

A diff of several files reads in **reading order** unless you pick another (the button in its bar, remembered):

- **Reading order**: what's used before what uses it (by the imports between the changed files, in JavaScript, TypeScript and Python), each file's tests right after it, then tests of nothing changed here, config, docs, files only moved or changed in whitespace, and last what's generated (lock files, build output, snapshots).
- **By function** reads the change one function, class or type at a time (as far as the files' outlines tell, in the languages Symbols reads): those whose signature changed first, since their callers may have had to change too, then new ones, then those changed inside, each followed by the hunks that use it (in another file, only one that imports it, where imports can be read), and last what falls in no function.
- **Largest change first** and **Alphabetical** (git's own order) are the others.

By function, a file can show in parts, each saying its part (`signature changed`, `new`, `uses scale`).

![A commit in reading order: what's used first, each file's tests after it](web-git.png)

Each file says what it is to the change:

- `tests lib.js`
- `config`
- `whitespace only`, for code only re-indented or re-wrapped
- `moved, unchanged`
- `renames sum → add`
- `generated`

A rename swept across files (the same words swapped, and nothing else changed, in two or more files) is read once under one heading, `Renamed sumUp → addUp in 14 files`, its files folded like a generated one until you show them.

It's all worked out from names, imports and the diff, so it's the same every time.

## Comments

### Commenting on the terminal

Drag over the terminal to select (on a phone, **Select** on the key bar, then tap the first and last line) and press **Comment**. Clicking a comment's quote finds it in the terminal.

### Commenting on a file or a diff

Lines picked in a file or a diff take a comment too:

- It names the file and lines (and the commit they were read at).
- A bar beside them marks it in the reader and in any diff of the file, and clicking either opens the other.
- In a diff, the lines can be the ones a change removed, or a change and what replaced it (picked from a removed line down into the added ones), and the comment is on both sides.
- One written in a diff opens in that diff again, its lines picked.
- Its lines are followed through what changes after: lines added or removed above them move it, and once its own lines change it no longer marks them.

### Bringing Claude in

**Attach** puts a thread (where it is, what it quotes, who said what) in Claude's prompt, and **Attach all N open** puts every open thread there at once, to address them. What came from GitHub is marked as outside words, from someone who isn't in the session, to weigh rather than to follow.

**Ask Claude** beside Send (or Ctrl+Enter) sends a chat message, comment or reply to Claude as well, once its prompt box is empty and it isn't asking anything; a comment brings its quoted output along. Only those who may type into Claude see it.

### Reactions and deleting

Reactions work on chat, comments and replies; click one to add or take back yours.

Whoever wrote a comment or reply can delete it (a comment takes its replies with it), and the owner can delete any.

### The pull request's comments

Where the branch has a pull request, **From the PR** brings in its review threads as comments on their lines (an outdated one on the lines it was written on), catching up those already here with new replies, and following GitHub's resolution when it changes there.

**Post to the PR** (the owner's, since it goes out as their `gh` login) first shows exactly what goes:

- each open comment on lines, chosen one by one, either:
  - on its lines (one on a change and what replaced it, on both sides of GitHub's diff), once the pull request's latest commit is fetched here, so the lines are followed to it, or
  - in the review's text when GitHub won't take it there (the pull request doesn't change those lines, or the comment's own lines changed since it was written; lines that only moved are followed to where they are), with why
- then a summary, and whether it comments, approves, requests changes, or is left pending on GitHub

Other people's comments go with their names on; Claude's answers stay here. A comment posted is marked so, and its replies on GitHub come back to it.

The same review is never posted twice: if one just like it (yours, at that commit, saying the same) is already on the pull request, say because `gh` lost track of a post that went through, that one is kept.

## Git

The branch button in a session's bar opens the Git panel. Reading takes Review; changing anything takes Pair.

### Staging and committing

The panel shows what's staged and what isn't, with a button to stage, unstage or discard each file (or all), and a commit box (Ctrl+Enter commits; it can amend).

**Claude, write it** has a Claude of its own read what's staged, and the session's turns that changed those files, and write the message in the repository's style, for you to edit: the subject says what changed, and a body says what was chosen, what was turned down and why, when the change holds a decision. The session's own conversation is left alone.

### Unpushed commits as concerns

The commits not pushed yet are listed as concerns, each with its message. A change (or only its reasoning) can be filed into one of them, with the whole message that commit will have, and **Settle** folds what was filed into each, ready to push, leaving work not committed where it was.

### Fetch, pull and push

Its bar names the repository (the session's folder's, which isn't always the one Claude is working in) beside the branch, with fetch, pull (fast-forward only) and push; a first push tracks origin.

### History

History lists the commits, and clicking one shows its changes in the files panel.

### Review

**Review** shows what the branch adds beyond the main line: its commits, and its changes in the files panel, with the work not committed yet read alongside, as what the branch would propose once it is. It also shows its pull request through GitHub's `gh`: open one, then watch its state and checks.

Before you open it, a short list says what's still to see to:

- files changed and not committed (which a pull request leaves out)
- comments still open
- whether what changed was tested since

**Claude, write it** drafts the title and description from:

- the commits
- a walk-through of the change (one you already took is reused), for a "how to review it" in that order
- what was seen of its testing, saying so when tests are stale, failing or never ran

### Your review

**Your review** there remembers, for you alone, the commit you've reviewed the branch up to, by its repository and branch rather than the session, so a review in a new worktree carries on from it.

Next time, **Show what's new** is just the commits since, or, once the branch was rebased or force-pushed, how its own files differ from what you read. Marking it takes no more than reading.

### Conflicts, branches and stashes

- A merge, rebase or cherry-pick that stops on conflicts can be settled from **Changes** (keep mine or theirs for each file) and carried on or given up.
- Branches makes, switches and deletes them (git keeps one whose work isn't merged, and says so).
- Stashes stashes the changes and brings them back.

## Activity

The clock in a session's bar opens its **Record**, whose **Turns** show what Claude did, turn by turn:

- each prompt and how long it took
- the tools Claude used in order (what it read, edited and ran, and whether each worked)
- how much context the session is using

An edit opens the turn's changes, a read opens the file, and a command shows what it printed. A step you turned down at its permission prompt is marked so, not as a failure.

![A session's Record, on its Turns: tests passed after the last change, then Claude's turns with the tools each used](web-activity.png)

### Tested since

At the top, whether what changed has been tested since: the session's test runs (the ones Claude ran, by their commands, and the Tasks panel's) against when each changed file last changed on disk, however it was changed. It says one of:

- the tests passed after the last change
- how many files changed since the last passing run (naming the run as it was typed, so a run of a few tests reads as that)
- that the latest run failed
- that nothing has been tested

A run piped through another command is judged by the runner's own counts, not how the pipe exited.

The same line heads the Git panel's Review tab and the catch-up tour.

## Decisions

The Record's **Decisions** list what the session settled, which is often the only why a commit has:

- decisions: what was chosen, what was turned down, and why
- directions you gave
- work put off
- what was found out along the way: a cause, a limit, how something actually behaves. Only what a run, a read or a measurement showed, never a guess, and never from a turn a keep-going nudge started, whose words are paude's.

Only what will still hold and matter in a month is kept: not the state of the moment (tests passing, a clean tree, what's pushed), not a one-off action or the order of the work, not plans for things outside it.

### How they're read

Haiku reads each finished turn once, with what you sent while Claude worked and what you said next, since what Claude proposed is settled only when you agreed to it.

It runs as the session goes, from each prompt and each turn's end, not only when the panel is open, and a push Claude runs waits for it: once something was filed, the push is turned back with what each `amend!` added, to read and correct before it folds in, then to settle the stack first.

### Where it looks

Then it looks for each in the places things get recorded, in the repository its turn's work was in (the one most of the files it changed are in, else that of the turn before), which isn't always the one the session started in, and with what the session settled later: one a later one reverses or settles again is replaced, and never filed.

The places are:

- the commits since
- the project's CLAUDE.md and AGENTS.md
- your own CLAUDE.md, skills and commands
- the `.lld.md` design documents, a design document saying it only when one of its claims does, about its own code

### Filing into commits

What's recorded nowhere, paude files into the commit not pushed yet that changed the same files, once the turn is over: Claude rewrites that commit's whole message as an `amend!` that folds in at settling, without touching your staged or unstaged work.

Once that commit is pushed its message is final, and paude never makes a commit that changes no code: what explains it waits for the next commit not pushed yet that changes the same files, and goes into that one's message where it explains that change too. Commits from before this that end `Explains <sha>.` still show under the commit they explain.

paude knows which commits a turn made from a note it adds to each, on a local `refs/notes/paude` that git carries through amends and rebases.

### The project's other sessions

When a turn ends, paude also looks back over the project's other sessions, once each and whole, including ones from before it followed them: what they settled goes into the commits of their day, the first after the turn to change its files, or waits as above when those are pushed.

Nothing is filed while another session works in the same repository, or while any session's push runs, wherever it goes.

### Design documents

A decision that is design intent (never something found out, which is how the code is) goes into the design document it belongs in, and one that overrules a document's claim changes that claim:

1. Claude drafts the claim with a perspective that checks it.
2. lldtdd runs the document as it was and as drafted, beside your working tree in a checkout of its own.
3. The draft is committed only if a claim more passes and nothing else gets worse (against a document none of whose claims passed, only if the draft passes whole).

One the code doesn't hold, never built or overruled since, is marked as checked and nothing is written, though it may be filed into a commit meanwhile; it is tried again when the document or the code it describes changes.

A library the project depends on that is checked out beside it, in the same folder, offers its design documents too, but only for a rule of the library itself: what a project found about using it goes in as what the library does for anyone, naming no project, checked the same way in the library's own checkout.

This needs lldtdd installed in the project (or the project being lldtdd), and the document unchanged in your working tree.

### Questions

What it can't settle from the conversation or the change itself (which way was taken, whether it still holds, why), it asks you in the panel rather than guesses, and your answer goes into the message.

A question left a week unanswered lapses, and what it asked about stays out. A question about an earlier session shows in any of the project's sessions.

### What has no commit

What has no such commit leads the list. The owner can ask Claude to record one, and Claude picks where (the message of the commit it shaped, CLAUDE.md, the design document); anyone who can comment can set one aside as not worth it.

## Links

**Made** (the shapes button), under **Links**, gathers every link that came up in the session: in your prompts, Claude's replies, pages it fetched or searched, and the chat and comments, each with who brought it up and how often.

Haiku describes each one in a few words from what was said around it, once per link, in the background through your Claude login (until it has, the clearest sentence said about it shows).

![The Links panel: each link described, sorted into docs, tickets and the rest, with who brought it up](web-links.png)

- They're sorted into docs, tickets, repos, servers and the rest, the latest day first and the most mentioned first within a day.
- Pin the ones that matter, hide the noise.
- Links only a command printed are left out unless you ask for them, and the contents of files Claude read never count.

A project's page has the same list across its latest sessions, each link naming the sessions it came up in.

## Watch

A watch's session, a built-in one's or one of your own, has a **Watch** panel (the binoculars): whether the watch is on, what it found, and its settings. [Watching your pull requests](watching.md#watching-your-pull-requests) and [Watches of your own](watching.md#watches-of-your-own) say what each shows.

## Artifacts

The shapes button opens **Made**, whose **Artifacts** gather what the session made along the way, wherever it landed (Claude's scratchpad, `/tmp`, an ignored folder): screenshots, pages, scripts, data, docs.

They come from its transcript: files Claude wrote or looked at, and files its commands named, that are still there, were written once the session named them, and aren't tracked by git (those are its changes).

![The Artifacts panel: a chart drawn in place, the page that shows it and the script that drew it, each with what made it](web-artifacts.png)

Each says what it is and what it was for (Haiku writes it from what was said as it was made and, for a text file, how it begins), and:

- opens in the files panel, to edit wherever it landed as far as whoever opens it may (the reader says why when it can't: an invite that doesn't edit, or a file paude's user may not write; **Open** there shows a page or SVG as it is, in a sandbox, away from paude)
- downloads
- or copies its path

Images show a preview, and open over the page, fitted to the screen (press to see it at its own size; the arrow keys or a swipe step to the next).

A project's page lists what its sessions made, each with the session it came from. A guest sees only what's inside the project.

## Tasks

The checklist in a session's bar opens Tasks: **Checks**, **Running** and **Shared**. A project's page has Checks and Running in one panel.

### Checks

Checks lists the project's own commands that run and end, as checks and tests, builds, and other scripts:

- its package.json scripts (with the package manager its lockfile names)
- Makefile targets
- justfile recipes
- Cargo, Go and pytest checks

Each says how its last run went and when, and opens that run (its output streaming in while it runs; a test run shows its counts); its button runs it again.

A check or the tests can run **after turns**, after each of Claude's turns that edits files, so what they find stays current.

What the latest runs found wrong (`file:line` from compilers, linters and test failures) is folded under each task, errors open and warnings summed (most of them one rule, it says so), each opening its file at the line and all of a task's ready to attach to Claude's prompt.

### Running

Running lists the project's servers (its dev and start scripts), each up with the ports it serves on and whether they're shared, or a button to start it; then the session's other processes, with their memory and CPU, to stop any of them.

### Environment

Running, in Tasks, shows what the session's processes see in their environment, and what the project's `.env` files set, never sending a secret's value: a name that sounds secret, and every `.env` value, shows only its length.

## Shell

The shell button in the bar opens a shell in the session's folder, yours alone, which ends when you close it; for a session on another paude, opened from the universe, the shell runs there.

Select some output (on a phone, **Select**, then the first and last line) and **Attach selection** quotes it in Claude's prompt.

## Tours

### Catch me up

The route button first says what the tour is and asks. Taken, it tours what happened since this browser last had the session open (or the last ten turns): Haiku writes an overview and a stop for each turn, and where you steered is marked and told: a turn you stopped, the one that redirected it, a step you turned down.

The overview says:

- whether what changed was tested since
- what the tour leaves out: a prompt sent again, the earliest turns past the 25 a tour holds, or what came before the part of a long session it reads

Each stop scrolls the terminal to where that turn began, or, once it's older than what the terminal keeps, opens it in Activity.

Anyone in the session can take the tour, so it's handy for someone you've shared it with. A tour of the same turns is written once (the latest 50 tours are kept).

### Walk me through

The same kind of tour, of code. In the files panel, **Walk me through** on a file offers the whole file, the lines picked, or any of its functions, classes or types (from its outline). On any diff (a file's changes, a turn's, a commit's, the branch's, what's new since your review) it tours the change.

Haiku writes an overview and a stop for each part, in the order that explains it best rather than top to bottom; each stop picks its lines, in the file or the diff, with its explanation above them.

The overview says what the tour leaves out:

- stretches of the file or changes in the diff no stop is on
- what was too long to read
- any stop that pointed at lines that aren't there

Anyone who can read the project can take one; a tour of the same thing is written once (the latest 50 tours are kept).
