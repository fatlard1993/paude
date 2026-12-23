import { expect, test } from 'bun:test';

import { clashNotice, takeNotes, toldAt } from './clashTalk';

const editor = { id: 'ed-1', title: 'Cart total', project: 'shop', cwd: '/w/shop' };
const other = { id: 'ot-1', title: 'Tax rules', project: 'shop', cwd: '/w/shop' };

test('a session editing a file another is still changing is told so at once, and the other at its next hook', () => {
	const note = clashNotice({ editor, file: '/w/shop/src/total.js', others: [other], now: 1000 });

	expect(note).toContain('"Tax rules"');
	expect(note).toContain('src/total.js');
	expect(note).toContain('git diff -- src/total.js');
	expect(note).toContain('ask the person');
	expect(toldAt(editor.id, other.id)).toBe(1000);
	// Either way round
	expect(toldAt(other.id, editor.id)).toBe(1000);

	const [held] = takeNotes(other.id);

	expect(held).toContain('"Cart total"');
	expect(held).toContain('just edited src/total.js');
	// Taken once
	expect(takeNotes(other.id)).toEqual([]);
});

test('a pair is told once a file, however often it is edited again', () => {
	const a = { ...editor, id: 'ed-2' };
	const b = { ...other, id: 'ot-2' };

	expect(clashNotice({ editor: a, file: '/w/shop/a.js', others: [b], now: 1 })).toBeTruthy();
	expect(clashNotice({ editor: a, file: '/w/shop/a.js', others: [b], now: 2 })).toBeNull();
	// Nor when the other is the one editing it next
	expect(clashNotice({ editor: b, file: '/w/shop/a.js', others: [a], now: 3 })).toBeNull();
	// Another file is news
	expect(clashNotice({ editor: a, file: '/w/shop/b.js', others: [b], now: 4 })).toBeTruthy();
	expect(toldAt(a.id, b.id)).toBe(4);
});

test('nothing to tell with no one else on the file', () => {
	expect(clashNotice({ editor: { ...editor, id: 'ed-3' }, file: '/w/shop/a.js', others: [], now: 1 })).toBeNull();
	expect(toldAt('ed-3', 'nobody')).toBeNull();
});
