// What a watch's row says: the pull request watch, as GET /api/watch answers, or one defined in
// ~/.config/paude/watches, as GET /api/watches does

export const PULL_REQUESTS = 'pull-requests';

export const isPullRequests = watch => watch.name === PULL_REQUESTS;

const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const needsYou = item =>
	item.role === 'mine' && (item.ci === 'failing' || item.merge === 'conflict' || item.review === 'changes');

const openItems = watch => Object.values(watch.checks ?? {}).flatMap(({ open }) => open);

// What turning it on sets going, said on the row of one that's off
const wouldDo = watch => {
	const checks = Object.keys(watch.checks ?? {});

	return isPullRequests(watch)
		? 'reads GitHub every 5 minutes'
		: `runs ${checks.join(', ') || 'no checks yet'}${checks.length ? ' on schedule' : ''}`;
};

export const summaryOf = watch => {
	if (!watch.on) return `Off. Turned on, it ${wouldDo(watch)} and starts a Claude session.`;
	if (isPullRequests(watch)) {
		const wrong = watch.items.filter(needsYou).length;

		return [`${watch.mine} yours`, wrong && `${counted(wrong, 'needs', 'need')} you`, `${watch.asked} to review`]
			.filter(Boolean)
			.join(' · ');
	}

	return `${counted(Object.keys(watch.checks ?? {}).length, 'check')} · ${openItems(watch).length} open`;
};

// What stops it from doing its work, each a line
export const troublesOf = watch =>
	[
		watch.error,
		watch.on && watch.sessionGone && 'Its session was deleted, so what it finds reaches no one.',
		watch.missing?.length && `Needs a value for ${watch.missing.join(', ')}.`,
	].filter(Boolean);

const CHANGES = {
	failing: change => `checks failing: ${change.checks?.join(', ')}`,
	passing: () => 'checks pass again',
	conflict: () => 'conflicts with its base',
	mergeable: () => 'no longer conflicts',
	'changes-requested': () => 'changes requested',
	approved: () => 'approved',
	ready: () => 'ready to merge',
	closed: () => 'merged or closed',
	feedback: change => `new from ${change.from}`,
	requested: change => `${change.author} asks for your review`,
	pushed: change => `${change.author} pushed`,
};

export const changeWords = change => CHANGES[change.kind]?.(change) ?? change.kind;

export const pullRequestName = ({ repo, number, title }) => `${repo.split('/').at(-1)}#${number} ${title}`;
