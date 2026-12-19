# Arcade

A game built with Claude by tapping and talking, for anyone who would rather do that than read a terminal, at any age. The game being built is on one side, the talk with Claude on the other, in big type, read aloud by the browser, answered by tapping a choice or by talking into the microphone, with no terminal anywhere.

![The arcade: Frog Hop on one side, and on the other Claude asking what should happen next, with three choices to tap: a frog, a star, or more ideas](arcade.png)

This page covers starting a game, how Claude builds it, putting a change back, the arcade page, voice and listening, giving someone their own arcade, how games are hosted, stewards for fabled sessions, and the framework games are made from.

## Starting a game

Arcade is a choice on any prompt: the home prompt and the universe's each have an **Arcade** chip (how Claude writes: plain text, simple and read aloud, or spoken). With it on, wherever the prompt goes (a session it carries on, a new session in a project) opens in the arcade.

It also offers **A new game**, the prompt as its idea, or none, for a brainstorm:

1. Claude asks what they love
2. then what they want to do in it
3. offers three small games that fit
4. and finds a name with them

Each is a picture question, and Claude writes what they landed on into the game's marker.

A new game makes a project from [web-game-framework](https://github.com/fatlard1993/web-game-framework)'s scaffold: a small multiplayer game on `@vanilla-bean/components`, with a lobby anyone on the network can join from a phone.

## How Claude builds it

### What Claude is told

Claude starts in it told:

- who it's building with
- the idea they started with
- how to talk with them
- for a game with no name yet, to find one together once the idea is clear

This lives in `.paude-arcade.md` in the project, written again from the game's marker whenever Claude starts there, and imported by `CLAUDE.local.md`, which is yours to add to.

Claude ends each turn asking what should happen next, with two to four emoji choices.

Its rules also say how to choose what to offer next:

- what the player typed is their answer
- a choice passed over twice is dropped
- after a complaint, the choices are about fixing it

They also say that the house's hosted copy, on a port from 4100 up, is paude's, not Claude's to test or restart.

### What Claude may do

The project gets a `.claude/settings.json` that runs Claude in auto mode, equipped to do the whole job without asking:

- read and edit anything in the game
- run shell commands, tests and builds
- add packages
- curl the running server
- look things up on the web

Only what reaches past the game is refused: root, a push, history rewritten, the disk wiped.

Nobody sits at an arcade to answer a permission prompt, so a hook turns back any prompt that would still appear, at once, with word to find another way, and the turn carries on. Claude's questions to the person aren't held up by it.

### The game live as it's built

The game's dev server runs as the project's `dev` task and shows live in the arcade, reloading as Claude saves.

The game's server restarts itself each time a file is saved, at a port paude keeps for that game, so a change is live the moment it's saved and Claude never needs anyone to restart it.

### Looking before saying it works

Claude looks at what it made before saying it works. `$PAUDE_LOOK`, in every session, opens a page in a headless Chrome at a phone's size and a computer's, taps and types as told, and gives back:

- screenshots
- the frame rate
- anything that went wrong

## Putting a change back

Every turn Claude takes in an arcade is kept as one commit named for the answer or words that started it. It's made when Claude asks its next question: an arcade's turn ends at the question, since Claude Code's own end of turn never comes while a question waits. A turn that ends without a question is sent back once to ask one, so there's always something to tap.

So **Put it back** (beside the status) undoes Claude's last change with one tap, as a new commit, and tells Claude so.

- A turn in which Claude made commits of its own is put back whole, its commits with it, in one.
- The scaffold's first commit is left alone.
- A project with no repository of its own is made one when it comes into the arcade (a session switched in, or the project brought in), its files as they were its first commit, so there's always something to put back to.

A choice tapped, or words typed in answer to a question, shows in the log as the player's own, drawn from the transcript's record of the answer so it's there after a reload too. The latest choice has **Pick again**: the game put back and Claude asked to ask again.

For the owner the status row also holds **Restart Claude**, which ends Claude and resumes it in the same conversation with its rules read fresh, for a stuck one or new rules.

## Kept warm and keeps going

An arcade kept warm or kept going works as any session does, though its turns end on a question rather than at the prompt box:

| Lifetime | In an arcade |
| --- | --- |
| Kept warm | the keep-warm ping goes into the question's field for words, asking for the same question again (and stays out of the talk) |
| Keeps going | answers the question for them once it has waited a minute unanswered, Haiku picking the choice that best carries on what they asked for (or none, for a choice only they can make), marked as paude's pick |

Every answer asks for keeping house alongside the change (tests, README.md and IDEA.md current, a look at the page), and every fourth in a row is a housekeeping pass of its own. An answer of a person's starts the count over, and fifty in a row wait for them.

## The arcade page

### The loop

The arcade page plays in a loop:

1. a change asked for
2. Claude's word on it read out
3. then the talk folds away and the game has the whole screen
4. until the big **Change the game** button in the bar brings the talk back and reads the choices again

A page opened with a question already up starts in the game, nothing read until that button is pressed. Words sent while Claude is still working keep the question that turn ends with from being shown, since they're about to interrupt it.

### Reading aloud and choosing

What Claude writes is read aloud with each word lit as it's said, emoji named (🚀 is "rocket"), and its questions are read with each choice lit in turn.

A choice tapped opens to confirm: its picture and words, and what it would do read out. Then:

| Button | What it does |
| --- | --- |
| green **Yes, do it** | confirms it |
| red **Not that one** | drops it from the list and reads what's left |
| **Yes, and…** | under them: takes the choice with words of their own added, said or typed next, the two going in together as the answer |

Every question ends with **🎲 More ideas** (read as "or more ideas", since it's the page's, not Claude's), which asks Claude for a fresh set. Words said while a question is up answer it.

Reading aloud and listening are this paude's own voice and ear when it has a key (see [Voice and listening](#voice-and-listening)), and the browser's otherwise. The voice and text size are per device, from the bar.

### Another window on a session

The arcade is another window on an ordinary session: for a session that is an arcade, the gamepad in its bar opens it, and the session's own page is a button away for the owner.

For those sessions the ship has the same two parts as panels of the session's dock, **Arcade** (e) and **Output** (v), so the game can be played from the universe with the grey at work in view. The arcade's rocket button goes there.

Output is every session's, not only an arcade's: on a session's page (its play button) and in its dock in the universe, it shows the page the session serves, live, or else what Claude changed. Outside the arcade a dev server that's down waits for its Start button rather than starting by itself.

### Handing it to someone on their own device

To hand it to someone on their own device, make a **Play** invite in **People**: that browser gets the arcade and nothing else of the session.

## Voice and listening

For the better voice, give the server an [ElevenLabs](https://elevenlabs.io) key.

| Setting | Where it goes | Otherwise |
| --- | --- | --- |
| The key | `ELEVENLABS_API_KEY` in the server's environment, `~/.config/elevenlabs/key` (one key for every tool on the machine), or `~/.config/paude/server.json` as `{ "elevenLabs": { "apiKey": "..." } }` | the browser's own |
| The voice | beside it in `~/.config/paude/server.json`: `{ "elevenLabs": { "voiceId": "..." } }` | Rachel |
| The model | beside it in `~/.config/paude/server.json`: `{ "elevenLabs": { "modelId": "..." } }` | `eleven_flash_v2_5` |

### Speaking

The key never leaves the server: the page asks it for each line, the audio is kept under the data folder so a line played again costs nothing, and the voice's timings light each word as it's said.

### Lines a game says aloud

A game's own server can have lines said aloud as it's played (a verse a player wrote, a narrator). It posts the words to the address paude gives it and gets the MP3 back:

- `PAUDE_SPEECH` in its dev server's environment
- a `.paude-speech` file beside it, for the house's copy

The key never leaves paude, each line is said once and cached, and each game gets 20,000 new characters a day.

### Listening

The same key hears: the microphone records until the talking stops and the server transcribes it (Scribe), which works in every browser with a microphone.

The microphone is beside every box a prompt is typed in:

- the home page's and a project's
- a session's chat
- the universe's reply
- in a session's bar, to speak into Claude's prompt

Without a key, the browser's own recognition stands in where it has one.

## Giving someone their own arcade

Anyone can have an arcade of their own: **Give someone their own arcade**, on the home page's arcade card, makes a link for them by name and how they read.

Opened once on their device, it keeps them logged in (for years, until it's taken back on that same card) to an arcade of just their games:

- each the one session it's always been, opened where they left it
- Claude compacting it as it grows
- a button to make a new one

They see nothing else of paude.

## Hosting games

Every arcade game is hosted by [web-game-mother-hub](https://github.com/fatlard1993/web-game-mother-hub) without anyone asking:

- when it's made
- again about ten minutes after each spell of building goes quiet (waiting, while anyone's playing the house's copy, for them to go)
- for one made before, when paude starts

The house button in the arcade's bar (the owner's alone) brings the house's copy up to now, even under whoever's playing it, and brings back a game that was forgotten in the hub.

What paude knows of each game's hosting is kept in `arcade-hosting.json` under its data, not in the game's repo.

### What the hub does

The hub hosts it: building it, running it, naming it on the LAN where the machine names things, and letting it be turned on and off, updated, reset and opened to the internet from there.

### Using a hub of your own

Wire this paude to a hub in `~/.config/paude/server.json`:

```json
{ "arcade": { "hub": { "url": "https://hub.home", "token": "<its MOTHER_HUB_TOKEN>" } } }
```

The game is then hosted there: in place when the hub is on this machine and sees the game's folder, or sent as a git bundle when it isn't.

### paude's own copy of the hub

Given no hub, paude runs a copy of its own and hosts there:

- on port 8046
- its token in `mother-hub-token` under paude's data, which is also its password

Settings for that copy go in `"arcade": { "hubSettings": { "MOTHER_HUB_PUBLIC_HOST": "...", "MOTHER_HUB_VPS_HOST": "local" } }`.

## Stewards for fabled sessions

### A fabled arcade

A fabled arcade does more with its monitor, the one Fable conversation that has followed the whole run.

Away, the monitor answers the question rather than Haiku, as the player would: one of the choices, or, knowing what they loved, typed past and complained of, none of them and what to do instead.

And it's the game's steward. It keeps README.md, IDEA.md and docs/ (the game's face, its design and its identity), which the building Claude is told once to leave to it.

Once the session has been quiet a few minutes (keep-warm's clock, a ping not counting) it takes a turn of its own:

- it plays the game as someone new would with the look tool, at a phone's size and a computer's
- runs the tests
- brings its files up to date
- checks the turns since against what the game is meant to be

It may edit only its files and run only the tests and the look tool, since the building Claude may be working meanwhile. What it changes is committed on its own, and what it finds for the building Claude rides along with the next prompt or answer.

### Any other fabled session

Any other fabled session gets a steward of its own kind for the quiet, one that changes nothing in the project, since it's yours and you may be back any moment, and decides nothing for you.

When keep-going stopped because the next step waits on you, the steward drafts your answer in the session's chat:

- what you're being asked
- each option as it stands in the code (what it touches, what it costs, what it rules out)
- the one it would pick and why

And it reviews the commits you haven't pushed, the ones it hasn't reviewed yet, as line comments on the session:

- bugs
- changes no test would catch the undoing of
- the same fault left elsewhere
- a commit message that doesn't say what its diff does
- documents still telling the old story

Each is the Steward's, to read when you're back and send on to Claude if you agree; nothing leaves the machine.

## The framework

paude installs the framework pinned to a commit, and each game pins the same. `PAUDE_GAME_FRAMEWORK=/path/to/a/checkout` in the server's environment makes games from, and depending on, that checkout instead, for working on the scaffold itself.
