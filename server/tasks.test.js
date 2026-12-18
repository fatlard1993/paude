import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, test } from 'bun:test';

import {
	discoverTasks,
	findProblems,
	initTasks,
	reapLeftoverRuns,
	runOutput,
	runTask,
	runsOf,
	stopRun,
	stopTasksOf,
	testCounts,
	keepServing,
	workingBuild,
	workingSaves,
} from './tasks';
import { markProcess } from './processMarks';

let cwd;

beforeAll(async () => {
	cwd = await mkdtemp(path.join(os.tmpdir(), 'paude-tasks-'));
	await mkdir(path.join(cwd, 'src'));
	await writeFile(path.join(cwd, 'src', 'app.ts'), 'x\n'.repeat(20));
	await writeFile(path.join(cwd, 'src', 'app.test.js'), 'x\n'.repeat(20));
	await writeFile(
		path.join(cwd, 'package.json'),
		JSON.stringify({
			scripts: {
				test: 'bun test',
				lint: 'eslint .',
				dev: 'vite',
				pretest: 'echo',
				slow: 'sleep 30',
				hello: 'echo hello',
			},
		}),
	);
	await writeFile(path.join(cwd, 'bun.lock'), '');
	await writeFile(path.join(cwd, 'Makefile'), 'build:\n\tcc main.c\n.PHONY: build\nCC := gcc\n');
	await writeFile(path.join(cwd, 'justfile'), 'deploy target:\n\techo {{target}}\n');
});

afterAll(() => rm(cwd, { recursive: true, force: true }));

test("finds the project's own tasks, run its way, and what each is for", async () => {
	const tasks = await discoverTasks(cwd);

	expect(tasks.map(({ id, kind }) => [id, kind])).toEqual([
		['package.json:test', 'test'],
		['package.json:lint', 'check'],
		['package.json:dev', 'serve'],
		['package.json:slow', 'run'],
		['package.json:hello', 'run'],
		['Makefile:build', 'build'],
		['justfile:deploy', 'run'],
	]);
	expect(tasks[0].command).toEqual(['bun', 'run', 'test']);
});

test('finds problems in what compilers, linters and test runners print, in project files only', async () => {
	const printed = [
		'src/app.ts(3,7): error TS2322: Type string is not assignable to type number.',
		`${cwd}/src/app.ts`,
		'   5:1  error  Unexpected var  no-var',
		'  12:4  warning  Unused x  no-unused-vars',
		'error: expect(received).toBe(expected)',
		`      at <anonymous> (${cwd}/src/app.test.js:9:12)`,
		'node_modules/lib/index.js:1:1: error: not ours',
		'elsewhere/missing.ts:4:2: error: not a file here',
	].join('\n');

	expect((await findProblems(printed, cwd)).map(({ file, line, severity }) => [file, line, severity])).toEqual([
		['src/app.ts', 3, 'error'],
		['src/app.ts', 5, 'error'],
		['src/app.ts', 12, 'warning'],
		['src/app.test.js', 9, 'error'],
	]);
});

test("reads a test run's counts from the usual runners", () => {
	expect(testCounts('\n 41 pass\n 2 fail\n')).toEqual({ passed: 41, failed: 2, errors: 0 });
	expect(testCounts('Tests:       1 failed, 30 passed, 31 total')).toEqual({ passed: 30, failed: 1, errors: 0 });
	expect(testCounts('===== 3 failed, 10 passed in 0.5s =====')).toEqual({ passed: 10, failed: 3, errors: 0 });
	expect(testCounts('test result: ok. 5 passed; 0 failed; 0 ignored')).toEqual({ passed: 5, failed: 0, errors: 0 });
	expect(testCounts('ok  \texample.com/a\t0.1s\nFAIL\texample.com/b\t0.2s')).toEqual({
		passed: 1,
		failed: 1,
		errors: 0,
	});
	expect(testCounts('built in 2s')).toBeNull();
});

test('counts what broke outside a test as errors', () => {
	expect(testCounts('\n 12 pass\n 0 fail\n 1 error\n')).toEqual({ passed: 12, failed: 0, errors: 1 });
	expect(testCounts('===== 10 passed, 2 errors in 0.5s =====')).toEqual({ passed: 10, failed: 0, errors: 2 });
	expect(testCounts('Test Suites: 1 failed, 4 passed, 5 total\nTests:       30 passed, 30 total')).toEqual({
		passed: 30,
		failed: 0,
		errors: 1,
	});
});

test('runs a task, keeps what it prints, and stops one with what it started', async () => {
	const done = await runTask('session-a', cwd, 'package.json:hello');

	for (let tries = 0; runsOf('session-a')[0].code === undefined && tries < 50; tries++) await Bun.sleep(100);
	expect(runOutput('session-a', done.id).output).toContain('hello');
	expect(runsOf('session-a')[0].code).toBe(0);

	const slow = await runTask('session-a', cwd, 'package.json:slow');

	await expect(runTask('session-a', cwd, 'package.json:slow')).rejects.toThrow('already running');
	await Bun.sleep(300);
	await stopRun('session-a', slow.id);
	for (let tries = 0; runsOf('session-a')[1].code === undefined && tries < 50; tries++) await Bun.sleep(100);
	expect(runsOf('session-a')[1]).toMatchObject({ stopped: true });
	expect(runsOf('session-a')[1].code).not.toBe(0);
});

test("stops a session's tasks paude forgot when it restarted, found by their mark", async () => {
	const forgotten = Bun.spawn(['sleep', '30'], {
		env: { ...process.env, PAUDE_SESSION: 'session-forgotten', PAUDE_TASK: 'run-before-restart' },
	});
	const bystander = Bun.spawn(['sleep', '30'], {
		env: { ...process.env, PAUDE_SESSION: 'session-other', PAUDE_TASK: 'run-elsewhere' },
	});
	// As paude marks a run it starts, for where the environment can't be read (macOS)
	markProcess(forgotten.pid, 'session-forgotten', 'run-before-restart');
	markProcess(bystander.pid, 'session-other', 'run-elsewhere');

	await stopTasksOf('session-forgotten');
	expect(await forgotten.exited).not.toBe(0);
	expect(bystander.exitCode).toBeNull();
	bystander.kill();
});

test("a run left by a paude that's gone is stopped; one this paude started, or another live paude's, is kept", async () => {
	const orphan = Bun.spawn(['sleep', '30']);
	const ours = Bun.spawn(['sleep', '30']);
	const processes = async () => [
		// Its top's parent is gone: left over, and its child with it
		{ pid: orphan.pid, parent: 2 ** 22 + 7, session: 's', task: 'left' },
		// Started by this paude
		{ pid: ours.pid, parent: process.pid, session: 's', task: 'mine' },
	];

	expect(await reapLeftoverRuns({ processes })).toEqual([orphan.pid]);
	expect(await orphan.exited).not.toBe(0);
	expect(ours.killed).toBe(false);
	ours.kill();
});

test("an arcade game's server, as it's built, keeps one port, and saves and builds its page apart from the house's live copy", async () => {
	const data = await mkdtemp(path.join(os.tmpdir(), 'paude-data-'));
	const game = await mkdtemp(path.join(os.tmpdir(), 'paude-game-'));

	await initTasks(data);
	await writeFile(path.join(game, '.paude-arcade.json'), '{}');
	await writeFile(
		path.join(game, 'package.json'),
		JSON.stringify({ scripts: { dev: 'echo "port=$PORT saves=$GAME_DATABASE page=$GAME_BUILD"' } }),
	);
	// A game's scaffold is bun's, so its scripts run with bun rather than whichever package manager the machine has first
	await writeFile(path.join(game, 'bun.lock'), '');

	const run = await runTask('session-arcade', game, 'package.json:dev');

	for (let tries = 0; runsOf('session-arcade')[0].code === undefined && tries < 50; tries++) await Bun.sleep(100);

	const printed = runOutput('session-arcade', run.id).output;

	expect(printed).toMatch(/port=41\d\d\d/);
	expect(printed).toContain(`saves=${workingSaves(game)}`);
	expect(workingSaves(game).startsWith(path.join(data, 'arcade-saves'))).toBe(true);
	expect(printed).toContain(`page=${workingBuild(game)}`);
	expect(workingBuild(game).startsWith(path.join(data, 'arcade-builds'))).toBe(true);
	await rm(data, { recursive: true, force: true });
	await rm(game, { recursive: true, force: true });
});

test("an arcade's dev server is started when it isn't running and the project has one", async () => {
	const game = await mkdtemp(path.join(os.tmpdir(), 'paude-serving-'));
	const started = [];
	const start = async (...args) => started.push(args);

	expect(await keepServing('no-dev', game, { start })).toBe(false);
	await writeFile(path.join(game, 'package.json'), JSON.stringify({ scripts: { dev: 'true' } }));
	expect(await keepServing('no-dev', game, { start })).toBe(true);
	expect(started).toEqual([['no-dev', game, 'package.json:dev']]);
	await rm(game, { recursive: true, force: true });
});
