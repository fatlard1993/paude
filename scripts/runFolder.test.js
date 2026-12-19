import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, expect, test } from 'bun:test';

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
const server = Bun.spawn(['sleep', '60'], { env: { ...process.env } });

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
