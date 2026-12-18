import { ensureLocalServer } from './servers';

// `paude watch`: the owner's pull request watch on this machine's paude, as text or, with --json, as it stands for a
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
		state.waiting ? `${state.waiting} changes wait for the session to be idle to look into them.` : null,
		state.error ? `Trouble: ${state.error}` : null,
		state.ignore.length ? `Not counted as feedback: ${state.ignore.join(', ')}.` : null,
	]
		.filter(Boolean)
		.join('\n');

export const showWatch = async args => {
	const [verb, ...rest] = args.filter(arg => arg !== '--json');
	const body = { on: { on: true }, off: { on: false }, ignore: { ignore: rest } }[verb];

	if (verb && !body) throw new Error(`paude watch [on|off|ignore <login...>] [--json]: "${verb}" isn't one of those.`);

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
