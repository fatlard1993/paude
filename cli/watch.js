import { ensureLocalServer } from './servers';

// `paude watch`: the owner's pull request watch on this machine's paude, and the watches defined beside it, as text or, with --json, as each stands for a
// script or a Claude to read

const ago = at => (at ? `${Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000))}m ago` : 'never');

export const formatWatch = state =>
	[
		state.on
			? `Watching ${state.mine} of your pull requests and ${state.asked} waiting on your review, in session ${state.session}; last read ${ago(state.readAt)}.`
			: `Not watching.${state.session ? ` Its session was ${state.session}.` : ''} \`paude watch on\` starts it.`,
		state.replaced
			? `Its earlier session, ${state.replaced.session}, wouldn't start again (${state.replaced.why}), so this is a new one.`
			: null,
		state.sessionGone ? `Its session, ${state.session}, was deleted: \`paude watch on\` starts a new one.` : null,
		state.waiting ? `${state.waiting} changes wait for the session to be idle to look into them.` : null,
		state.error ? `Trouble: ${state.error}` : null,
		state.ignore.length ? `Not counted as feedback: ${state.ignore.join(', ')}.` : null,
	]
		.filter(Boolean)
		.join('\n');

const PR_VERBS = new Set(['on', 'off', 'ignore']);

const ran = run =>
	run
		? `${run.error ? `failed ${ago(run.at)}: ${run.error}` : `ran ${ago(run.at)}, ${run.found} open`}`
		: 'not run yet';

const standing = state =>
	state.on
		? `The ${state.title} watch is on, in session ${state.session}.`
		: `The ${state.title} watch is off.${state.session ? ` Its session was ${state.session}.` : ''} \`paude watch ${state.name} on\` starts it.`;

export const formatDefined = state =>
	[
		state.error ?? standing(state),
		state.replaced
			? `Its earlier session, ${state.replaced.session}, wouldn't start again (${state.replaced.why}), so this is a new one.`
			: null,
		state.sessionGone
			? `Its session, ${state.session}, was deleted: \`paude watch ${state.name} on\` starts a new one.`
			: null,
		state.missing?.length
			? `Values not set yet: ${state.missing.join(', ')} (\`paude watch ${state.name} set <NAME> <value>\`); a check that needs one fails until then.`
			: null,
		...Object.entries(state.checks ?? {}).map(([check, { cron, run, open }]) =>
			[`  ${check} (${cron}): ${ran(run)}`, ...open.map(item => `    ${item.key}: ${item.line}`)].join('\n'),
		),
		state.waiting ? `${state.waiting} changes wait for the session to be idle.` : null,
	]
		.filter(Boolean)
		.join('\n');

const call = async (server, path, body) => {
	const response = await fetch(`${server.url}${path}`, {
		method: body ? 'POST' : 'GET',
		headers: { authorization: `Bearer ${server.token}`, 'content-type': 'application/json' },
		...(body && { body: JSON.stringify(body) }),
	});

	if (!response.ok) throw new Error(`This machine's paude could not: ${(await response.text()) || response.status}`);

	return response.json();
};

// `paude watch set NAME value` from inside a watch's session: its own watch's value, through $PAUDE_START, so the
// session holds no login
const setFromSession = async (key, value) => {
	if (!process.env.PAUDE_START)
		throw new Error(
			"paude watch set works from inside a watch's session; elsewhere, paude watch <name> set <NAME> <value>.",
		);

	const response = await fetch(`${process.env.PAUDE_START}/watch-values`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ key, value }),
	});

	if (!response.ok) throw new Error((await response.text()) || `paude answered ${response.status}`);

	return response.json();
};

export const parseDefined = ([name, verb, ...rest]) => {
	if (verb === undefined) return { name };
	if (verb === 'on' || verb === 'off') return { name, body: { on: verb === 'on' } };
	if (verb === 'set' && rest.length >= 2)
		return { name, body: { set: { key: rest[0], value: rest.slice(1).join(' ') } } };
	if (verb === 'run' && rest.length === 1) return { name, body: { run: rest[0] } };

	return {
		error: `paude watch ${name} [on|off|set <NAME> <value>|run <check>] [--json]: "${[verb, ...rest].join(' ')}" isn't one of those.`,
	};
};

const showDefined = async args => {
	const json = args.includes('--json');
	const words = args.filter(arg => arg !== '--json');

	if (words[0] === 'set') {
		const state = await setFromSession(words[1], words.slice(2).join(' '));

		return console.log(json ? JSON.stringify(state, null, 2) : `Set ${words[1]} on the ${state.name} watch.`);
	}

	const server = await ensureLocalServer();

	if (words[0] === 'list') {
		const states = await call(server, '/api/watches');

		if (json) return console.log(JSON.stringify(states, null, 2));

		return console.log(
			states.length ? states.map(formatDefined).join('\n\n') : 'No watches are defined in ~/.config/paude/watches.',
		);
	}

	const parsed = parseDefined(words);

	if (parsed.error) throw new Error(parsed.error);
	if (parsed.body?.run)
		console.error(`Running ${parsed.body.run} now: a Claude of its own looks, which takes a minute or more.`);

	const state = parsed.body
		? await call(server, `/api/watches/${parsed.name}`, parsed.body)
		: (await call(server, '/api/watches')).find(({ name }) => name === parsed.name);

	if (!state) throw new Error(`No watch called ${parsed.name} is defined in ~/.config/paude/watches.`);
	console.log(json ? JSON.stringify(state, null, 2) : formatDefined(state));
	if (state.checks?.[parsed.body?.run]?.run?.error) process.exitCode = 1;
};

export const showWatch = async args => {
	const [first] = args.filter(arg => arg !== '--json');

	if (first !== undefined && !PR_VERBS.has(first)) return showDefined(args);

	const [verb, ...rest] = args.filter(arg => arg !== '--json');
	const body = { on: { on: true }, off: { on: false }, ignore: { ignore: rest } }[verb];

	const server = await ensureLocalServer();

	if (verb === 'on') console.error('Reading your pull requests from GitHub before the watch starts: several seconds.');

	const response = await fetch(`${server.url}/api/watch`, {
		method: body ? 'POST' : 'GET',
		headers: { authorization: `Bearer ${server.token}`, 'content-type': 'application/json' },
		...(body && { body: JSON.stringify(body) }),
	});

	if (!response.ok) throw new Error(`This machine's paude could not: ${(await response.text()) || response.status}`);

	const state = await response.json();

	console.log(args.includes('--json') ? JSON.stringify(state, null, 2) : formatWatch(state));
};
