import { existsSync } from 'fs';
import { mkdir, mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';

import { initActivity } from '../activity';
import { setProjectsRoot } from '../projects';
import { endHeld, heldSessions, isHeld, setHolderFolder } from './holder';
import PtySession from './PtySession';
import { adoptHeldSessions, runningSession, startFailureOf, stopSession } from './running';

const FAKE_CLAUDE = path.join(import.meta.dir, 'fixtures', 'fake-claude.js');
const until = async (check, ms = 5000) => {
	for (const deadline = Date.now() + ms; Date.now() < deadline; await Bun.sleep(25)) if (await check()) return true;

	return false;
};

let cwd;

beforeAll(async () => {
	cwd = await mkdtemp(path.join(os.tmpdir(), 'paude-held-'));
	await initActivity(cwd);
	setHolderFolder(path.join(cwd, 'held'));
	setProjectsRoot(path.join(cwd, 'projects'));
});

afterAll(() => setHolderFolder(null));

test.skipIf(!Bun.which('dtach'))(
	'a held session outlives the server holding it, and the next server takes it back',
	async () => {
		const id = crypto.randomUUID();
		const first = new PtySession({ id, cwd, claudePath: FAKE_CLAUDE });

		expect(await until(() => first.title === 'Fake session')).toBe(true);

		// The server goes away: its client of the session dies, Claude doesn't
		first.process.kill();
		await first.process.exited;
		expect(isHeld(id)).toBe(true);
		expect((await heldSessions()).map(held => held.id)).toContain(id);

		const output = [];
		const second = new PtySession({ id, cwd, claudePath: FAKE_CLAUDE, adopt: true });

		second.attach(
			{ send: message => output.push(message), close: () => {} },
			{ kind: 'web', role: 'owner', cols: 100, rows: 30 },
		);
		// One left suspended is continued, in case it was waiting for that
		const shown = () =>
			output
				.map(chunk => (typeof chunk === 'string' ? JSON.parse(chunk).data : new TextDecoder().decode(chunk)))
				.join('');
		expect(await until(() => shown().includes('continued'))).toBe(true);
		second.input([...second.clients][0], 'still here\r');
		expect(
			await until(() =>
				output.some(chunk => typeof chunk !== 'string' && new TextDecoder().decode(chunk).includes('echo: still here')),
			),
		).toBe(true);

		// Its screen as the first server left it: on the alternate screen, pasting bracketed, reporting focus
		const snapshot = output
			.filter(message => typeof message === 'string')
			.map(message => JSON.parse(message))
			.find(message => message.type === 'snapshot').data;

		expect(snapshot).toContain('\x1b[?1049h');
		expect(snapshot).toContain('\x1b[?2004h');
		expect(snapshot).toContain('\x1b[?1004h');
		expect(second.mirror.buffer.active.type).toBe('alternate');

		// Ending it ends Claude, so nothing is left held
		second.end();
		await second.process.exited;
		expect(await until(() => !isHeld(id))).toBe(true);
		expect(await until(async () => !(await heldSessions()).some(held => held.id === id))).toBe(true);
		expect(await until(() => !existsSync(path.join(cwd, 'held', `${id}.json`)))).toBe(true);
	},
);

test.skipIf(!Bun.which('dtach'))(
	"a held session resized by another dtach client is back at paude's size when someone attaches",
	async () => {
		const id = crypto.randomUUID();
		const session = new PtySession({ id, cwd, claudePath: FAKE_CLAUDE });
		const attach = () =>
			session.attach({ send: () => {}, close: () => {} }, { kind: 'web', role: 'owner', cols: 120, rows: 40 });
		const drawnLastAt = size => session.serializer.serialize().split('redrawn at ').at(-1).startsWith(size);
		let other;

		try {
			expect(await until(() => session.title === 'Fake session')).toBe(true);
			attach();
			expect(await until(() => drawnLastAt('120x40'))).toBe(true);

			other = Bun.spawn(['dtach', '-a', path.join(cwd, 'held', `${id}.sock`), '-E', '-z', '-r', 'winch'], {
				terminal: { cols: 150, rows: 50, data: () => {} },
			});
			expect(await until(() => drawnLastAt('150x50'))).toBe(true);
			other.kill();
			await other.exited;

			attach();
			expect(await until(() => drawnLastAt('120x40'))).toBe(true);
		} finally {
			other?.kill();
			session.end();
			endHeld(id);
		}
	},
);

const leftHeld = async project => {
	const id = crypto.randomUUID();
	const folder = path.join(cwd, 'projects', project);

	await mkdir(folder, { recursive: true });

	const session = new PtySession({ id, cwd: folder, claudePath: FAKE_CLAUDE });

	expect(await until(() => session.title === 'Fake session')).toBe(true);
	session.process.kill();
	await session.process.exited;

	return { id, folder };
};

test.skipIf(!Bun.which('dtach'))('a held session is taken back though its project folder was deleted', async () => {
	const { id, folder } = await leftHeld('deleted');

	try {
		await rm(folder, { recursive: true });
		await adoptHeldSessions();
		expect(runningSession(id)?.cwd).toBe(folder);
		expect(await until(() => runningSession(id)?.title === 'Fake session')).toBe(true);
	} finally {
		await stopSession(id);
		endHeld(id);
	}
});

test.skipIf(!Bun.which('dtach'))("a held session that can't be taken back says why and stops no other", async () => {
	const unreadable = await leftHeld('unreadable');
	const refused = await leftHeld('refused');
	const taken = await leftHeld('taken');
	const errors = spyOn(console, 'error').mockImplementation(() => {});
	const spawn = Bun.spawn;
	const spawning = spyOn(Bun, 'spawn').mockImplementation((command, options) => {
		if (command.some(part => part.includes(refused.id))) throw new Error('spawn refused');

		return spawn(command, options);
	});

	try {
		await Bun.write(path.join(cwd, 'held', `${unreadable.id}.json`), '{"cwd":');
		await adoptHeldSessions();
		expect(runningSession(taken.id)).toBeDefined();
		expect(runningSession(refused.id)).toBeUndefined();
		expect(startFailureOf(refused.id)).toContain('spawn refused');
		expect(errors.mock.calls.flat().join('\n')).toContain(unreadable.id);
	} finally {
		spawning.mockRestore();
		errors.mockRestore();
		await stopSession(taken.id);
		for (const { id } of [unreadable, refused, taken]) endHeld(id);
	}
});
