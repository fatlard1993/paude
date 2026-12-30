import path from 'path';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { claudeHome } from './sessions/transcript';

const log = new Log({ tag: 'sweep' });

// paude's own sweep of old sessions, in place of Claude Code's: Claude Code deletes a transcript once it's been idle
// cleanupPeriodDays (30 unless set), behind paude's back, so nothing it found in the session is kept and nothing it
// left open is seen first. With that set high, paude deletes a session idle SWEEP_DAYS itself, through removeSession,
// only once nothing is left open in it; the rest are held, each with why, for a tidy-up to settle.
export const SWEEP_DAYS = 30;
// What cleanupPeriodDays should be at least, for paude's sweep to come first
export const CLAUDE_KEEPS_DAYS = 3650;
// How long the sweep waits on Haiku reading one old session's unread turns; what's left unread holds it till the next
export const SWEEP_READ_WITHIN_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_AFTER_MS = 10 * 60 * 1000;

let file;
// The last sweep: { at, deleted: [id], held: { [id]: [why] } }
let last = null;

export const lastSweep = () => last;

// How long Claude Code keeps an idle transcript, by its settings
export const claudeKeepsDays = async (settings = path.join(claudeHome(), 'settings.json')) =>
	(await readJsonFile(settings, {}))?.cleanupPeriodDays ?? 30;

// Why an old session isn't deleted yet ([] when nothing holds it); `open` is openWorkOf's, null when unread
export const heldBy = (session, open) =>
	[
		session.archived && 'archived',
		!open && 'what it left open could not be read',
		open?.questions.length && `${open.questions.length} questions put to the person`,
		open?.deferred.length && `${open.deferred.length} put off`,
		open?.unrecorded.length && `${open.unrecorded.length} settled and written down nowhere`,
		open?.unread && `${open.unread} turns not read for decisions`,
		open?.git?.unpushed && `${open.git.unpushed} commits unpushed`,
		open?.git?.uncommitted && `${open.git.uncommitted} uncommitted changes in its worktree`,
		open?.git?.inProgress && `a ${open.git.inProgress} left half done`,
	].filter(Boolean);

// Sessions idle SWEEP_DAYS and not running; each deleted when nothing holds it. `readFirst(session)` reads its turns
// not read yet for what they settled, `openOf(session)` reads what it left open, `remove(id)` deletes it.
export const sweep = async ({ sessions, readFirst = async () => {}, openOf, remove, now = Date.now() }) => {
	const old = sessions.filter(session => !session.live && now - (session.lastModified ?? now) > SWEEP_DAYS * DAY_MS);
	const deleted = [];
	const held = {};

	for (const session of old) {
		await readFirst(session).catch(() => {});

		const why = heldBy(session, await openOf(session).catch(() => null));

		if (why.length) {
			held[session.id] = why;
			continue;
		}

		const removed = await remove(session.id).catch(() => null);

		if (removed && !removed.inUse) deleted.push(session.id);
	}

	last = { at: new Date(now).toISOString(), deleted, held };
	if (file) await writeJsonFile(file, () => last);

	return last;
};

// Swept once soon after the server starts, then daily; `run()` sweeps with what it needs
export const initSweep = async (dataDir, run) => {
	file = path.join(dataDir, 'sweep.json');
	last = await readJsonFile(file, null);

	const days = await claudeKeepsDays().catch(() => 30);

	if (days < CLAUDE_KEEPS_DAYS)
		log.warn(
			`Claude Code deletes transcripts idle ${days} days (cleanupPeriodDays), before paude's sweep at ${SWEEP_DAYS} can keep what they left open: set it to ${CLAUDE_KEEPS_DAYS} in ~/.claude/settings.json (paude doctor checks it).`,
		);

	const go = () => run().catch(error => log.error('Sweeping old sessions failed:', error));
	const first = setTimeout(go, FIRST_AFTER_MS);
	const daily = setInterval(go, DAY_MS);

	first.unref?.();
	daily.unref?.();

	return () => {
		clearTimeout(first);
		clearInterval(daily);
	};
};
