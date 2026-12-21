import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';

// A run of the tests or the screenshots gets its own temp folder, and everything the run starts (test servers, the
// sessions they hold open, a game's dev server) carries it as TMPDIR. A run's processes go when it ends, however it
// ends: a watcher of its own, outside its process group so a ^C to the run doesn't reach it, ends them once the run's
// pipe to it closes, which a SIGKILL closes too. A run whose watcher didn't get to it is reaped by the next, found by
// the TMPDIR its processes still carry and the dead run's pid in its name.
// Resolved, as macOS's is a link (/var into /private/var) that git, pwd and realpath see through and a test's own
// paths otherwise wouldn't
const ROOT = realpathSync(os.tmpdir());
const PREFIX = 'paude-test-';
const NAME_END = '-[^\\0 /]+';
const RUN_DIR = new RegExp(
	`(?:^|\\0| )TMPDIR=(${ROOT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:/${PREFIX}\\d+${NAME_END})*/${PREFIX}(\\d+)${NAME_END})`,
);

const alive = pid => {
	try {
		process.kill(pid, 0);

		return true;
	} catch (error) {
		return error.code === 'EPERM';
	}
};

// [{ pid, dir, runPid }] for every process started by a run
const runProcesses = () => {
	const entries =
		process.platform === 'linux'
			? readdirSync('/proc')
					.filter(name => /^\d+$/.test(name))
					.map(pid => {
						try {
							return [Number(pid), readFileSync(`/proc/${pid}/environ`, 'latin1')];
						} catch {
							return null;
						}
					})
			: Bun.spawnSync(['ps', '-A', '-E', '-ww', '-o', 'pid=,command='])
					.stdout.toString()
					.split('\n')
					.map(line => /^\s*(\d+)\s(.*)$/.exec(line))
					.map(found => found && [Number(found[1]), found[2]]);

	return entries.flatMap(entry => {
		const found = entry && RUN_DIR.exec(entry[1]);

		return found && entry[0] !== process.pid ? [{ pid: entry[0], dir: found[1], runPid: Number(found[2]) }] : [];
	});
};

const kill = pids => {
	for (const pid of pids)
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			// Gone already
		}
};

export const reap = dirs => {
	const doomed = dir => dirs.some(gone => dir === gone || dir.startsWith(`${gone}/`));

	kill(runProcesses().flatMap(found => (doomed(found.dir) ? [found.pid] : [])));
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
};

// Held, so its pipe stays open as long as this run does
let watcher;

const deadRun = name => {
	const pid = Number(name.startsWith(PREFIX) && name.slice(PREFIX.length).split('-')[0]);

	return pid && !alive(pid);
};

// Reaps what dead runs left, then makes this run's folder its TMPDIR and starts its watcher; end() reaps the run now
export const startRun = () => {
	reap([
		...readdirSync(ROOT)
			.filter(deadRun)
			.map(name => path.join(ROOT, name)),
		...runProcesses()
			.filter(found => !alive(found.runPid))
			.map(found => found.dir),
	]);

	const dir = mkdtempSync(path.join(ROOT, `${PREFIX}${process.pid}-`));
	const { TMPDIR: _, ...environment } = process.env;

	watcher = Bun.spawn([process.execPath, import.meta.path, dir], {
		env: environment,
		stdin: 'pipe',
		stdout: 'ignore',
		stderr: 'ignore',
		detached: true,
	});
	watcher.unref();
	process.env.TMPDIR = dir;

	return { dir, end: () => reap([dir]) };
};

if (import.meta.main) {
	await Bun.stdin.text();
	reap([process.argv[2]]);
}
