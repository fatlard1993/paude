import { expect, test } from 'bun:test';

import { markedUnder } from './ports';

test("a process is its nearest marked ancestor's, a root its own, and one under nothing marked is no one's", () => {
	const table = [
		{ pid: 1, parent: 0 },
		{ pid: 10, parent: 1 },
		{ pid: 11, parent: 10 },
		{ pid: 12, parent: 11 },
		{ pid: 20, parent: 11 },
		{ pid: 21, parent: 20 },
		{ pid: 30, parent: 1 },
	];
	const roots = new Map([
		[10, { session: 's', task: null }],
		[20, { session: 's', task: 'run' }],
	]);

	expect(Object.fromEntries(markedUnder(table, roots).map(({ pid, session, task }) => [pid, [session, task]]))).toEqual(
		{
			10: ['s', null],
			11: ['s', null],
			12: ['s', null],
			20: ['s', 'run'],
			21: ['s', 'run'],
		},
	);
});

test('a parent loop or a parent gone ends the walk', () => {
	const table = [
		{ pid: 5, parent: 6 },
		{ pid: 6, parent: 5 },
		{ pid: 7, parent: 99 },
	];

	expect(markedUnder(table, new Map())).toEqual([]);
});
