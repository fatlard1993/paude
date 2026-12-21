# In the terminal

This page covers paude inside a terminal session: the box and its keys, the reader and its keys, diffs, your editor, and kitty's niceties.

## Opening the box

Inside a session everything goes to Claude except **Ctrl+]** (**Cmd+]** on a Mac, in a terminal that passes it on, such as kitty), which floats the box over Claude's screen. Claude keeps working behind it. **Ctrl+Z** goes nowhere, here or in the browser: Claude would suspend itself on it, waiting for an `fg` from a shell it doesn't have. **Ctrl+G**, Claude's key for writing the prompt in an editor, opens a terminal editor on Claude's screen, chosen as the box's **e** chooses one, so anyone attached can see it and close it, never a desktop editor on paude's machine.

A terminal that keeps **Cmd+]** for itself (iTerm2, Ghostty) can be set to send **Ctrl+]** (the byte `0x1d`) for it instead.

The box's top line says how long the session lasts, whether you watch it, and whether Claude's cache still holds it.

![The box over a session: how long it lasts and its cache, who's here, the chat, an open comment, and its keys](terminal-box.png)

## The box's keys

| Key |  |
| --- | --- |
| **c** | chat |
| **m** | comment on your selection (Shift+drag over Claude's output first; on macOS, copy it) |
| **C** | ask Claude: typed into Claude as a prompt, its answer posted back in the chat |
| **1**-**9** | open a comment's thread (its keys are below) |
| **f** | the project's files, in the reader (below) |
| **t** | a terminal: a shell in the session's folder, for a few quick commands. **Ctrl+]** brings the box back over it: **a** quotes your selection in Claude's prompt, **k** ends it, **Esc** returns to it. It ends when you go back to Claude |
| **l** | links: the docs, tickets, repos and servers that came up, by kind; **Enter** opens one in your browser, **y** copies, **p** pins, **x** hides, **i** includes what only a command printed |
| **a** | artifacts: what the session made, wherever it landed; **Enter** reads it here (an image in place, where the terminal shows images), **o** saves it to `~/Downloads/paude` and opens it, **y** copies its path |
| **D** | decisions: what the session settled and where it's recorded, unrecorded first; **a** answers what paude asks to file one into its commit, **w** asks Claude to record one, **x** sets one aside |
| **h** | activity: whether what changed was tested since, then Claude's turns, newest first; **Enter** shows a turn's steps, where **Enter** opens a step's file and **c** shows what the turn changed |
| **g** | git: status, history, branches, the pull request and the commits not pushed, a tab each; **Enter** on a changed file or a commit shows its diff, **s** settles what was filed into the commits not pushed |
| **p** | shared: the services, files and sites the session shares; **Enter** opens one in your browser |
| **u** | catch me up: says what the tour is and asks; taken, an overview (with whether what changed was tested since, and what the tour leaves out), then a stop per turn (**→** and **←**), each marked where someone stopped Claude, redirected it or turned down a step |
| **w** | watch the session, or stop |
| **L** | how long the session lasts (the owner's): ordinary, kept warm, keeps going or short-lived, and **Put back** for the last switch while it still can be |
| **s**, **d** | switch session, detach |
| **Esc** | back to Claude |

![The box's artifacts: what the session made, each described, a key from reading it here](terminal-artifacts.png)

### In a comment's thread

| Key                 |                                                                      |
| ------------------- | -------------------------------------------------------------------- |
| **o**               | opens the lines it's on (in the diff it was written in, or the file) |
| **r**               | replies                                                              |
| **A**               | asks Claude (its answer lands in the thread)                         |
| **x**               | resolves (or reopens)                                                |
| **+** then a number | reacts                                                               |
| **D** twice         | deletes it                                                           |

## The reader

**f** opens the reader on the project's files.

- **Moving:** arrows (or **j**/**k**) move and **Enter** opens.
- **Finding:** **/** finds a file by name, and **?** searches contents. **Alt+C**, **Alt+W** and **Alt+R** toggle match case, whole word and regex, as in VS Code, and **Tab** moves to the files to include and exclude.
- **Changes:** **c** lists them: what Claude proposes, what changed since the last commit (the tree marks those files M, A, D, R or U, as VS Code does), and what each of Claude's turns changed.
- **Showing:** code is highlighted and markdown is rendered (**m** shows the source; the choice is remembered). In kitty, WezTerm or Ghostty, images show in place.

![The reader in the terminal, partway through a walk-through of a file](terminal-files.png)

### Keys in a file

| Key | In a file |
| --- | --- |
| **v** | mark lines from the cursor |
| **a** | attach the marked lines, or the whole file, to Claude's prompt (nothing is sent until you press Enter) |
| **M** | comment on the marked lines, or the line the cursor is on; a blue bar marks lines open comments are on |
| **y** | copy them to your clipboard |
| **z** | full screen |
| **e** | edit it in your editor, in the terminal; quitting the editor comes back here with the file reloaded |
| **c** | its changes, if it has any |
| **w** | walk me through: a tour of the marked lines, or the whole file; **→** and **←** step through it, each stop marking its lines, and **Esc** (or leaving the file) ends it |

## Diffs

| Key | In a diff |
| --- | --- |
| **v** | marks lines |
| **a** | attaches the marked lines (or all of it) as a diff |
| **M** | comments on them (marked in one file; from a removed line into the lines that replaced it, the comment is on both) |
| **y** | copies |
| **o** | opens the file under the cursor |
| **s** | switches between side by side (where the box is wide enough) and unified |
| **w** | walks you through the change |
| **O** | changes the order a diff of several files reads in (reading order, largest change first, alphabetical, by function) |

A folded generated file opens with **Enter**, or by itself when a comment in it is opened.

## Your editor

**e** uses `$PAUDE_EDITOR`, `$VISUAL` or `$EDITOR` when it names an editor that runs in a terminal, and otherwise the first of nvim, vim, nano and vi that's installed.

## In kitty

In kitty, an attached session tints the window with the session's color, as in the browser, and puts the window's own colors back on leaving.

## A session that won't start

A session that won't start (its folder gone, Claude Code missing) says why instead of waiting.

## Your name and logging out

- `PAUDE_NAME` sets the name others see (default: your username).
- `paude logout` revokes this machine's token on the server.
