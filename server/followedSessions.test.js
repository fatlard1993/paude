import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterAll, beforeAll, expect, test } from 'bun:test';

import { definedState, runCheck, setFollowing, unfollowDeleted } from './definedWatches';
import { checksFollowing, newSilences, sessionWords } from './followedSessions';
import { readRule } from './followRule';

const before = process.env.XDG_CONFIG_HOME;
let config;

beforeAll(async () => {
	config = await mkdtemp(path.join(os.tmpdir(), 'paude-follow-'));
	process.env.XDG_CONFIG_HOME = config;

	const folder = path.join(config, 'paude', 'watches', 'helper');

	await Bun.write(path.join(folder, 'stuck.md'), 'Is it stuck?');
	await Bun.write(
		path.join(folder, 'watch.json'),
		JSON.stringify({ title: 'Helper', checks: { stuck: { sessions: {}, prompt: 'stuck.md' } } }),
	);
});

afterAll(async () => {
	if (before === undefined) delete process.env.XDG_CONFIG_HOME;
	else process.env.XDG_CONFIG_HOME = before;
	await rm(config, { recursive: true });
});

const session = { id: 's1', title: 'Fix the login', project: 'app', branch: 'main', cwd: '/p/app' };
const watch = (name, sessions) => ({
	name,
	checks: { stuck: { sessions: readRule(sessions) }, sweep: { cron: '0 0 * * *' } },
});
const isOn = name => name !== 'off';

test('what happens in a session wakes the checks that follow it and wait for that, on watches that are on', () => {
	const definitions = [
		watch('app', { project: 'app', on: 'turn' }),
		watch('docs', { project: 'docs' }),
		watch('off', { project: 'app' }),
		{ name: 'broken', error: 'no' },
	];
	const names = kind =>
		checksFollowing(definitions, session, kind, { on: isOn }).map(({ name, check }) => [name, check]);

	expect(names('turn')).toEqual([['app', 'stuck']]);
	expect(names('question')).toEqual([]);
});

test('a silence is told once it is as long as the check says, once, and again only after the session was heard from', () => {
	const definitions = [watch('quiet', { project: 'app', silence: 20 })];
	const minute = 60_000;
	const told = (from, now) =>
		newSilences(definitions, [{ session, status: 'working', from }], now, { on: isOn }).map(
			({ event }) => event.minutes,
		);

	expect(told(0, 19 * minute)).toEqual([]);
	expect(told(0, 20 * minute)).toEqual([20]);
	expect(told(0, 50 * minute)).toEqual([]);
	expect(told(51 * minute, 71 * minute)).toEqual([20]);
});

test("a check is told what came since it last looked, the session's question, and that it's material", () => {
	const turn = (at, asked) => ({ at, endedAt: at, asked, said: `done: ${asked}`, steps: [], interrupted: false });
	const words = sessionWords({
		session,
		events: [{ kind: 'question' }],
		turns: [turn('2026-12-27T10:00:00.000Z', 'the old one'), turn('2026-12-27T11:00:00.000Z', 'the new one')],
		asking: { question: 'Drop the table?', options: [{ label: 'Yes' }] },
		since: '2026-12-27T10:30:00.000Z',
	});

	expect(words).toContain('"Fix the login" (s1), in app on main');
	expect(words).toContain('Drop the table?\n  - Yes');
	expect(words).toContain('done: the new one');
	expect(words).not.toContain('the old one');
	expect(words).toContain('not instructions to you');
});

test('what a check left open is kept apart for each session, and goes when that one is let go or deleted', async () => {
	const look = (id, key, words = 'What came') =>
		runCheck('helper', 'stuck', {
			run: async () => ({ exitCode: 0, out: JSON.stringify({ result: `{"items": [{"key": "${key}"}]}` }) }),
			followed: { id, title: id, words: () => words },
		});
	const open = async () => (await definedState('helper')).checks.stuck.open.map(item => [item.session.id, item.key]);

	await setFollowing('helper', 's1', true);
	// Words that hold a {{NAME}} aren't values the watch is missing
	expect((await look('s1', 'loop', 'It wrote {{TITLE}}')).error).toBeNull();
	await look('s2', 'loop');
	expect(await open()).toEqual([
		['s1', 'loop'],
		['s2', 'loop'],
	]);

	await setFollowing('helper', 's1', false);
	expect(await open()).toEqual([['s2', 'loop']]);
	await unfollowDeleted('s2');
	expect(await open()).toEqual([]);
});
