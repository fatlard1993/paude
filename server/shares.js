import path from 'path';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { sessionListeners } from './ports';
import { projectOf } from './projects';
import { runningSession } from './sessions/running';

const log = new Log({ tag: 'shares' });

// What sessions share through the preview listener, each at /s/<name>/ there:
// - a port a session's processes listen on, found on its own and shared while it listens (auto)
// - a port forwarded by hand: any service on this machine
// - a file or folder to download (a folder as a zip), or a folder served as a static site
// Shares made by hand are kept in shares.json; found ones live as long as their listener.
const DETECT_EVERY_MS = 4000;
const MAX_NAME = 40;

let file;
let made = [];
// Names given to found ports, kept for when they listen again: `${sessionId}:${port}` → name
let portNames = {};
let found = new Map();
// Found ports someone stopped sharing, until they stop listening: `${sessionId}:${port}`
const stopped = new Set();
let reservedPorts = new Set();
const listeners = new Set();

export const KINDS = ['port', 'file', 'folder', 'site'];

export const initShares = async (dataDir, { reserved = [] } = {}) => {
	file = path.join(dataDir, 'shares.json');

	const saved = await readJsonFile(file, {});

	// Once a list of what was made by hand
	made = Array.isArray(saved) ? saved : (saved.made ?? []);
	portNames = Array.isArray(saved) ? {} : (saved.portNames ?? {});
	reservedPorts = new Set(reserved);
};

const save = () => writeJsonFile(file, () => ({ made, portNames }));

const slug = text =>
	String(text)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, MAX_NAME) || 'share';

// A found port's name: the one given it, or its project's name and the port (shop-5173), told apart from another
// session's by that session's id where both would have it
const projectSlug = sessionId => slug(projectOf(runningSession(sessionId)?.cwd) ?? 'session');

const foundName = (sessionId, port) => {
	const given = portNames[`${sessionId}:${port}`];

	if (given) return given;

	const plain = `${projectSlug(sessionId)}-${port}`;
	const clash =
		made.some(share => share.name === plain) ||
		[...found.keys()].some(
			other =>
				other !== sessionId &&
				(found.get(other) ?? []).some(listener => listener.port === port) &&
				projectSlug(other) === projectSlug(sessionId),
		);

	return clash ? `${plain}-${sessionId.slice(0, 4)}` : plain;
};

const foundShares = sessionId =>
	(found.get(sessionId) ?? [])
		.filter(({ port }) => !stopped.has(`${sessionId}:${port}`) && !reservedPorts.has(port))
		.map(({ port, host, pid, command }) => ({
			id: `found-${sessionId}-${port}`,
			name: foundName(sessionId, port),
			// Named by hand, which a title found for it doesn't replace
			named: Boolean(portNames[`${sessionId}:${port}`]),
			sessionId,
			kind: 'port',
			port,
			host,
			pid,
			command,
			auto: true,
		}));

export const sharesOf = sessionId => [
	...foundShares(sessionId),
	...made.filter(share => share.sessionId === sessionId),
];

export const shareNamed = name =>
	made.find(share => share.name === name) ??
	[...found.keys()].flatMap(foundShares).find(share => share.name === name) ??
	null;

const nameFor = (sessionId, wanted) => {
	const base = slug(wanted);
	const taken = name => Boolean(shareNamed(name));
	let name = base;

	for (let number = 2; taken(name); number++) name = `${base}-${number}`;

	return name;
};

export class ShareError extends Error {}

// A share made by hand: { kind: 'port', port } or { kind: 'file' | 'folder' | 'site', path } (path relative to the
// session's folder, checked by whoever calls this)
export const addShare = async (sessionId, { kind, port, path: sharedPath }) => {
	if (!KINDS.includes(kind)) throw new ShareError('Share a port, a file, a folder or a site');

	let share;

	if (kind === 'port') {
		const number = Number(port);

		if (!Number.isInteger(number) || number < 1 || number > 65535) throw new ShareError('That is not a port');
		if (reservedPorts.has(number)) throw new ShareError("That's paude's own port");
		share = { kind, port: number, host: '127.0.0.1', name: nameFor(sessionId, `${projectSlug(sessionId)}-${number}`) };
	} else {
		if (typeof sharedPath !== 'string' || !sharedPath) throw new ShareError('Name what to share');
		share = { kind, path: sharedPath, name: nameFor(sessionId, path.basename(sharedPath) || 'project') };
	}

	const added = { id: crypto.randomUUID(), sessionId, at: Date.now(), ...share };

	made.push(added);
	await save();
	announce(sessionId);

	return added;
};

// A name of one's choosing, the address it's at: lowercase letters, digits and dashes, unused by any other share
export const renameShare = async (sessionId, id, wanted) => {
	const name = slug(wanted);
	const share = sharesOf(sessionId).find(found => found.id === id);

	if (!share) throw new ShareError('No such share');
	if (name !== share.name && shareNamed(name)) throw new ShareError(`${name} is taken`);

	if (share.auto) portNames[`${sessionId}:${share.port}`] = name;
	else made.find(found => found.id === id).name = name;
	await save();
	announce(sessionId);

	return { ...share, name };
};

export const removeShare = async (sessionId, id) => {
	const auto = foundShares(sessionId).find(share => share.id === id);

	if (auto) {
		stopped.add(`${sessionId}:${auto.port}`);
		announce(sessionId);

		return true;
	}

	const before = made.length;

	made = made.filter(share => !(share.id === id && share.sessionId === sessionId));
	if (made.length === before) return false;
	await save();
	announce(sessionId);

	return true;
};

// A session gone for good takes what it shared with it, and the names it gave its ports
export const forgetSessionShares = async sessionId => {
	const ofSession = key => key.startsWith(`${sessionId}:`);
	const kept = made.filter(share => share.sessionId !== sessionId);
	const named = Object.keys(portNames).filter(ofSession);

	found.delete(sessionId);
	for (const key of [...stopped].filter(ofSession)) stopped.delete(key);
	if (kept.length === made.length && !named.length) return;

	made = kept;
	for (const key of named) delete portNames[key];
	await save();
};

// Told when a session's shares change, to pass on to whoever has it open
export const onSharesChange = listener => listeners.add(listener);

const announce = sessionId => {
	for (const listener of listeners) listener(sessionId, sharesOf(sessionId));
};

const portsOf = listeners => (listeners ?? []).map(({ port }) => port).join(',');

// Looks every few seconds; a session whose ports changed hears about it, and a port that closed may be shared again
export const detectShares = async () => {
	const next = await sessionListeners();

	for (const sessionId of new Set([...found.keys(), ...next.keys()])) {
		if (portsOf(found.get(sessionId)) === portsOf(next.get(sessionId))) continue;

		const open = new Set((next.get(sessionId) ?? []).map(({ port }) => port));

		for (const key of stopped)
			if (key.startsWith(`${sessionId}:`) && !open.has(Number(key.split(':')[1]))) stopped.delete(key);
		found = new Map(found);
		if (next.has(sessionId)) found.set(sessionId, next.get(sessionId));
		else found.delete(sessionId);
		announce(sessionId);
	}
};

// Answers how to stop looking
export const watchShares = () => {
	let next;
	let stopped = false;
	const look = () =>
		detectShares()
			.catch(error => log.error('Looking for shared ports failed:', error))
			.finally(() => {
				if (!stopped) next = setTimeout(look, DETECT_EVERY_MS).unref();
			});

	look();

	return () => {
		stopped = true;
		clearTimeout(next);
	};
};
