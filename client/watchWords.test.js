import { expect, test } from 'bun:test';

import { canFollow, changeWords, pullRequestName, summaryOf, troublesOf } from './watchWords';

const pulls = { name: 'pull-requests', builtIn: true, on: true, session: 's1', items: [] };
const reviews = { ...pulls, name: 'reviews' };
const oncall = {
	name: 'oncall',
	on: true,
	checks: { sweep: { open: [{ key: 'a' }] }, brief: { open: [] } },
	missing: [],
};

test('a watch that is off says what turning it on does, whichever watch it is', () => {
	expect(summaryOf({ ...pulls, on: false })).toBe(
		'Off. Turned on, it reads GitHub every 5 minutes for your pull requests and starts a Claude session.',
	);
	expect(summaryOf({ ...reviews, on: false })).toContain('every 5 minutes for reviews waiting on you and starts');
	expect(summaryOf({ ...oncall, on: false })).toBe(
		'Off. Turned on, it runs sweep, brief on schedule and starts a Claude session.',
	);
});

test('one that follows sessions says it runs as they go on, and only it takes sessions by hand', () => {
	const follows = 'sessions by project app, on turn';
	const helper = { ...oncall, on: false, checks: { stuck: { follows, open: [] } } };

	expect(summaryOf(helper)).toContain('it runs stuck as the sessions it follows go on and starts');
	expect(summaryOf({ ...helper, checks: { ...helper.checks, sweep: { cron: '0 0 * * *', open: [] } } })).toContain(
		'it runs stuck, sweep on schedule or as the sessions it follows go on',
	);
	expect([helper, oncall, pulls].map(canFollow)).toEqual([true, false, false]);
});

test('one that is on says what it holds, and how many pull requests need you', () => {
	expect(summaryOf(pulls)).toBe('0 open');
	expect(
		summaryOf({
			...pulls,
			items: [
				{ role: 'mine', ci: 'failing' },
				{ role: 'mine', ci: 'passing' },
			],
		}),
	).toBe('2 open · 1 needs you');
	expect(summaryOf({ ...reviews, items: [{ role: 'asked' }] })).toBe('1 waiting on you');
	expect(summaryOf(oncall)).toBe('2 checks · 1 open');
});

test('what stops a watch is said: its error, a deleted session, a value not set', () => {
	expect(troublesOf(pulls)).toEqual([]);
	expect(troublesOf({ ...oncall, error: 'no cron', sessionGone: true, missing: ['ME'] })).toEqual([
		'no cron',
		'Its session was deleted, so what it finds reaches no one.',
		'Needs a value for ME.',
	]);
	expect(troublesOf({ ...pulls, on: false, sessionGone: true })).toEqual([]);
});

test('a change is told in a few words beside a short name, with no address in either', () => {
	expect(changeWords({ kind: 'failing', checks: ['test', 'lint'] })).toBe('checks failing: test, lint');
	expect(changeWords({ kind: 'feedback', from: 'ana' })).toBe('new from ana');
	expect(changeWords({ kind: 'something-new' })).toBe('something-new');
	expect(pullRequestName({ repo: 'me/app', number: 1, title: 'Lock per user' })).toBe('app#1 Lock per user');
});
