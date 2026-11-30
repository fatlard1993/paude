import { gitStatus, isLinkedWorktree, openBase, repoRoot } from './git';
import { sessionDecisions } from './decisions';
import { commitsOfSession } from './turnCommits';

// What a session leaves unfinished, as paude knows it: the questions still put to the person, what it settled that is
// written down nowhere, the work it put off, how many of its turns haven't been read for those yet, and in git the
// commits its turns made that aren't pushed, and in a worktree of its own its uncommitted changes. The main checkout's
// uncommitted changes are every session's there, so none of them is said to have left them. Read only: nothing is
// asked of Haiku and nothing is filed.

const brief = text => (text ?? '').replace(/\s+/g, ' ').trim();

export const openOf = decisions => ({
	questions: decisions.filter(decision => decision.question).map(({ question, chose }) => ({ question, about: chose })),
	unrecorded: decisions
		.filter(decision => decision.kind !== 'deferred' && !decision.question && !decision.place && !decision.filed)
		.map(({ kind, chose }) => ({ kind, chose })),
	deferred: decisions.filter(decision => decision.kind === 'deferred').map(({ chose }) => ({ chose })),
});

const gitOf = async (id, cwd) => {
	const root = await repoRoot(cwd).catch(() => null);

	if (!root) return null;

	const [status, base, own] = await Promise.all([
		gitStatus(root).catch(() => null),
		openBase(root).catch(() => null),
		isLinkedWorktree(root).catch(() => false),
	]);

	if (!status) return null;

	return {
		branch: status.branch,
		uncommitted: own
			? status.staged.length + status.unstaged.length + status.untracked.length + status.conflicted.length
			: 0,
		unpushed: base ? (await commitsOfSession(root, id, base)).length : 0,
		...(own && status.inProgress && { inProgress: status.inProgress }),
	};
};

// { questions, unrecorded, deferred, unread, git } (git null outside a repository)
export const openWorkOf = async (id, cwd, { decisionsOf = sessionDecisions } = {}) => {
	const [{ decisions, unread = 0 }, git] = await Promise.all([
		decisionsOf(id, cwd, { onlyRead: true }).catch(() => ({ decisions: [] })),
		gitOf(id, cwd),
	]);

	return { ...openOf(decisions), unread, git };
};

// Whether any of it is left: a session with none is done as far as paude can tell
export const anyOpen = open =>
	Boolean(
		open.questions.length ||
		open.unrecorded.length ||
		open.deferred.length ||
		open.git?.unpushed ||
		open.git?.uncommitted ||
		open.git?.inProgress,
	);

// The same as counts, for the record a deleted session leaves
export const openCounts = open => ({
	questions: open.questions.length,
	unrecorded: open.unrecorded.length,
	deferred: open.deferred.length,
	unread: open.unread,
	...(open.git && { git: open.git }),
});

// As lines under a session in a tidy brief, each item in a sentence
export const openLines = (open, { most = 6 } = {}) => {
	const items = [
		...open.questions.map(({ question, about }) => `asks you: ${brief(question)} (about: ${brief(about)})`),
		...open.deferred.map(({ chose }) => `put off: ${brief(chose)}`),
		...open.unrecorded.map(({ kind, chose }) => `${kind}, written down nowhere: ${brief(chose)}`),
	];
	const git = open.git && [
		open.git.unpushed && `${open.git.unpushed} of its commits unpushed`,
		open.git.uncommitted && `${open.git.uncommitted} uncommitted changes in its checkout`,
		open.git.inProgress && `a ${open.git.inProgress} left half done`,
	];

	return [
		...items.slice(0, most).map(item => `    · ${item}`),
		...(items.length > most ? [`    · and ${items.length - most} more (paude's decisions panel has them all)`] : []),
		...(git?.some(Boolean) ? [`    · git: ${git.filter(Boolean).join(', ')}`] : []),
		...(open.unread ? [`    · ${open.unread} turns not read for decisions yet: its transcript may hold more`] : []),
	];
};
