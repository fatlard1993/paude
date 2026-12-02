import { expect, test } from 'bun:test';

import { deletedBy, summarize, tidyLookBack } from './signalsSummary';

const record = (id, more = {}) => ({
	id,
	at: '2026-11-25T10:00:00Z',
	prompts: 3,
	tools: { Bash: 4, Read: 1 },
	programs: { git: 2 },
	spent: 1000,
	activeMs: 60_000,
	interruptions: 1,
	declined: 0,
	...more,
});
const nothingOpen = { questions: 0, deferred: 0, unrecorded: 0, unread: 0, git: { unpushed: 0, uncommitted: 0 } };

test('who deleted it, by kind: a person, a session, the sweep, a short life, or unknown for older records', () => {
	expect(['person', 'session abc', 'sweep', 'brief', undefined].map(deletedBy)).toEqual([
		'person',
		'session',
		'sweep',
		'brief',
		'unknown',
	]);
});

test('signals read together: totals, what earns its place, how sessions ended, and what each tidy-up deleted', () => {
	const summary = summarize({
		signals: [
			record('a', { by: 'session tidy1', open: nothingOpen }),
			record('b', { by: 'session tidy1', open: { ...nothingOpen, deferred: 2, git: { unpushed: 1 } } }),
			record('c', { by: 'sweep', tools: { Bash: 1 } }),
			record('d'),
			record('g', { by: 'person', open: { ...nothingOpen, questions: 1 } }),
		],
		tidies: [{ id: 'tidy1', projects: ['shop'], sessions: 5, withOpen: 2 }],
		sweep: { at: 'now', deleted: ['c'], held: { e: ['1 put off', '2 commits unpushed'], f: ['1 put off'] } },
	});

	expect(summary).toMatchObject({
		sessions: 5,
		spent: 5000,
		activeMs: 300_000,
		interruptions: 5,
		deletedBy: { session: 2, sweep: 1, unknown: 1, person: 1 },
		lostWithOpen: { sessions: 1, questions: 1, deferred: 0, unpushed: 0 },
		puntedWithOpen: { sessions: 1, deferred: 2, unpushed: 1, questions: 0 },
		tidies: [{ id: 'tidy1', sessions: 5, withOpen: 2, deleted: 2, punted: 1 }],
		sweep: {
			deleted: 1,
			held: 2,
			heldFor: [
				{ reason: 'put off', sessions: 2 },
				{ reason: 'commits unpushed', sessions: 1 },
			],
		},
	});
	expect(summary.tools[0]).toEqual({ name: 'Bash', uses: 17, sessions: 5 });
});

test('a tidy brief opens with what went while still open and what the sweep holds, or with nothing', () => {
	const quiet = summarize({ signals: [record('a', { open: nothingOpen })], tidies: [], sweep: null });

	expect(tidyLookBack(quiet)).toEqual([]);

	const letGo = summarize({
		signals: [record('a', { by: 'session tidy1', open: { ...nothingOpen, deferred: 3 } })],
		tidies: [{ id: 'tidy1', projects: ['shop'], sessions: 1, withOpen: 1 }],
		sweep: null,
	});

	expect(tidyLookBack(letGo)).toEqual([]);

	const lines = tidyLookBack(
		summarize({
			signals: [record('b', { open: { ...nothingOpen, questions: 1, deferred: 2 } })],
			tidies: [],
			sweep: { at: 'now', deleted: [], held: { e: ['3 turns not read for decisions'] } },
		}),
	);

	expect(lines).toEqual([
		'Before now, 1 session went with something still open (1 question, 2 put off). Look hardest for those kinds here.',
		"paude's daily sweep is holding 1 old session for what it left open (1 for turns not read for decisions): a tidy-up is how they get settled.",
	]);
});
