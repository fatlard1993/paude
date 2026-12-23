import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterEach, beforeEach, expect, test } from 'bun:test';

import { initActivity } from './activity';
import { getNotes, initNotes } from './notes';
import { MARK, builtInNamed, initWatches, lookPrompt, ownerWords, pullRequestWatch, reviewWatch, sayLine, watchBrief, watchSetupOf } from './watch';

const { deliver, readOnce, setIgnored, setup, watchOff, watchOn, watchState } = pullRequestWatch;
const WATCH_RULES = setup.systemPrompt;

const about = { key: 'me/app#1', repo: 'me/app', number: 1, title: 'Lock per user', url: 'https://github.com/me/app/pull/1' };
const item = more => ({
	...about,
	role: 'mine',
	author: 'me',
	draft: false,
	head: 'aaa',
	ci: 'passing',
	failing: [],
	merge: 'clean',
	review: 'none',
	heard: null,
	unresolved: 0,
	...more,
});
const read = (...items) => ({ items, truncated: [] });

let data;
let stop;

beforeEach(async () => {
	data = await mkdtemp(join(tmpdir(), 'watch-'));
	await initNotes(data);
	await initActivity(data);
	stop = await initWatches(data);
});

afterEach(async () => {
	await watchOff();
	stop();
	await rm(data, { recursive: true, force: true });
});

const chatOf = async id => (await getNotes(id)).chat.map(message => message.text);

// On, with a session started by `start` and reads served from `reads` in turn
let sessions = 0;
let id;
const turnedOn = async (reads, start = async () => (id = `watch-session-${(sessions += 1)}`)) => {
	const next = async () => reads.shift();

	await watchOn({ owner: true }, { start, read: next, open: async () => null, stop: async () => {} });

	return next;
};

test('a change paude says is a line naming the pull request, ending with its link', () => {
	expect(sayLine({ ...about, kind: 'ready' })).toBe(
		'me/app#1 "Lock per user": approved, checks passing, no conflicts: ready to merge. https://github.com/me/app/pull/1',
	);
	expect(sayLine({ ...about, kind: 'requested', author: 'ana' })).toBe(
		'ana asks for your review of me/app#1 "Lock per user". https://github.com/me/app/pull/1',
	);
	for (const kind of ['passing', 'mergeable', 'approved', 'closed', 'pushed'])
		expect(sayLine({ ...about, kind, author: 'ana' })).not.toContain('undefined');
});

test("what's typed in is marked paude's, a line a change", () => {
	const prompt = lookPrompt([
		{ ...about, kind: 'failing', checks: ['test'] },
		{ ...about, kind: 'feedback', from: 'ana', at: '2026-12-01', link: 'https://github.com/me/app/pull/1#c1' },
	]);

	expect(prompt.startsWith(MARK)).toBe(true);
	expect(prompt.split('\n').slice(1)).toEqual([
		'- me/app#1 "Lock per user" https://github.com/me/app/pull/1: checks failing: test',
		'- me/app#1 "Lock per user" https://github.com/me/app/pull/1: new from ana at 2026-12-01: https://github.com/me/app/pull/1#c1',
	]);
});

test('one pushed to since the review names both commits, to read what changed between them', () => {
	expect(lookPrompt([{ ...about, kind: 'returned', author: 'ana', reviewed: 'aaa', head: 'bbb' }])).toContain(
		'ana pushed since your review of aaa, now at bbb',
	);
});

test('the rules say it is read only; the brief lists what stands out as it starts', () => {
	const brief = watchBrief(
		read(item({ ci: 'failing', failing: ['test'] }), item({ key: 'me/app#2', number: 2 }), {
			...about,
			key: 'me/app#3',
			number: 3,
			role: 'asked',
			author: 'ana',
		}),
	);

	expect(WATCH_RULES).toContain('Read only. Never merge, push, comment');
	expect(brief).toContain('me/app#1 "Lock per user": checks failing (test)');
	expect(brief).toContain('me/app#3 "Lock per user" by ana, waiting on your review');
	expect(brief).not.toContain('me/app#2');
	expect(watchBrief(read(item()))).toContain('nothing stands out');
});

test('on: the first read is where changes count from, and the session starts with the brief and is watched', async () => {
	let briefed;

	await turnedOn([read(item({ ci: 'failing', failing: ['test'] }))], async brief => {
		briefed = brief;

		return 'watch-session-briefed';
	});

	expect(briefed).toContain('checks failing (test)');
	expect(watchState()).toMatchObject({ on: true, session: 'watch-session-briefed', items: [expect.objectContaining({ role: 'mine' })], waiting: 0, error: null });
	expect(await chatOf('watch-session-briefed')).toEqual([]);
});

test("a read says what's said in the chat, and holds what needs looking into until it's typed in", async () => {
	await turnedOn([read(item())]);

	await readOnce({ read: async () => read(item({ ci: 'failing', failing: ['test'], review: 'approved' })) });
	expect(await chatOf(id)).toEqual([expect.stringContaining('something else still stands in the way')]);
	expect(watchState().waiting).toBe(1);

	const typed = [];
	const session = {};

	await deliver({ owners: async () => ({}), open: async () => session, type: () => false });
	expect(watchState().waiting).toBe(1);
	await deliver({ owners: async () => ({}), open: async () => session, type: (id, got, text) => typed.push({ id, got, text }) });
	expect(typed).toEqual([{ id, got: session, text: expect.stringContaining('checks failing: test') }]);
	expect(watchState().waiting).toBe(0);

	await readOnce({ read: async () => read(item({ review: 'approved' })) });
	expect((await chatOf(id)).at(-1)).toContain('ready to merge');
});

test("a read that fails is said once in the session's chat, and its recovery once", async () => {
	await turnedOn([read(item())]);

	const failing = async () => {
		throw new Error('gh: not logged in');
	};

	await readOnce({ read: failing });
	await readOnce({ read: failing });
	expect(watchState().error).toContain('not logged in');
	await readOnce({ read: async () => read(item()) });
	expect(await chatOf(id)).toEqual([
		'paude could not read your pull requests from GitHub: gh: not logged in',
		'paude reads your pull requests from GitHub again.',
	]);
	expect(watchState().error).toBeNull();
});

test("a session that won't start is said, and what's waiting stays", async () => {
	await turnedOn([read(item())]);
	await readOnce({ read: async () => read(item({ merge: 'conflict' })) });
	await deliver({ owners: async () => ({}), open: async () => null, type: () => true });

	expect(watchState()).toMatchObject({ waiting: 1, error: expect.stringContaining('paude watch on') });
});

test('the watch session, and only it, starts again with the watch\'s settings and rules', async () => {
	await turnedOn([read(item())]);

	expect(watchSetupOf(id)).toBe(setup);
	expect(watchSetupOf('another')).toBeNull();
});

test('on again takes the same session back up, started again under the rules as they are now', async () => {
	await turnedOn([read(item())]);

	const first = id;
	const stopped = [];
	const started = [];

	await watchOn(
		{ owner: true },
		{
			start: async () => started.push('new'),
			read: async () => read(item()),
			open: async opened => ({ opened }),
			stop: async stopping => stopped.push(stopping),
		},
	);

	expect(stopped).toEqual([first]);
	expect(started).toEqual([]);
	expect(watchState().session).toBe(first);
});

test('the latest changes are kept with who answered each: said, or typed in and when', async () => {
	await turnedOn([read(item())]);
	await readOnce({ read: async () => read(item({ ci: 'failing', failing: ['test'], review: 'approved' })) });

	expect(watchState().recent.slice(-2)).toEqual([
		expect.objectContaining({
			kind: 'failing',
			layer: 'look',
			line: 'me/app#1 "Lock per user" https://github.com/me/app/pull/1: checks failing: test',
			typedAt: null,
		}),
		expect.objectContaining({ kind: 'approved', layer: 'say', line: expect.stringContaining('approved, though'), typedAt: null }),
	]);
	await deliver({ owners: async () => ({}), open: async () => ({}), type: () => true });
	expect(watchState().recent.at(-2).typedAt).toEqual(expect.any(String));
	expect(watchState().recent.at(-1).typedAt).toBeNull();
	expect(watchState()).toMatchObject({ items: [expect.objectContaining({ key: 'me/app#1' })], nextReadAt: expect.any(String) });
});

test('under each change, where work on it would go: the session on its branch, else the project that is its repository', () => {
	const change = { ...about, role: 'mine', kind: 'failing', checks: ['test'], branch: 'lock' };
	const owners = sessions => ({ 'me/app#1': { sessions, projects: ['app'] } });

	expect(
		lookPrompt([change], owners([{ id: 's1', title: 'Locks', project: 'app', worktree: 'lock', live: true, status: 'ready' }])),
	).toContain('  its branch lock is worked on in session s1 "Locks" in app, worktree lock (ready)');
	expect(ownerWords(change, owners([]))).toBe('  no session works on its branch lock; its repository here: project app');
	expect(ownerWords(change, { 'me/app#1': { sessions: [], projects: [] } })).toBe(
		'  no session works on its branch lock, and no project here is its repository',
	);
	expect(ownerWords({ ...change, role: 'asked', kind: 'requested' }, owners([]))).toBe('  its repository here: project app');
	expect(
		ownerWords(
			{ ...change, role: 'asked', kind: 'returned' },
			owners([{ id: 's2', title: 'Review locks', project: 'app', worktree: 'review-1', live: false }]),
		),
	).toBe('  its review is in session s2 "Review locks" in app, worktree review-1 (stopped): pass this on there');
	expect(ownerWords(change, {})).toBeNull();
});

test('the rules hand work on through paude, which asks the person first', () => {
	expect(WATCH_RULES).toContain('paude ask <session-id>');
	expect(WATCH_RULES).toContain('--from <pull request link>');
	expect(WATCH_RULES).toContain("paude asks the person in this session before anything is started, or sent to a session you didn't start");
	expect(reviewWatch.setup.systemPrompt).toContain('pass it on to that session with `paude ask`');
});

test("a session that won't start again is replaced, and what was left behind and why is said", async () => {
	await turnedOn([read(item())]);

	const first = id;
	const state = await watchOn(
		{ owner: true },
		{
			start: async () => 'watch-session-new',
			read: async () => read(item()),
			open: async () => null,
			stop: async () => {},
			whyNot: () => 'another Claude holds it',
		},
	);

	expect(state).toMatchObject({ session: 'watch-session-new', replaced: { session: first, why: 'another Claude holds it' } });
});

test('ignored logins are kept once each, whatever their case, without the @ they may be typed with', async () => {
	expect((await setIgnored(['@BuildBot', ' buildbot ', '', 'deploys'])).ignore).toEqual(['BuildBot', 'deploys']);
	expect((await setIgnored([])).ignore).toEqual([]);
});

test('the review watch is one of its own: turned on, told and turned off apart from the pull request watch', async () => {
	const asked = item({ key: 'me/app#3', number: 3, role: 'asked', author: 'ana' });

	await turnedOn([read(item())]);
	expect(reviewWatch.watchState()).toMatchObject({ on: false, session: null });
	await reviewWatch.watchOn({ owner: true }, { start: async () => 'review-session', read: async () => read(), stop: async () => {} });
	await reviewWatch.readOnce({ read: async () => read(asked) });
	expect(reviewWatch.watchState()).toMatchObject({ name: 'reviews', on: true, session: 'review-session', waiting: 1 });
	expect(watchState()).toMatchObject({ name: 'pull-requests', session: id, waiting: 0 });
	expect(watchSetupOf('review-session')).toBe(reviewWatch.setup);
	await watchOff();
	expect(reviewWatch.watchState().on).toBe(true);
	await reviewWatch.watchOff();
	expect(builtInNamed('reviews')).toBe(reviewWatch);
	expect(builtInNamed('oncall')).toBeNull();
});

test('each is told its own work: failing checks and feedback, or the reviews asked', () => {
	expect(WATCH_RULES).toContain('A failing check');
	expect(WATCH_RULES).not.toContain('A review asked of the person');
	expect(reviewWatch.setup.systemPrompt).toContain('A review asked of the person');
	expect(reviewWatch.setup.systemPrompt).not.toContain('A failing check');
	expect(reviewWatch.setup.systemPrompt).toContain('Read only. Never merge, push, comment');
});

test('what was saved while one watch read both keeps only its own', async () => {
	const both = [item(), item({ key: 'me/app#3', role: 'asked', author: 'ana' })];

	stop();
	await writeFile(join(data, 'watch.json'), JSON.stringify({ kept: read(...both), waiting: both, recent: both }));
	stop = await initWatches(data);
	expect(watchState()).toMatchObject({ waiting: 1, recent: [{ role: 'mine' }], items: [{ role: 'mine' }] });
});
