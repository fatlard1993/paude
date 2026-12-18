import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, test } from 'bun:test';

import pathWithoutGh from './pathWithoutGh';

const folderOf = (...names) => {
	const folder = mkdtempSync(join(tmpdir(), 'paude-bin-'));

	for (const name of names) {
		writeFileSync(join(folder, name), '#!/bin/sh\n');
		chmodSync(join(folder, name), 0o755);
	}

	return folder;
};

test('gh is gone and git, beside it in the same folder as on a CI runner, is still found', () => {
	const bin = folderOf('gh', 'git');
	const other = folderOf('bun');
	const PATH = pathWithoutGh([bin, other].join(delimiter));

	expect(Bun.which('gh', { PATH })).toBeNull();
	expect(Bun.which('git', { PATH })).toBeTruthy();
	expect(Bun.which('bun', { PATH })).toBe(join(other, 'bun'));
});
