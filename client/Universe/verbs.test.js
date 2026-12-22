import { expect, test } from 'bun:test';

import { VERBS } from './verbs';

test("a session's panels each have a key of their own, none taken by its card's own verbs: reply, watch, lifetime, open, delete and look closer", () => {
	const keys = VERBS.map(({ hotkey }) => hotkey);

	expect(new Set(keys).size).toBe(keys.length);
	for (const own of ['r', 'w', 'i', 'o', 'x', 'z']) expect(keys).not.toContain(own);
});
