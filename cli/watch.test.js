import { expect, test } from 'bun:test';

import { formatDefined, formatWatch, parseDefined } from './watch';

test('a watch of your own is shown, turned, set and run by name', () => {
	expect(parseDefined(['oncall'])).toEqual({ name: 'oncall' });
	expect(parseDefined(['oncall', 'on'])).toEqual({ name: 'oncall', body: { on: true } });
	expect(parseDefined(['oncall', 'set', 'AFTER_HOURS_NAME', 'Sam', 'Lee'])).toEqual({
		name: 'oncall',
		body: { set: { key: 'AFTER_HOURS_NAME', value: 'Sam Lee' } },
	});
	expect(parseDefined(['oncall', 'run', 'day-sweep'])).toEqual({ name: 'oncall', body: { run: 'day-sweep' } });
	expect(parseDefined(['helper', 'follow', 's1'])).toEqual({ name: 'helper', body: { follow: 's1' } });
	expect(parseDefined(['helper', 'unfollow', 's1'])).toEqual({ name: 'helper', body: { unfollow: 's1' } });
	expect(parseDefined(['oncall', 'set', 'ME']).error).toContain('"set ME" isn\'t one of those');
});

test("a watch's checks show their last run, a failure in full, and what each left open", () => {
	const text = formatDefined({
		name: 'oncall',
		title: 'On call',
		on: true,
		session: 's1',
		missing: ['AFTER_HOURS_NAME'],
		waiting: 0,
		checks: {
			'day-sweep': {
				cron: '4,34 6-17 * * 1-5',
				run: { at: new Date().toISOString(), found: 1 },
				open: [{ key: 'a', line: 'alarm' }],
			},
			'off-hours': {
				cron: '7,37 0-5,18-23 * * *',
				run: { at: new Date().toISOString(), error: 'it could not look' },
				open: [],
			},
		},
	});

	expect(text).toContain('The On call watch is on, in session s1.');
	expect(text).toContain('Values not set yet: AFTER_HOURS_NAME');
	expect(text).toContain('  day-sweep (4,34 6-17 * * 1-5): ran 0m ago, 1 open\n    a: alarm');
	expect(text).toContain('off-hours (7,37 0-5,18-23 * * *): failed 0m ago: it could not look');
});

test('a check that follows sessions says which, and each open item the session it is in', () => {
	const text = formatDefined({
		name: 'helper',
		title: 'Helper',
		on: true,
		session: 's1',
		follows: [{ id: 's2', title: 'Fix the login' }],
		waiting: 0,
		checks: {
			stuck: {
				follows: 'sessions chosen by hand, on turn',
				run: null,
				open: [{ key: 'loop', line: 'going in circles', session: { id: 's2', title: 'Fix the login' } }],
			},
		},
	});

	expect(text).toContain(
		'  stuck (sessions chosen by hand, on turn): not run yet\n    "Fix the login", loop: going in circles',
	);
	expect(text).toContain('Followed by hand: "Fix the login" (s2).');
});

const builtIn = { name: 'pull-requests', title: 'Pull requests', builtIn: true, items: [{}], ignore: [], waiting: 0 };

test('a watch whose session was deleted says so, and how to start a new one', () => {
	const text = formatWatch({ ...builtIn, on: true, session: 's1', sessionGone: true });

	expect(text).toContain('Its session, s1, was deleted: `paude watch on` starts a new one.');
});

test('each built-in watch says what it holds and how to turn it on', () => {
	expect(formatWatch({ ...builtIn, on: true, session: 's1' })).toContain(
		'is on: 1 of your pull requests, in session s1',
	);
	expect(formatWatch({ ...builtIn, on: false })).toBe('The Pull requests watch is off. `paude watch on` starts it.');
	expect(formatWatch({ ...builtIn, name: 'reviews', title: 'Reviews', on: true, session: 's2' })).toContain(
		'is on: 1 waiting on your review',
	);
	expect(formatWatch({ ...builtIn, name: 'reviews', title: 'Reviews', on: false })).toContain(
		'`paude watch reviews on`',
	);
});
