import { expect, test } from 'bun:test';

import { PING } from '../../shared/paudePrompts';
import { nudgeWith } from '../../server/keepWarm';
import { paudeBlocks } from './paudeBlocks';

// A prompt as Claude Code lays it out in the conversation: after its mark, wrapped at `cols` on spaces, the rest
// indented under the first row
const sent = (text, cols = 60) => {
	const rows = [];
	let row = '';

	for (const word of text.split(' ')) {
		if (row && row.length + 1 + word.length > cols - 2) {
			rows.push(row);
			row = word;
		} else row = row ? `${row} ${word}` : word;
	}
	rows.push(row);

	return rows.map((each, index) => `${index ? '  ' : '❯ '}${each}`);
};

test("a keep-going nudge on Claude's screen is found whole, with the suggestion it passed on", () => {
	const rows = [
		'⏺ Done: the flag is in.',
		'',
		...sent(nudgeWith('Add a test for --metric with no distance given.')),
		'',
		'⏺ Adding that test now.',
	];
	const [block] = paudeBlocks(rows);

	expect(block).toMatchObject({
		start: 2,
		kind: 'nudge',
		suggestion: 'Add a test for --metric with no distance given.',
	});
	expect(rows[block.end + 1]).toBe('');
	expect(paudeBlocks(rows)).toHaveLength(1);
});

test("a fabled session's nudge carries what its monitor decided as well as its suggestion", () => {
	const nudge = nudgeWith('Then update the docs.', { fabled: true, decided: 'Keep miles the default.' });
	const [block] = paudeBlocks(sent(nudge, 40));

	expect(block.decided).toBe('Keep miles the default.');
	expect(block.suggestion).toBe('Then update the docs.');
});

test("a keep-warm ping is folded with Claude's dot answering it, and the person's own prompts are left alone", () => {
	const rows = ['❯ Fix the race in saveHike', '', '⏺ Fixed.', '', ...sent(PING), '', '⏺ ·', '', '❯ thanks'];
	const blocks = paudeBlocks(rows);

	expect(blocks).toEqual([{ start: 4, end: 7, kind: 'ping' }]);
});

test("a nudge ends where Claude's own rows begin, even one indented as a tool's result is", () => {
	const rows = [...sent(nudgeWith('')), '  ⎿  Read src/format.js'];
	const [block] = paudeBlocks(rows);

	expect(block.end).toBe(rows.length - 2);
	expect(block.suggestion).toBe(null);
});
