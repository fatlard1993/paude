import { mkdir, mkdtemp, realpath, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { expect, test } from 'bun:test';

import { holdsCheckout, repoFolder, reposFor, reposWithin, touchedRepos } from './repos';

const git = (cwd, ...args) =>
	Bun.spawnSync(['git', ...args], { cwd, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' } });

test("a project's repositories are found however deep they nest, its worktrees with them, none from node_modules", async () => {
	const dir = await mkdtemp(path.join(os.tmpdir(), 'paude-repos-'));

	try {
		const top = path.join(dir, 'project');
		const nested = path.join(top, 'packages', 'inner');
		const hidden = path.join(top, 'node_modules', 'dep');

		for (const repo of [top, nested, hidden]) {
			await mkdir(repo, { recursive: true });
			git(repo, 'init', '-q', '-b', 'main');
			git(repo, '-c', 'user.name=T', '-c', 'user.email=t@e.x', 'commit', '-q', '--allow-empty', '-m', 'first');
		}
		await writeFile(path.join(top, 'file.txt'), 'x');
		git(top, 'worktree', 'add', '-q', '-b', 'side', path.join(dir, 'side'));

		const found = await reposWithin(top);
		const real = async place => (await import('fs/promises')).realpath(place);

		expect(found.sort()).toEqual([await real(top), await real(nested), await real(path.join(dir, 'side'))].sort());
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a project that keeps a repository for each of its many parts has every one of them found', async () => {
	const dir = await mkdtemp(path.join(os.tmpdir(), 'paude-repos-'));

	try {
		const parts = Array.from({ length: 95 }, (_, index) => path.join(dir, `part-${index}`));

		for (const part of parts) {
			await mkdir(path.join(part, '.git'), { recursive: true });
		}

		expect((await reposWithin(dir)).length).toBe(parts.length);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a session's repositories are its folder's and each its edits landed in, last edited first; a guest's only within", async () => {
	const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'paude-touched-')));
	const was = process.env.CLAUDE_CONFIG_DIR;
	const id = 't0000000-0000-4000-8000-000000000000';
	const suite = path.join(dir, 'minecraft');
	const [first, second, elsewhere] = [path.join(suite, 'mod-a'), path.join(suite, 'mod-b'), path.join(dir, 'lib')];
	const edit = (n, file) => ({
		type: 'assistant',
		timestamp: `2026-11-29T12:00:0${n}.000Z`,
		message: { content: [{ type: 'tool_use', id: `e${n}`, name: 'Edit', input: { file_path: file } }] },
	});
	const done = n => ({
		type: 'user',
		timestamp: `2026-11-29T12:00:0${n}.500Z`,
		message: { content: [{ type: 'tool_result', tool_use_id: `e${n}`, content: 'ok' }] },
	});
	const lines = [
		{ type: 'user', uuid: 'p0', timestamp: '2026-11-29T12:00:00.000Z', message: { content: 'tidy the mods' } },
		edit(1, path.join(first, 'src', 'A.java')),
		done(1),
		edit(2, path.join(elsewhere, 'gone', 'deleted.js')),
		done(2),
		edit(3, path.join(second, 'B.java')),
		done(3),
		edit(4, path.join(suite, 'notes.txt')),
		done(4),
	];

	process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude');
	try {
		for (const repo of [first, second, elsewhere]) {
			await mkdir(repo, { recursive: true });
			git(repo, 'init', '-q', '-b', 'main');
		}
		const transcripts = path.join(dir, 'claude', 'projects', suite.replace(/[^a-zA-Z0-9]/g, '-'));

		await mkdir(transcripts, { recursive: true });
		await writeFile(path.join(transcripts, `${id}.jsonl`), lines.map(line => `${JSON.stringify(line)}\n`).join(''));

		expect(await touchedRepos(id, suite)).toEqual([
			{ root: second, name: 'mod-b', own: false, inside: true },
			{ root: elsewhere, name: elsewhere, own: false, inside: false },
			{ root: first, name: 'mod-a', own: false, inside: true },
		]);
		expect((await reposFor({ owner: false }, id, suite)).map(repo => repo.root)).toEqual([second, first]);

		expect(await repoFolder({ owner: true }, { id }, suite)).toBe(suite);
		expect(await repoFolder({ owner: true }, { id, repo: elsewhere }, suite)).toBe(elsewhere);
		expect(await repoFolder({ owner: false }, { id, repo: elsewhere }, suite)).toBeNull();
		expect(await repoFolder({ owner: true }, { id, repo: dir }, suite)).toBeNull();

		// A session in a repository has it first, by its own name, whatever it edited last
		git(suite, 'init', '-q', '-b', 'main');
		expect((await touchedRepos(id, suite)).map(repo => repo.name)).toEqual(['minecraft', 'mod-b', elsewhere, 'mod-a']);
	} finally {
		if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR;
		else process.env.CLAUDE_CONFIG_DIR = was;
		await rm(dir, { recursive: true, force: true });
	}
});

test('a project holds the repositories nested in it and their worktrees wherever they are, not a folder of one nor a repository beside it', async () => {
	const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'paude-repos-')));

	try {
		// The project itself is no repository, only a folder of them
		const project = path.join(dir, 'project');
		const nested = path.join(project, 'mods', 'inner');
		const beside = path.join(dir, 'beside');

		for (const repo of [nested, beside]) {
			await mkdir(path.join(repo, 'src'), { recursive: true });
			git(repo, 'init', '-q', '-b', 'main');
			git(repo, '-c', 'user.name=T', '-c', 'user.email=t@e.x', 'commit', '-q', '--allow-empty', '-m', 'first');
		}
		git(nested, 'worktree', 'add', '-q', '-b', 'side', path.join(dir, 'side'));

		expect(await holdsCheckout(project, nested)).toBe(true);
		expect(await holdsCheckout(project, path.join(dir, 'side'))).toBe(true);
		expect(await holdsCheckout(nested, nested)).toBe(true);
		for (const other of [project, path.join(nested, 'src'), beside, path.join(dir, 'nowhere')])
			expect(await holdsCheckout(project, other)).toBe(false);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
