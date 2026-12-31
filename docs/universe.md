# The universe

The universe (the globe on the home page) shows all your work as one ship under way, space streaming past it, drawn in 8-bit pixels and lit from within. Lamps are warm where work goes on and dim where nothing does, and a deck pulses amber while a session there asks you something.

It's played rather than only watched: press anything aboard, and the bar along the bottom says what you can do to it.

![The universe: the ship under way, its engine firing at the stern, a machine for each project along the spine, workers at their desks on the bridge, two of them asking, and the bridge card with the ship's numbers lit across its top, its fuel, and what needs you](universe.png)

## The ship, stern to bow

The ship is laid out as one machine.

- **Engineering**, at the stern, has a reactor for each paude you use. Its engine's exhaust shows outside as long as its work is heavy, and sputters at a usage limit, with a countdown to the reset. Power runs down the spine from each reactor to the decks its sessions work in.
- **Fuel tanks** on the hull, one for each Claude account, feed the engines. Fuel runs down to them as fast as their sessions burn it. A tank's level is an estimate against its size, as measured the last time a limit was hit. Pressing a tank looks at engineering, whose card has every tank's gauges.
- **The service crew** are paude's own helpers (Haiku's tours and decisions, commit messages, keep-warm pings), berthed beside the engines and drawing on the same fuel. Each bot walks out to where its job is done.
- **The shared systems** sit off the spine: reading files, the web (with a dish and a mast on the hull for each MCP server), editing and commands. Each has a gauge of how much it's been used and a lamp when some of that failed. What it spent lies on its floor, each piece one of its latest uses, and its console opens a log of them: the files read or edited and the commands run, each failure marked. An animated pathway runs from it to each desk using it.
- **Each project** is a machine built into its own section of hull, the spine running through it, plated in the project's color with its name on the belly. Idle projects are small sealed sections.
- **Each session** is a worker jacked into its project's machine at a port above or below the spine, its screen on the machine beside it, whichever machine runs it. Its monitor shows the session's real screen: press it and the terminal opens right there, live, to type into. A terminal that's off opens its last reply beside it instead, under the whole prompt it answered, to read or wake it with, and leaves the view and the card where they were; along its top, its side panel's sections (git, files, tasks and the rest), each opening the panel on it. Cards, hovered or pressed, keep clear of the side panel as of the screen's edge. A hovered one sits below and right of the pointer, and crosses to its other side near the bottom or right edge, so it never covers what's pointed at.
- **The changes room** is where each checkout's changes and unpushed commits stack.
- **Shipping** is where a hauler carries a push away, and an open pull request waits as a pod lit by its checks. Pods pushed together drop out of the hold as they stood in it, then fall in as a wedge once they're clear of the hull.
- **The bridge** (watching), at the bow, has a scanner sweeping for any paude you're logged into but can't reach.

When sessions coming and going move a project's desks on the bridge, its island folds its terminals away and sinks into the floor. Its outline, in the project's color, runs under the floor to its new place, and it rises there. Those sat at it walk over, round the other islands, and wait behind it until it's up.

## What a desk shows

Each desk carries its session's own signals:

| You see                         | It means                                                      |
| ------------------------------- | ------------------------------------------------------------- |
| Lamps                           | its todos                                                     |
| Sparks and smoke                | a tool failed                                                 |
| Hazard tape, or a blueprint     | its permission mode                                           |
| Steam                           | a turn running long                                           |
| Frost                           | Claude's cache of it has gone cold                            |
| A cube carted to the recycler   | it compacted                                                  |
| A pip                           | its model                                                     |
| A comm unit at its temple       | it has started other sessions; it's in its own color          |
| An antenna on its terminal      | another started it: lit in that one's color, dark once gone   |
| A mug of coffee, or a giant cup | kept warm, or keeps going                                     |
| Sat on the floor at a laptop    | short-lived, deleted once its cache lets go                   |
| A pennant                       | its branch                                                    |
| Units humming behind it         | what the session runs; an antenna is lit for a port it shares |
| Pins on its monitor             | open comments                                                 |
| A speech bubble                 | whoever spoke lately                                          |
| A small grey before it          | a subagent out, with what it was sent to do                   |

Papers pile up on it too.

Pointing at a grey gives a glance at its session. A glance opens once the pointer rests on what it's for, a little under half a second from when it got there, however it twitches on it, and sooner while one is open or has just closed, so passing over things on the way somewhere opens nothing while moving along a row reads each in turn. One open holds across the gap between two things rather than closing to open the next. The glance shows the grey's portrait, drawn as it stands, its skull as full as its context, with a light for what it's doing: pulsing at work, blinking when it needs you, red when a usage limit holds it, and dark once stopped. Under that are its gauges:

- **context**, lit for what is left as the fuel and cache gauges are, with a mark where a quarter is left and the skull swells. It's measured against the window Claude Code holds the session to, which can be less than its model's whole window (Claude Code keeps each model's cap in its `.claude.json`)
- **cache**, which drains on its own as the cache's time runs out
- **kept warm** (or keeps going, or fabled), what's left of the hours it's kept for, which drain on their own and fill again with each prompt of yours, amber under a fifth
- **todos**, a pip each, the one under way lit amber

The glance adds what the session is doing, what's in its way, and what it has left to ship. Pressing the grey gives its whole card beside the room: the same gauges, then everything else about it, and its verbs.

The bridge's card leads with the ship's numbers: at work, needing you, and commits to push. Under them is a fuel gauge for each of the account's limits as `/usage` tells them, the 5 hours, the week and each model's week. Each gauge shows what's left, warns under a fifth, and is alarmed once a limit is in force. Where the limits aren't known, the gauge is paude's estimate of the tank, or striped until a limit first measures it, saying meanwhile what's been burned in the last five hours and how fast. Engineering's card and each tank's glance show the same gauges.

The rest of the ship's cards carry instruments of their own:

- A deck's card counts its sessions, its files changed and its commits to push, with what it's written in, its size and its age under its name. A light shows how its machine runs: pulsing at work, blinking when something there needs you, dark when nobody's at it. Its crew stands in a row, a grey for each of its sessions with its own light; in its card, pressing one goes to that session as pressing its grey does. A bar of what it's made of has a segment for each top-level folder, as wide as its share of the files, in the same language colors as the bands across its machine's modules. Last comes its commits today and this week, and when the last one came, and, on more than one machine, how many of its sessions each has.
- A terminal's card is a small green screen. Its latest prompt from a person (not a keep-going nudge, nor Claude Code's notice that a background task finished) is a band across the top. Under it, the end of the reply that answers it and when that came; while Claude is still at work on it, a cursor on what it's doing now instead, and with nothing answering it yet, where the session stands: waiting for you, ready, held by a usage limit or off.
- The lounge's card has its resting sessions as a crew, each pressable in its card.
- A speech bubble's glance is the chat's last lines, each under its writer's name in their suit's color, Claude's set apart and a line sent to Claude marked, with how many comments are still open.
- Every card about a project's things, a session, its subagents, its terminal, its rack, its cargo or its pull request, is bordered in the project's color, with the project's icon beside its name. Where a card lists things from more than one project (the bridge's, the hold's), each is named in its own project's color, and the lounge's crew each stand on a stripe of theirs.
- The transporter's card lists the other ships, each in its color with what needs you there, what's new and what's at work counted; in its card, pressing one picks it to beam to.
- Someone aboard has the sessions they're in as a crew, each on a stripe of its project's color, and the last thing they said in any of them. Pressing them opens that chat, or the chat of the one session they're in, or asks which of theirs.
- Someone aboard is drawn in their suit in their own color, a subagent as its small grey, and a Fable monitor as itself, with a light for what its session is doing.
- A machine's card lights by its sessions, red while a usage limit holds them, and counts those running and at work; a cabinet's lights by whether it's on and played. A cabinet wears its game's icon, on its side art and its card, or where the game has none (or its hub won't give it), its project's.
- A QA bench has a pip for each session's verdict: teal tested since its changes, amber changed since, red failing.
- paude's own jobs, the other ships and the airlock count what they hold.
- A room says what's in it now, with what it's for in a line under its name: the hold counts its repositories, what's changed and what's to push; shipping, the pushes leaving and the pull requests waiting for review; the materializer, whether a session is on its way; engineering, each machine; the uplinks, each MCP server reached; the transporter, the other ships.
- A count at nothing is dimmed, so the ones that hold something stand out.
- A system nobody has used in the last ten minutes says that once, rather than counting nothing each way.
- A room's, a deck's or an engine's glance says that pressing it brings its card, until you've pressed one for its card once; after that it's left unsaid.
- A pod's card is its launch: a lamp for each step between it and leaving (commit, test, push, and off the trunk, review), lit done, to do, failing or under way, with the next step in words; its weight, the lines all it would ship adds and removes; and its manifest, a crate for each commit to push and a sheet for each file changed, with its lines. Under its name, its branch and how long its oldest work has waited. Pressed, it opens its launch control, the one card it has: the pod drawn with its crates and sheets, its card's lamps and manifest, and **Launch** (l), which does the next step from there. Loose files are staged, Claude writes the message and they're committed; the tests are asked of the session working there (or their fixing, when they fail); the commits are pushed, and the tug takes them; off the trunk, the pull request is opened in its git. **Push anyway** (p) pushes ahead of the tests; **Changes** (g) opens the diff of all it would ship, committed or not, new files too, with its git on its own repository a tab away: in its session's side panel, or with no session working there, in a side panel of the checkout's own git and files (on whichever paude it is, and for a repository nested in the project's folder too), the launch control staying beside it; **s** goes to that session. With no session working there, it can be handed to a new one, started in its checkout with the job written out and its terminal opened once it's aboard: **Review and push** (r), **Finish it** (f, while files are loose), or **Revert it** (v), which lists what it would lose and waits for a yes first; its card says no session works there. A session, its pod, its project's machine and its engine are found from each other: pointing at or pressing a session or a pod puts still amber brackets round the rest (a session's pod, a pod's sessions, and the machine and the engine's reactor of either), a machine round its pods and its engines (its greys are on its card, not bracketed one by one), and an engine round the machines of the projects it runs. A session's lineage on the same paude lights up rather than being bracketed: the comm unit of the session that started it and the antennas of those it started pulse in their color, and its own comm unit or antenna with them. Each of their cards has a row of what it's linked to, each drawn small over its name (the pod, its greys, the machine, the engine, and a session's lineage: which started it and which it started; a machine's names its engines only when the ship has more than one), and pressed, each turns the card into that one's; a session's card shows its pod's launch lamps too, and **Its pod** (q) goes to it, as a pod's **s** goes back. Another paude's pod is launched there. A pod left waiting shows it: dust settles on it after a day, cobwebs after three, rust after a week, by its oldest unpushed commit or the file changed longest ago.
- A pull request's pod has a pip for each check: red failing, amber running, teal passing.
- A shared system's card draws its uses minute by minute over the last ten, amber when some failed.
- The connection to another paude shows bars of signal by how fast it answers. One that stops answering, as through a restart, keeps its crew aboard as last seen for three minutes before its engine is taken off the ship.

![A session's card beside its grey on the bridge: its portrait and light, its context and cache gauges, then what it's doing, its branch and changes, and its verbs](universe-card.png)

![A terminal's glance: the question Sam asked as a band across the green glass, then the start of Claude's answer and when it came](universe-terminal.png)

A fabled session's monitor stands behind it: a taller grey of another strain, brought to the airlock by a long dark craft of Fable's livery and walked to its place. It's walked back to the airlock, where such a craft comes for it, when the session stops being fabled or is deleted. When the session stops to ask you something, the monitor takes it in for a moment with its skull aglow, then raises an arm to point at the terminal. It jabs at the terminal for a few seconds each time it prompts the session.

Two greys whose sessions both have edits of their own in a file not yet committed glare at each other: an anger mark on each and a spark crackling between them. It's where their work would collide, and paude says so to each: the one that edits the file is told at once who else is changing it, to read that change and keep clear of it or ask you, and the other is told at its next step. Told, they're working it out: the anger goes, and the spark settles into a calm dotted line with a word passing each way along it. If it's still on ten minutes after, or one of them stops to ask for you, it's stuck: the anger blinks, the spark runs thick and red, and a warning sign stands over it, as it's yours to settle. Each one's card says who it's glaring at, working it out with or stuck with, over which files, a glance too. Pointing at the arc says the same of the pair, and pressing it opens the clash's card, as picking just the two does, where you settle it:

- **Let one have it**: you say who has the file. The other takes its own edits back out, goes on with the rest of its work, and is told once the first one's change is committed or gone, so it can make its own on top.
- **Split them**: you say who moves. paude makes it a worktree, on a branch of its own from the commit they're both on, and it takes its uncommitted changes there and goes on, its conversation kept. A session started before paude could do this asks you once before it goes in.

Stopped sessions walk to the lounge to watch TV with a beer, the empties piling up the longer they sit, until they're woken or put away. A new prompt, from the materializer or a deck, is placed as it is from home: the new session's worker is made in the materializer and walks to its desk.

## What the work makes

What the work makes leaves its module. A reply flies forward to the bridge, a changed file rides to the hold, and each deck's QA bench lights by whether what changed was tested since. Where the latest test run failed, the bench (or the machine's test light) smokes: a wisp at first, thicker and taller over half an hour, and on fire once it has failed for an hour, counted from the first run to fail after the last to pass. Space streams past faster the faster the ship burns its fuel.

The ship itself is its health at a glance: each terminal shows on its screen whether its session is at work, waiting for you or has news, the tanks show the fuel, and the hold carries a pod for every repository with work not yet pushed. The bridge's card counts the same in big numbers. **Projects** lists every project, the untouched ones too, to start a session in; another paude's is started there from here. What needs you is listed at the top and marked at any zoom, and a reply opens right there to read and answer.

## Your ship's color

The ship's color comes from its name, and no two ships of your fleet share one. It runs through the ship outside and in, so which ship you're aboard reads from any room:

- its plating leans its way: its fins, keel, bay doors, and the project machinery outside with it
- its fins are striped in it, as its hull is, and its canopy is framed in it
- a band on every girder, and a line along every deck's front edge
- the bridge is signed with the ship's name, and its panel bordered in the color
- the transporter's console has a light in each other ship's color

Beaming out, the beam is the color of the ship you're going to; beaming in, the color of the one you've arrived on.

## Flying it

You fly from the bridge, with the sessions you watch on its screens and a camera lit over each. A guest stays by the one session they were invited to: seated beside its grey if they pair, looking in from the front of its deck otherwise. Nobody stands over a screen, a grey or a rack: where an island's seats are packed, they stand at the nearest place along its row with room, and on a row with no room left, beside each other.

Pressing a worker, a deck, the bridge or an engine selects it, and its card gives what can be done to it, each on a key. Pressing a project's machine or any of its islands selects the project: brackets go round its machine and each of its islands, and the conduit joining them is edged in white over the others. A session's verbs come in rows: talking to it (reply, its terminal, chat, people), its work (git, files, tasks and the rest of its panels, each saying what it holds when pointed at), then how the ship keeps it (watching, its lifetime, opening it), with Delete last and apart in red. A session's side panel and its reply card have a trash can beside their close, for the owner, to delete it from there too. A key means the same on every card it's on: **w** watches a session or a whole project, **h** lists the sessions of what's pressed, **n** starts a prompt. **Tab** goes to the next thing needing you.

The speaker in the bar turns the ship's sounds on and off; they start off, and stay as you leave them. Nothing on the ship sounds that you can't see happening: the sounds are its machinery's as it moves, heard from where it is on the screen, left to right, and quieter off it. The tube gives a short draw as a part goes into it from a desk, and a pop as it comes out of the hopper; the crane's motor hums along the gantry while it carries a part or presses a commit, and the press thumps down; the bay doors unlatch, rumble open and shut with a thud as a pod drops out of the hold and the tug leaves and comes home; the tug's thrusters roar for its flight, a shuttle's as it comes and goes, its docking tube whirs out and back, and the airlock's hatch hisses as someone passes. At a seat, a terminal beeps as its session starts asking for you, a skull squeezes as its context is compacted, sparks crackle from a failed tool or two sessions starting on the same file, and a lounger's can clinks onto its pile. Only the ship you're aboard is heard, and the same sound again within moments is left out.

The view stays where you dragged or zoomed it, and flies only when asked: **Look closer** (on every panel, and on **z**), Escape, the transporter, or arriving on a ship. The bar's zoom buttons, and the **+** and **-** keys, zoom a step in or out about the middle of the view.

- **A session's verbs** open its own panels, docked at the side, the same ones as on its page: git with commit, push and pull requests, files and diffs, chat and comments, the people invited, tasks with what's shared, what it made, its record, a shell and the rest. Opening one puts away the card about what's looked at; pressing something on the ship while it's open brings the card back beside it, on a screen wide enough to still show some of the ship between them.
- **The ship's things** open theirs: the cargo its changes, a pull request's pod its review, a speech bubble the chat, and, for the owner, a reactor its machine's own files and a shell in its home folder (another paude's through this one).
- **A deck's verbs** list its sessions and what they brought up and made.
- **The bridge's verbs** list every session on every paude, to read and wake an old one right there, add a folder as a project and start in it, make a new arcade game (**g**, on the materializer too), and open the [watches](watching.md#the-list-of-watches) at the side (**w**), to turn on and off and see what each found.

The card closes with its X (or Escape), which puts the bridge's away until the bridge is pressed; its keys still work while it's away. On a window too narrow for the bridge's card beside the whole ship, it starts put away.

On a phone, one drawer up from the bottom holds the card, the reply cards and the docked panels; drag its handle to make it taller. One finger pans and two pinch to zoom.

A paude too old for the universe still comes aboard with its sessions and projects, and says to update it to see everything.

A frame the view can't draw costs only that frame: the view carries on, and what threw goes to paude's log (the owner's view), once for each way it fails.
