import os from 'os';
import path from 'path';

import xtermHeadless from '@xterm/headless';
import serializeAddon from '@xterm/addon-serialize';
import Log from '@vanilla-bean/log';

import { measureGraphemes } from '../../shared/graphemes';
import { sessionHue } from '../../shared/hues';
import inputKind, { FOCUS_IN } from '../../shared/inputKind';
import { terminalEditor } from '../../shared/terminalEditor';
import { setStatus, statusOf } from '../activity';
import { launchSettings } from '../arcadeSettings';
import { hookSettings, soundsAddress, startAddress } from '../hookSettings';
import { originPrompt, startAsking } from '../sessionStarts';
import { warmUntil } from '../keepWarm';
import { limitOf } from '../usageLimit';
import { pinnedName } from '../names';
import { markProcess } from '../processMarks';
import withoutSuspendKey from './suspendKey';
import parseTitle from './claudeTitle';
import untilCompact from './untilCompact';
import answerInWords from './answerInWords';
import readDialog from './dialog';
import readPromptDraft from './promptBox';
import { chooseByCursor } from './cursorChoice';
import { readResumeQuestion } from './resumeQuestion';
import { readStartQuestion } from './startQuestion';
import { TRUST_QUESTION } from './trust';
import { continueHeld, endHeld, heldCommand, heldModes, holdFolder, holdModes, releaseHeld } from './holder';

const log = new Log({ tag: 'sessions' });

const { Terminal } = xtermHeadless;
const { SerializeAddon } = serializeAddon;

const ESC = '\x1b';

// Nobody attached for this long: the prompt cache has expired anyway, so an idle process holds nothing worth keeping
// (unless it's kept warm)
const IDLE_EXIT_MS = 60 * 60 * 1000;
// A session still working or kept warm at that point gets this much longer, again and again, until it isn't
const BUSY_RECHECK_MS = 10 * 60 * 1000;
// How long the size is off by a row when a session taken back is asked to redraw, and how soon after
const REDRAW_NUDGE_MS = 300;
const SCROLLBACK_LINES = 5000;
// How soon after Claude draws the screen is looked at for what it asks as it starts or resumes, which no hook reports
const LOOK_MS = 200;
// How long a resumed session's prompt box has to have been up before anything is typed in: that question can follow it,
// and an Enter meant for the box would choose its first option
const BOX_SETTLE_MS = 1500;
// Someone who follows the feed instead of attaching is here while they keep reading it; this long without a read,
// they've gone
const READER_GONE_MS = 20 * 1000;
const SIZE_LIMITS = { cols: [20, 500], rows: [5, 200] };

// Markers a Claude Code process sets for its children, and a multiplexer's own markers. Passed on, they make each
// session think it's a subprocess of the paude's parent (and stop saving its transcript), or nested in tmux
// (where its title stops showing whether it's busy).
const INHERITED_MARKER =
	/^(CLAUDECODE|CLAUDE_PID|CLAUDE_CODE_(CHILD_SESSION|ENTRYPOINT|EXECPATH|MESSAGING_\w+|SESSION_\w+)|TMUX|TMUX_PANE|STY|COLUMNS|LINES)$/;

// Terminal modes the serializer doesn't carry, replayed after each snapshot so a joiner's terminal matches
// (mouse encoding, focus reports, bracketed paste, cursor keys and visibility)
const REPLAYED_MODES = new Set(['1', '25', '1000', '1002', '1003', '1004', '1006', '2004']);
// The alternate screen, which the serializer does carry, but which Claude enters only once, at its start
const ALTERNATE_SCREEN = '1049';
// What a held session keeps for the next server: every mode but the cursor's visibility, which Claude sets again with
// every draw
const HELD_MODE = mode => mode !== '25';
const MODE_CHANGE = new RegExp(`${ESC}\\[\\?([\\d;]+)([hl])`, 'g');

// What a paude gives a task it runs (tasks.js), plain output among them, when this paude is itself one: a dev paude
// run under another. Passed on, every terminal it opens is told it can't show color.
const TASK_MARKERS = new Set(['PAUDE_TASK', 'NO_COLOR', 'FORCE_COLOR', 'CI']);

export const sessionEnvironment = () =>
	Object.fromEntries(
		Object.entries(process.env).filter(
			([name]) => !INHERITED_MARKER.test(name) && !(process.env.PAUDE_TASK && TASK_MARKERS.has(name)),
		),
	);

const clientName = (name, fallback) =>
	String(name ?? '')
		.trim()
		.slice(0, 40) || fallback;

const clampSize = (value, [min, max]) => {
	const number = Math.round(Number(value));

	return Number.isFinite(number) ? Math.min(Math.max(number, min), max) : null;
};

const LOOK = path.join(import.meta.dir, '..', '..', 'bin', 'look.js');

const canDrive = client => client.role === 'owner' || client.role === 'drive';
// Who the session takes its size from: one who may type, with a screen of their own. A page's side connection for
// its chat and tasks (dock.js, the arcade's talk) has none, and taking it would leave no one sizing the session.
const canSize = client => canDrive(client) && Boolean(client.cols && client.rows);

const send = (socket, message) => socket.send(typeof message === 'string' ? message : JSON.stringify(message));

// One real Claude Code process per session, in a PTY. Every attached client (browser or terminal) sees the same
// screen; whoever typed last sets its size. A headless xterm mirrors the screen so late joiners start in sync.
export default class PtySession {
	clients = new Set();
	// Here without a socket: whoever reads the feed (a game's chat relaying the session), by who and from where
	readers = new Map();
	// The client whose size the session takes (the last to type), not the Drive role
	driver = null;
	busy = false;
	title = '';
	modes = new Map();
	ended = false;
	atQuestion = false;
	// Its prompt box has shown: past everything Claude Code asks first
	opened = false;
	// paude answers the folder's trust question for it (trust.js)
	trustsItself = false;
	boxSince = null;
	startedAt = Date.now();

	constructor({ id, cwd, resume, prompt, model, claudePath, onExit, adopt = false, title = '', setup = null }) {
		this.id = id;
		this.cwd = cwd;
		// What it was called when saved, until Claude names it again (it does only when the name changes)
		this.title = title;
		this.onExit = onExit;
		this.resuming = Boolean(resume);
		this.prompted = Boolean(prompt);
		this.cols = 100;
		this.rows = 30;
		this.decoder = new TextDecoder();

		this.mirror = new Terminal({
			cols: this.cols,
			rows: this.rows,
			scrollback: SCROLLBACK_LINES,
			allowProposedApi: true,
		});
		this.serializer = new SerializeAddon();
		this.mirror.loadAddon(this.serializer);
		measureGraphemes(this.mirror);
		// Taken back after a restart, the screen is in the modes Claude set for the last server, ahead of anything it draws
		if (adopt) this.restoreModes(heldModes(id));
		this.mirror.onTitleChange(terminalTitle => {
			const { busy, title } = parseTitle(terminalTitle);

			// The glyph alternates every second while busy; only a change in state or title is news
			if (busy === this.busy && title === this.title) return;

			this.busy = busy;
			this.title = title;
			this.broadcastPresence();
		});

		// The session's own settings and rules (`setup`, worked out by whoever starts it: an arcade's, or the watch's; a
		// project brought into the arcade is known from its marker even without that)
		const settings = hookSettings(setup ? (setup.settings ?? null) : launchSettings(cwd));
		// Its rules, and where a session started by another came from
		const appended = [setup?.systemPrompt, originPrompt(id)].filter(Boolean).join('\n\n');
		// `--` keeps a prompt that starts with a dash from being read as an option
		const args = [
			...(settings ? ['--settings', settings] : []),
			...(appended ? ['--append-system-prompt', appended] : []),
			...(model ? ['--model', model] : []),
			...(resume
				? ['--resume', resume === true ? id : resume]
				: ['--session-id', id, ...(prompt ? ['--', prompt] : [])]),
		];

		const sounds = soundsAddress(id);
		const starts = startAddress(id);
		const inherited = sessionEnvironment();
		const editor = terminalEditor(inherited, Bun.which);
		const env = {
			...inherited,
			// What Claude's Ctrl+G opens: one in the session's terminal, which anyone attached can see and close
			EDITOR: editor,
			VISUAL: editor,
			TERM: 'xterm-256color',
			COLORTERM: 'truecolor',
			PAUDE_SESSION: id,
			// Where an arcade's Claude asks for a game sound (refused for any other session)
			...(sounds && { PAUDE_SOUNDS: sounds }),
			// A look at a page as a player sees it: screenshots at a phone's size and a computer's, and what went wrong
			PAUDE_LOOK: LOOK,
			// Where its Claude asks to start another session (`paude start`), asked of the people in this one first
			...(starts && { PAUDE_START: starts }),
		};
		const held = heldCommand({ id, cwd, env, command: [claudePath, ...args] });

		this.held = Boolean(held);
		const command = held ?? [claudePath, ...args];

		// Taken back after a restart, it's in whatever state it was left in
		if (!adopt) setStatus(id, 'ready');

		this.process = Bun.spawn(command, {
			cwd: held ? os.homedir() : cwd,
			env,
			terminal: {
				cols: this.cols,
				rows: this.rows,
				data: (terminal, data) => this.output(data),
			},
		});

		if (!held) markProcess(this.process.pid, id);
		this.process.exited.then(() => this.exited());
		this.resetIdle();
		if (adopt) this.redrawSoon();
	}

	// Its Claude went into a worktree, or came back out: its files, changes and Git are that folder's from here
	movedTo(cwd) {
		this.cwd = cwd;
		holdFolder(this.id, cwd);
	}

	// Taken back after a restart, Claude has drawn nothing for this server to show, and the redraw dtach asks for on
	// attaching doesn't come (its size didn't change). A size that really changes, for a moment, has it draw it all.
	// Continued first, so one left suspended draws at all; once attached, as dtach keeps nothing drawn before that.
	redrawSoon() {
		setTimeout(() => {
			if (this.ended) return;
			continueHeld(this.id);
			this.process.terminal.resize(this.cols, this.rows - 1);
			setTimeout(() => !this.ended && this.process.terminal.resize(this.cols, this.rows), REDRAW_NUDGE_MS);
		}, REDRAW_NUDGE_MS);
	}

	// Clients first: the mirror and the mode tracking only matter to the next joiner, so they wait behind delivery
	output(data) {
		for (const client of this.clients) {
			if (client.pending) client.pending.push(data);
			else client.socket.send(data);
		}

		this.mirror.write(data);
		this.trackModes(data);
		this.look ??= setTimeout(() => {
			this.look = null;
			if (!this.ended) this.mirror.write('', () => !this.ended && this.noticeQuestion());
		}, LOOK_MS);
	}

	// Waiting for as long as a question is up, whatever is typed at it. Closed, no hook says so: Claude goes on to the
	// prompt it was started with, or is ready for one. Answers with the question, so whoever is told of it finds the
	// session waiting.
	noticeQuestion() {
		const asked = this.cursorQuestion();

		if (asked) setStatus(this.id, 'waiting');
		else if (this.atQuestion) setStatus(this.id, this.holdsPrompt() ? 'working' : 'ready');
		this.atQuestion = Boolean(asked);
		if (!asked && this.promptDraft() !== null) this.opened = true;

		return asked;
	}

	trackModes(data) {
		const text = this.decoder.decode(data, { stream: true });
		let held = false;

		for (const [, list, action] of text.matchAll(MODE_CHANGE)) {
			for (const mode of list.split(';')) {
				if (!(REPLAYED_MODES.has(mode) || mode === ALTERNATE_SCREEN) || this.modes.get(mode) === action) continue;

				this.modes.set(mode, action);
				held ||= HELD_MODE(mode);
			}
		}

		if (held) holdModes(this.id, Object.fromEntries([...this.modes].filter(([mode]) => HELD_MODE(mode))));
	}

	restoreModes(modes) {
		for (const [mode, action] of Object.entries(modes)) this.modes.set(mode, action);
		if (this.modes.get(ALTERNATE_SCREEN) === 'h') this.mirror.write(`${ESC}[?${ALTERNATE_SCREEN}h`);
	}

	attach(socket, { kind, label, name, role, cols, rows }) {
		const device = String(label ?? '').slice(0, 40) || 'someone';
		const client = {
			socket,
			kind: kind === 'terminal' ? 'terminal' : 'web',
			label: device,
			name: clientName(name, device),
			role,
			cols: clampSize(cols, SIZE_LIMITS.cols),
			rows: clampSize(rows, SIZE_LIMITS.rows),
		};

		this.clients.add(client);
		clearTimeout(this.idleTimer);

		if (!this.driver && canSize(client)) this.drive(client);
		else if (client.kind === 'terminal' && canDrive(client)) this.fitSize();

		this.reclaimSize();
		this.sendSnapshot(client);
		this.broadcastPresence();

		return client;
	}

	// The mirror parses asynchronously; output still queued when the snapshot is taken would be missing from it.
	// So the snapshot waits for the mirror to catch up, and output arriving meanwhile is held for this client.
	sendSnapshot(client) {
		client.pending = [];

		this.mirror.write('', () => {
			if (!this.clients.has(client)) return;

			const modes = [...this.modes]
				.filter(([mode]) => REPLAYED_MODES.has(mode))
				.map(([mode, action]) => `${ESC}[?${mode}${action}`)
				.join('');

			send(client.socket, {
				type: 'snapshot',
				cols: this.cols,
				rows: this.rows,
				data: this.serializer.serialize() + modes,
			});

			for (const data of client.pending) client.socket.send(data);
			client.pending = null;
		});
	}

	// A read of the feed, by someone saying who they are and from where; it keeps them here a while
	read(key, { identity, label, name, role }) {
		const known = this.readers.get(key);
		const device = String(label ?? '').slice(0, 40) || 'somewhere';
		const reader = { kind: 'feed', label: device, name: clientName(name, device), role, identity };

		clearTimeout(known?.timer);
		clearTimeout(this.idleTimer);
		reader.timer = setTimeout(() => this.unread(key), READER_GONE_MS);
		reader.timer.unref?.();
		this.readers.set(key, reader);

		if (known?.name !== reader.name || known?.label !== reader.label || known?.role !== reader.role) {
			this.broadcastPresence();
		}
	}

	unread(key) {
		this.readers.delete(key);

		if (this.ended) return;
		if (!this.clients.size && !this.readers.size) this.resetIdle();

		this.broadcastPresence();
	}

	broadcast(message) {
		for (const { socket } of this.clients) send(socket, message);
	}

	detach(client) {
		this.clients.delete(client);

		if (this.ended) return;

		if (this.driver === client) this.driver = [...this.clients].findLast(canSize) ?? null;
		this.fitSize();
		if (!this.clients.size && !this.readers.size) this.resetIdle();

		this.broadcastPresence();
	}

	// Every attached terminal answers Claude's queries; if answers claimed the size, two clients would take turns
	// resizing forever. Only the driver's answers reach Claude, and no answer or pointer report claims the size.
	// A terminal's focus-in does: that person just switched to it.
	input(client, typed) {
		const data = withoutSuspendKey(typed);

		if (!data) return;

		const kind = inputKind(data);
		const driving = this.driver === client;

		if (kind === 'reply' && !driving) return;

		if (!driving && canSize(client) && (kind === 'typing' || (client.kind === 'terminal' && data.includes(FOCUS_IN)))) {
			this.drive(client);
		}

		if (kind === 'typing') this.typedAt = Date.now();
		// Someone answered the question (or pressed Esc on it); hooks and the title say what follows
		if (kind === 'typing' && statusOf(this.id) === 'waiting') setStatus(this.id, 'working');

		this.process.terminal.write(data);
	}

	// Typed in by paude itself (a message from chat or comments), not by anyone attached
	typeIn(data) {
		this.process.terminal.write(data);
	}

	// The screen as it's drawn now, for someone to read without attaching: { cols, rows, lines }, blank rows at its foot
	// left off. Waits for what's arrived to be drawn.
	async screen() {
		await new Promise(drawn => this.mirror.write('', drawn));

		const { cols, rows } = this;
		const { active } = this.mirror.buffer;
		const lines = Array.from(
			{ length: rows },
			(_, row) =>
				active
					.getLine(active.baseY + row)
					?.translateToString(true)
					.trimEnd() ?? '',
		);

		return { cols, rows, lines: lines.slice(0, lines.findLastIndex(Boolean) + 1) };
	}

	// What's typed in Claude's prompt box now, from the screen paude keeps ('' for nothing, null for no box)
	promptDraft() {
		return readPromptDraft(this.mirror.buffer.active);
	}

	resumeQuestion() {
		return this.ended ? null : readResumeQuestion(this.mirror.buffer.active);
	}

	// What Claude Code asks before it takes a first prompt (whether to trust the folder, a project's MCP server), a
	// person's to answer; null once its prompt box has shown, or while paude answers it
	startQuestion() {
		if (this.ended || this.opened) return null;

		const asked = readStartQuestion(this.mirror.buffer.active, this.cols);

		return this.trustsItself && TRUST_QUESTION.test(asked?.question) ? null : asked;
	}

	// The question up now that is answered by moving a cursor, not by a number
	cursorQuestion() {
		return this.resumeQuestion() ?? this.startQuestion();
	}

	// Started with a prompt Claude hasn't come to yet: there is no transcript to resume it from
	holdsPrompt() {
		return this.prompted && !this.opened;
	}

	// Not to be typed into yet, whatever its prompt box shows
	stillOpening() {
		if (this.resumeQuestion()) return true;
		if (!this.resuming) return false;
		if (this.promptDraft() === null) this.boxSince = null;
		else this.boxSince ??= Date.now();
		if (this.boxSince && Date.now() - this.boxSince >= BOX_SETTLE_MS) this.resuming = false;

		return this.resuming;
	}

	chooseResume(label) {
		return this.choose(() => this.resumeQuestion(), label);
	}

	// An option by its label, at the question `read` gives, chosen once at a time; resolves to whether it took
	async choose(read, label) {
		if (this.choosing) return false;
		this.choosing = true;

		try {
			return await chooseByCursor(this, read, label);
		} finally {
			this.choosing = false;
		}
	}

	// What Claude is asking, while it waits on someone: its dialog, read from the screen (null for nothing asked)
	// What's asked of the people in the session: paude's own question while Claude asks to start another session (its
	// command waits on the answer), else the dialog Claude draws
	asking() {
		const starting = startAsking(this.id);

		if (starting) return starting;

		const byCursor = this.cursorQuestion();

		if (byCursor) {
			const { on, ...asked } = byCursor;

			return asked;
		}
		if (statusOf(this.id) !== 'waiting' || this.promptDraft() !== null) return null;

		return readDialog(this.mirror.buffer.active, this.cols);
	}

	// One of the dialog's numbered answers, pressed for someone who chose it elsewhere; refused when the screen no
	// longer asks that question with that answer, so an answer never lands on whatever was asked next. With `text`,
	// the key is the question's typing option, and the words are typed into it and entered.
	answer(question, key, text) {
		const asked = this.asking();
		// paude's own question is answered through answerStart, which knows who answered
		if (asked?.paude) return false;
		const offered = asked?.options.some(option => option.key === key) || (text && asked?.typing === key);

		if (asked?.question !== question || !offered) return false;

		if (asked.resume || asked.starting) {
			this.noticeQuestion();

			const read = asked.resume ? () => this.resumeQuestion() : () => this.startQuestion();

			// "No, exit" ends it, which is that answer taking
			this.choose(read, asked.options.find(option => option.key === key).label).then(went => {
				if (!went && !this.ended) log.error(`An answer to "${question}" did not take on ${this.id}`);
			});

			return true;
		}

		setStatus(this.id, 'working');
		if (text) {
			// Each step waits for the screen: a field opened late would take the words into the prompt box instead
			answerInWords(this, key, text).then(went => {
				if (!went) log.error(`An answer in words did not go in on ${this.id}`);
			});

			return true;
		}
		this.process.terminal.write(key);

		return true;
	}

	// A question for the player turned away, for words typed in instead of an answer: Escape closes it, as it would at
	// the terminal. Only the question of the player's own (a checkbox title), and only while it is still the one asked.
	dismiss(question) {
		const asked = this.asking();

		if (asked?.question !== question || !/^[☐☑]/.test(asked.title ?? '')) return false;

		setStatus(this.id, 'working');
		this.process.terminal.write(ESC);

		return true;
	}

	resize(client, cols, rows) {
		client.cols = clampSize(cols, SIZE_LIMITS.cols);
		client.rows = clampSize(rows, SIZE_LIMITS.rows);

		if (!this.driver && canSize(client)) this.drive(client);
		else if (canDrive(client)) this.fitSize();
	}

	drive(client) {
		this.driver = client;
		this.fitSize();
		this.broadcastPresence();
	}

	// The driver's size, but never bigger than an attached terminal: a browser scales a large session down to fit,
	// a terminal can't, and would show it garbled
	fitSize() {
		if (!this.driver) return;

		// Only someone who may type gets a say; a watcher's small terminal shows the session cut off instead
		const terminals = [...this.clients].filter(
			client => client.kind === 'terminal' && canDrive(client) && client.cols && client.rows,
		);
		const cols = Math.min(this.driver.cols, ...terminals.map(client => client.cols));
		const rows = Math.min(this.driver.rows, ...terminals.map(client => client.rows));

		this.applySize(cols, rows);
	}

	// dtach gives a session the size of whichever of its clients spoke last, and keeps it when that client leaves. On a
	// SIGWINCH paude's own client tells it paude's size again, which redraws nothing when it's the size already.
	reclaimSize() {
		if (this.held) this.process.kill('SIGWINCH');
	}

	applySize(cols, rows) {
		if (!cols || !rows || (cols === this.cols && rows === this.rows)) return;

		this.cols = cols;
		this.rows = rows;
		this.process.terminal.resize(cols, rows);
		this.mirror.resize(cols, rows);
		this.broadcast({ type: 'size', cols, rows });
	}

	// How much context is left before Claude compacts it, in percent, as its screen says (null when it doesn't)
	untilCompact() {
		return untilCompact(this.mirror.buffer.active);
	}

	broadcastPresence() {
		const clients = [...this.clients, ...this.readers.values()].map(client => ({
			kind: client.kind,
			label: client.label,
			name: client.name,
			role: client.role,
			sizer: client === this.driver,
		}));

		[...this.clients].forEach((client, index) => {
			send(client.socket, {
				type: 'presence',
				busy: this.busy,
				waiting: statusOf(this.id) === 'waiting',
				title: pinnedName(this.id) || this.title,
				hue: sessionHue(this.id),
				limit: limitOf(this.id),
				clients,
				you: index,
			});
		});
	}

	resetIdle(delay = IDLE_EXIT_MS) {
		clearTimeout(this.idleTimer);
		this.idleTimer = setTimeout(async () => {
			// Imported here, not above: the inbox reaches this module through the running sessions
			const { waitingToAsk } = await import('../claudeInbox');

			if (this.ended || this.clients.size || this.readers.size) return;
			// Ended before it came to its first prompt, or with a message still to be typed in, it would take that with it
			const holding = this.startQuestion() || this.holdsPrompt() || waitingToAsk(this.id);

			if (this.busy || statusOf(this.id) === 'working' || warmUntil(this.id) || holding)
				this.resetIdle(BUSY_RECHECK_MS);
			else this.end();
		}, delay);
		this.idleTimer.unref?.();
	}

	// Ends Claude, wherever it runs; the session closes for everyone once it's gone
	end() {
		if (!endHeld(this.id)) this.process.kill();
	}

	exited() {
		this.ended = true;
		clearTimeout(this.idleTimer);
		clearTimeout(this.look);

		for (const { socket } of this.clients) {
			send(socket, { type: 'exit' });
			socket.close();
		}

		this.clients.clear();
		for (const { timer } of this.readers.values()) clearTimeout(timer);
		this.readers.clear();
		this.mirror.dispose();
		releaseHeld(this.id);
		this.onExit?.(this);
	}
}
