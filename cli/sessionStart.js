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
paude ask [<paude>:]<session-id> [--] <prompt...>
  From inside a paude session: send that prompt to another session paude has (opened if it's stopped, typed in when its
  turn ends if it's working). It is told which session sent it. To the session this one was started from, or one it
  started, it goes at once; to any other, once someone in this session says yes on paude's page.
  A session on another paude is named <paude>:<id>, or by its id alone when this session started it or was started
  from it. Waits for the answer, as paude start does. With no prompt words, the prompt is read from stdin.
paude lineage
  From inside a paude session: the session it was started from and the sessions it started, on this paude or another,
  with each one's status, transcript and page.
paude to-go
  From inside a paude session: keep it warm for the next 3 hours (counted from the last real prompt), the paper cup
  on its console, so a long task outlasting the cache's hour comes back to it whole. Asks no one. A session kept warm
  already is left as it is.`;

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
		'paude start, paude ask, paude lineage, paude screen and paude to-go work from inside a paude session ($PAUDE_START is where it asks). From a terminal, start a session from the picker or the page.',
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
	].join('\n');
};

// What paude streams back, line by line: { asked }, { waiting }, { output }, then { started, by }, { declined, by } or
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
		else if (answer.error) throw new Error(answer.error);
		else if (answer.declined) {
			console.log(`${answer.by} said no: no session was started.`);
			process.exitCode = 1;

			return;
		} else if (answer.started) {
			console.log(`Started, on ${answer.by}'s yes:\n${shown(answer.started)}\n\`paude lineage\` finds it again.`);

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

	const at = address();
	const prompt = parsed.prompt ?? (process.stdin.isTTY ? '' : (await Bun.stdin.text()).trim());

	if (!prompt) throw new Error(`Say what to send the session.\n\n${START_USAGE}`);

	const response = await fetch(at, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ ask: parsed.to, prompt }),
	});

	if (!response.ok) throw await failed(response);

	for await (const answer of readAnswers(response.body)) {
		if (answer.asked)
			console.error("Asked in this session: waiting for someone here to say yes or no on paude's page.");
		else if (answer.error) throw new Error(answer.error);
		else if (answer.declined) {
			console.log(`${answer.by} said no: nothing was sent.`);
			process.exitCode = 1;

			return;
		} else if (answer.sent) {
			console.log(`Sent${answer.by ? `, on ${answer.by}'s yes` : ''}:\n${shown(answer.sent)}`);

			return;
		}
	}

	throw new Error('paude stopped answering before saying yes or no.');
};
