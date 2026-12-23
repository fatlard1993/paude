import { expect, test } from 'bun:test';

import { comms } from './art';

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
