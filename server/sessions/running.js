import { statSync } from 'fs';
import path from 'path';
import { getSessionInfo } from '@anthropic-ai/claude-agent-sdk';
import Log from '@vanilla-bean/log';

import { setArchived } from '../archive';
import { stopKeepingWarm } from '../keepWarm';
import { holdsSessions, projectOf } from '../projects';
import { modelOf } from '../sessionModels';
import { forgetLimit } from '../usageLimit';
import { heldSessions, isHeld } from './holder';
import PtySession from './PtySession';
import { carriesOn, folderOf, resumeId } from './transcript';
import { claudeHolding, heldWhy } from './claudeProcesses';
import { forgetProposals } from './proposals';
import { acceptTrust, trustsItself } from './trust';

const log = new Log({ tag: 'sessions' });

const running = new Map();
let claudePath = 'claude';

export const setClaudePath = path => {
	claudePath = path;
};

export const claudeCommand = () => claudePath;

export const runningSession = id => running.get(id);

export const allRunning = () => running.values();

export const stopSession = async id => {
	const session = running.get(id);

	if (!session) return;

	session.end();
	await session.process.exited;
};

const launch = options => {
	const session = new PtySession({
		...options,
		claudePath,
		onExit: ({ id }) => {
			running.delete(id);
			forgetProposals(id);
			// A server restart lets go of the session too, while Claude carries on under dtach, still warm
			if (!isHeld(id)) {
				stopKeepingWarm(id);
				forgetLimit(id);
			}
		},
	});

	running.set(session.id, session);
	// Not awaited: the session's first screen takes a moment, and the answer is sent the moment it asks
	if (trustsItself(options)) acceptTrust(session).catch(() => {});

	return session;
};

// `model`: one of MODEL_NAMES, or none for the default; `id`, given when something about the session is settled before
// it starts (its arcade mode); `arcade`, what arcadeLaunch gave for it
export const startSession = (cwd, prompt, model, { id = crypto.randomUUID(), setup = null } = {}) =>
	launch({ id, cwd, resume: false, prompt, model, setup });

// Why each session that wouldn't start didn't, for whoever tried to open it; cleared once one does
const startFailures = new Map();

export const startFailureOf = id => startFailures.get(id);

const failedToStart = (id, why) => {
	startFailures.set(id, why);
	log.error(`Session ${id} would not start: ${why}`);

	return null;
};

// Sessions a previous server left running under dtach, taken back so they show as live and report their status
const savedTitle = info => info?.customTitle ?? info?.summary ?? '';

export const adoptHeldSessions = async () => {
	for (const { id, cwd } of await heldSessions()) {
		if (running.has(id) || !holdsSessions(cwd)) continue;

		const info = await getSessionInfo(id).catch(() => null);

		if (running.has(id)) continue;

		try {
			launch({ id, cwd, adopt: true, title: savedTitle(info) });
		} catch (error) {
			failedToStart(id, `it's still running but couldn't be taken back: ${error.message}`);
		}
	}
};

const isFolder = folder => statSync(folder, { throwIfNoEntry: false })?.isDirectory() ?? false;

// Where a session is taken back up: the folder the SDK names (where Claude last was) while it's there. Once it's
// gone (a worktree removed, a folder deleted), the one it began in, where Claude keeps its transcript; failing that,
// the nearest folder above either that's still there, inside the project. A missing folder fails the spawn.
export const resumeFolder = async (id, reported) => {
	if (isFolder(reported)) return reported;

	const candidates = [await folderOf(id), reported].filter(Boolean);
	const found = candidates.find(isFolder);

	if (found) return found;

	for (const start of candidates)
		for (
			let folder = path.dirname(start);
			projectOf(folder) && folder !== path.dirname(folder);
			folder = path.dirname(folder)
		)
			if (isFolder(folder)) return folder;

	return null;
};

export const openSession = async id => {
	if (running.has(id)) return running.get(id);

	// A conversation Claude carried on under a new id is opened as the session paude started it as
	const first = carriesOn(id);

	if (first) return openSession(first);

	const info = await getSessionInfo(id);

	if (!info?.cwd || !holdsSessions(info.cwd)) return null;

	const cwd = await resumeFolder(id, info.cwd);

	if (!cwd) return failedToStart(id, `its folder is gone (${info.cwd})`);
	// An arcade's rules and permissions, current before Claude reads them again (imported here, not above: the arcade
	// module reaches this one through the inbox)
	if (!isHeld(id))
		await import('../arcade')
			.then(({ refreshArcade }) => refreshArcade(cwd))
			.catch(error => log.error("The arcade's files could not be refreshed:", error));

	// What the session adds to Claude's own when it starts again (its settings, its rules): an arcade's when it's in one,
	// a watch's when it's one (all imported here: each reaches this module through others)
	const setup = isHeld(id)
		? null
		: ((await import('../arcade').then(({ arcadeLaunch }) => arcadeLaunch(id, cwd)).catch(() => null)) ??
			(await import('../watch').then(({ watchSetupOf }) => watchSetupOf(id))) ??
			(await import('../definedWatches').then(({ definedSetupOf }) => definedSetupOf(id))));

	// Under the id Claude last carried it on in: moved to the background, a conversation goes on under a new one
	const resume = isHeld(id) ? false : await resumeId(id, cwd);
	// Taken up by a second Claude Code while one has it, a conversation forks: each writes its own turns onto one transcript
	const holder = resume && (await claudeHolding(resume));

	if (holder) return failedToStart(id, heldWhy(holder));

	try {
		// A concurrent attach may have started it while this one awaited
		const session =
			running.get(id) ??
			launch({
				id,
				cwd,
				resume,
				adopt: isHeld(id),
				title: savedTitle(info),
				model: modelOf(id),
				setup,
			});

		startFailures.delete(id);
		// Opened again, it's in use: back in the lists
		await setArchived([id], false);

		return session;
	} catch (error) {
		return failedToStart(id, `Claude Code couldn't be started in ${cwd}: ${error.message}`);
	}
};
