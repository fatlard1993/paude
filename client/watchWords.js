// What a watch's row says, from what GET /api/watches answers: one built in, which reads GitHub (your pull requests, or
// the reviews asked of you), or one defined in ~/.config/paude/watches

export const PULL_REQUESTS = 'pull-requests';

const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const needsYou = item =>
	item.role === 'mine' && (item.ci === 'failing' || item.merge === 'conflict' || item.review === 'changes');

const openItems = watch => Object.values(watch.checks ?? {}).flatMap(({ open }) => open);

const followsSessions = ({ follows }) => Boolean(follows);

// Whether sessions can be chosen for it by hand
export const canFollow = watch => Object.values(watch.checks ?? {}).some(followsSessions);

const whenRun = checks => {
	const following = checks.filter(followsSessions).length;

	if (!checks.length) return '';
	if (!following) return ' on schedule';

	return `${following < checks.length ? ' on schedule or' : ''} as the sessions it follows go on`;
};

// What turning it on sets going, said on the row of one that's off
const wouldDo = watch =>
	watch.builtIn
		? `reads GitHub every 5 minutes for ${watch.name === PULL_REQUESTS ? 'your pull requests' : 'reviews waiting on you'}`
		: `runs ${Object.keys(watch.checks ?? {}).join(', ') || 'no checks yet'}${whenRun(Object.values(watch.checks ?? {}))}`;

export const summaryOf = watch => {
	if (!watch.on) return `Off. Turned on, it ${wouldDo(watch)} and starts a Claude session.`;
	if (watch.builtIn) {
		const wrong = watch.items.filter(needsYou).length;

		return watch.name === PULL_REQUESTS
			? [`${watch.items.length} open`, wrong && `${counted(wrong, 'needs', 'need')} you`].filter(Boolean).join(' · ')
			: `${watch.items.length} waiting on you`;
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
	returned: change => `${change.author} pushed since your review`,
	pushed: change => `${change.author} pushed`,
};

export const changeWords = change => CHANGES[change.kind]?.(change) ?? change.kind;

export const pullRequestName = ({ repo, number, title }) => `${repo.split('/').at(-1)}#${number} ${title}`;
