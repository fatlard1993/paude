import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { expect, test } from 'bun:test';

import { SWEEP_DAYS, claudeKeepsDays, heldBy, sweep } from './sweep';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 10, 29);
const nothing = { questions: [], deferred: [], unrecorded: [], unread: 0, git: { unpushed: 0, uncommitted: 0 } };
const session = (id, daysAgo, more = {}) => ({ id, live: false, archived: false, lastModified: now - daysAgo * DAY_MS, ...more });

test('an old session with nothing left open goes; one with anything open, archived, or unread is held with why', async () => {
	const open = {
		done: nothing,
		asks: { ...nothing, questions: [{ question: 'which?', about: 'x' }] },
		pushed: { ...nothing, git: { unpushed: 2, uncommitted: 0 } },
		unread: { ...nothing, unread: 3 },
	};
	const removed = [];
	const result = await sweep({
		sessions: [
			session('done', SWEEP_DAYS + 1),
			session('asks', SWEEP_DAYS + 1),
			session('pushed', SWEEP_DAYS + 1),
			session('unread', SWEEP_DAYS + 1),
			session('shelved', SWEEP_DAYS + 1, { archived: true }),
			session('fresh', SWEEP_DAYS - 1),
			session('running', SWEEP_DAYS + 1, { live: true }),
			session('unknown', SWEEP_DAYS + 1),
		],
		openOf: async ({ id }) => open[id] ?? (id === 'shelved' ? nothing : null),
		remove: async id => {
			removed.push(id);

			return {};
		},
		now,
	});

	expect(removed).toEqual(['done']);
	expect(result.deleted).toEqual(['done']);
	expect(result.held).toEqual({
		asks: ['1 questions put to the person'],
		pushed: ['2 commits unpushed'],
		unread: ['3 turns not read for decisions'],
		shelved: ['archived'],
		unknown: ['what it left open could not be read'],
	});
});

test("an old session's unread turns are read before it's judged, so it goes once they settled nothing", async () => {
	const unread = new Set(['quiet', 'stuck']);
	const read = [];
	const result = await sweep({
		sessions: [session('quiet', SWEEP_DAYS + 1), session('stuck', SWEEP_DAYS + 1), session('fresh', SWEEP_DAYS - 1)],
		readFirst: async ({ id }) => {
			read.push(id);
			if (id === 'quiet') unread.delete(id);
		},
		openOf: async ({ id }) => ({ ...nothing, unread: unread.has(id) ? 2 : 0 }),
		remove: async () => ({}),
		now,
	});

	expect(read).toEqual(['quiet', 'stuck']);
	expect(result.deleted).toEqual(['quiet']);
	expect(result.held).toEqual({ stuck: ['2 turns not read for decisions'] });
});

test('one paude refuses to delete is not counted as deleted', async () => {
	const result = await sweep({
		sessions: [session('busy', SWEEP_DAYS + 1)],
		openOf: async () => nothing,
		remove: async () => ({ inUse: 'it is working' }),
		now,
	});

	expect(result.deleted).toEqual([]);
});

test("Claude Code's own keeping is read from its settings, 30 days unless set", async () => {
	const dir = await mkdtemp(path.join(os.tmpdir(), 'paude-sweep-'));

	try {
		const settings = path.join(dir, 'settings.json');

		expect(await claudeKeepsDays(settings)).toBe(30);
		await writeFile(settings, JSON.stringify({ cleanupPeriodDays: 3650 }));
		expect(await claudeKeepsDays(settings)).toBe(3650);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('held by nothing when nothing is open', () => {
	expect(heldBy(session('a', 40), nothing)).toEqual([]);
});
