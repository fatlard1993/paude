import { expect, test } from 'bun:test';

import { anyOpen, openCounts, openLines, openOf, openWorkOf } from './openWork';

const decision = (kind, chose, more = {}) => ({ kind, chose, place: null, filed: false, question: null, ...more });

test("a session's open work: questions put to the person, work put off, and what is written down nowhere", () => {
	const open = openOf([
		decision('decision', 'lock per user', { question: 'Per user or per session?' }),
		decision('deferred', 'add a retry later'),
		decision('direction', 'keep commits terse'),
		decision('decision', 'use sqlite', { place: 'commit abc123' }),
		decision('finding', 'the cache is per process', { filed: true }),
	]);

	expect(open).toEqual({
		questions: [{ question: 'Per user or per session?', about: 'lock per user' }],
		unrecorded: [{ kind: 'direction', chose: 'keep commits terse' }],
		deferred: [{ chose: 'add a retry later' }],
	});
});

test('git left behind counts as open, and nothing at all is done', async () => {
	const none = await openWorkOf('s', '/nowhere', { decisionsOf: async () => ({ decisions: [], unread: 0 }) });

	expect(none).toEqual({ questions: [], unrecorded: [], deferred: [], unread: 0, git: null });
	expect(anyOpen(none)).toBe(false);
	expect(anyOpen({ ...none, git: { unpushed: 2, uncommitted: 0 } })).toBe(true);
	expect(openCounts({ ...none, unread: 3 })).toEqual({ questions: 0, unrecorded: 0, deferred: 0, unread: 3 });
});

test('as brief lines: each item a sentence, the rest counted, git and unread turns said', () => {
	const lines = openLines(
		{
			questions: [{ question: 'Which?', about: 'the lock' }],
			deferred: [{ chose: 'a' }, { chose: 'b' }],
			unrecorded: [],
			unread: 4,
			git: { unpushed: 1, uncommitted: 0, stashes: 0 },
		},
		{ most: 2 },
	);

	expect(lines).toEqual([
		'    · asks you: Which? (about: the lock)',
		'    · put off: a',
		'    · and 1 more (paude\'s decisions panel has them all)',
		'    · git: 1 of its commits unpushed',
		'    · 4 turns not read for decisions yet: its transcript may hold more',
	]);
});
