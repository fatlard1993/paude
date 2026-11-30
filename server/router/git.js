import path from 'path';

import { credentialOf, identityOf } from '../auth';
import {
	GitError,
	gitAction,
	gitBlame,
	gitBranches,
	gitCommit,
	gitCompare,
	gitLog,
	gitStack,
	gitStashes,
	gitStatus,
	hasObject,
	keepFile,
	linesInDiff,
	linesNow,
	repoRoot,
} from '../git';
import { draftCommitMessage } from '../commitMessage';
import { diffSet } from '../diffs';
import { draftPullRequest, openPullRequest, pullRequest } from '../pullRequests';
import { diffTour } from '../tours';
import { verification } from '../verification';
import { recordChange } from '../activity';
import { getNotes, markPosted, mergeGithubThread } from '../notes';
import { may } from '../permissions';
import { postReview, pullRequestThreads, reviewPlan, threadAnchor } from '../prReviews';
import { runningSession } from '../sessions/running';
import { fileFolder, namesIn, repoFolder, reposFor } from '../repos';
import { markReviewed, reviewState } from '../reviews';
import { placeFolder, placeMatch, placeMissing } from './place';

// The panels name a path from the session's folder; git, from the top of the repository
const fromRoot = (root, folder, wanted) => wanted && path.relative(root, path.resolve(folder, wanted));

// The comments on a file's lines the anchors route places: the open ones, or the one asked for by id, resolved or not.
// Out of a diff, only those on lines after a change.
export const anchoredOn = (comments, { path: file, inDiff, comment: one }) =>
	comments.filter(
		comment =>
			(one ? comment.id === one : !comment.resolved) &&
			comment.anchor?.path === file &&
			(inDiff || comment.anchor.side === 'new'),
	);

// Each read is given the repository's top and the request, and the place it's asked in: { folder, cwd, identity, names }:
// the folder git works from (the session's, or the top of another of its repositories), the session's own, who asks,
// and how the session names the repository's files (namesIn)
const READS = {
	// Each file also named from the session's folder (`here`), which opening it takes; acting on it takes git's name
	status: async (root, query, { names }) => {
		const status = await gitStatus(root);
		const named = files => files.map(file => ({ ...file, here: names.here(file.path) }));

		return {
			...status,
			...Object.fromEntries(['staged', 'unstaged', 'untracked', 'conflicted'].map(list => [list, named(status[list])])),
		};
	},
	log: (root, query, { folder, names }) =>
		gitLog(root, { ...query, path: fromRoot(root, folder, query.path && names.toFolder(query.path)) }),
	commit: (root, { ref }) => gitCommit(root, ref),
	branches: root => gitBranches(root),
	stashes: root => gitStashes(root),
	stack: root => gitStack(root),
	blame: (root, query, { folder, names }) =>
		gitBlame(root, fromRoot(root, folder, query.path && names.toFolder(query.path))),
	compare: (root, { base }) => gitCompare(root, { base }),
	pr: root => pullRequest(root),
	// What to know before proposing the branch: the work not committed (a pull request leaves it out), the comments
	// still open here, and whether what changed was tested since
	ready: async (root, { id }, { cwd, names }) => {
		const [status, notes, checked] = await Promise.all([
			gitStatus(root),
			id ? getNotes(id) : { comments: [] },
			id ? verification(id, cwd) : null,
		]);
		const lists = ['staged', 'unstaged', 'untracked', 'conflicted'];

		return {
			uncommitted: [...new Set(lists.flatMap(list => status[list].map(file => names.here(file.path))))],
			comments: notes.comments.filter(comment => !comment.resolved).length,
			tests: checked && { state: checked.state, said: checked.said },
		};
	},
	reviewed: (root, query, { identity }) => reviewState(identity, root),
	// Where the open comments on a file's lines are: in it now ({ [comment id]: { from, to } | null }), or, given the
	// two texts a diff of it is between (old and new, blobs), on each side of that diff ({ [comment id]: { new, old } }).
	// Given a `comment` (its id), only that one, resolved or not. Comments name files from the session's folder.
	anchors: async (root, { id, path: file, old, new: after, comment: one }, { folder, names }) => {
		const inDiff = old !== undefined || after !== undefined;
		const open = anchoredOn((await getNotes(id)).comments, { path: file, inDiff, comment: one });
		// The diff's text after the change may be the file on disk, which git keeps only once a comment needs it
		const newer =
			open.length && after && !(await hasObject(folder, after))
				? ((await keepFile(folder, names.toFolder(file), after)) ?? after)
				: after;
		const where = ({ anchor }) => {
			const here = { ...anchor, path: names.toFolder(anchor.path) };

			return inDiff ? linesInDiff(folder, here, { old, new: newer }) : linesNow(folder, here);
		};

		return Object.fromEntries(await Promise.all(open.map(async comment => [comment.id, await where(comment)])));
	},
	'pr-review': async (root, { id }, { folder, identity }) => {
		if (!identity.owner) throw new GitError('Only the owner posts to GitHub, as their own login');

		return reviewPlan(root, folder, (await getNotes(id)).comments);
	},
};

// A change to the session's comments, out to everyone in it
const shareNote = async (sessionId, update) => {
	if (!update) return;
	runningSession(sessionId)?.broadcast(update);
	await recordChange(sessionId);
};

// The pull request's review threads, brought in as comments on their lines here
const bringInThreads = async (sessionId, root, cwd) => {
	let changed = 0;

	for (const thread of await pullRequestThreads(root)) {
		const update = await mergeGithubThread(sessionId, thread, threadAnchor(thread, root, cwd));

		if (update) changed += 1;
		await shareNote(sessionId, update);
	}

	return { ok: true, changed };
};

// Posted as the owner's GitHub login, so only the owner posts, and only what they chose from what they were shown
const postToPullRequest = async (sessionId, root, cwd, choice) => {
	const { url, posted } = await postReview(root, cwd, (await getNotes(sessionId)).comments, choice);

	for (const { commentId, ...where } of posted)
		await shareNote(sessionId, await markPosted(sessionId, commentId, where));

	return { ok: true, url };
};

// What a pull request's description can draw on besides its commits: a walk-through of what it would hold (told once,
// so one already taken is reused), and whether what changed was tested
const draftNotes = async (sessionId, folder, cwd) => {
	const [tour, checked] = await Promise.all([
		diffSet(sessionId, folder, { source: 'compare', committed: true })
			.then(set => (set.files.length ? diffTour(set) : null))
			.catch(() => null),
		sessionId ? verification(sessionId, cwd).catch(() => null) : null,
	]);

	return { tour, tested: checked?.said ?? null };
};

// The reads about one file, which it names from the session's folder
const FILE_READS = new Set(['log', 'blame', 'anchors']);
// Reading it is all a reviewer needs to do, so marking how far they've read takes no more than reading
const READING_ACTIONS = new Set(['reviewed']);
// What goes through a session's comments, which a project's page has none of
const SESSION_ONLY = new Set(['anchors', 'pr-review', 'pr-threads']);

// The Git panel's routes. Reading the history is reading the project ('files'); anything that changes the checkout or
// its remote is as much a write as typing into Claude ('type').
const gitRoutes = async request => {
	const reading = placeMatch('GET', '/git/:what', request);
	const acting = !reading && placeMatch('POST', '/git/:what', request);
	const match = reading || acting;

	if (!match) return null;

	const identity = identityOf(credentialOf(request));

	if (!may(identity, reading || READING_ACTIONS.has(match.what) ? 'files' : 'type', match.id))
		return new Response(reading ? 'Not part of your invite' : 'Your invite does not include changing the project', {
			status: 403,
		});

	if (!match.id && SESSION_ONLY.has(match.what)) return new Response('Only in a session', { status: 404 });

	const cwd = await placeFolder(match);

	if (!cwd) return placeMissing(match);
	if (reading && match.what === 'repos') return Response.json(await reposFor(identity, match.id, cwd));

	// Where git works from: the session's folder, the top of another of its repositories asked for, or, for a read about
	// one file of a repository nested in the folder, that repository's
	const folder =
		!match.repo && reading && FILE_READS.has(match.what) && typeof match.path === 'string'
			? await fileFolder(cwd, match.path)
			: await repoFolder(identity, match, cwd);

	if (!folder) return new Response('Not a repository this session worked in', { status: 404 });

	const root = await repoRoot(folder);

	if (!root) return new Response('Not a git repository', { status: 404 });

	try {
		if (reading) {
			if (!Object.hasOwn(READS, match.what)) return new Response('Not Found', { status: 404 });

			const names = await namesIn(cwd, folder);

			return Response.json(await READS[match.what](root, match, { folder, cwd, identity, names }));
		}

		if (match.what === 'reviewed') return Response.json({ ok: await markReviewed(identity, root) });
		if (match.what === 'pr-threads') return Response.json(await bringInThreads(match.id, root, folder));
		if (match.what === 'pr-review') {
			if (!identity.owner) return new Response('Only the owner posts to GitHub, as their own login', { status: 403 });

			return Response.json(await postToPullRequest(match.id, root, folder, await request.json()));
		}
		if (match.what === 'message') {
			const { amend, into } = await request.json().catch(() => ({}));

			return Response.json({
				ok: true,
				message: await draftCommitMessage(root, {
					sessionId: match.id,
					cwd,
					amend: Boolean(amend),
					into: typeof into === 'string' ? into : undefined,
				}),
			});
		}
		if (match.what === 'pr-draft')
			return Response.json({ ok: true, ...(await draftPullRequest(root, await draftNotes(match.id, folder, cwd))) });
		if (match.what === 'pr') return Response.json({ ok: true, ...(await openPullRequest(root, await request.json())) });

		return Response.json(await gitAction(root, match.what, await request.json().catch(() => ({}))));
	} catch (error) {
		if (error instanceof GitError)
			return reading
				? new Response(error.message, { status: 400 })
				: Response.json({ ok: false, output: error.message });
		throw error;
	}
};

export default gitRoutes;
