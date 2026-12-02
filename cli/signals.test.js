import { expect, test } from 'bun:test';

import { summarize } from '../server/signalsSummary';
import { formatSignals } from './signals';

test('says so when there is nothing yet', () => {
	expect(formatSignals(summarize({ signals: [], tidies: [], sweep: null }))).toContain('No session has been deleted');
});

test('what went still open, each tidy-up, the last sweep, and what gets used, older records left out of the measures', () => {
	const text = formatSignals(
		summarize({
			signals: [
				{ id: 'old', at: '2026-11-20T00:00:00Z', prompts: 2, tools: { Bash: 1 } },
				{
					id: 'new',
					at: '2026-11-28T00:00:00Z',
					by: 'session t1',
					prompts: 1,
					spent: 2_000_000,
					activeMs: 1_800_000,
					interruptions: 1,
					declined: 2,
					tools: { Bash: 3 },
					open: { questions: 1, deferred: 0, unrecorded: 0, git: { unpushed: 0, uncommitted: 0 } },
				},
			],
			tidies: [{ id: 't1', at: '2026-11-28T09:00:00Z', projects: ['shop'], sessions: 4, withOpen: 1 }],
			sweep: { at: '2026-11-29T03:00:00Z', deleted: [], held: { x: ['2 put off'] } },
		}),
	);

	expect(text).toContain('2 sessions deleted since 2026-11-20 (1 by unknown, 1 by session).');
	expect(text).toContain('Deleted with something still open, outside a tidy-up: 0 of the 1 whose open work was read');
	expect(text).toContain('Let go by a tidy-up with something still open: 1.');
	expect(text).toContain(
		'2026-11-28 09:00  shop: handed 4, 1 with open work; deleted 1, 1 of them let go with something open',
	);
	expect(text).toContain('Last sweep 2026-11-29 03:00: 0 deleted, 1 held (1 for put off).');
	expect(text).toContain('Of the 1 measured: spent 2.0M base-input-token equivalents over 0.5h active');
	expect(text).toContain('  Bash  4 (in 2)');
});
