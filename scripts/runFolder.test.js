import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, expect, test } from 'bun:test';

import { reap } from './runFolder';

// Bun rather than sleep: macOS hides the environment of the programs it ships, and that is what a run's processes are
// found by
const LINGER = [process.execPath, '-e', 'await Bun.sleep(60_000)'];

let folder;
let left = [];

afterEach(() => {
	for (const pid of left)
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			// Reaped
		}
	rmSync(folder, { recursive: true, force: true });
});

const alive = pid => {
	try {
		process.kill(pid, 0);

		return true;
	} catch {
		return false;
	}
};

test('a run killed outright still has what it started ended and its folder gone, by its watcher', async () => {
	folder = mkdtempSync(join(os.tmpdir(), 'run-'));
	writeFileSync(
		join(folder, 'run.js'),
		`
import { startRun } from '${import.meta.dir}/runFolder';

const { dir } = startRun();
const server = Bun.spawn(${JSON.stringify(LINGER)}, { env: { ...process.env } });

console.log(JSON.stringify({ dir, server: server.pid }));
setInterval(() => {}, 1000);
`,
	);

	const run = Bun.spawn(['bun', join(folder, 'run.js')], { stdout: 'pipe' });
	const reader = run.stdout.getReader();
	const { dir, server } = JSON.parse(new TextDecoder().decode((await reader.read()).value));

	left = [server];
	expect(alive(server)).toBe(true);
	run.kill('SIGKILL');
	await run.exited;

	for (const until = Date.now() + 5000; (alive(server) || existsSync(dir)) && Date.now() < until;) await Bun.sleep(100);

	expect({ serverAlive: alive(server), folderLeft: existsSync(dir) }).toEqual({
		serverAlive: false,
		folderLeft: false,
	});
});

test("a run inside another run's folder has its processes ended with its folder, and with the outer one's", async () => {
	folder = mkdtempSync(join(realpathSync(os.tmpdir()), '..', `paude-test-${process.pid}-`));
	const inner = join(folder, `paude-test-${process.pid}-inner`);
	const sleepIn = dir => {
		mkdirSync(dir, { recursive: true });

		return Bun.spawn(LINGER, { env: { ...process.env, TMPDIR: dir }, detached: true }).pid;
	};

	const reapedByItsOwn = sleepIn(inner);
	const reapedByTheOuter = sleepIn(join(folder, `paude-test-${process.pid}-other`));

	left = [reapedByItsOwn, reapedByTheOuter];
	reap([inner]);
	await Bun.sleep(100);
	const ownAfterItsOwn = alive(reapedByItsOwn);

	reap([folder]);
	await Bun.sleep(100);

	expect({ own: ownAfterItsOwn, outer: alive(reapedByTheOuter) }).toEqual({ own: false, outer: false });
});
