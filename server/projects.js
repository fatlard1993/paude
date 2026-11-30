import { mkdir, readFile, readdir, realpath, stat } from 'fs/promises';
import os from 'os';
import { basename, dirname, join, relative, resolve, sep } from 'path';

import writeJsonFile from '../shared/writeJsonFile';
import readJsonFile from '../shared/readJsonFile';

// Projects are the folders directly under the projects root, plus folders registered from anywhere else:
// [{ name, path }] in folders.json, each named after its folder (with a number when the name is taken)
let root;
let foldersFile;
let folders = [];
// A worktree belongs to its project wherever it lives: [{ path, project, made }] in worktrees.json, `made` when paude
// created it (and so may remove it)
let worktreesFile;
let worktrees = [];
// Folders under the projects root taken off the list (their names, in hidden-projects.json); adding one brings it back
let hiddenFile;
let hidden = [];
// When each project's sessions were last active, kept after the sessions are gone: { [name]: time } in
// project-activity.json
let activityFile;
let lastActive = {};

export const setProjectsRoot = path => {
	root = resolve(path);
};

export const initProjects = async dataDir => {
	foldersFile = join(dataDir, 'folders.json');
	folders = await readJsonFile(foldersFile, []);
	worktreesFile = join(dataDir, 'worktrees.json');
	worktrees = await readJsonFile(worktreesFile, []);
	hiddenFile = join(dataDir, 'hidden-projects.json');
	hidden = await readJsonFile(hiddenFile, []);
	activityFile = join(dataDir, 'project-activity.json');
	lastActive = await readJsonFile(activityFile, {});
};

export const projectActivity = name => lastActive[name] ?? null;

// Takes { [name]: time } and keeps whichever times are later than the ones held
export const noteProjectActivity = async times => {
	const later = Object.entries(times).filter(([name, time]) => time > (lastActive[name] ?? 0));

	if (!later.length) return;

	for (const [name, time] of later) lastActive[name] = time;
	await writeJsonFile(activityFile, () => lastActive);
};

const rootProjects = async () => {
	try {
		return (await readdir(root, { withFileTypes: true }))
			.filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
			.map(entry => entry.name);
	} catch {
		return [];
	}
};

// A worktree another project claims isn't a project of its own, even when it sits in the projects root; nor is a
// folder holding them (a workspace tool's <repo>-worktrees)
const holdsOthersWorktrees = name =>
	worktrees.some(({ path, project }) => project !== name && inside(path, join(root, name)));

// The main checkout a linked worktree belongs to, from the gitdir its .git file names; null for anything else (a
// repository's own .git folder, a submodule's gitdir, which has no commondir)
const mainCheckoutOf = async folder => {
	const gitdir = (await readFile(join(folder, '.git'), 'utf8').catch(() => '')).match(/^gitdir: (.+)$/m)?.[1];

	if (!gitdir) return null;

	const linked = resolve(folder, gitdir.trim());
	const common = (await readFile(join(linked, 'commondir'), 'utf8').catch(() => '')).trim();
	const shared = common && resolve(linked, common);

	return shared && basename(shared) === '.git' ? dirname(shared) : null;
};

// A worktree left in the projects root (by git, or a tool other than paude) is claimed for its repository's project,
// as joining a session there would, rather than listed as a project of its own
const claimRootWorktrees = async names => {
	const projects = [...names.map(name => ({ name, path: join(root, name) })), ...folders];

	for (const name of names) {
		const path = join(root, name);

		if (worktrees.some(worktree => worktree.path === path)) continue;

		const main = await mainCheckoutOf(path);
		const project = main && projects.find(candidate => candidate.path === main && candidate.name !== name);

		if (project) await claimWorktree(path, project.name);
	}
};

export const listProjects = async () => {
	const names = await rootProjects();

	await claimRootWorktrees(names);

	return [
		...new Set([
			...names.filter(name => !holdsOthersWorktrees(name) && !hidden.includes(name)),
			...folders.map(({ name }) => name),
		]),
	].sort((a, b) => a.localeCompare(b));
};

export const registeredFolders = () => folders.map(folder => ({ ...folder }));

const inside = (path, folder) => {
	const within = relative(folder, path);

	return !within.startsWith('..') && !within.startsWith(sep);
};

const rootChildOf = path => {
	const fromRoot = relative(root, path);

	if (!fromRoot || fromRoot.startsWith('..') || fromRoot.startsWith(sep)) return null;

	return fromRoot.split(sep)[0];
};

// A project is a root child or a registered folder; anything else (traversal, nested paths) is refused
export const projectPath = name => {
	if (typeof name !== 'string' || !name || name.includes('/') || name.startsWith('.')) return null;

	const registered = folders.find(folder => folder.name === name)?.path;

	if (registered) return registered;

	return hidden.includes(name) ? null : join(root, name);
};

export const claimWorktree = async (path, project, { made = false } = {}) => {
	const existing = worktrees.find(worktree => worktree.path === path);

	if (existing?.project === project && (existing.made || !made)) return;
	if (existing) Object.assign(existing, { project, made: existing.made || made });
	else worktrees.push({ path, project, made });
	await writeJsonFile(worktreesFile, () => worktrees);
};

export const forgetWorktree = async path => {
	const before = worktrees.length;

	worktrees = worktrees.filter(worktree => worktree.path !== path);
	if (worktrees.length !== before) await writeJsonFile(worktreesFile, () => worktrees);
};

// The claimed worktree a folder is in, the deepest one
export const worktreeClaim = cwd =>
	cwd
		? (worktrees
				.filter(worktree => inside(resolve(cwd), worktree.path))
				.sort((a, b) => b.path.length - a.path.length)[0] ?? null)
		: null;

// Sessions can live in a project or one of its worktrees, so any path inside one counts. A claimed worktree is its
// project's; otherwise the deepest registered folder wins, so one registered inside another is its own project.
// The machine's own folder: sessions of the machine's own (a tidy-up of every project) live there, in no project
export const isHomeFolder = folder => Boolean(folder) && resolve(folder) === resolve(os.homedir());

export const projectOf = cwd => {
	if (!cwd) return null;

	const claimed = worktreeClaim(cwd);

	if (claimed) return claimed.project;

	const path = resolve(cwd);
	const registered = folders
		.filter(folder => inside(path, folder.path))
		.sort((a, b) => b.path.length - a.path.length)[0];

	if (registered) return registered.name;

	const child = rootChildOf(path);

	return child && !hidden.includes(child) ? child : null;
};

// The same, or null where the projects aren't known yet (a test, or a server still starting)
export const knownProject = cwd => {
	try {
		return projectOf(cwd);
	} catch {
		return null;
	}
};

export class FolderError extends Error {}

// There's no folder where one was asked for: the one fault of a folder that making it would mend
export class NoFolderError extends FolderError {}

export const registerFolder = async requested => {
	if (typeof requested !== 'string' || !requested.startsWith('/'))
		throw new FolderError('Give the folder as a full path.');

	let path;

	try {
		path = await realpath(requested);
		if (!(await stat(path)).isDirectory()) throw new Error('not a folder');
	} catch {
		throw new NoFolderError(`There is no folder at ${requested}.`);
	}

	const existing = folders.find(folder => folder.path === path);

	if (existing) return existing.name;

	if (rootChildOf(path) && relative(root, path) === rootChildOf(path)) {
		const name = rootChildOf(path);

		if (hidden.includes(name)) {
			hidden = hidden.filter(other => other !== name);
			await writeJsonFile(hiddenFile, () => hidden);
		}

		return name;
	}

	// A hidden folder's name stays its own, for when it's added back
	const taken = new Set([...(await rootProjects()), ...folders.map(folder => folder.name)]);
	const base = basename(path).replace(/^\.+/, '') || 'folder';
	let name = base;

	for (let number = 2; taken.has(name); number++) name = `${base}-${number}`;

	folders.push({ name, path });
	await writeJsonFile(foldersFile, () => folders);

	return name;
};

const GLOB = /[*?[{]/;
const MAX_ADDED = 200;

// A folder, or a pattern for several ("~/Projects/minecraft/*"): each folder it matches becomes a project of its own.
// Resolves to the names they're listed under. With `create`, one folder that isn't there yet is made first, the
// folders above it too: a project begun from nothing, to start its first session in.
export const addFolders = async (requested, { create = false } = {}) => {
	if (typeof requested !== 'string' || !requested.trim()) throw new FolderError('Give the folder as a full path.');

	const pattern = requested.trim().replace(/^~(?=\/|$)/, os.homedir());

	if (!GLOB.test(pattern)) {
		if (create && pattern.startsWith('/'))
			await mkdir(pattern, { recursive: true }).catch(error => {
				throw new FolderError(`Could not make a folder at ${requested}: ${error.code ?? error.message}.`);
			});

		return [await registerFolder(pattern)];
	}
	if (!pattern.startsWith('/')) throw new FolderError('Give the folders as a full path, like ~/Projects/mods/*.');

	// Scanned from the deepest folder before the first wildcard, so only the part with wildcards is matched
	const parts = pattern.split('/');
	const fixed = parts.findIndex(part => GLOB.test(part));
	const base = parts.slice(0, fixed).join('/') || '/';
	const matched = [];

	for await (const path of new Bun.Glob(parts.slice(fixed).join('/')).scan({
		cwd: base,
		onlyFiles: false,
		absolute: true,
	})) {
		if (basename(path).startsWith('.')) continue;
		if (!(await stat(path).catch(() => null))?.isDirectory()) continue;

		matched.push(path);
		if (matched.length > MAX_ADDED) throw new FolderError(`That matches more than ${MAX_ADDED} folders.`);
	}

	if (!matched.length) throw new FolderError(`No folders match ${requested}.`);

	const names = [];

	for (const path of matched.sort()) names.push(await registerFolder(path));

	return names;
};

// The project a folder is, by name: itself one, not merely inside one; null for any other
const projectAt = path => {
	const name = projectOf(path);

	return name && projectPath(name) === path ? name : null;
};

// A folder's own folders, to pick one from or make one in: { path (as it is on disk), parent (null at the top), home,
// folders: [{ name, project }] } by name, `project` the name of one that's a project already. The home folder when
// none is asked for. Hidden ones (a dot first) are left out: nobody keeps a project in one.
export const listFolders = async requested => {
	const home = os.homedir();
	const asked = typeof requested === 'string' && requested.trim() ? requested.trim() : home;
	const full = asked.replace(/^~(?=\/|$)/, home);

	if (!full.startsWith('/')) throw new FolderError('Give the folder as a full path.');

	let path;
	let entries;

	try {
		path = await realpath(full);
		entries = await readdir(path, { withFileTypes: true });
	} catch (error) {
		if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new NoFolderError(`There is no folder at ${asked}.`);

		throw new FolderError(`The folder at ${asked} can't be read: ${error.code ?? error.message}.`);
	}

	const names = [];

	for (const entry of entries) {
		if (entry.name.startsWith('.')) continue;
		// A link to a folder is a folder to whoever's looking for one
		if (
			entry.isDirectory() ||
			(entry.isSymbolicLink() && (await stat(join(path, entry.name)).catch(() => null))?.isDirectory())
		)
			names.push(entry.name);
	}

	return {
		path,
		parent: path === '/' ? null : dirname(path),
		home,
		folders: names.sort((a, b) => a.localeCompare(b)).map(name => ({ name, project: projectAt(join(path, name)) })),
	};
};

// Off the list: a registered folder is forgotten, one under the projects root is hidden. Nothing on disk changes.
// Resolves to 'removed', 'hidden', or null when there's no such project.
export const removeProject = async name => {
	if (await unregisterFolder(name)) return 'removed';
	if (typeof name !== 'string' || !(await rootProjects()).includes(name) || hidden.includes(name)) return null;

	hidden = [...hidden, name];
	await writeJsonFile(hiddenFile, () => hidden);

	return 'hidden';
};

export const unregisterFolder = async name => {
	const before = folders.length;

	folders = folders.filter(folder => folder.name !== name);
	if (folders.length === before) return false;

	// The name is free for another folder now, which shouldn't inherit this one's history
	delete lastActive[name];
	await Promise.all([writeJsonFile(foldersFile, () => folders), writeJsonFile(activityFile, () => lastActive)]);

	return true;
};

// Where a session can live: in a project, or in the machine's own folder
export const holdsSessions = cwd => Boolean(projectOf(cwd)) || isHomeFolder(cwd);
