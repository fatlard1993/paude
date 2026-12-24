import { expect, test } from 'bun:test';

import { commTip, comms, shut } from './art';

const head = [
	'...kkkkk...',
	'.kkaaaaakk.',
	'kaaaaaaaaak',
	'kaaaaaaaaAk',
	'keWeaaaeWek',
	'keeeeaeeeek',
	'.kaeeaeeAk.',
	'.kaaaaaaAk.',
	'..kaaaaAk..',
	'...kaaAk...',
];
// Where its eyes are, counted from its chin and its middle, so a head padded out reads the same
const eyesOf = rows =>
	rows.flatMap((row, y) =>
		[...row].flatMap((letter, x) => (letter === 'e' ? [`${x - row.length / 2},${rows.length - y}`] : [])),
	);

test('a comm unit leaves the face as it was, and is drawn centered where the bare head is', () => {
	const worn = comms(head);

	expect(eyesOf(worn)).toEqual(eyesOf(head));
	expect(worn.every(row => row.length === worn[0].length)).toBe(true);
	expect(worn[0].length - head[0].length).toBe(4);
	// Its antenna rises over the skull, lit at its tip
	expect(worn.findIndex(row => row.includes('W'))).toBe(0);
	expect(worn.length).toBeGreaterThan(head.length);
});

test("a comm unit's tip, where it lights up, is the middle of the lit row over its skull", () => {
	const worn = comms(head);
	const { x, y } = commTip(worn);
	const row = worn[Math.floor(y)];

	expect(Math.floor(y)).toBe(0);
	expect(row.slice(Math.floor(x) - 1, Math.floor(x) + 2)).toBe('WWW');
});

test("a comm unit's tip stays lit, and is found, on a head with its eyes shut", () => {
	const worn = comms(head);
	const closed = shut(worn);

	expect(closed[0]).toBe(worn[0]);
	expect(commTip(closed)).toEqual(commTip(worn));
	expect(closed.some(row => row.includes('e'))).toBe(true);
	expect(closed.filter(row => row.includes('e')).length).toBe(1);
});
