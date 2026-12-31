import { readdir, realpath, stat } from 'fs/promises';
import os from 'os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'path';

import { pathsFromFolder, repoRoot } from './git';
import { editedFiles, sessionTurns } from './timeline';
import { listWorktrees } from './worktrees';

// Folders no one keeps a repository of their own in, and that are slow to go through
const SKIPPED = new Set(['node_modules', 'dist', 'build', 'target', 'vendor', 'coverage', '__pycache__', 'venv']);
// How deep under a project its repositories are looked for, and how many are taken at most: a bound on a runaway
// walk, well past a project that keeps a repository for each of its many parts (a mod suite's ninety)
const DEPTH = 4;
const MOST = 300;

// Every git repository within `folder`, itself included: the ones nested in it as deep as DEPTH (in hidden folders
// and the likes of node_modules none are looked for) and every worktree of each, wherever that is; each once, by
// where it really is
export const reposWithin = async folder => {
	const found = [];
	const walk = async (dir, depth) => {
		const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);

		if (entries.some(entry => entry.name === '.git')) found.push(dir);
		if (depth >= DEPTH || found.length >= MOST) return;
		await Promise.all(
			entries
				.filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && !SKIPPED.has(entry.name))
				.map(entry => walk(join(dir, entry.name), depth + 1)),
		);
	};

	await walk(folder, 0);

	const worktrees = await Promise.all(found.map(repo => listWorktrees(repo).catch(() => [])));
	const all = await Promise.all(
		[...found, ...worktrees.flat().map(({ path }) => path)].map(path => realpath(path).catch(() => null)),
	);

	return [...new Set(all.filter(Boolean))].slice(0, MOST);
};

// Whether `checkout` is the top of a repository `folder` holds, as reposWithin finds them: the folder's own, one nested
// in it, or a worktree of either, wherever that is
export const holdsCheckout = async (folder, checkout) => {
	const [real, top] = await Promise.all([folder, checkout].map(path => realpath(path).catch(() => null)));

	if (!real || !top || !(await stat(top)).isDirectory() || (await repoRoot(top)) !== top) return false;

	return (await listWorktrees(top)).some(({ path }) => isInside(real, path));
};

const isInside = (folder, path) => {
	const within = relative(folder, path);

	return !within.startsWith('..') && !isAbsolute(within) && !within.startsWith(sep);
};

// The nearest folder of a path that's still there to ask git in: an edit may have been a file since deleted, or a
// whole folder
const standingFolder = async path => {
	for (let folder = dirname(path); ; folder = dirname(folder)) {
		if ((await stat(folder).catch(() => null))?.isDirectory()) return folder;
		if (dirname(folder) === folder) return null;
	}
};

// The repository each folder an edit landed in is in, asked again past ROOT_MS: the panel asks on every read of a
// repository other than the folder's, and a long session edits in many folders
const ROOT_MS = 30 * 1000;
const rootsOf = new Map();

const folderRoot = async folder => {
	const known = rootsOf.get(folder);

	if (known && Date.now() - known.at < ROOT_MS) return known.root;

	const root = await repoRoot(folder);

	rootsOf.set(folder, { root, at: Date.now() });

	return root;
};

const repoName = (cwd, own, root) => {
	if (root === own) return basename(root) || root;
	if (isInside(cwd, root)) return relative(cwd, root);

	const home = os.homedir();

	return isInside(home, root) ? `~/${relative(home, root)}` : root;
};

// The repositories a session worked in: the one its folder is in, then each its edits landed in, last edited first.
// [{ root, name, own, inside }]: `own` for the folder's, `inside` for it or one within the folder.
export const touchedRepos = async (sessionId, cwd) => {
	const own = await repoRoot(cwd);
	const turns = sessionId ? await sessionTurns(sessionId, cwd) : [];
	const edited = turns.flatMap(turn => turn.steps.flatMap(editedFiles)).map(file => resolve(cwd, file));
	const roots = own ? [own] : [];

	for (const file of new Set(edited.reverse())) {
		const folder = await standingFolder(file);
		const root = folder && (await folderRoot(folder));

		if (root && !roots.includes(root)) roots.push(root);
	}

	return roots.map(root => ({
		root,
		name: repoName(cwd, own, root),
		own: root === own,
		inside: root === own || isInside(cwd, root),
	}));
};

// Those a person may open: a guest only the folder's and those within it, as with the files they may read
export const reposFor = async (identity, sessionId, cwd) =>
	(await touchedRepos(sessionId, cwd)).filter(repo => repo.inside || identity.owner);

// The folder git works from for a route asked of one of the session's repositories (`repo`, its top): the session's
// own folder when none is asked, or null when it isn't one this person may open
export const repoFolder = async (identity, { id, repo }, cwd) => {
	if (!repo) return cwd;
	if (repo === (await repoRoot(cwd))) return cwd;

	return (await reposFor(identity, id, cwd)).some(found => found.root === repo) ? repo : null;
};

// The folder git works from for a read about one file named from the session's folder: the top of the repository
// within the folder that the file is in, where it's one other than the folder's own, and the folder otherwise
export const fileFolder = async (cwd, name) => {
	const real = await realpath(cwd).catch(() => cwd);
	const file = resolve(real, name);

	if (!isInside(real, file)) return cwd;

	const folder = await standingFolder(file);
	const root = folder && (await folderRoot(folder));

	return root && root !== real && isInside(real, root) ? root : cwd;
};

// How the panels name a repository's files: from the session's folder, as its own repository's are, whichever of the
// session's repositories `folder` is the top of (`mods/a/src/A.java` for one within the folder, `../lib/a.js` for one
// beside it). { here, toFolder }: git's name for a file to the session's, and the session's back to one from `folder`.
export const namesIn = async (cwd, folder) => {
	if (folder === cwd) return { here: await pathsFromFolder(cwd), toFolder: name => name };

	const real = await realpath(cwd).catch(() => cwd);

	return {
		here: file => relative(real, join(folder, file)),
		toFolder: name => relative(folder, resolve(real, name)),
	};
};
