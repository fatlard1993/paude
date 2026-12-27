import path from 'path';

import writeJsonFile from '../shared/writeJsonFile';
import readJsonFile from '../shared/readJsonFile';

// What happens in each session, counted, and who watches which: { [sessionId]: { seq, status, at } } and
// { [identity]: { [sessionId]: { watching, seen } } }. A watcher's unseen count is the session's count past the
// one they last saw. A watched project, { [identity]: { [project]: true } }, watches each of its sessions that wasn't
// set by hand.
let activityFile;
let watchesFile;
let projectWatchesFile;
let activity = {};
let watches = {};
let projectWatches = {};
const listeners = new Set();

export const initActivity = async dataDir => {
	activityFile = path.join(dataDir, 'activity.json');
	watchesFile = path.join(dataDir, 'watches.json');
	projectWatchesFile = path.join(dataDir, 'project-watches.json');
	activity = await readJsonFile(activityFile, {});
	watches = await readJsonFile(watchesFile, {});
	projectWatches = await readJsonFile(projectWatchesFile, {});
};

const saveActivity = () => writeJsonFile(activityFile, () => activity);
const saveWatches = () => writeJsonFile(watchesFile, () => watches);
const saveProjectWatches = () => writeJsonFile(projectWatchesFile, () => projectWatches);

// The owner on every device is one person; each invite is its own guest
export const identityKey = identity => {
	if (identity?.owner) return 'owner';

	return identity?.inviteId ? `invite:${identity.inviteId}` : null;
};

const record = sessionId => {
	activity[sessionId] ??= { seq: 0, status: 'ready', at: Date.now() };

	return activity[sessionId];
};

// Answers how to stop listening
export const onActivity = listener => {
	listeners.add(listener);

	return () => listeners.delete(listener);
};

const announce = sessionId => listeners.forEach(listener => listener(sessionId));

export const statusOf = sessionId => record(sessionId).status;

// A turn finished, or someone chatted, commented or replied
export const recordChange = async sessionId => {
	const entry = record(sessionId);

	entry.seq += 1;
	entry.at = Date.now();
	announce(sessionId);
	await saveActivity();
};

// 'working', 'waiting' (Claude asked something: a permission, a question) or 'ready' (for the next prompt)
const show = async (sessionId, status) => {
	const entry = record(sessionId);

	if (entry.status === status) return;

	entry.status = status;
	announce(sessionId);
	await saveActivity();
};

// While paude's own question waits on someone, the session shows waiting: the command that asked may run in the
// background, and Claude's hooks go on reporting its turns. { [session]: the status they last reported }
const heldWaiting = new Map();

export const setStatus = async (sessionId, status) => {
	if (heldWaiting.has(sessionId)) heldWaiting.set(sessionId, status);
	else await show(sessionId, status);
};

export const holdWaiting = async sessionId => {
	if (!heldWaiting.has(sessionId)) heldWaiting.set(sessionId, statusOf(sessionId));
	await show(sessionId, 'waiting');
};

export const releaseWaiting = async sessionId => {
	if (!heldWaiting.has(sessionId)) return;

	const reported = heldWaiting.get(sessionId);

	heldWaiting.delete(sessionId);
	await show(sessionId, reported);
};

const entryFor = (identity, sessionId) => watches[identityKey(identity)]?.[sessionId];

export const setWatching = async (identity, sessionId, watching) => {
	const key = identityKey(identity);

	if (!key) return;

	const entry = (watches[key] ??= {})[sessionId] ?? { seen: record(sessionId).seq };

	watches[key][sessionId] = { ...entry, watching };
	await saveWatches();
};

// Watching starts on its own the first time someone joins, posts or prompts; turning it off by hand sticks
export const watchIfNew = async (identity, sessionId) => {
	if (identityKey(identity) && entryFor(identity, sessionId)?.watching === undefined)
		await setWatching(identity, sessionId, true);
};

// Seen is kept even for a session only its project's watch covers, so its count starts over from here
export const markSeen = async (identity, sessionId) => {
	const key = identityKey(identity);
	const { seq } = record(sessionId);

	if (!key || entryFor(identity, sessionId)?.seen === seq) return;

	(watches[key] ??= {})[sessionId] = { ...entryFor(identity, sessionId), seen: seq };
	await saveWatches();
};

export const watchesProject = (identity, project) =>
	Boolean(project && projectWatches[identityKey(identity)]?.[project]);

export const watchesAnyProject = identity => Object.values(projectWatches[identityKey(identity)] ?? {}).some(Boolean);

// Watching a project, or not, sets each of its sessions the same way; the ones it gains later follow the project.
// Turned off by hand, it's kept as off, so starting a session there doesn't turn it back on
export const setProjectWatching = async (identity, project, watching, sessionIds) => {
	const key = identityKey(identity);

	if (!key) return;

	(projectWatches[key] ??= {})[project] = watching;

	for (const sessionId of sessionIds) {
		const entry = (watches[key] ??= {})[sessionId] ?? { seen: record(sessionId).seq };

		watches[key][sessionId] = { ...entry, watching };
	}
	await Promise.all([saveProjectWatches(), saveWatches()]);
};

// Starting a session in a project watches the project the first time, so what's started comes aboard and stays;
// one turned off by hand stays off
export const watchProjectIfNew = async (identity, project) => {
	const key = identityKey(identity);

	if (!key || !project || projectWatches[key]?.[project] !== undefined) return;
	(projectWatches[key] ??= {})[project] = true;
	await saveProjectWatches();
};

export const forgetProjectWatches = async project => {
	for (const projects of Object.values(projectWatches)) delete projects[project];
	await saveProjectWatches();
};

// The sessions watched by hand; those a project's watch covers are found by listing the project
export const watchedBy = identity =>
	Object.entries(watches[identityKey(identity)] ?? {})
		.filter(([, entry]) => entry.watching)
		.map(([sessionId]) => sessionId);

// A session that isn't running is 'stopped'; reopening it resumes it. Watched is its own choice when it has one, its
// project's watch when it doesn't
export const activitySummary = (identity, sessionId, { running, busy, project }) => {
	const { seq, status, at } = record(sessionId);
	const entry = entryFor(identity, sessionId);
	const watching = entry?.watching ?? watchesProject(identity, project);
	let shown = 'stopped';

	if (running) shown = busy ? 'working' : 'ready';
	// A question outranks the spinner: Claude can't go on until someone answers
	if (running && status === 'waiting') shown = 'waiting';

	return {
		status: shown,
		watching,
		unseen: watching ? Math.max(seq - (entry?.seen ?? 0), 0) : 0,
		activeAt: at,
	};
};

export const forgetActivity = async sessionId => {
	delete activity[sessionId];
	for (const entries of Object.values(watches)) delete entries[sessionId];
	await Promise.all([saveActivity(), saveWatches()]);
};
