import path from 'path';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { isBrief, keepSession, markBrief } from './briefSessions';
import { HOURS as FABLED_HOURS } from './fabled';
import { DEFAULT_HOURS, TO_GO_HOURS, fabledOn, goingOn, keepWarm, toGoOf, warmUntil } from './keepWarm';

// How long a session lasts: 'ordinary' (until it's deleted), 'warm' (kept warm while you're away), 'to-go' (kept warm
// for a few hours, what Claude puts on itself before a long task), 'going' (kept warm,
// and nudged on while its replies leave work undone: keepGoing), 'fabled' (kept going by a Fable monitor of its own,
// with more room and for longer: fabled), or 'brief' (deleted once its cache lets go with nobody in it). Set when it
// starts, and changed whenever.
export const LIFETIMES = ['ordinary', 'warm', 'to-go', 'going', 'fabled', 'brief'];
export const WARM_LIFETIMES = ['warm', 'to-go', 'going', 'fabled'];
// A switch made by hand stays on show this long, to be put back: the hour Claude's cache holds a conversation, inside
// which putting it back finds things as they were. { [sessionId]: { was, at } }
export const UNDO_MS = 60 * 60 * 1000;

let file;
let switched = {};

const save = () => file && writeJsonFile(file, () => switched);

export const initLifetime = async dataDir => {
	file = path.join(dataDir, 'lifetime-switches.json');
	switched = await readJsonFile(file, {});
};

export const lifetimeOf = id => {
	if (warmUntil(id)) return (fabledOn(id) && 'fabled') || (goingOn(id) && 'going') || (toGoOf(id) && 'to-go') || 'warm';

	return isBrief(id) ? 'brief' : 'ordinary';
};

// The lifetime it had before the last switch by hand, while that can still be walked back: { was, until }
export const lastSwitch = (id, now = Date.now()) => {
	const { was, at } = switched[id] ?? {};

	return at > now - UNDO_MS ? { was, until: at + UNDO_MS } : null;
};

export const setLifetime = async (id, lifetime) => {
	await keepWarm(
		id,
		(lifetime === 'fabled' && FABLED_HOURS) ||
			(lifetime === 'to-go' && TO_GO_HOURS) ||
			(WARM_LIFETIMES.includes(lifetime) && DEFAULT_HOURS) ||
			0,
		Date.now(),
		{
			going: lifetime === 'going',
			fabled: lifetime === 'fabled',
			toGo: lifetime === 'to-go',
		},
	);
	if (lifetime === 'brief') await markBrief(id);
	else await keepSession(id);

	return lifetimeOf(id);
};

// A switch by hand: what it was is kept to put back, and putting it back leaves nothing to undo
export const switchLifetime = async (id, lifetime, now = Date.now()) => {
	const was = lifetimeOf(id);

	if (was !== lifetime) {
		if (lastSwitch(id, now)?.was === lifetime) delete switched[id];
		else switched[id] = { was, at: now };
		for (const [other, { at }] of Object.entries(switched)) if (at <= now - UNDO_MS) delete switched[other];
		await save();
	}

	return setLifetime(id, lifetime);
};

// A deleted session's switch, with nothing left to walk back
export const forgetLifetime = async id => {
	if (!(id in switched)) return;
	delete switched[id];
	await save();
};
