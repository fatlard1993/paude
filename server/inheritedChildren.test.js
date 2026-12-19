import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, describe, expect, test } from 'bun:test';

const here = import.meta.dir;
let folder;
let watched;

afterEach(() => {
	watched?.kill('SIGKILL');
	rmSync(folder, { recursive: true, force: true });
});

const entry = ({ reaps }) => `
import { reapInherited } from '${here}/inheritedChildren';

import { existsSync, appendFileSync, writeFileSync } from 'fs';
import askHaiku from '${here}/haiku';
import { setClaudePath } from '${here}/sessions/running';

${reaps ? 'reapInherited({ everyMs: 100 });' : ''}
console.log('run');

if (!existsSync('${folder}/asked')) {
	writeFileSync('${folder}/asked', '');
	setClaudePath('${folder}/claude');
	askHaiku('hello');
	setTimeout(() => appendFileSync(import.meta.path, '\\n'), 300);
}

setInterval(() => {}, 1000);
`;

const childStates = pid =>
	Bun.spawnSync(['ps', '-A', '-o', 'ppid=,stat='])
		.stdout.toString()
		.split('\n')
		.map(line => line.trim().split(/\s+/))
		.filter(([ppid]) => Number(ppid) === pid)
		.map(([, stat]) => stat);

// A server under `bun --watch` asks Haiku, then reloads (the same pid, a new image) while Claude is still answering
const reloadMidAnswer = async ({ reaps }) => {
	folder = mkdtempSync(join(os.tmpdir(), 'paude-inherited-'));
	writeFileSync(join(folder, 'claude'), '#!/bin/sh\nsleep 1\n');
	chmodSync(join(folder, 'claude'), 0o755);
	writeFileSync(join(folder, 'server.js'), entry({ reaps }));

	watched = Bun.spawn(['bun', '--watch', join(folder, 'server.js')], { cwd: folder, stdout: 'pipe', stderr: 'pipe' });

	let output = '';

	for await (const chunk of watched.stdout) {
		output += new TextDecoder().decode(chunk);
		if (output.split('run').length > 2) break;
	}

	await Bun.sleep(2000);

	return childStates(watched.pid);
};

describe('reapInherited', () => {
	test("a Claude answering across a --watch reload is reaped once it's done, not left defunct", async () => {
		expect(await reloadMidAnswer({ reaps: true })).toEqual([]);
	}, 15_000);

	test('without it, the Claude is left defunct: the leak it closes', async () => {
		expect((await reloadMidAnswer({ reaps: false })).filter(state => state.startsWith('Z'))).toHaveLength(1);
	}, 15_000);
});
