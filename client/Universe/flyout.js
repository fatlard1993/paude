import { relativeTime } from '@vanilla-bean/components/utils/date';

import { awaitingBackground, backgroundWords } from '../../shared/background';
import { facilitiesFor, facilityOf } from '../../shared/facilities';
import { LIFETIMES } from '../../shared/lifetimes';
import tokenCount from '../../shared/tokenCount';
import { isHue } from '../../shared/hues';
import { identity } from '../identity';
import { LANGUAGE_COLORS } from './machine';
import Ship, { BRIDGE, LOUNGE, clashState, podAge, smallGreyColors, suitColors, triage, watcherColors } from './scene';

// A guest plays a cabinet's game through paude, never knowing where it's reached
const cabinetHint = cabinet => {
	if (!identity()?.owner) return 'Press to play it';

	return cabinet.url ? 'Press to play it' : 'Not reachable from here yet';
};

export const STATUS = { working: 'working', waiting: 'needs you', ready: 'ready for a prompt', stopped: 'stopped' };

export const titled = name => name.charAt(0).toUpperCase() + name.slice(1);

// What's going on aboard another ship, in a few words
export const shipWords = ({ needs, news, working }) =>
	[needs && `${needs} need${needs === 1 ? 's' : ''} you`, news && `${news} new`, working && `${working} working`]
		.filter(Boolean)
		.join(' · ') || 'quiet';

export const doing = ({ status, tool, background, reading }) => {
	if (awaitingBackground({ status, background })) return backgroundWords(background);
	// Kept going, its reply in its keeper's hands: not waiting on anyone, about to be sent on
	if (reading && status !== 'working')
		return reading.kind === 'fabled' ? 'its monitor reading its reply' : 'paude reading its reply to send it on';
	if (status !== 'working') return STATUS[status];
	if (!tool) return 'thinking';

	const facility = facilitiesFor([tool]).find(({ key }) => key === facilityOf(tool));

	return `${facility?.about ?? 'working'} (${tool})`;
};

const LANGUAGE_NAMES = {
	js: 'JavaScript',
	python: 'Python',
	rust: 'Rust',
	go: 'Go',
	jvm: 'Java/Kotlin',
	c: 'C/C++',
	ruby: 'Ruby',
	php: 'PHP',
	dotnet: '.NET',
	swift: 'Swift',
	shell: 'shell',
	web: 'HTML/CSS',
	docs: 'prose',
	data: 'data',
};

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const clock = time => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export const limitWords = resetAt => (resetAt ? `resets at ${clock(resetAt)}` : "Claude didn't say when it resets");

// How much of a limit is used and left, and when it resets: the time today, else the day and time
const usedWords = ({ percent, resetsAt }) => {
	const used = `${Math.round(percent)}% used, ${100 - Math.round(percent)}% left`;

	if (!resetsAt) return used;

	// To the minute: a reset a moment before the hour is told as the hour
	const at = new Date(Math.round(new Date(resetsAt).getTime() / 60_000) * 60_000);
	const today = at.toDateString() === new Date().toDateString();
	const when = today ? clock(at) : at.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

	return `${used}, resets ${when}`;
};

// Below this much left, a tank's gauge warns
const LOW_FUEL = 0.2;

// A limit's gauge, as a tank: what's left of it lit
const limitGauge = (key, limit, empty) => {
	const left = 1 - (limit.percent ?? 0) / 100;

	return {
		key,
		fill: left,
		tone: (empty && 'alarm') || (left < LOW_FUEL && 'warn') || '',
		words: usedWords(limit),
	};
};

// A tank's gauges: each of the account's limits as /usage tells them, or else what's left of it as estimated from
// what was burned against when a limit last measured it; `named` puts its plan in each gauge's name, for a ship with
// more than one tank
export const tankGauges = (tank, { named = false } = {}) => {
	const name = key => (named && tank.plan ? `${key} (${tank.plan})` : key);

	if (tank.unknown)
		return [
			{
				key: name('fuel'),
				fill: 0,
				tone: 'unknown',
				words: `not known for ${tank.engines.map(({ name: engine }) => engine).join(', ')}: older paudes`,
			},
		];
	if (tank.usage)
		return [
			tank.usage.session.resetsAt
				? limitGauge(name('5 hours'), tank.usage.session, tank.empty)
				: { key: name('5 hours'), fill: 1, words: 'none used: the window opens with the next prompt' },
			tank.usage.week && limitGauge(name('week'), tank.usage.week, tank.empty),
			...tank.usage.models.map(model => limitGauge(name(`${model.name} week`), model, tank.empty)),
		];

	return [
		{
			key: name('fuel'),
			fill: tank.empty ? 0 : (tank.level ?? 0),
			tone: (tank.empty && 'alarm') || (tank.level === null && 'unknown') || (tank.level < LOW_FUEL && 'warn') || '',
			about: tank.level === null ? "The tank's size is measured the first time a usage limit is hit" : undefined,
			words:
				(tank.empty && 'none: a usage limit is in force') ||
				(tank.level === null
					? `${tokenCount(tank.burned ?? 0)} burned in 5h · ${tokenCount(tank.rate ?? 0)} a minute`
					: `about ${Math.round(tank.level * 100)}% left, against the tank measured ${lasted(tank.capacityAgo)} ago`),
		},
	];
};

// Every tank's gauges, its plan named in each when there's more than one
export const fuelGauges = tanks => tanks.flatMap(tank => tankGauges(tank, { named: tanks.length > 1 }));

// The ship's health in big numbers: at work, needing you, and commits waiting to be pushed
export const shipReadouts = ship => {
	const needs = triage(ship.sessions, ship.read).length;
	const unpushed = ship.cargo.reduce((sum, { unpushed: count }) => sum + (count ?? 0), 0);

	return [
		{ key: 'working', value: ship.sessions.filter(({ status }) => status === 'working').length, tone: 'busy' },
		{ key: 'needs you', value: needs, tone: needs ? 'warn' : '' },
		{ key: 'to push', value: unpushed, tone: unpushed ? 'busy' : '' },
	];
};

const short = ms => {
	const minutes = Math.round(ms / 60_000);

	if (minutes < 60) return `${minutes}m`;

	return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
};

// How much is left of the hours it's kept warm (or kept going), running down between answers as its cache's does;
// they count from the person's last prompt, so a prompt fills it again
export const warmthGauge = (worker, ship) => {
	const { warmth, keeping } = worker.session;

	if (!warmth?.life) return null;

	const left = Math.max(0, warmth.left - (ship.time - (worker.warmAt ?? ship.time)) * 1000);

	return {
		key: (LIFETIMES[keeping]?.label ?? 'kept warm').toLowerCase(),
		fill: left / warmth.life,
		tone: left / warmth.life < LOW_FUEL ? 'warn' : 'cool',
		drain: { life: warmth.life, spent: warmth.life - left },
		words: `${short(left)} of ${short(warmth.life)} left, from the last prompt`,
	};
};

// How long its context stays cached, as a gauge draining while its grey dozes off, or empty once it's gone cold, with
// what its next turn costs for it; null when it isn't known. `drain` is how far through its life it is, so the card
// drains it on its own between paints
const cacheGauge = (worker, ship) => {
	const { context } = worker.session;
	const { cache } = context;

	if (!cache?.life)
		return context.warm === false
			? { key: 'cache', fill: 0, tone: 'cold', words: 'gone cold: its next turn costs more' }
			: null;

	const since = (ship.time - (worker.cacheAt ?? ship.time)) * 1000;
	const left = cache.left - since;

	if (left > 0)
		return {
			key: 'cache',
			fill: left / cache.life,
			tone: 'cool',
			drain: { life: cache.life, spent: cache.life - left },
			words: `warm: ${left < 60_000 ? 'under 1m' : short(left)} of ${short(cache.life)} left`,
		};

	return {
		key: 'cache',
		fill: 0,
		tone: 'cold',
		words: `cold ${short(Math.max(60_000, (cache.ago ?? 0) + since - cache.left))}: next turn re-caches ${tokenCount(context.tokens)}`,
	};
};

// How much of its context is left, filling as what's left as the fuel and cache gauges do, with a mark at the line
// past which its grey's skull swells and veins stand out
const CONTEXT_LINE = 0.75;

const contextGauge = context => {
	const used = Math.round(context.fill * 100);

	return {
		key: 'context',
		fill: 1 - context.fill,
		line: 1 - CONTEXT_LINE,
		tone: context.fill >= CONTEXT_LINE ? 'warn' : '',
		// What's left, as Claude's own status line counts it
		words: `${100 - used}% left of ${tokenCount(context.window)}${context.fill >= CONTEXT_LINE ? ', getting full' : ''}`,
	};
};

// Its todos as a pip each, done, under way or to do
const todoPips = todos => ({
	key: 'todos',
	pips: todos.map(({ status }) => ({ completed: 'done', in_progress: 'now' })[status] ?? ''),
	words: todoWords(todos),
});

// The light on a session's card: at work, asking, ready, held by a usage limit, or stopped
export const statusLight = session =>
	(session.status === 'working' && 'working') ||
	(session.status === 'waiting' && 'needs') ||
	(session.status === 'stopped' && 'stopped') ||
	(session.limit && 'limit') ||
	'ready';

const lasted = age => {
	const minutes = Math.round(age / 60_000);

	const hours = Math.floor(minutes / 60);

	if (minutes < 60) return plural(minutes, 'minute');

	return hours < 48 ? `${hours}h ${minutes % 60}m` : plural(Math.floor(hours / 24), 'day');
};

// Which project a checkout is of, and on which paude
const whereCheckout = (checkout, ship) =>
	[checkout.project, (ship?.engines?.length ?? 0) > 1 && checkout.engineName].filter(Boolean).join(' on ');

export const whereWorking = checkout =>
	`${checkout.branch ?? 'no branch'}${checkout.trunk ? ' (the trunk)' : ''}${checkout.worktree ? `, a worktree at ${checkout.root}` : ''}`;

// Each room by its purpose, as a dim line under its name, and what's in it now: { about, rows, readouts }
export const ROOMS = {
	engineering: ship => ({
		about: 'a reactor for each machine',
		rows: ship.engines.map(({ name, detail }) => [name, detail]),
	}),
	materializer: ship => ({
		about: 'where new sessions start',
		rows: [['now', ship.charged ? 'a new session is on its way' : 'ready for a prompt']],
	}),
	hold: ship => ({
		about: 'a pod for each repository with work not pushed',
		readouts: [{ key: 'repos', value: ship.cargo.length }, ...cargoReadouts(ship.cargo)],
	}),
	hangar: ship => {
		const leaving = (ship.haulers ?? []).filter(({ gone }) => !gone).length;
		const open = ship.deliveries ?? [];

		return {
			about: 'pushes leaving, and pull requests waiting for review',
			rows: [
				['now', (leaving > 1 && `${leaving} pushes leaving`) || (leaving && 'a push leaving') || 'nothing leaving'],
				open.length
					? ['for review', open.map(({ project, pullRequest }) => `${project} #${pullRequest.number}`).join(', ')]
					: ['for review', 'no pull requests open'],
			],
		};
	},
	uplinks: ship => {
		const racks = ship.layout.uplinks?.racks ?? [];

		return {
			about: 'a rack for each MCP server Claude has reached',
			rows: [
				['servers', racks.length ? racks.map(({ key }) => key.replace(/^mcp:/, '')).join(', ') : 'none reached yet'],
			],
		};
	},
	transporter: ship => ({
		about: "beams you to another subscription's ship",
		rows: [['ships', ship.fleet.map(({ name }) => name).join(', ') || 'no others in reach']],
	}),
};

const MODES = {
	plan: 'planning, changing nothing',
	acceptEdits: 'edits go ahead unasked',
	bypassPermissions: 'asks nothing before it acts',
	dontAsk: 'asks nothing before it acts',
};

const todoWords = todos => {
	const done = todos.filter(({ status }) => status === 'completed').length;
	const now = todos.find(({ status }) => status === 'in_progress');

	return `${done} of ${todos.length} done${now ? ` · now ${now.text}` : ''}`;
};

// A session whose terminal can be opened here: running, on this paude
export const live = session => session.status !== 'stopped' && Boolean(session.screen);

export const cargoWords = ({ changed, unpushed }) =>
	[changed && `${plural(changed, 'file')} changed`, unpushed && `${plural(unpushed, 'commit')} to push`]
		.filter(Boolean)
		.join(' · ') || 'all shipped';

// What's not shipped from checkouts, in big numbers: files changed, commits to push
const cargoReadouts = checkouts => {
	const sum = key => checkouts.reduce((total, checkout) => total + (checkout[key] ?? 0), 0);

	return [
		{ key: 'changed', value: sum('changed'), tone: 'busy' },
		{ key: 'to push', value: sum('unpushed'), tone: 'warn' },
	];
};

// The most of a pull request's checks shown a pip each
const MOST_PIPS = 24;

// A pip for each of a pull request's checks: failing first, then running, then passing
export const checkPips = ({ passing, failing, pending }) =>
	[...Array(failing).fill('fail'), ...Array(pending).fill('now'), ...Array(passing).fill('done')].slice(0, MOST_PIPS);

// How a connection's answer time reads as bars of signal, 0 to 4: none for no answer
const SIGNAL_MS = [80, 200, 500];

export const signalOf = ms => (ms === null ? 0 : 4 - SIGNAL_MS.filter(limit => ms >= limit).length);

// A system's uses minute by minute over the last ten, as a sparkline
const useSpark = ({ minutes, uses, failures }) => ({
	key: 'lately',
	spark: minutes,
	tone: failures ? 'warn' : '',
	words: `${plural(uses, 'use')} in the last ten minutes${failures ? `, ${failures} failed` : ''}`,
});

// How a project's machine runs, from how its sessions are doing: at work, asking, waiting, or nobody at it
export const machineLight = sessions =>
	(sessions.some(({ status }) => status === 'working') && 'working') ||
	(sessions.some(({ status }) => status === 'waiting') && 'needs') ||
	(sessions.some(({ status }) => status !== 'stopped') && 'ready') ||
	'idle';

// The most folders named in words under the bar of what a project's made of
const NAMED_FOLDERS = 3;

// What a project's made of: a segment for each of its top-level folders, as wide as its share of the files and in its
// language's color, as the bands across its machine's modules are
export const madeOf = folders => {
	const total = folders.reduce((sum, { files }) => sum + files, 0) || 1;
	const named = folders.filter(({ name }) => name);

	return {
		key: 'made of',
		stack: folders.map(({ name, files, language }) => ({
			label: `${name || 'the rest'}: ${plural(files, 'file')}${language ? `, ${LANGUAGE_NAMES[language] ?? language}` : ''}`,
			share: files / total,
			color: LANGUAGE_COLORS[language] ?? null,
		})),
		// Left to right as the bar has them, each with its share, so each name finds its segment
		words: `${named
			.slice(0, NAMED_FOLDERS)
			.map(({ name, files }) => `${name} ${Math.round((files / total) * 100)}%`)
			.join(' · ')}${named.length > NAMED_FOLDERS ? ` and ${named.length - NAMED_FOLDERS} more` : ''}`,
	};
};

export const commitWords = ({ day = 0, week = 0, last }) =>
	`${day} today, ${week} this week, last ${relativeTime(last)}`;

// What a session's clashes come to: the row's key for where the worst of them stands ("glaring at", "working it out
// with", "stuck with") and who with over which files: "Tidy up, both changing src/a.js; Fix tests, both changing
// src/a.js and 2 more"
const CLASH_TITLES = { glaring: 'Glaring', talking: 'Working it out', stuck: 'Stuck' };
const CLASH_ROWS = { glaring: 'glaring at', talking: 'working it out with', stuck: 'stuck with' };
const CLASH_WORST = ['stuck', 'glaring', 'talking'];

const clashRow = (session, ship) => {
	const theirs = session.clashes.map(clash => ({
		clash,
		them: ship.workers?.get(`${session.engine.key}/${clash.with}`)?.session,
	}));
	const states = theirs.map(({ clash, them }) => clashState(clash, [session, them], Date.now()));
	const worst = CLASH_WORST.find(state => states.includes(state));
	const words = theirs
		.map(({ clash: { files }, them }) => {
			const where = files.length > 1 ? `${files[0]} and ${files.length - 1} more` : files[0];

			return `${them?.title || them?.project || 'another session'}, both changing ${where}`;
		})
		.join('; ');

	return [CLASH_ROWS[worst], words];
};

// The sessions working in a checkout, whose work its pod carries
const sessionsIn = (checkout, ship) =>
	[...(ship.workers?.values() ?? [])]
		.map(({ session }) => session)
		.filter(session => session.checkout && `${session.engine.key}:${session.checkout}` === checkout.key);

// What a card is linked to, each drawn and named, to go to by its key (as the ship brackets it): a project's machine,
// an engine, a pod, a grey
const machineLink = (project, ship) =>
	project && {
		key: `bay:${project}`,
		glyph: 'machine',
		hue: ship.projectHues?.get(project),
		label: project,
		about: `${project}'s machine`,
	};

const engineLink = (key, ship) => {
	const engine = ship.engines?.find(each => each.key === key);
	const name = engine?.name ?? key;

	return key && { key: `engine:${key}`, glyph: 'engine', hue: engine?.hue, label: name, about: `Runs on ${name}` };
};

const podLink = (pod, ship, whose = 'Its pod') => ({
	key: `cargo:${pod.key}`,
	picture: podPicture(pod, ship.projectHues?.get(pod.project), ship),
	label: pod.branch ?? 'its pod',
	about: `${whose}: ${launchOf(pod, sessionsIn(pod, ship)).words}`,
});

const greyLink = (session, how = 'working in it') => ({
	key: `worker:${session.key}`,
	portrait: session,
	light: statusLight(session),
	label: session.title || session.project || 'A new session',
	about: `${session.title || 'A session'}, ${how}`,
});

// Who started a session, as its card says: the session's name, and whether it's still to be found
const startedByRow = (session, parent) =>
	session.startedFrom && [
		'started by',
		[
			parent?.title || session.startedFromTitle || 'a session',
			(session.startedFromGone && 'since deleted') || (!parent && 'not aboard'),
		]
			.filter(Boolean)
			.join(' · '),
	];

// The sessions aboard that started this one and that it started, on the same paude
const kinOf = (session, ship) => {
	const aboard = [...(ship.workers?.values() ?? [])].map(({ session: each }) => each);
	const engine = session.engine?.key;

	return {
		parent: session.startedFrom && aboard.find(each => each.engine?.key === engine && each.id === session.startedFrom),
		children: aboard.filter(each => each.engine?.key === engine && each.startedFrom && each.startedFrom === session.id),
	};
};

// A pod's launch lamps as a session working in it shows them
const podLamps = (pod, ship) => {
	const { steps, words, tone } = launchOf(pod, sessionsIn(pod, ship));

	return { key: 'its pod', steps, words, tone };
};

// What's between a pod and its launch, as lamps in order: its loose files committed, its tests run and passing, its
// commits pushed, and off the trunk its pull request open and its checks passing. Each step 'done', 'todo', 'fail',
// 'now' (under way) or 'wait' (not yet: an earlier step comes first); `words` the next thing to do, `next` its step's
// label (null once it's clear to launch)
export const launchOf = (checkout, sessions) => {
	const { changed = 0, unpushed = 0, trunk, pullRequest } = checkout;
	const verdict = Ship.worstVerdict(sessions);
	const checks = pullRequest?.checks;
	const steps = [
		{ label: 'commit', state: changed ? 'todo' : 'done', next: `commit ${plural(changed, 'file')}` },
		{
			label: 'test',
			state: { current: 'done', failing: 'fail', stale: 'todo', untested: 'todo' }[verdict] ?? 'wait',
			next: verdict === 'failing' ? 'fix the failing tests' : 'run the tests',
		},
		{
			label: 'push',
			state: (changed && 'wait') || (unpushed ? 'todo' : 'done'),
			next: unpushed ? `push ${plural(unpushed, 'commit')}` : 'commit, then push',
		},
		!trunk && {
			label: 'review',
			state:
				// Only once it's pushed can one be opened
				(!pullRequest && 'wait') || (checks?.failing && 'fail') || (checks?.pending && 'now') || 'done',
			next:
				(!pullRequest && 'open a pull request') ||
				(checks?.failing && 'fix its failing checks') ||
				(checks?.pending && 'wait for its checks') ||
				'get it signed off',
		},
	].filter(Boolean);
	const ahead = steps.filter(({ state }) => state !== 'done');
	const next = ahead.find(({ state }) => state !== 'wait') ?? ahead[0];

	return {
		steps: steps.map(({ label, state }) => ({ label, state })),
		words: next ? `${plural(ahead.length, 'step')} to go: ${next.next}` : 'clear to launch',
		next: next?.label ?? null,
		tone: (steps.some(({ state }) => state === 'fail') && 'alarm') || '',
	};
};

// What a pod no session works in can be handed to a new session to do, each with the prompt that starts it: its work
// reviewed and pushed, finished (only with files left loose), or reverted, which lists what it would lose first
export const handoffsOf = ({ branch, changed = 0, unpushed = 0 }) => {
	const waiting = [
		changed && `${plural(changed, 'changed file')} not committed`,
		unpushed && `${plural(unpushed, 'commit')} not pushed`,
	]
		.filter(Boolean)
		.join(' and ');
	const left = `This checkout has ${waiting}${branch ? ` on ${branch}` : ''}, left with no session working on it.`;
	const undone = [changed && 'the uncommitted changes', unpushed && 'the unpushed commits']
		.filter(Boolean)
		.join(' and ');

	return [
		{
			key: 'review',
			label: 'Review and push',
			prompt: `${left} Review it: read the changes, fix what the review turns up, run the tests, commit what's loose and push.`,
		},
		changed > 0 && {
			key: 'finish',
			label: 'Finish it',
			prompt: `${left} Read the changes, work out what they were for, finish that work, run the tests and commit it.`,
		},
		{
			key: 'revert',
			label: 'Revert it',
			danger: true,
			prompt: `${left} Revert it: undo ${undone}, leaving the branch as it was last pushed. First list what that would lose, and wait for my yes.`,
		},
	].filter(Boolean);
};

// The pod itself, as it stands in the hold: its crates and sheets, its dust. `paint` draws it on a card's canvas, in art
// pixels; `key` is what it shows, to paint it again only when that changes
const POD_PICTURE = { width: 32, height: 26, at: { x: 13, y: 25 } };

const podPicture = (checkout, hue, ship) =>
	ship.drawPod && {
		width: POD_PICTURE.width,
		height: POD_PICTURE.height,
		key: [hue, checkout.unpushed, checkout.changed, podAge(checkout.since, Date.now())].join(),
		paint: ctx =>
			ship.drawPod(ctx, POD_PICTURE.at, {
				hue,
				crates: checkout.unpushed ?? 0,
				sheets: checkout.changed ?? 0,
				age: podAge(checkout.since, Date.now()),
			}),
	};

// How heavy a pod is: the lines all it would ship adds and takes away, as a bar of the two
const weightGauge = weight =>
	weight && {
		key: 'weight',
		stack: [
			{ label: `${weight.added} added`, share: weight.added, color: 'var(--added)' },
			{ label: `${weight.removed} removed`, share: weight.removed, color: 'var(--removed)' },
		].filter(({ share }) => share),
		words: `+${weight.added} −${weight.removed} lines`,
	};

// A pod's hold, as a manifest: each commit to push a crate, by its subject; each file changed a sheet, with what was
// done to it and its lines
const FILE_MARKS = { added: 'new', untracked: 'new', deleted: 'gone', renamed: 'moved', conflicted: 'conflict' };

const manifestOf = ({ commits = [], unpushed = 0, files = [], changed = 0 }) => [
	...commits.map(({ short, subject }) => ({ kind: 'crate', text: subject, detail: short })),
	...(unpushed > commits.length ? [{ kind: 'crate', text: `and ${unpushed - commits.length} more`, detail: '' }] : []),
	...files.map(file => ({
		kind: 'sheet',
		text: file.path,
		detail: FILE_MARKS[file.status] ?? (file.added !== undefined ? `+${file.added} −${file.removed}` : ''),
		tone: file.status === 'conflicted' ? 'alarm' : '',
	})),
	...(changed > files.length ? [{ kind: 'sheet', text: `and ${changed - files.length} more`, detail: '' }] : []),
];

// The most lines of a reply its terminal's card shows, its last
const SCREEN_LINES = 5;

// A session's screen as its terminal's card shows it: the latest prompt it was given, along its top; the end of its
// last reply when that answers it, rather than one before it; when that came; and what it's doing now when it's at
// work. null when it has been asked nothing, said nothing and isn't at work
// A prompt with no answer on the glass, by how its session stands
const UNANSWERED = {
	needs: 'waiting for you',
	stopped: 'off',
	limit: 'held by a usage limit',
	ready: 'ready for a prompt',
};

export const screenOf = session => {
	const { reply } = session;
	const asked = session.prompt ?? (reply?.prompt ? { text: reply.prompt, at: reply.at } : null);
	const answered = Boolean(reply?.text) && (!session.prompt || reply.at >= session.prompt.at);
	// At work, what it's doing; asked and not answered, where it stands, so the glass under a prompt is never blank
	const now =
		(session.status === 'working' && doing(session)) ||
		(asked && !answered && UNANSWERED[statusLight(session)]) ||
		null;

	if (!asked && !answered && !now) return null;

	const lines = answered
		? reply.text
				.split('\n')
				.map(line => line.replace(/^#+\s*|\*\*|`/g, '').trimEnd())
				.filter(line => line.trim())
		: [];

	return {
		prompt: asked?.text ?? null,
		lines: lines.slice(-SCREEN_LINES),
		earlier: lines.length > SCREEN_LINES || (answered && Boolean(reply.cut)),
		at: answered ? reply.at : null,
		now,
	};
};

// A session's test verdict as a pip: tested since its changes, tested before them, failing, or not tested at all
const VERDICT_PIPS = { current: 'done', stale: 'stale', failing: 'fail', untested: '' };

const verdictWords = sessions => {
	const count = state => sessions.filter(({ tested }) => tested?.state === state).length;

	return (
		[
			count('failing') && `${count('failing')} failing`,
			count('stale') && `${count('stale')} changed since tested`,
			count('current') && `${count('current')} tested`,
		]
			.filter(Boolean)
			.join(' · ') || 'nothing tested yet'
	);
};

// What `name` said last among `sessions`' recent chat, with the session it was said in
export const latestSaid = (sessions, name) =>
	sessions
		.flatMap(session =>
			(session.talk?.lately ?? [])
				.filter(line => !line.fromClaude && line.author === name)
				.map(line => ({ ...line, session })),
		)
		.sort((a, b) => a.ago - b.ago)[0] ?? null;

// Someone aboard by the name they go by
const personNamed = (ship, name) => [...(ship?.people?.values() ?? [])].find(person => person.name === name);

// A session's project, and its machine when the ship has more than one
const whereSession = (session, ship) =>
	[session.project, (ship.engines?.length ?? 0) > 1 && session.engine?.name].filter(Boolean).join(' on ');

// What pressing a room, a deck or an engine does: its card in the panel, or the ship's again once it's what the panel
// is about. Not said again once a press has shown it
const lookHint = (ship, at) =>
	(!ship.pressTaught && (ship.looking === at ? "Press again for the ship's card" : 'Press for its card')) || undefined;

const ROOM_FLYOUT = (target, ship) => {
	const { about, rows = [], readouts } = ROOMS[target.kind](ship);

	return { title: titled(target.room.name), subtitle: about, readouts, rows, hint: lookHint(ship, target.room.name) };
};

// By the kind of thing under the pointer: { title, rows: [[label, words] or false], hint }; any other kind is a bay's
const FLYOUTS = {
	// A room's own when it has one, below, over the plain room's
	...Object.fromEntries(Object.keys(ROOMS).map(kind => [kind, ROOM_FLYOUT])),
	// Another ship's terminal on this one's bridge
	fleet: ({ ship }) => ({
		title: `${ship.name}'s ship`,
		subtitle: shipWords(ship),
		readouts: [
			{ key: 'working', value: ship.working ?? 0, tone: 'busy' },
			{ key: 'needs you', value: ship.needs ?? 0, tone: 'warn' },
			{ key: 'news', value: ship.news ?? 0, tone: 'busy' },
		],
		hint: 'Press to beam over to it from the transporter',
	}),
	transporter: (target, ship) => ({
		title: 'Transporter',
		subtitle: 'hears from the other ships',
		fleet: ship.fleet.map(other => ({ ...other, about: shipWords(other) })),
		hint: 'Pick a ship, then beam over to it',
	}),

	worker: (target, ship) => {
		const { session } = target.worker;
		const { context } = session;
		const checkout = ship.checkoutOf(session);
		const pod = ship.podOf?.(session);
		const { parent, children } = kinOf(session, ship);
		// Who has its terminal open now, apart from whether it's watched
		const watchers = [...ship.walkers.values()]
			.filter(({ person }) => person.sessions.includes(session.key))
			.map(({ name }) => name);

		return {
			hue: ship.projectHues?.get(session.project),
			titleHue: session.hue,
			title: session.title || session.project || 'A new session',
			subtitle: whereSession(session, ship),
			light: statusLight(session),
			portrait: session,
			links: [
				pod && podLink(pod, ship),
				parent && greyLink(parent, 'which started it'),
				...children.map(child => greyLink(child, 'which it started')),
				machineLink(session.project, ship),
				engineLink(session.engine?.key, ship),
			].filter(Boolean),
			instruments: [
				context && contextGauge(context),
				session.status !== 'stopped' && context && cacheGauge(target.worker, ship),
				session.status !== 'stopped' && warmthGauge(target.worker, ship),
				session.todos?.length && todoPips(session.todos),
				pod && podLamps(pod, ship),
			],
			// What a glance from the pointer shows: what it's doing, what's in its way, and what it's left
			glance: ['doing', 'started by', 'usage limit', 'failed', ...Object.values(CLASH_ROWS), 'changes'],
			rows: [
				['doing', doing(session)],
				startedByRow(session, parent),
				session.limit && ['usage limit', limitWords(session.limit.resetAt)],
				session.agents && ['subagents', `${session.agents} out`],
				session.background?.length && [
					'background',
					session.background.map(({ what }) => what || 'a command').join('; '),
				],
				session.faults && ['failed', `${plural(session.faults, 'tool')} this turn`],
				MODES[session.mode] && ['mode', MODES[session.mode]],
				context?.model && ['model', context.model],
				session.status === 'working' && session.turnAge && ['this turn', lasted(session.turnAge)],
				session.age && ['aboard for', lasted(session.age)],
				checkout && ['branch', whereWorking(checkout)],
				session.clashes?.length && clashRow(session, ship),
				checkout && !pod && ['changes', cargoWords(checkout)],
				session.assets && ['artifacts', `${session.assets} made`],
				watchers.length && ['watched by', watchers.join(', ')],
				session.watching === false && ['watch', 'off: it leaves the ship when it stops'],
				// Kept warm, its gauge says so; ordinary goes without saying
				!session.warmth &&
					session.lifetime !== 'ordinary' &&
					LIFETIMES[session.lifetime] && ['lasts', LIFETIMES[session.lifetime].label.toLowerCase()],
			],
			hint: live(session)
				? 'Press for its card, its screen for its terminal · right-click or hold for orders'
				: 'Press for its card · right-click or hold for orders',
		};
	},
	monitor: (target, ship) => {
		const { session } = target.worker;

		return {
			title: session.title || session.project || 'A new session',
			hue: ship.projectHues?.get(session.project),
			titleHue: session.hue,
			subtitle: whereSession(session, ship),
			light: statusLight(session),
			screen: screenOf(session),
			rows: [startedByRow(session, kinOf(session, ship).parent), !live(session) && ['screen', 'not running here']],
			hint: live(session) ? 'Press to open its terminal here' : 'Press to read its last reply',
		};
	},
	use: ({ use, room }) => {
		return {
			title: use.detail ?? use.tool,
			rows: [
				['by', use.session ? use.session.title || use.session.project : 'a session no longer aboard'],
				['tool', `${use.tool}${use.failed ? ', which failed' : ''}`],
				['when', relativeTime(Date.now() - use.ago)],
			],
			hint: use.session ? `Press to read its session · from ${room.name}` : `From ${room.name}`,
		};
	},
	log: ({ system, room }) => ({
		title: `${titled(room.name)} log`,
		instruments: [system.minutes && useSpark(system)],
		rows: [
			!system.minutes && ['lately', plural(system.uses ?? 0, 'use')],
			!system.minutes && system.failures && ['failed', `${system.failures} of them`],
		],
		hint: 'Press to see what it was used on',
	}),
	link: ({ engine }) => ({
		title: `Connection to ${engine.name}`,
		instruments: [
			{
				key: 'signal',
				signal: signalOf(engine.link),
				words: engine.link === null ? 'no answer' : `answers in ${engine.link} ms`,
			},
		],
	}),
	// A project's rack: what each of its sessions there runs beside Claude, each under its name when there are several
	processes: target => {
		const workers = target.workers ?? [target.worker];
		const { project } = workers[0].session;
		const megabytes = bytes => `${Math.round((bytes ?? 0) / 1e6)} MB`;
		const several = workers.length > 1;
		const named = ({ title }) => title || project;

		return {
			title: `${several ? project : named(workers[0].session)}: processes`,
			rows: workers.flatMap(({ session }) => [
				several && ['session', named(session)],
				...(session.processes ?? []).map(({ command, cpuSeconds, memoryBytes }) => [
					command,
					`${Math.round(cpuSeconds ?? 0)}s of CPU, ${megabytes(memoryBytes)}`,
				]),
				...(session.services ?? []).map(({ name, port }) => ['shared', `port ${port} as ${name}`]),
			]),
			hint: several ? "Press to pick a session's ports and processes" : 'Press for its ports and processes',
		};
	},
	delivery: (target, ship) => {
		const { pullRequest, branch } = target.checkout;
		const { passing, failing, pending } = pullRequest.checks;

		return {
			title: `#${pullRequest.number} ${pullRequest.title}`,
			hue: ship.projectHues?.get(target.checkout.project),
			subtitle: whereCheckout(target.checkout, ship),
			instruments: [
				{
					key: 'checks',
					pips: checkPips(pullRequest.checks),
					words: `${passing} passing, ${failing} failing, ${pending} running`,
				},
			],
			rows: [
				['branch', branch],
				['state', pullRequest.draft ? 'a draft' : 'waiting for sign-off'],
			],
			hint: 'Press to review it',
		};
	},
	crew: target => {
		const { busy, lately } = target.crew;
		const done = Object.entries(lately);

		return {
			title: "paude's own jobs",
			light: busy.length ? 'working' : 'idle',
			readouts: [
				{ key: 'at work', value: busy.length, tone: 'busy' },
				{ key: 'last hour', value: done.reduce((sum, [, count]) => sum + count, 0) },
			],
			rows: [
				busy.length && ['now', busy.join(', ')],
				done.length && ['by job', done.map(([job, count]) => `${job} ${count}`).join(', ')],
			],
			hint: "paude's own helpers, on your Claude login: they draw on the same fuel",
		};
	},
	talk: ({ session }, ship) => ({
		title: `Said in ${session.title || session.project}`,
		subtitle: session.talk?.open ? plural(session.talk.open, 'open comment') : undefined,
		chat: (session.talk?.lately ?? []).map(({ author, text, fromClaude, toClaude }) => ({
			who: fromClaude ? 'Claude' : author,
			text,
			fromClaude: Boolean(fromClaude),
			toClaude: Boolean(toClaude),
			hue: fromClaude ? null : (personNamed(ship, author)?.hue ?? null),
		})),
		hint: 'Press for the chat',
	}),

	inspection: ({ bay, sessions }) => ({
		title: `${bay.name}: tested?`,
		instruments: [
			sessions.length && {
				key: 'verdicts',
				pips: sessions.map(({ tested }) => VERDICT_PIPS[tested?.state] ?? ''),
				words: verdictWords(sessions),
			},
		],
		rows: sessions.length
			? sessions.map(session => [
					session.title || session.project,
					session.tested?.said ?? 'nothing changed or tested yet',
				])
			: [['now', 'nobody at work here']],
		hint: "From each session's test runs, against when each file it changed last changed",
	}),
	fuel: ({ tank }) => ({
		title: tank.plan ? `Fuel: ${tank.plan}` : (tank.unknown && 'Fuel: not known') || 'Fuel',
		subtitle: `feeds ${tank.engines.map(({ name }) => name).join(', ')}`,
		instruments: tankGauges(tank),
		rows: [
			tank.unknown && ['account', 'not said: older paudes; update them there to see which account each runs on'],
			tank.usage && tank.empty && ['now', 'a usage limit is in force'],
			// A tank of no known size says its burn on its gauge
			!tank.unknown &&
				!tank.usage &&
				tank.level !== null && ['burned', `${tokenCount(tank.burned)} in the last five hours`],
			!tank.unknown && (tank.usage || tank.level !== null) && ['burning', `${tokenCount(tank.rate)} a minute`],
		],
		hint:
			(tank.unknown && "One tank for every machine that doesn't say which account it runs on") ||
			(tank.usage && `The account's limits, as /usage shows them, ${lasted(tank.usage.ago)} ago`) ||
			'Tokens as input-token equivalents; the level is an estimate',
	}),
	watcher: ({ session }) => ({
		title: 'Fable monitor',
		subtitle: `follows ${session.title || session.project}`,
		sprite: { name: 'watcher', colors: watcherColors(session) },
		light: statusLight(session),
		rows: [
			['after each turn', 'reads the run and the repository, and says what Claude should do next'],
			...(session.status === 'waiting' ? [['now', 'the session stopped to ask you something']] : []),
		],
		hint: 'Press for its session',
	}),
	background: ({ session, job }) => ({
		title: job?.what || (job?.kind === 'agent' ? 'An agent in the background' : 'A command in the background'),
		subtitle: `run by ${session.title || session.project}`,
		light: 'working',
		rows: [['then', 'Claude is woken when it finishes']],
		hint: 'Press for its session',
	}),
	subagent: ({ session, task }) => ({
		title: task || 'A subagent',
		subtitle: `sent by ${session.title || session.project}`,
		sprite: { name: 'smallGreyWork', colors: smallGreyColors(session) },
		light: 'working',
		hint: 'Press for its tasks',
	}),
	cargo: ({ checkout }, ship) => {
		const crew = sessionsIn(checkout, ship);
		const launch = launchOf(checkout, crew);
		const hue = ship.projectHues?.get(checkout.project);

		return {
			picture: podPicture(checkout, hue, ship),
			title: checkout.project,
			subtitle: [checkout.branch, checkout.since && `waiting ${lasted(Date.now() - checkout.since)}`]
				.filter(Boolean)
				.join(' · '),
			hue: ship.projectHues?.get(checkout.project),
			links: [...crew.map(greyLink), machineLink(checkout.project, ship), engineLink(checkout.engine, ship)].filter(
				Boolean,
			),
			instruments: [
				{ key: 'launch', steps: launch.steps, words: launch.words, tone: launch.tone },
				weightGauge(checkout.weight),
			],
			manifest: manifestOf(checkout),
			rows: [checkout.worktree && ['worktree', checkout.root], ship.engines?.length > 1 && ['on', checkout.engineName]],
			hint: crew.length
				? 'Press for its launch control'
				: 'No session works here: press to launch it, or hand it to a new one',
		};
	},
	// The arc between two greys changing the same files: whose work would collide, where, and how it stands
	clash: ({ one, other, files, state }) => {
		const names = `${one.session.title || one.session.project} and ${other.session.title || other.session.project}`;
		const asking = [one, other].find(({ session }) => session.status === 'waiting')?.session;

		return {
			title: `${CLASH_TITLES[state]} over ${files.length === 1 ? files[0] : plural(files.length, 'file')}`,
			subtitle: `${names} are both changing ${files.length === 1 ? 'it' : 'them'}`,
			light: { glaring: 'needs', talking: 'working', stuck: 'alarm' }[state],
			crew: [one, other].map(({ session }) => ({ session, light: statusLight(session) })),
			rows: [files.length > 1 && ['files', files.join(', ')]],
			hint: {
				glaring:
					'Just collided: paude tells each of the other, and it ends when one commits it or puts it back · press to pick both',
				talking: 'Each has been told of the other, and works around it · press to pick both',
				stuck: `${asking ? `${asking.title || asking.project} is asking for you: ` : 'Still on it long after being told: '}yours to settle · press to pick both`,
			}[state],
		};
	},
	person: (target, ship) => {
		const { name, role, sessions: keys, hue } = target.person;
		const sessions = keys.map(key => ship?.workers?.get(key)?.session).filter(Boolean);
		const said = latestSaid(sessions, name);

		return {
			title: name,
			subtitle: role,
			...(isHue(hue) && { sprite: { name: 'suit', colors: suitColors(hue) } }),
			readouts: [{ key: keys.length === 1 ? 'terminal open' : 'terminals open', value: keys.length, tone: 'busy' }],
			crew: sessions.map(session => ({
				session,
				light: statusLight(session),
				hue: ship.projectHues?.get(session.project) ?? null,
			})),
			...(said && { chat: [{ who: name, text: said.text, hue, toClaude: Boolean(said.toClaude), fromClaude: false }] }),
			hint: sessions.length ? `Press for the chat ${said ? 'they spoke in last' : "they're in"}` : undefined,
		};
	},
	airlock: (target, ship) => {
		const guests = [...ship.people.values()].filter(({ role }) => role !== 'owner').map(({ name }) => name);

		return {
			title: 'Airlock',
			subtitle: 'invites into one session each',
			readouts: [{ key: guests.length === 1 ? 'guest' : 'guests', value: guests.length, tone: 'busy' }],
			rows: [guests.length && ['who', guests.join(', ')]],
			hint: 'Press to make or revoke invites',
		};
	},
	cloner: (target, ship) => ({
		title: 'New sessions',
		subtitle: 'where new sessions start',
		light: ship.charged ? 'working' : 'ready',
		rows: [['now', ship.charged ? 'waiting for the new session' : 'ready for a prompt']],
		hint: 'Press to write one',
	}),
	bridge: (target, ship) => {
		const people = [...ship.walkers.values()].map(({ name }) => name);

		return {
			title: ship.own?.name ? `Bridge of ${ship.own.name}` : 'Bridge',
			hue: ship.own?.hue,
			readouts: shipReadouts(ship),
			instruments: fuelGauges(ship.tanks ?? []),
			rows: [
				['aboard', people.join(', ') || 'nobody'],
				ship.screens.length && ['open here', plural(ship.screens.length, 'terminal')],
			],
			hint: lookHint(ship, BRIDGE),
		};
	},
	cabinet: ({ cabinet }) => ({
		title: cabinet.title,
		hue: cabinet.hue ?? undefined,
		projectIcon: cabinet.icon ?? undefined,
		subtitle: 'a game on the mother hub',
		light: (!cabinet.running && 'idle') || (cabinet.players && 'working') || 'ready',
		readouts: cabinet.running ? [{ key: 'playing', value: cabinet.players ?? 0, tone: 'busy' }] : [],
		rows: [!cabinet.running && ['now', 'off']],
		hint: cabinetHint(cabinet),
	}),
	lounge: (target, ship) => {
		const sessions = target.room.sessions.map(key => ship.workers?.get(key)?.session).filter(Boolean);

		return {
			title: 'Resting',
			readouts: target.room.sessions.length ? [{ key: 'resting', value: target.room.sessions.length }] : [],
			// From every deck, so each wears its project's color
			crew: sessions.map(session => ({
				session,
				light: statusLight(session),
				hue: ship.projectHues?.get(session.project) ?? null,
			})),
			rows: [!target.room.sessions.length && ['now', 'nobody resting']],
			hint: lookHint(ship, LOUNGE),
		};
	},
	system: ({ system, room }, ship) => {
		const hint = room && lookHint(ship, room.name);

		if (!system) return { title: titled(room.name), rows: [['now', 'not used on any machine yet']], hint };

		const title = system.key.startsWith('mcp:') ? `${system.word} (MCP)` : titled(room?.name ?? system.label);

		// Quiet: said once, rather than as a count of nothing each way
		if (!system.active && !system.uses)
			return { title, subtitle: system.about, rows: [['now', 'not used in the last ten minutes']], hint };

		return {
			title,
			subtitle: system.about,
			instruments: [system.minutes && useSpark(system)],
			rows: [
				[
					'now',
					system.active ? system.users.map(({ title: named, project }) => named || project).join(', ') : 'not in use',
				],
				!system.minutes && ['lately', `${plural(system.uses, 'use')} in the last ten minutes`],
				system.engines.length > 1 && [
					'by machine',
					system.engines.map(({ name, uses }) => `${name} ${uses}`).join(', '),
				],
				!system.minutes && system.failures && ['failed', `${system.failures} of them`],
			],
			hint,
		};
	},
	engine: ({ engine }, ship) => {
		const sessions = (ship.sessions ?? []).filter(({ key }) => key?.startsWith(`${engine.key}/`));

		return {
			title: engine.name,
			// Its running count is its readout; the words only when it can't be counted
			subtitle: (engine.quiet && engine.detail) || (engine.older && 'on an older paude') || undefined,
			light: (engine.limit && 'limit') || (sessions.some(({ status }) => status === 'working') && 'working') || 'ready',
			readouts: [
				{ key: 'running', value: sessions.filter(({ status }) => status !== 'stopped').length },
				{ key: 'working', value: sessions.filter(({ status }) => status === 'working').length, tone: 'busy' },
			],
			links: (ship.bays ?? [])
				.filter(bay => bay.sessions.some(key => key.startsWith(`${engine.key}/`)))
				.map(({ name }) => machineLink(name, ship)),
			rows: [
				engine.limit && [
					'usage limit',
					`${plural(engine.limit.sessions, 'session')} waiting, ${limitWords(engine.limit.resetAt)}`,
				],
			],
			hint: lookHint(ship, engine.key),
		};
	},
	bay: ({ bay }, ship) => {
		const sessions = bay.sessions.map(key => ship.workers?.get(key)?.session).filter(Boolean);
		const { language, files, since, commits } = bay.character ?? {};

		return {
			title: bay.name,
			hue: bay.hue,
			subtitle: [
				language && `written in ${LANGUAGE_NAMES[language] ?? language}`,
				files && plural(files, 'file'),
				since && `${plural(commits, 'commit')} in ${lasted(Date.now() - since)}`,
			]
				.filter(Boolean)
				.join(' · '),
			light: machineLight(sessions),
			readouts: [
				{ key: 'sessions', value: bay.sessions.length, tone: 'busy' },
				...cargoReadouts((ship.cargo ?? []).filter(({ project }) => project === bay.name)),
			],
			links: [
				...sessions.map(greyLink),
				...(ship.cargo ?? [])
					.filter(({ project }) => project === bay.name)
					.map(pod => podLink(pod, ship, pod.branch ? `The ${pod.branch} pod` : 'A pod')),
				...((ship.engines?.length ?? 0) > 1 ? bay.engines.map(({ key }) => engineLink(key, ship)) : []),
			],
			instruments: [bay.character?.folders?.length && madeOf(bay.character.folders)],
			rows: [
				bay.own && ['core', 'the ship runs on this project: the paude showing it runs from here'],
				bay.character?.last && ['lately', commitWords(bay.character)],
				bay.engines.length > 1 && [
					'on',
					bay.engines
						.map(({ key, name }) => `${name} (${bay.sessions.filter(session => session.startsWith(`${key}/`)).length})`)
						.join(', '),
				],
			],
			hint: lookHint(ship, bay.name)
				? `${lookHint(ship, bay.name)} · right-click or hold for orders`
				: 'Right-click or hold for orders',
		};
	},
};

// The project a thing aboard belongs to, by what it's about: a session, a checkout, a deck, a cabinet
export const projectOf = target =>
	target.session?.project ??
	target.worker?.session.project ??
	target.workers?.[0]?.session.project ??
	target.checkout?.project ??
	target.use?.session?.project ??
	target.cabinet?.project ??
	target.bay?.name ??
	null;

// A card in its project's color, with its project's icon, when it's about one, unless it has colors of its own
export const flyoutOf = (target, ship) => {
	const card = (FLYOUTS[target.kind] ?? FLYOUTS.bay)(target, ship);
	const project = projectOf(target);

	if (!project) return card;

	return {
		...card,
		project,
		hue: card.hue === undefined ? (ship?.projectHues?.get(project) ?? undefined) : card.hue,
		projectIcon: card.projectIcon ?? ship?.bays?.find(({ name }) => name === project)?.icon ?? null,
	};
};
