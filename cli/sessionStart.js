import { readAnswers } from '../shared/answerLines';

// A session starting another, from inside it: `paude start` asks paude at the address the session was given
// ($PAUDE_START), which asks the people in the session first; `paude lineage` finds the sessions it came from and
// started. Neither takes a login: the address names the session and carries its own token.

export const START_USAGE = `paude start [--project [<paude>:]<name>] [--worktree <name> [--from <pull request or branch>]] [--model <model>] [--] <prompt...>
  From inside a paude session: start a new session with that prompt, in this session's project or the one named,
  once someone in this session says yes on paude's page. <paude>:<name> is a project on another paude this machine is
  logged into (by its login's name, the name it gives itself, or its address): this paude starts it there, on its own
  login, as that paude's owner's. Waits for the answer (up to as long as it takes; give the command a long timeout).
  --from puts the new worktree on a pull request (#12, 12 or its link) or someone's branch rather than a branch of its
  own. With no prompt words, the prompt is read from stdin.
  Says "Started" once the new session is on its prompt. Held up first (Claude Code asking whether to trust a folder it
  hasn't run in), it says by what and exits 2: only a person can answer, on its page, and the session keeps the prompt,
  so it isn't to be started again.
paude ask [<paude>:]<session-id> [--] <prompt...>
  From inside a paude session: send that prompt to another session paude has (opened if it's stopped, typed in when its
  turn ends if it's working). It is told which session sent it. To the session this one was started from, or one it
  started, it goes at once; to any other, once someone in this session says yes on paude's page.
  A session on another paude is named <paude>:<id>, or by its id alone when this session started it or was started
  from it. Waits for the answer, as paude start does. With no prompt words, the prompt is read from stdin.
  Says "Sent" once the prompt is in. Held up (Claude Code asking how to resume an old session, a question only the
  person can answer, someone's own words in the prompt box), it says by what and exits 2: paude keeps the prompt and
  types it in after, so it isn't to be sent again.
paude answer [<paude>:]<session-id> [<number>]
  From inside a paude session: what Claude Code asks as that session resumes an old conversation (from its summary or in
  full, which costs more of the usage limits), and with a number, that option chosen. Asked first as paude ask is: at
  once for the session this one was started from or one it started, else on a yes. Only that question, and not its
  "Don't ask again": anything else a session asks is the person's.
paude lineage
  From inside a paude session: the session it was started from and the sessions it started, on this paude or another,
  with each one's status, transcript and page.
paude to-go
  From inside a paude session: keep it warm for the next 3 hours (counted from the last real prompt), the paper cup
  on its console, so a long task outlasting the cache's hour comes back to it whole. Asks no one. A session kept warm
  already is left as it is.`;

// The exit status for a prompt paude has but the session hasn't taken yet
const HELD = 2;

const OPTIONS = { '--project': 'project', '--worktree': 'worktree', '--from': 'worktreeFrom', '--model': 'model' };

// { prompt, project, worktree, worktreeFrom, model }, or { error }; prompt is null when it's to be read from stdin
export const parseStart = args => {
	const parsed = {};
	const words = [];

	for (let at = 0; at < args.length; at++) {
		const arg = args[at];

		if (arg === '--') {
			words.push(...args.slice(at + 1));
			break;
		}
		if (OPTIONS[arg]) {
			if (args[at + 1] === undefined) return { error: `${arg} needs a value` };
			parsed[OPTIONS[arg]] = args[++at];
		} else if (arg.startsWith('--')) return { error: `Not understood: ${arg}` };
		else words.push(arg);
	}

	return { ...parsed, prompt: words.length ? words.join(' ') : null };
};

const outside = () =>
	new Error(
		'paude start, paude ask, paude answer, paude lineage, paude screen and paude to-go work from inside a paude session ($PAUDE_START is where it asks). From a terminal, start a session from the picker or the page.',
	);

export const address = () => {
	if (!process.env.PAUDE_START) throw outside();

	return process.env.PAUDE_START;
};

export const failed = async response => new Error((await response.text()) || `paude answered ${response.status}`);

// A session on another paude goes by <paude>:<id>, as paude ask takes it
const idOf = session => (session.server ? `${session.server}:${session.id}` : session.id);

export const shown = session => {
	if (session.gone) return `${idOf(session)}, deleted since`;

	const where = session.server ? ` on ${session.server}` : '';
	const head = `${session.title || 'New session'} (${idOf(session)}) in ${session.project || 'no project'}${where}`;

	if (session.unreachable)
		return [
			`${head}, not known now: ${session.unreachable}`,
			...(session.page ? [`  page:       ${session.page}`] : []),
		].join('\n');

	return [
		`${head}, ${session.status}`,
		`  page:       ${session.page}`,
		`  transcript: ${session.transcript ? `${session.transcript}${where}` : 'none yet'}`,
		...(session.asking
			? [
					`  asks:       how to resume. ${session.asking.details[0]} \`paude answer ${idOf(session)}\` shows the choices.`,
				]
			: []),
		...(session.starting
			? [
					`  asks:       ${session.starting.question} Only a person can answer, on its page.`,
					...session.starting.details.map(detail => `              ${detail}`),
				]
			: []),
	].join('\n');
};

// What came of a start, and what is left to do
export const startOutcome = ({ started, held, by }) => {
	if (!held) return `Started, on ${by}'s yes:\n${shown(started)}\n\`paude lineage\` finds it again.`;

	return [
		`Started, on ${by}'s yes, but it hasn't taken its prompt yet:\n${shown(started)}\n`,
		held.why === 'starting'
			? "Claude Code asks that before it starts. Tell the person, with the page: it is theirs to answer, not a session's."
			: 'Claude Code has shown no prompt box yet: `paude screen` shows what it does show.',
		"It keeps its prompt and starts on it once it's through: don't start it again.",
	].join('\n');
};

// What paude streams back, line by line: { asked }, { waiting }, { output }, { opening }, then { started, held, by }, { declined, by } or
// { error }
export { readAnswers };

export const startFromSession = async args => {
	const parsed = parseStart(args);

	if (parsed.error) throw new Error(`${parsed.error}\n\n${START_USAGE}`);

	const at = address();
	const prompt = parsed.prompt ?? (process.stdin.isTTY ? '' : (await Bun.stdin.text()).trim());

	if (!prompt) throw new Error(`Say what the new session should do.\n\n${START_USAGE}`);

	const response = await fetch(at, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ ...parsed, prompt }),
	});

	if (!response.ok) throw await failed(response);

	for await (const answer of readAnswers(response.body)) {
		if (answer.asked)
			console.error("Asked in this session: waiting for someone here to say yes or no on paude's page.");
		else if (answer.output) console.error(answer.output);
		else if (answer.opening)
			console.error('Starting it, and waiting to see it take its prompt, which can take a minute.');
		else if (answer.error) throw new Error(answer.error);
		else if (answer.declined) {
			console.log(`${answer.by} said no: no session was started.`);
			process.exitCode = 1;

			return;
		} else if (answer.started) {
			console.log(startOutcome(answer));
			if (answer.held) process.exitCode = HELD;

			return;
		}
	}

	throw new Error('paude stopped answering before saying yes or no.');
};

export const lineage = async () => {
	const response = await fetch(address());

	if (!response.ok) throw await failed(response);

	const { from, started } = await response.json();

	console.log(
		from
			? `Started from, on ${from.by}'s yes:\n${shown(from)}`
			: 'Started from: no other session (it was started by hand).',
	);
	console.log(
		started.length ? `\nStarted from here:\n${started.map(shown).join('\n')}` : '\nStarted from here: none yet.',
	);
	if (from || started.length) console.log('\n`paude screen <id>` shows what a running one has on its screen now.');
};

const clock = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const toGo = async () => {
	const response = await fetch(`${address()}/to-go`, { method: 'POST' });

	if (!response.ok) throw await failed(response);

	const { warmUntil, kept, already } = await response.json();

	console.log(
		already
			? `${{ 'to-go': 'Warm to go', warm: 'Kept warm', going: 'Keeps going', fabled: 'Fabled' }[kept] ?? 'Kept'} already, until ${clock(warmUntil)}: left as it is.`
			: `🥤 to go: warm until ${clock(warmUntil)}.`,
	);
};

const question = ({ details, question: asked, options }) =>
	[
		...details,
		asked,
		...options.map(({ key, label, yours }) => `  ${key}. ${label}${yours ? '' : " (the person's to choose)"}`),
	].join('\n');

const KEPT = "paude has kept your prompt and types it in once that's settled: don't send it again.";

const HELD_BY = {
	question: 'It is waiting on something only the person can answer, on its page.',
	draft: "Someone's own words are in its prompt box.",
	opening: 'It is still opening, and has shown no prompt box yet.',
};

// What came of a prompt sent, or a choice made, and what is left to do
export const outcome = ({ session, sent, held, chose, by }) => {
	const on = by ? `, on ${by}'s yes` : '';
	const choice = chose ? `Chose "${chose}"${on}.\n` : '';

	if (sent) return `${choice}Sent${chose ? '' : on}:\n${shown(sent)}`;
	if (!held) return `${choice}${shown(session)}`;

	// The question's own words follow, so the line pointing at them is left out
	const head = `${choice}Not delivered yet${chose ? '' : on}:\n${shown({ ...session, asking: undefined })}`;

	if (held.why === 'unentered')
		return `${head}\n\nThe prompt was typed in, but something is still in the prompt box: look at its page before sending it again.`;
	if (held.why !== 'resume') return `${head}\n\n${HELD_BY[held.why]}\n${KEPT}`;

	const yours = held.asking.options
		.filter(option => option.yours)
		.map(({ key }) => `\`paude answer ${idOf(session)} ${key}\``);

	return [
		head,
		`\nClaude Code asks how to resume it:\n\n${question(held.asking)}\n`,
		KEPT,
		yours.length
			? `Choose with ${yours.join(' or ')}, or leave it to the person on its page.`
			: "The choice is the person's, on its page.",
	].join('\n');
};

// Follows a send or a choice to its end, printing what came of it
const follow = async (response, declined) => {
	if (!response.ok) throw await failed(response);

	for await (const answer of readAnswers(response.body)) {
		if (answer.asked)
			console.error("Asked in this session: waiting for someone here to say yes or no on paude's page.");
		else if (answer.opening) console.error('It was stopped: opening it, which can take a minute.');
		else if (answer.error) throw new Error(answer.error);
		else if (answer.declined) {
			console.log(`${answer.by} said no: ${declined}.`);
			process.exitCode = 1;

			return;
		} else if (answer.sent || answer.session) {
			console.log(outcome(answer));
			if (answer.held) process.exitCode = HELD;

			return;
		}
	}

	throw new Error('paude stopped answering before saying what came of it.');
};

const post = body =>
	fetch(address(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const answerFromSession = async args => {
	const [to, key, ...rest] = args;

	if (!to || to.startsWith('--') || rest.length || (key !== undefined && !/^\d+$/.test(key)))
		throw new Error(`Say which session, and the number to choose.\n\n${START_USAGE}`);
	if (key !== undefined) {
		console.error('Choosing, then waiting for it to take what paude has kept for it.');

		return follow(await post({ answer: to, key }), 'nothing was chosen');
	}

	const response = await post({ answer: to });

	if (!response.ok) throw await failed(response);
	console.log(question((await response.json()).asking));
};

// { to, prompt } (prompt null when it's to be read from stdin), or { error }
export const parseAsk = args => {
	const [to, ...rest] = args;

	if (!to || to.startsWith('--')) return { error: 'Say which session to send it to' };

	const words = rest[0] === '--' ? rest.slice(1) : rest;

	return { to, prompt: words.length ? words.join(' ') : null };
};

export const askFromSession = async args => {
	const parsed = parseAsk(args);

	if (parsed.error) throw new Error(`${parsed.error}\n\n${START_USAGE}`);

	address();

	const prompt = parsed.prompt ?? (process.stdin.isTTY ? '' : (await Bun.stdin.text()).trim());

	if (!prompt) throw new Error(`Say what to send the session.\n\n${START_USAGE}`);

	await follow(await post({ ask: parsed.to, prompt }), 'nothing was sent');
};
