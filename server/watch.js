import path from 'path';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';
import { recordChange, setWatching } from './activity';
import { typeWhenIdle } from './keepWarm';
import { ownersFor } from './branchOwners';
import { addChat } from './notes';
import { compare, layerOf, readWatched, sameLogin } from './prWatch';
import { openSession, runningSession, startFailureOf, stopSession } from './sessions/running';
import { watchSettings } from './watchSettings';
import { PULL_REQUESTS, REVIEWS, setWatchSession } from './watchSessions';

const log = new Log({ tag: 'watch' });

// The watches paude has built in, each a session of the machine's own that paude tells what changed on GitHub: one on
// the owner's own pull requests, one on the reviews that wait on them. paude reads GitHub itself and says what needs no
// looking into in the session's chat; what does (a failing check, a conflict, what a reviewer said) is typed into the
// session once Claude is idle, for it to look into and say what it found. A read that finds nothing new costs no Claude at all.
export const READ_EVERY_MS = 5 * 60 * 1000;
const DELIVER_EVERY_MS = 30 * 1000;
const PAUDE = { author: 'paude', authorId: 'paude' };
export const MARK = 'pr-watch from paude, not the person:';
// How many of the latest changes are kept to show, newest last
export const RECENT = 100;

const pr = change => `${change.repo}#${change.number} "${change.title}"`;

// A change paude says as it is, a line in the session's chat
export const sayLine = change =>
	({
		passing: `${pr(change)}: checks pass again.`,
		mergeable: `${pr(change)}: no longer conflicts with its base.`,
		approved: `${pr(change)}: approved, though something else still stands in the way of merging.`,
		ready: `${pr(change)}: approved, checks passing, no conflicts: ready to merge.`,
		closed: `${pr(change)}: merged or closed.`,
		requested: `${change.author} asks for your review of ${pr(change)}.`,
		returned: `${change.author} pushed to ${pr(change)} since your review.`,
		pushed: `${change.author} pushed to ${pr(change)}, which waits on your review.`,
	})[change.kind] + ` ${change.url}`;

const lookLine = change =>
	({
		failing: `- ${pr(change)} ${change.url}: checks failing: ${change.checks?.join(', ')}`,
		conflict: `- ${pr(change)} ${change.url}: conflicts with its base`,
		'changes-requested': `- ${pr(change)} ${change.url}: changes requested`,
		feedback: `- ${pr(change)} ${change.url}: new from ${change.from} at ${change.at}: ${change.link}`,
		requested: `- ${pr(change)} ${change.url}: ${change.author} asks for your review`,
		returned: `- ${pr(change)} ${change.url}: ${change.author} pushed since your review${change.reviewed ? ` of ${change.reviewed}` : ''}, now at ${change.head}`,
	})[change.kind];

const sessionWords = ({ id, title, project, worktree, live, status }) =>
	`session ${id} "${title || 'untitled'}" in ${project}${worktree ? `, worktree ${worktree}` : ''} (${live ? status || 'running' : 'stopped'})`;

// Where work on it would go: the session already on its branch, else the project that is its repository
export const ownerWords = (change, owners) => {
	const found = owners?.[change.key];

	if (!found) return null;
	if (change.role === 'asked' && found.sessions.length)
		return `  its review is in ${found.sessions.slice(0, 2).map(sessionWords).join('; and ')}: pass this on there`;
	if (change.role === 'asked')
		return found.projects.length
			? `  its repository here: project ${found.projects.join(', ')}`
			: '  no project here is its repository';
	if (found.sessions.length)
		return `  its branch ${change.branch} is worked on in ${found.sessions.slice(0, 2).map(sessionWords).join('; and ')}`;

	return found.projects.length
		? `  no session works on its branch ${change.branch}; its repository here: project ${found.projects.join(', ')}`
		: `  no session works on its branch ${change.branch}, and no project here is its repository`;
};

// A change in words, as the session hears it
const lineFor = change => (layerOf(change) === 'say' ? sayLine(change) : lookLine(change).replace(/^- /, ''));

// What's typed in for the watch to look into: the changes since it last looked, one line each
export const lookPrompt = (changes, owners = {}) =>
	[
		`${MARK} these changed on the pull requests you watch. Look into each and say what you found, one short block per pull request.`,
		...changes.flatMap(change => [lookLine(change), ownerWords(change, owners)].filter(Boolean)),
	].join('\n');

const lineOf = item =>
	item.role === 'asked'
		? `- ${item.repo}#${item.number} "${item.title}" by ${item.author}, ${item.reviewed === undefined ? 'waiting on your review' : 'pushed to since your review'}: ${item.url}`
		: `- ${item.repo}#${item.number} "${item.title}"${item.draft ? ' (draft)' : ''}: ${[
				item.ci === 'failing' && `checks failing (${item.failing.join(', ')})`,
				item.merge === 'conflict' && 'conflicts with its base',
				item.review === 'changes' && 'changes requested',
				item.review === 'approved' && 'approved',
				item.unresolved && `${item.unresolved} unresolved review threads`,
			]
				.filter(Boolean)
				.join(', ')}: ${item.url}`;

const standsOut = item =>
	item.role === 'asked' || item.ci === 'failing' || item.merge === 'conflict' || item.review !== 'none';

// What each watch's session is and may do, added to Claude's system prompt so a compaction can't lose it
const rulesOf = ({ reads, typed, looks, handOn }) =>
	[
		`You are this machine's watch on ${reads}, in a session of paude's own. paude reads GitHub every five minutes. What needs no looking into, paude says in this session's chat itself. What does, it types in here, marked as paude's and not the person's: ${typed}.`,
		'For each, look into it and say what you found, briefly:',
		...looks,
		"Read only. Never merge, push, comment, review, approve, re-run, close or edit anything on GitHub, and change no file in any checkout: propose it and wait for the person. This session's permissions refuse those, and nobody answers a permission prompt here. When nothing needs saying, say nothing more than a line.",
		`${handOn} paude asks the person in this session before anything is started, or sent to a session you didn't start, and their answer is the decision, so run it in the background (it waits for them) and say in your reply what you proposed. Only one waits at a time: if paude says one is already waiting, name the others in your reply instead.`,
	].join('\n\n');

const KINDS = {
	[PULL_REQUESTS]: {
		title: 'Pull requests',
		role: 'mine',
		stored: 'watch.json',
		reads: 'the open pull requests the person wrote',
		what: 'your pull requests',
		turnOn: 'paude watch on',
		typed: 'a check failing, a conflict, changes requested, something new a reviewer said',
		looks: [
			"- A failing check: read its log (`gh run view <run> --log-failed` for a GitHub Actions run; another CI's link otherwise) and say whether it looks like a flake or a real failure, and what would fix it.",
			"- A conflict: see how big it is (`gh pr view`, `gh pr diff`, or git in the person's checkout) and say what resolving it takes.",
			'- Changes requested or new feedback: read what was said (`gh pr view <url> --comments`, and the review comments through `gh api`), say what is asked, and draft any reply for the person to post.',
		],
		handOn:
			'Work that needs code goes elsewhere, and paude says under each change where: the session already working on its branch, or the project that is its repository. Propose handing it on by doing it: `paude ask <session-id> -- "<what to fix, and what you found>"` sends the session on that branch the fix; `paude start --project <project> --worktree <short-name> --from <pull request link> -- "<what to do>"` starts a session in a new worktree on the pull request, for a fix no session works on.',
	},
	[REVIEWS]: {
		title: 'Reviews',
		role: 'asked',
		stored: 'watch-reviews.json',
		reads: "the open pull requests waiting on the person's review",
		what: 'the reviews asked of you',
		turnOn: 'paude watch reviews on',
		typed:
			'a review newly asked of the person, or one they reviewed that its author has pushed to since, asked again or not. New commits on one that waits are said in the chat',
		looks: [
			'- One whose review is in a session already, as paude says under it: pass it on to that session with `paude ask`, rather than looking into it here, and say in a line that you did.',
			'- A review asked of the person that no session has: read what it changes (`gh pr view <url>`, `gh pr diff <url> --name-only`) and say in a few lines what it is, how big, and where to look first.',
			"- One pushed to since the person's review that no session has: read what their review asked (`gh pr view <url> --comments`, and the review comments through `gh api`), what the author answered, and what changed between the two commits paude names (`gh api repos/<owner>/<repo>/compare/<reviewed>...<head>`), and say which points are settled, which aren't, and what else changed. Say so when it was only rebased.",
		],
		handOn:
			'The review itself goes elsewhere, and paude says under each where: the session that has its review, or the project that is its repository. To that session, send what changed: `paude ask <session-id> -- "<what the author did (asked again, or pushed, with the two commits), and to read what the review asked, what the author answered and what changed between them, and say what is settled and what is not, posting nothing until the person says>"`. When you started that session it goes at once, with no yes needed: send it without proposing it first. When two are named, send it to the one you started (`paude lineage`), else the first. With no session, propose one by doing it: `paude start --project <project> --worktree <short-name> --from <pull request link> -- "<what to review, and where to look first>"` starts a session in a new worktree on the pull request.',
	},
};

// The watch session's opening prompt: what stands out as it starts
export const watchBrief = kept => {
	const standing = kept.items.filter(standsOut);

	return [
		"The watch starts. Wait for paude's first message after this one.",
		standing.length
			? `As it starts, these stand out (no need to look into them unless the person asks):\n${standing.map(lineOf).join('\n')}`
			: 'As it starts, nothing stands out.',
	].join('\n\n');
};

// One of the built-in watches, with a state, a session and a switch of its own
const builtIn = name => {
	const kind = KINDS[name];
	const setup = { settings: watchSettings, systemPrompt: rulesOf(kind) };
	const readRole = options => readWatched({ ...options, role: kind.role });

	let file;
	// { on, session, kept: compare's kept read, readAt, error, waiting: [change], ignore: [login], recent: [{ ...change,
	// at, layer, typedAt }] }: what the session hasn't been sent yet, and the latest changes with who answered each
	let state = { on: false, session: null, kept: null, readAt: null, error: null, waiting: [], ignore: [], recent: [] };
	let timers = [];
	// When the next read is due, while the watch is on
	let nextReadAt = null;
	let reading = null;

	const save = () => file && writeJsonFile(file, () => state);

	const watchState = () => ({
		name,
		title: kind.title,
		builtIn: true,
		on: state.on,
		session: state.session,
		readAt: state.readAt,
		error: state.error,
		nextReadAt: state.on ? nextReadAt : null,
		waiting: state.waiting.length,
		ignore: state.ignore,
		items: state.kept?.items ?? [],
		recent: state.recent ?? [],
	});

	// A state saved while one watch read both kinds keeps only this one's
	const ofRole = saved => {
		const own = changes => (changes ?? []).filter(({ role }) => role === kind.role);

		return {
			...saved,
			kept: saved.kept && { ...saved.kept, items: own(saved.kept.items) },
			waiting: own(saved.waiting),
			recent: own(saved.recent),
		};
	};

	const say = async text => {
		const update = await addChat(state.session, PAUDE.author, text, { authorId: PAUDE.authorId }).catch(() => null);

		if (!update) return;
		runningSession(state.session)?.broadcast(update);
		await recordChange(state.session);
	};

	// One read: compared with the last, what paude says is said, and what needs looking into waits to be typed in
	const readOnce = async ({ read = readRole } = {}) => {
		let after;

		try {
			after = await read({ ignore: state.ignore });
		} catch (error) {
			const why = `paude could not read ${kind.what} from GitHub: ${error.message}`;

			if (state.error !== why) {
				state.error = why;
				log.error(`${name}: ${why}`);
				await say(why);
				await save();
			}

			return;
		}

		const { kept, changes } = compare(state.kept, after);
		const at = new Date().toISOString();

		if (state.error) await say(`paude reads ${kind.what} from GitHub again.`);
		state = {
			...state,
			kept,
			readAt: at,
			error: null,
			waiting: [
				...state.waiting,
				...changes.filter(change => layerOf(change) === 'look').map(change => ({ ...change, at })),
			],
			recent: [
				...(state.recent ?? []),
				...changes.map(change => ({ ...change, at, layer: layerOf(change), line: lineFor(change), typedAt: null })),
			].slice(-RECENT),
		};
		await save();

		for (const change of changes.filter(change => layerOf(change) === 'say')) await say(sayLine(change));
	};

	// What waits is typed in once Claude is idle with an empty prompt box, all of it at once; the session is taken back
	// up first if it isn't running
	const deliver = async ({ open = openSession, type = typeWhenIdle, owners = ownersFor } = {}) => {
		if (!state.waiting.length || !state.session) return;

		const session = runningSession(state.session) ?? (await open(state.session));

		if (!session) {
			const why = `the watch's session ${state.session} won't start: \`${kind.turnOn}\` starts a new one`;

			if (state.error !== why) {
				state.error = why;
				log.error(`${name}: ${why}`);
				await save();
			}

			return;
		}
		const known = await owners(state.waiting).catch(error => {
			log.error(`${name}: who works on the pull requests' branches could not be read:`, error);

			return {};
		});

		if (!type(state.session, session, lookPrompt(state.waiting, known))) return;

		const typedAt = new Date().toISOString();
		const sent = new Set(state.waiting.map(change => `${change.at} ${change.key} ${change.kind}`));

		state.recent = state.recent.map(change =>
			sent.has(`${change.at} ${change.key} ${change.kind}`) ? { ...change, typedAt } : change,
		);
		state.waiting = [];
		await save();
	};

	const readSoon = () => {
		nextReadAt = new Date(Date.now() + READ_EVERY_MS).toISOString();
		reading ??= readOnce()
			.catch(error => log.error(`${name}: a read failed:`, error))
			.finally(() => (reading = null));

		return reading;
	};

	const run = () => {
		timers.forEach(clearInterval);
		nextReadAt = state.on ? new Date(Date.now() + READ_EVERY_MS).toISOString() : null;
		timers = state.on
			? [
					setInterval(readSoon, READ_EVERY_MS),
					setInterval(
						() => deliver().catch(error => log.error(`${name}: delivering failed:`, error)),
						DELIVER_EVERY_MS,
					),
				]
			: [];
	};

	const init = async dataDir => {
		file = path.join(dataDir, kind.stored);
		state = ofRole({ ...state, ...((await readJsonFile(file)) ?? {}) });
		setWatchSession(name, state.session);
		run();

		return () => timers.forEach(clearInterval);
	};

	// On: read first, so the session starts knowing what stands out, then a session of the machine's own unless the watch
	// has one that still starts. That one is started again, so it runs under the watch's settings and rules as they are
	// now. `start` starts one with the brief and gives its id.
	const watchOn = async (
		identity,
		{ start, read = readRole, open = openSession, stop = stopSession, whyNot = startFailureOf } = {},
	) => {
		const kept = compare(null, await read({ ignore: state.ignore })).kept;
		const earlier = state.session;

		if (earlier) await stop(earlier);

		const reusable = earlier && (await open(earlier));
		const session = reusable ? earlier : await start(watchBrief(kept));
		// The session it had wouldn't start again: said, since its conversation is left behind for a new one
		const replaced =
			earlier && !reusable ? { session: earlier, why: whyNot(earlier) ?? 'it would not start again' } : null;

		if (replaced)
			log.error(`${name}: its session ${earlier} wouldn't start again (${replaced.why}); started ${session}`);
		state = { ...state, on: true, session, kept, readAt: new Date().toISOString(), error: null, waiting: [] };
		setWatchSession(name, session);
		await save();
		await setWatching(identity, session, true);
		run();

		return { ...watchState(), ...(replaced && { replaced }) };
	};

	const watchOff = async () => {
		state.on = false;
		await save();
		run();

		return watchState();
	};

	// Logins of accounts a team runs as bots that GitHub counts as people, so what they say isn't feedback
	const setIgnored = async logins => {
		const named = logins.map(login => String(login).trim().replace(/^@/, '')).filter(Boolean);

		state.ignore = named.filter((login, index) => named.findIndex(each => sameLogin(each, login)) === index);
		await save();

		return watchState();
	};

	return { name, setup, init, watchState, readOnce, deliver, watchOn, watchOff, setIgnored };
};

export const pullRequestWatch = builtIn(PULL_REQUESTS);
export const reviewWatch = builtIn(REVIEWS);
export const builtInWatches = [pullRequestWatch, reviewWatch];

export const builtInNamed = name => builtInWatches.find(watch => watch.name === name) ?? null;

export const initWatches = async dataDir => {
	const stops = await Promise.all(builtInWatches.map(watch => watch.init(dataDir)));

	return () => stops.forEach(stop => stop());
};

// The settings and rules for a session paude takes back up, when it's a built-in watch's
export const watchSetupOf = id =>
	(id && builtInWatches.find(watch => watch.watchState().session === id)?.setup) || null;
