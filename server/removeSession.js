import { deleteSession, listSessions } from '@anthropic-ai/claude-agent-sdk';
import Log from '@vanilla-bean/log';

import { forgetActivity, statusOf } from './activity';
import { forgetArcadeMode } from './arcadeMode';
import { keepSession } from './briefSessions';
import { forgetInbox } from './claudeInbox';
import { unfollowDeleted } from './definedWatches';
import { forgetFollowed } from './followedSessions';
import { forgetDecisionsOf } from './decisions';
import { stopKeepingWarm } from './keepWarm';
import { forgetLifetime } from './lifetime';
import { forgetLinkMarks } from './links';
import { forgetLookedBack } from './lookBack';
import { forgetModel } from './sessionModels';
import { forgetBackground } from './backgroundWork';
import { forgetCommandEdits } from './commandEdits';
import { isArchived, setArchived } from './archive';
import { revokeInvitesFor } from './auth';
import { pinName } from './names';
import { deleteNotes } from './notes';
import { noteProjectActivity, projectOf, projectPath } from './projects';
import { keepSignals } from './sessionSignals';
import { sessionRecord } from './sessions/record';
import { allRunning, runningSession, stopSession } from './sessions/running';
import { forgetStoredSessions } from './sessions/stored';
import { forgetSessionShares } from './shares';
import { stopTasksOf } from './tasks';
import { releaseWorktree, worktreeName } from './worktrees';
import { openCounts, openWorkOf } from './openWork';
import { forgetStart, startedFrom } from './sessionStarts';

const log = new Log({ tag: 'sessions' });

// Why a session is in use and isn't to be deleted out from under it, or null: working, asking someone something, or
// with someone attached. Only a running session can be any of these.
export const inUse = id => {
	const running = runningSession(id);

	if (!running) return null;
	if (running.asking?.()) return 'it is asking a question';
	if (statusOf(id) === 'working') return 'it is working';
	if (running.clients?.size) return `${running.clients.size} attached`;

	return null;
};

// A session gone for good: Claude ended, the tasks it was running stopped, its transcript, chat and comments deleted,
// its invites revoked, its shares stopped, and its worktree let go once no other session uses it. { released } (the worktree's fate, if it had one);
// { inUse: why } for one in use, left as it is unless `force`; null for no such session. `by` is who deleted it, for
// its signals: 'person', 'sweep', or 'session <id>' when Claude in that session did.
const removeSession = async (id, { force = false, by = 'person' } = {}) => {
	const record = await sessionRecord(id);

	if (!record) return null;

	const busy = inUse(id);

	if (busy && !force) return { inUse: busy };

	const { cwd, stored } = record;

	// Its project remembers it was active, even once nothing in it is left
	await noteProjectActivity({ [projectOf(cwd)]: stored?.lastModified });
	await stopSession(id);
	// A server it ran as a task (a game's dev server) would otherwise outlive it
	await stopTasksOf(id).catch(() => {});
	// What it reached for and what it left open outlive it; failing to keep that never keeps it from going
	const open = await openWorkOf(id, cwd).catch(() => null);

	await keepSignals(id, cwd, {
		by,
		forced: Boolean(busy),
		worktree: worktreeName(projectPath(projectOf(cwd)), cwd) ?? null,
		archived: isArchived(id),
		from: startedFrom(id)?.from ?? null,
		open: open && openCounts(open),
	}).catch(error => log.error(`Keeping ${id}'s signals failed:`, error));
	// What paude made of its turns is found through them: forgotten while the transcript is still there to say which
	await forgetDecisionsOf(id, cwd).catch(error => log.error(`Forgetting ${id}'s decisions failed:`, error));
	// A session that never got a prompt has no transcript to delete
	await deleteSession(id, { dir: cwd }).catch(error => {
		if (!/not found/i.test(error.message)) throw error;
	});
	forgetStoredSessions();
	await deleteNotes(id);
	await revokeInvitesFor(id);
	await pinName(id, '');
	await forgetActivity(id);
	forgetBackground(id);
	forgetFollowed(id);
	await forgetSessionShares(id);
	await forgetCommandEdits(id);
	await setArchived([id], false);
	await forgetStart(id);
	await Promise.all([
		forgetModel(id),
		keepSession(id),
		forgetLifetime(id),
		stopKeepingWarm(id),
		forgetLinkMarks(id),
		forgetArcadeMode(id),
		forgetInbox(id),
		unfollowDeleted(id),
		forgetLookedBack(id),
	]);

	const projectDir = projectPath(projectOf(cwd));
	const remaining = projectDir
		? [
				...(await listSessions({ dir: projectDir, limit: 1000 })).map(session => session.cwd),
				...[...allRunning()].map(session => session.cwd),
			]
		: [];

	return { released: projectDir ? await releaseWorktree(projectDir, cwd, remaining).catch(() => null) : null };
};

export default removeSession;
