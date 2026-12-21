import { mkdtemp } from 'fs/promises';
import os from 'os';
import path from 'path';
import { beforeAll, expect, test } from 'bun:test';

import { initActivity } from '../activity';
import PtySession, { sessionEnvironment } from './PtySession';

const FAKE_CLAUDE = path.join(import.meta.dir, 'fixtures', 'fake-claude.js');

const socket = () => {
	const sent = [];

	return {
		sent,
		send: message => sent.push(typeof message === 'string' ? JSON.parse(message) : message),
		close: () => {},
	};
};

const until = async (check, ms = 3000) => {
	for (const deadline = Date.now() + ms; Date.now() < deadline; await Bun.sleep(20)) if (check()) return true;

	return false;
};

let cwd;

beforeAll(async () => {
	cwd = await mkdtemp(path.join(os.tmpdir(), 'paude-pty-'));
	await initActivity(cwd);
});

const start = (options = {}) => {
	const exits = [];
	const session = new PtySession({
		id: crypto.randomUUID(),
		cwd,
		claudePath: FAKE_CLAUDE,
		onExit: () => exits.push(1),
		...options,
	});

	return { session, exits };
};

test('a joiner gets a snapshot, and the title says when Claude is working', async () => {
	const { session } = start();
	const owner = socket();

	session.attach(owner, { kind: 'web', label: 'laptop', name: 'chase', role: 'owner', cols: 100, rows: 30 });
	expect(await until(() => owner.sent.some(message => message.type === 'snapshot'))).toBe(true);
	expect(await until(() => session.title === 'Fake session')).toBe(true);

	session.input([...session.clients][0], 'work\r');
	expect(await until(() => session.busy)).toBe(true);
	expect(await until(() => !session.busy)).toBe(true);
	expect(owner.sent.some(message => message.type === 'presence' && message.busy)).toBe(true);

	session.process.kill();
});

test('a session taken back after a restart is made to draw its screen again, at its own size', async () => {
	const { session } = start({ adopt: true });
	const screen = () => session.serializer.serialize();

	expect(await until(() => screen().includes('redrawn at 100x30'))).toBe(true);
	session.process.kill();
});

test("only someone who may type sets the size; a viewer's small terminal doesn't shrink it", async () => {
	const { session } = start();
	const owner = socket();
	const viewer = socket();

	session.attach(owner, { kind: 'terminal', label: 'laptop', role: 'owner', cols: 120, rows: 40 });
	session.attach(viewer, { kind: 'terminal', label: 'phone', role: 'watch', cols: 30, rows: 10 });
	const viewerClient = [...session.clients].find(client => client.role === 'watch');

	session.resize(viewerClient, 20, 5);
	expect([session.cols, session.rows]).toEqual([120, 40]);

	session.process.kill();
});

test("a page's side connection, with no screen of its own, never holds the size from the screen beside it", async () => {
	const { session } = start();
	const side = socket();
	const screen = socket();

	session.attach(side, { kind: 'web', label: 'universe', role: 'owner' });
	session.attach(screen, { kind: 'web', label: 'universe', role: 'owner', cols: 150, rows: 50 });
	const [sideClient, screenClient] = [...session.clients];

	session.resize(screenClient, 160, 55);
	expect([session.cols, session.rows]).toEqual([160, 55]);

	session.input(sideClient, '\x1b[200~attached\x1b[201~');
	session.resize(screenClient, 170, 60);
	expect([session.cols, session.rows]).toEqual([170, 60]);

	session.process.kill();
});

test('a typed answer clears needs you, and the session ending is reported', async () => {
	const { setStatus, statusOf } = await import('../activity');
	const { session, exits } = start();
	const owner = socket();

	session.attach(owner, { kind: 'web', label: 'laptop', role: 'owner', cols: 100, rows: 30 });
	await setStatus(session.id, 'waiting');
	session.input([...session.clients][0], 'y');
	expect(statusOf(session.id)).toBe('working');

	session.input([...session.clients][0], '\rexit\r');
	expect(await until(() => exits.length === 1)).toBe(true);
});

test('a Ctrl+Z typed in any client never reaches Claude, and the keys around it do', async () => {
	const { session } = start();
	const owner = socket();
	const echoed = () =>
		owner.sent.some(chunk =>
			typeof chunk !== 'object' || !chunk.type ? new TextDecoder().decode(chunk).includes('echo: ab\r') : false,
		);

	session.attach(owner, { kind: 'terminal', role: 'owner', cols: 100, rows: 30 });
	session.input([...session.clients][0], 'a\x1b[122;5ub\r');
	expect(await until(echoed)).toBe(true);

	session.process.kill();
});

test("Claude's editor is one in the session's terminal, not the desktop one the server was given", async () => {
	const given = { VISUAL: process.env.VISUAL, EDITOR: process.env.EDITOR };

	Object.assign(process.env, { VISUAL: 'code -w', EDITOR: 'nano' });
	const { session } = start();
	const owner = socket();
	const shown = () => owner.sent.map(chunk => (chunk.type ? '' : new TextDecoder().decode(chunk))).join('');

	session.attach(owner, { kind: 'terminal', role: 'owner', cols: 100, rows: 30 });
	session.input([...session.clients][0], 'editor\r');
	expect(await until(() => shown().includes('editor: nano | nano'))).toBe(true);

	session.process.kill();
	for (const [name, value] of Object.entries(given))
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
});

test('someone reading the feed is here with those attached, under their name and where they read from, until they stop', async () => {
	const { session } = start();
	const owner = socket();
	const lastPresence = () => owner.sent.findLast(message => message.type === 'presence');

	session.attach(owner, { kind: 'web', label: 'laptop', name: 'chase', role: 'owner', cols: 100, rows: 30 });
	session.read('owner\nMinecraft\nSteve', {
		identity: { owner: true },
		label: 'Minecraft',
		name: 'Steve',
		role: 'owner',
	});
	expect(lastPresence().clients).toEqual([
		{ kind: 'web', label: 'laptop', name: 'chase', role: 'owner', sizer: true },
		{ kind: 'feed', label: 'Minecraft', name: 'Steve', role: 'owner', sizer: false },
	]);
	expect(lastPresence().you).toBe(0);

	session.unread('owner\nMinecraft\nSteve');
	expect(lastPresence().clients.map(client => client.kind)).toEqual(['web']);

	session.process.kill();
});

test("a paude run as another's task doesn't pass on that task's plain output to the terminals it opens", () => {
	const kept = { PAUDE_TASK: process.env.PAUDE_TASK, NO_COLOR: process.env.NO_COLOR };

	process.env.NO_COLOR = '1';
	delete process.env.PAUDE_TASK;
	expect(sessionEnvironment().NO_COLOR).toBe('1');

	process.env.PAUDE_TASK = 'dev';
	expect(sessionEnvironment()).not.toHaveProperty('NO_COLOR');
	expect(sessionEnvironment()).not.toHaveProperty('PAUDE_TASK');

	for (const [name, value] of Object.entries(kept))
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
});
