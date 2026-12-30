import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import path from 'path';
import Log from '@vanilla-bean/log';

const log = new Log({ tag: 'sessions' });

// Each Claude runs under dtach, which holds its terminal open with no parent attached: the server is one more client
// of it, so a restart (an update, a crash) doesn't end the sessions, and the next server takes them back. Without
// dtach, or without a folder set for it, sessions are the server's own children as before.
let folder = null;

export const setHolderFolder = dir => {
	folder = dir && Bun.which('dtach') ? dir : null;
	if (folder) mkdirSync(folder, { recursive: true, mode: 0o700 });
};

const files = id => ({
	socket: path.join(folder, `${id}.sock`),
	pid: path.join(folder, `${id}.pid`),
	meta: path.join(folder, `${id}.json`),
});

const alive = pid => {
	try {
		process.kill(pid, 0);

		return true;
	} catch {
		return false;
	}
};

const heldPid = id => {
	const { pid, socket } = files(id);

	if (!existsSync(pid) || !existsSync(socket)) return null;

	const number = Number(readFileSync(pid, 'utf8').trim());

	return number && alive(number) ? number : null;
};

// Each held session's Claude, as Map(pid → session id), left as it is when one has gone
export const heldPids = () => {
	if (!folder) return new Map();

	return new Map(
		readdirSync(folder)
			.filter(name => name.endsWith('.json'))
			.map(name => name.slice(0, -'.json'.length))
			.map(id => [heldPid(id), id])
			.filter(([pid]) => pid),
	);
};

const forget = id => {
	for (const file of Object.values(files(id))) rmSync(file, { force: true });
};

// The command that shows a session in the server's PTY: created detached first when it's new, then attached to,
// with the screen redrawn by a size change whenever someone attaches
export const heldCommand = ({ id, cwd, env, command }) => {
	if (!folder) return null;

	const { socket, pid, meta } = files(id);

	if (!heldPid(id)) {
		forget(id);
		Bun.spawnSync(
			['dtach', '-n', socket, '-E', '-z', 'sh', '-c', 'umask 077; echo $$ > "$0"; exec "$@"', pid, ...command],
			{
				cwd,
				env,
			},
		);
		writeFileSync(meta, JSON.stringify({ cwd }), { mode: 0o600 });
	}

	return ['dtach', '-a', socket, '-E', '-z', '-r', 'winch'];
};

// Ends Claude itself; the attached client then sees the session close
export const endHeld = id => {
	const pid = folder && heldPid(id);

	if (!pid) return false;

	process.kill(pid, 'SIGTERM');

	return true;
};

// A Claude that suspended itself waits for this (see suspendKey)
export const continueHeld = id => {
	const pid = folder && heldPid(id);

	if (pid) process.kill(pid, 'SIGCONT');
};

const readMeta = id => {
	try {
		return JSON.parse(readFileSync(files(id).meta, 'utf8'));
	} catch {
		return null;
	}
};

// The terminal modes a held session's Claude set once and won't set again on a redraw, kept for the server that takes
// it back: { mode: 'h' | 'l' }
export const holdModes = (id, modes) => {
	const meta = folder && readMeta(id);

	if (meta) writeFileSync(files(id).meta, JSON.stringify({ ...meta, modes }), { mode: 0o600 });
};

// Where a held session's Claude works now, for the server that takes it back: it moved into a worktree, or out of one
export const holdFolder = (id, cwd) => {
	const meta = folder && readMeta(id);

	if (meta) writeFileSync(files(id).meta, JSON.stringify({ ...meta, cwd }), { mode: 0o600 });
};

export const heldModes = id => (folder && readMeta(id)?.modes) || {};

export const isHeld = id => Boolean(folder && heldPid(id));

// After a session ends: its files go once nothing holds it any more
export const releaseHeld = id => {
	if (folder && !heldPid(id)) forget(id);
};

// Sessions still running from before this server started: [{ id, cwd }]
export const heldSessions = async () => {
	if (!folder) return [];

	const ids = readdirSync(folder)
		.filter(name => name.endsWith('.json'))
		.map(name => name.slice(0, -'.json'.length));
	const held = [];

	for (const id of ids) {
		if (!heldPid(id)) {
			forget(id);
			continue;
		}

		const meta = readMeta(id);

		if (meta) held.push({ id, ...meta });
		else log.error(`Session ${id} is still running but can't be taken back: ${files(id).meta} is unreadable`);
	}

	return held;
};
