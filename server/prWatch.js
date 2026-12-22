import os from 'os';

import { gh } from './gh';
import { GitError } from './git';

// The pull requests a watch follows: the open ones the person wrote, and the open ones waiting on their review, asked
// for or pushed to since they reviewed. Each comes back as the few states worth hearing a change in, and two reads
// compared give the changes, each for paude to say on its own or for the watch's Claude to look into.

export const SEARCHES = {
	mine: ['is:pr is:open author:@me archived:false'],
	// GitHub drops a review request once it's answered, and an author who pushes fixes needn't ask again
	asked: [
		'is:pr is:open review-requested:@me archived:false',
		'is:pr is:open draft:false reviewed-by:@me -author:@me -review-requested:@me archived:false sort:updated-desc',
	],
};
const MOST = 50;

const AUTHOR = 'author { __typename login }';
const QUERY = `query($q: String!, $most: Int!) {
	viewer { login }
	search(query: $q, type: ISSUE, first: $most) {
		issueCount
		nodes { ... on PullRequest {
			number title url isDraft headRefName headRefOid mergeable reviewDecision
			repository { nameWithOwner }
			${AUTHOR}
			commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { nodes {
				... on CheckRun { name conclusion }
				... on StatusContext { context state }
			} } } } } }
			reviewThreads(first: 100) { nodes { isResolved comments(last: 1) { nodes { ${AUTHOR} createdAt url } } } }
			viewerLatestReview { commit { oid } }
			latestOpinionatedReviews(first: 100) { nodes { state author { login } } }
			latestReviews(first: 20) { nodes { ${AUTHOR} submittedAt url } }
			comments(last: 20) { nodes { ${AUTHOR} createdAt url } }
		} }
	}
}`;

const FAILED_RUN = new Set(['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE']);
const FAILED_STATUS = new Set(['FAILURE', 'ERROR']);
const CI = { SUCCESS: 'passing', FAILURE: 'failing', ERROR: 'failing', PENDING: 'pending', EXPECTED: 'pending' };
const MERGE = { MERGEABLE: 'clean', CONFLICTING: 'conflict' };
const REVIEW = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', REVIEW_REQUIRED: 'required' };

const ciOf = rollup => ({
	ci: rollup ? (CI[rollup.state] ?? 'pending') : 'none',
	failing: (rollup?.contexts.nodes ?? [])
		.filter(check => FAILED_RUN.has(check.conclusion) || FAILED_STATUS.has(check.state))
		.map(check => check.name ?? check.context)
		.sort(),
});

// GitHub's logins are one whatever their case
export const sameLogin = (one, other) => one.toLowerCase() === other.toLowerCase();

// The latest word on it from a person other than its author: a comment, a review, or the last in a review thread.
// GitHub's bots are typed as bots; an account a team runs as one is a person to GitHub, so `ignore` names those.
const heardOf = (node, me, ignore) =>
	[
		...node.comments.nodes,
		...node.latestReviews.nodes.map(review => ({ ...review, createdAt: review.submittedAt })),
		...node.reviewThreads.nodes.flatMap(thread => thread.comments.nodes),
	]
		.filter(({ author }) => author && author.__typename !== 'Bot' && author.login !== me && !ignore.some(login => sameLogin(login, author.login)))
		.reduce((latest, said) => (!latest || said.createdAt > latest.at ? { at: said.createdAt, from: said.author.login, link: said.url } : latest), null);

// One the person reviewed waits on them again once its author pushes, unless they approved it: an approval stands until
// GitHub dismisses it
export const isBack = (node, me) =>
	node.viewerLatestReview?.commit?.oid !== node.headRefOid &&
	!node.latestOpinionatedReviews.nodes.some(({ author, state }) => author?.login === me && state === 'APPROVED');

export const itemOf = (node, role, me, ignore = []) => {
	const repo = node.repository.nameWithOwner;
	const item = {
		key: `${repo}#${node.number}`,
		role,
		repo,
		number: node.number,
		title: node.title,
		url: node.url,
		author: node.author?.login ?? null,
		draft: node.isDraft,
		branch: node.headRefName,
		head: node.headRefOid,
	};

	if (role === 'asked') return item;

	return {
		...item,
		...ciOf(node.commits.nodes[0]?.commit.statusCheckRollup),
		merge: MERGE[node.mergeable] ?? 'unknown',
		review: REVIEW[node.reviewDecision] ?? 'none',
		heard: heardOf(node, me, ignore),
		unresolved: node.reviewThreads.nodes.filter(thread => !thread.isResolved).length,
	};
};

const search = async (query, { role, cwd, run }) => {
	const { code, out, err } = await run(
		['api', 'graphql', '-f', `query=${QUERY}`, '-f', `q=${query}`, '-F', `most=${MOST}`],
		cwd,
	);

	if (code !== 0) throw new GitError(err || `gh could not search for ${role === 'mine' ? 'your' : 'requested'} pull requests`);

	const { viewer, search: found } = JSON.parse(out).data;
	const nodes = found.nodes.filter(node => node.repository);

	return { me: viewer.login, nodes, truncated: found.issueCount > nodes.length };
};

// The pull requests of one role, or a GitError saying what gh said. `truncated` names the role when its search found
// more than it read, whose unread ones a comparison mustn't take for closed.
export const readWatched = async ({ role, cwd = os.homedir(), ignore = [], run = gh }) => {
	const [first, reviewed] = await Promise.all(SEARCHES[role].map(query => search(query, { role, cwd, run })));
	const back = (reviewed?.nodes ?? []).filter(node => isBack(node, reviewed.me));

	return {
		items: [
			...first.nodes.map(node => itemOf(node, role, first.me, ignore)),
			...back.map(node => ({
				...itemOf(node, role, reviewed.me, ignore),
				reviewed: node.viewerLatestReview?.commit?.oid ?? null,
			})),
		],
		truncated: first.truncated ? [role] : [],
	};
};

const isReady = item => !item.draft && ['passing', 'none'].includes(item.ci) && item.merge === 'clean' && item.review === 'approved';

// A pull request of the person's first seen since the last read is compared with one that had nothing to say yet
const UNSEEN = { ci: 'none', failing: [], merge: 'clean', review: 'none', heard: null, draft: false };

const mineChanges = (was, now) => {
	const changes = [];
	const newlyFailing = now.failing.filter(name => !was.failing.includes(name));

	if (now.ci === 'failing' && (was.ci !== 'failing' || newlyFailing.length))
		changes.push({ kind: 'failing', checks: newlyFailing.length ? newlyFailing : now.failing });
	if (was.ci === 'failing' && now.ci === 'passing') changes.push({ kind: 'passing' });
	if (now.merge === 'conflict' && was.merge !== 'conflict') changes.push({ kind: 'conflict' });
	if (was.merge === 'conflict' && now.merge === 'clean') changes.push({ kind: 'mergeable' });
	if (now.review === 'changes' && was.review !== 'changes') changes.push({ kind: 'changes-requested' });
	if (now.heard && now.heard.at > (was.heard?.at ?? '')) changes.push({ kind: 'feedback', ...now.heard });
	if (isReady(now) && !isReady(was)) changes.push({ kind: 'ready' });
	else if (now.review === 'approved' && was.review !== 'approved') changes.push({ kind: 'approved' });

	return changes;
};

// What changed between two reads, and the second read as it should be kept: GitHub says a pull request's
// mergeability is unknown until it has worked it out again, so the last known one stands meanwhile. With no earlier
// read there is nothing to compare: the first read is where changes are counted from.
export const compare = (before, after) => {
	const was = new Map((before?.items ?? []).map(item => [item.key, item]));
	const items = after.items.map(item =>
		item.merge === 'unknown' && was.get(item.key)?.merge ? { ...item, merge: was.get(item.key).merge } : item,
	);
	const kept = { ...after, items };

	if (!before) return { kept, changes: [] };

	const about = item => ({
		key: item.key,
		role: item.role,
		repo: item.repo,
		number: item.number,
		title: item.title,
		url: item.url,
		branch: item.branch,
	});
	const changes = items.flatMap(item => {
		const earlier = was.get(item.key);

		if (item.role === 'asked') {
			const prior = earlier?.role === 'asked' ? earlier : null;

			// Reviewed since the last read, or asked for again: a new turn of the person's, whatever was said of the last
			if (!prior || prior.reviewed !== item.reviewed)
				return [
					item.reviewed === undefined
						? { ...about(item), kind: 'requested', author: item.author }
						: { ...about(item), kind: 'returned', author: item.author, reviewed: item.reviewed, head: item.head },
				];

			return prior.head === item.head ? [] : [{ ...about(item), kind: 'pushed', author: item.author }];
		}

		return mineChanges(earlier?.role === 'mine' ? earlier : UNSEEN, item).map(change => ({ ...about(item), ...change }));
	});
	const now = new Set(items.map(item => item.key));
	const closed = [...was.values()]
		.filter(item => item.role === 'mine' && !now.has(item.key) && !after.truncated.includes('mine'))
		.map(item => ({ ...about(item), kind: 'closed' }));

	return { kept, changes: [...changes, ...closed] };
};

// Who answers a change: paude says it as it is, or the watch's Claude looks into it first (reads the failed check's log,
// the conflict, what the reviewer said, what a review asked of the person changes) and says what it found and what it
// would do
const LOOK_INTO = new Set(['failing', 'conflict', 'changes-requested', 'feedback', 'requested', 'returned']);

export const layerOf = change => (LOOK_INTO.has(change.kind) ? 'look' : 'say');
