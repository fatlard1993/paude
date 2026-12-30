import { stat } from 'fs/promises';
import os from 'os';

import { requestMatch } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';

import { statusOf } from '../activity';
import { credentialOf, getServerId, identityOf } from '../auth';
import { hookSecret, serverAddress } from '../hookSettings';
import { projectOf, projectPath } from '../projects';
import { remoteCall, remoteNamed, remoteServer, remoteWithId } from '../remotes';
import { serverName, serverSettings } from '../serverSettings';
import { askClaude, waitingMessages } from '../claudeInbox';
import { keepToGo } from '../keepWarm';
import { setValue, watchOfSession } from '../definedWatches';
import { promptLanding, resumeAsked, startAsked, startLanding } from '../promptLanding';
import {
	askToStart,
	inLineage,
	recordStart,
	pageFromElsewhere,
	recordStartElsewhere,
	sentPrompt,
	startToken,
	startedBy,
	startedElsewhere,
	startedFrom,
	withdrawStart,
} from '../sessionStarts';
import { sessionRecord } from '../sessions/record';
import { openSession, runningSession, startFailureOf } from '../sessions/running';
import { transcriptFile } from '../sessions/transcript';
import { WorktreeError, createWorktree, startingPoint, validWorktreeName } from '../worktrees';
import { MODEL_NAMES } from '../../shared/models';
import { readAnswers } from '../../shared/answerLines';
import { ClaudeLoggedOut } from '../claudeLogin';
import { startWith } from './sessions';

const log = new Log({ tag: 'sessions' });

const HEARTBEAT_MS = 5000;
// Where another paude forwards a start or a send it has had said yes to, on its owner's login here
const FORWARDED = '/api/session-starts/forwarded';
// How long one may take there: a new worktree's setup, mostly
const FORWARD_TIMEOUT_MS = 10 * 60 * 1000;

const isFolder = async folder => Boolean(folder) && ((await stat(folder).catch(() => null))?.isDirectory() ?? false);
const MAX_PROMPT = 20_000;

const pageOf = async id => `${(await serverSettings()).publicUrl ?? serverAddress()}/#/sessions/${id}`;

// A session as the other finds it: what it's called, where, how it's doing, its transcript and its page
const described = async id => {
	const record = await sessionRecord(id);

	if (!record) return { id, gone: true };

	// Read before the status, which they set
	const asking = resumeAsked(id) ?? undefined;
	const starting = startAsked(id) ?? undefined;

	return {
		id,
		title: record.title,
		project: projectOf(record.cwd),
		folder: record.cwd,
		status: record.running ? statusOf(id) : 'stopped',
		transcript: (await transcriptFile(id, record.cwd).catch(() => null))?.name ?? null,
		page: await pageOf(id),
		asking,
		starting,
	};
};

// "far:shop" as { there: 'far', name: 'shop' }, split at the last colon (an address there has its own); null
// when it names nothing on another paude
const elsewhereOf = given => {
	const at = given.lastIndexOf(':');

	return at > 0 && at < given.length - 1 ? { there: given.slice(0, at), name: given.slice(at + 1) } : null;
};

const reachFailed = (name, server, error) =>
	`${name} (${server.url}) can't be reached: ${error.name === 'TimeoutError' ? 'not answering' : error.message}`;

// Asked of the other paude before anyone here is: whether it would take this, so a yes here isn't wasted on a refusal
// there. Its answer ({ title } for a send, { title, asking, label } for a choice), or { refused }.
const checkThere = async ({ server, name }, body) => {
	let response;

	try {
		response = await remoteCall(server, FORWARDED, { method: 'POST', body: JSON.stringify({ ...body, check: true }) });
	} catch (error) {
		return { refused: reachFailed(name, server, error) };
	}

	if (response.status === 401)
		return { refused: `This machine's login to ${name} has ended; \`paude login ${server.url}\` here logs in again` };
	if (response.status === 403) return { refused: `This machine's login to ${name} isn't its owner's` };
	if (response.status === 400) return { refused: `On ${name}: ${await response.text()}` };

	const answer = response.headers.get('content-type')?.startsWith('application/json')
		? await response.json().catch(() => null)
		: null;

	if (!response.ok || !answer?.ready)
		return { refused: `${name}'s paude is too old to take a start or a send from another paude; update it first` };

	return answer;
};

// A login there by a name ("far"), or by an address this machine reaches it at: { server, name } or { refused }
const loginNamed = async there => {
	const own = await serverName();

	if (own && own.toLowerCase() === there.toLowerCase()) return { here: true };

	return remoteNamed(there);
};

// The paude a session id belongs to, when it isn't this one: named ("far:abc"), one this session started there, or
// the one it was started from. { remote: { server, name }, id }, null when none says, or { refused }.
const sessionElsewhere = async (given, parent) => {
	const named = elsewhereOf(given);

	if (named) {
		const login = await loginNamed(named.there);

		if (login.refused) return login;

		return login.here ? { id: named.name } : { remote: login, id: named.name };
	}

	const started = startedElsewhere(parent.id).find(({ id }) => id === given);

	if (started) {
		const server = await remoteServer(started.server);

		return server
			? { remote: { server, name: started.name }, id: given }
			: { refused: `This machine is no longer logged into ${started.name} (${started.server}), where ${given} is` };
	}

	const from = startedFrom(parent.id);

	if (from?.fromServer && from.from === given) {
		const login = await remoteWithId(from.fromServer.id);

		return login
			? { remote: login, id: given }
			: {
					refused: `${given} is on ${from.fromServer.name}, which this machine isn't logged into; \`paude login <its address>\` here reaches it`,
				};
	}

	return null;
};

// The session a request names, any paude has but the asking one: { id, title }, { id, login } for one on another paude
// (named "<paude>:<id>", or found from this session's lineage), or { refused }
const targetOf = async (named, parent) => {
	const given = typeof named === 'string' ? named.trim() : '';

	if (!given) return { refused: 'Say which session' };
	if (given === parent.id) return { refused: 'That is this session' };

	const target = await sessionRecord(given);

	if (target) return { id: given, title: target.title };

	const elsewhere = await sessionElsewhere(given, parent);

	if (elsewhere?.refused) return elsewhere;
	if (!elsewhere) return { refused: `No session here is ${given} (one on another paude is named <paude>:<id>)` };

	return elsewhere.remote ? { id: elsewhere.id, login: elsewhere.remote } : targetOf(elsewhere.id, parent);
};

// What a session asking to send another a prompt sends: { ask: its id, prompt }. One stopped is opened to take it, one
// working takes it when its turn ends.
const sendRequestOf = async (body, parent, prompt) => {
	const { refused, id, title, login } = await targetOf(body.ask, parent);

	if (refused) return { refused };
	if (!login) return { ask: id, title, prompt };

	const checked = await checkThere(login, { ask: id, prompt });

	return checked.refused ? checked : { ask: id, title: checked.title, prompt, remote: remoteOf(login) };
};

// A choice at Claude Code's question on resuming in a session here, by its number: { asking, label }, without a number
// only { asking }, or { refused }. That question alone, and not its "Don't ask again": a permission, or a question
// Claude puts to the person, is never another session's to answer.
export const choiceOf = (id, key) => {
	const asking = resumeAsked(id);

	if (!asking)
		return {
			refused:
				runningSession(id) && statusOf(id) === 'waiting'
					? `${id} is waiting on something only the person can answer, on its page`
					: `${id} isn't at Claude Code's question on resuming: there is nothing to choose`,
		};
	if (key === undefined) return { asking };

	const option = asking.options.find(offered => offered.key === String(key));

	if (!option) return { refused: `Choose one of ${asking.options.map(offered => offered.key).join(', ')}` };
	if (!option.yours) return { refused: `"${option.label}" is the person's to choose, on the session's page` };

	return { asking, label: option.label };
};

// What a session choosing at another's question on resuming sends: { answer: its id, key }, or no key to be shown it
const choiceRequestOf = async (body, parent) => {
	const { refused, id, title, login } = await targetOf(body.answer, parent);

	if (refused) return { refused };

	const choice = login
		? await checkThere(login, { answer: id, ...(body.key !== undefined && { key: body.key }) })
		: { title, ...choiceOf(id, body.key) };

	if (choice.refused) return choice;

	const { asking, label } = choice;

	return { answer: id, title: choice.title, key: body.key, label, asking, ...(login && { remote: remoteOf(login) }) };
};

// Only its address and name ride along with the request: the login itself is looked up again to send it
const remoteOf = ({ server, name }) => ({ url: server.url, name });

// The worktree, what it starts on, and model asked for, if they're allowed: { worktree, worktreeFrom, model }, or
// { refused }. Named apart from a forwarded start's `from`, the session that asked.
export const howOf = body => {
	if (body.worktree !== undefined && !validWorktreeName(body.worktree))
		return { refused: 'Name the worktree with letters, digits, dots, dashes and underscores (up to 64)' };
	if (body.worktreeFrom !== undefined && !body.worktree)
		return { refused: '--from puts a new worktree on it: name one (--worktree)' };
	if (body.worktreeFrom !== undefined && !startingPoint(body.worktreeFrom))
		return { refused: '--from is a pull request (#12, 12 or its link) or a branch' };
	if (body.model !== undefined && !MODEL_NAMES.includes(body.model))
		return { refused: `The model is one of ${MODEL_NAMES.join(', ')}` };

	return {
		...(body.worktree && { worktree: body.worktree }),
		...(body.worktreeFrom && { worktreeFrom: String(body.worktreeFrom).trim() }),
		...(body.model && { model: body.model }),
	};
};

// What a session asking to start another sends: { prompt, project (its own by default, "<paude>:<project>" for one on
// another paude), worktree (a new one's name), model }, or to send one a prompt, { ask, prompt }; the reason it can't
// be, or the request
const requestOf = async (body, parent) => {
	if (body.answer !== undefined) return choiceRequestOf(body, parent);

	const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT) : '';

	if (body.ask !== undefined)
		return prompt ? sendRequestOf(body, parent, prompt) : { refused: 'Say what to send the session' };
	const project = typeof body.project === 'string' && body.project.trim() ? body.project.trim() : projectOf(parent.cwd);

	if (!prompt) return { refused: 'Say what the new session should do' };
	// A session of the machine's own, in its home folder, is in no project to start beside
	if (!project) return { refused: 'Name the project to start it in (--project)' };

	const how = howOf(body);

	if (how.refused) return how;
	if (await isFolder(projectPath(project))) return { prompt, project, ...how };

	const named = elsewhereOf(project);

	if (!named) return { refused: `No project here is called ${project} (one on another paude is <paude>:<project>)` };

	const login = await loginNamed(named.there);

	if (login.refused) return login;
	if (login.here)
		return (await isFolder(projectPath(named.name)))
			? { prompt, project: named.name, ...how }
			: { refused: `No project here is called ${named.name}` };

	const checked = await checkThere(login, { project: named.name, prompt, ...how });

	return checked.refused ? checked : { prompt, project: named.name, ...how, remote: remoteOf(login) };
};

// A session there as this machine shows it: named with its paude, at the address this machine reaches it by
const atRemote = (session, { server, name }) => ({
	...session,
	server: name,
	...(!session.gone && { page: `${server.url}/#/sessions/${session.id}` }),
});

// A start or a send this paude said yes to, done on the other paude on this machine's login there, its lines passed
// on as they come
const forward = async (request, origin, send) => {
	const server = await remoteServer(request.remote.url);
	const { name } = request.remote;

	if (!server) return send({ error: `This machine is no longer logged into ${name}` });

	const { remote, ...asked } = request;
	let response;

	try {
		response = await remoteCall(server, FORWARDED, {
			method: 'POST',
			body: JSON.stringify({
				...asked,
				from: {
					...origin,
					server: { id: getServerId(), name: (await serverName()) ?? os.hostname(), page: await pageOf(origin.id) },
				},
			}),
			signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
		});
	} catch (error) {
		return send({ error: reachFailed(name, server, error) });
	}

	if (!response.ok)
		return send({ error: `On ${name}: ${(await response.text()) || `it answered ${response.status}`}` });

	try {
		for await (const line of readAnswers(response.body)) {
			if (line.output) send({ output: line.output });
			else if (line.error) send({ error: `On ${name}: ${line.error}` });
			else if (line.opening) send(line);
			else if (line.started) {
				await recordStartElsewhere(origin.id, { id: line.started.id, server: server.url, name });
				send({ ...line, started: atRemote(line.started, { server, name }), by: origin.by });
			} else if (line.sent) send({ ...line, sent: atRemote(line.sent, { server, name }), by: origin.by });
			else if (line.session) send({ ...line, session: atRemote(line.session, { server, name }), by: origin.by });
		}
	} catch (error) {
		send({ error: `${name} stopped answering: ${error.message}` });
	}
};

// Whether a prompt went in, once that's known: { sent: the session } or { held, session }, held with what holds it up
// while paude keeps it to type in after
const sendLanding = async (id, message, { by, ...said }, send) => {
	const { held, ended } = await promptLanding(id, message);

	if (ended) return send({ error: `${id} ended before the prompt went in, and the prompt with it.` });

	const session = await described(id);

	return send({ ...(held ? { held, session } : { sent: session }), ...said, by });
};

const sendPrompt = async (request, origin, send) => {
	if (!runningSession(request.ask)) send({ opening: true });

	const opened = await openSession(request.ask);

	if (!opened) {
		const why = startFailureOf(request.ask);

		return send({ error: `${request.ask} could not be opened to take it${why ? `: ${why}` : ''}.` });
	}

	// The same words sent again while the first are still held are the same prompt, not a second one
	const held = waitingMessages(opened.id).find(
		({ from, prompt }) => from === origin.id && prompt.endsWith(`:\n\n${request.prompt}`),
	);
	const message =
		held?.id ??
		(await askClaude(opened.id, {
			from: origin.id,
			prompt: sentPrompt({
				fromTitle: origin.title,
				from: origin.id,
				fromServer: origin.server?.name,
				by: origin.by,
				prompt: request.prompt,
			}),
		}));

	return sendLanding(opened.id, message, { by: origin.by }, send);
};

const makeChoice = async ({ answer: id, label }, origin, send) => {
	if (!(await runningSession(id)?.chooseResume(label)))
		return send({ error: `"${label}" did not take: \`paude answer ${id}\` shows what it asks now.` });

	const waiting = waitingMessages(id).findLast(({ from }) => from === origin.id);

	if (!waiting) return send({ session: await described(id), chose: label, by: origin.by });

	return sendLanding(id, waiting.id, { chose: label, by: origin.by }, send);
};

// A start, a send or a choice someone said yes to, done here (or forwarded to the paude it's for), its outcome sent as
// lines. origin: the asking session, { id, title, project, by }, and { server } when it's on another paude.
const carryOut = async (request, origin, send) => {
	if (request.remote) return forward(request, origin, send);
	if (request.answer) return makeChoice(request, origin, send);
	if (request.ask) return sendPrompt(request, origin, send);

	try {
		const folder = request.worktree
			? await createWorktree(projectPath(request.project), request.project, request.worktree, {
					...(request.worktreeFrom && { start: startingPoint(request.worktreeFrom) }),
					onOutput: output => output && send({ output }),
				})
			: projectPath(request.project);
		const id = await startWith(folder, request.prompt, {
			model: request.model,
			identity: { owner: true },
			project: request.project,
		});

		await recordStart(id, {
			from: origin.id,
			fromTitle: origin.title,
			fromProject: origin.project,
			by: origin.by,
			fromServer: origin.server,
		});
		send({ opening: true });

		const { held, ended } = await startLanding(id);

		if (ended)
			return send({ error: `${id} was started, but ended before it took its prompt, and the prompt with it.` });
		send({ started: await described(id), ...(held && { held }), by: origin.by });
	} catch (error) {
		const told = error instanceof WorktreeError || error instanceof ClaudeLoggedOut;

		if (!told) log.error('A session asked for could not be made', error);
		send({ error: told ? error.message : 'The session could not be made.' });
	}
};

// Lines of JSON as they're sent, with a heartbeat between them, then closed: { send } to write with, and the Response
const lineStream = (run, cancel) => {
	const encoder = new TextEncoder();
	let open = true;
	let heartbeat;

	return new Response(
		new ReadableStream({
			async start(controller) {
				const send = message => {
					if (!open) return;

					try {
						controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`));
					} catch {
						open = false;
					}
				};

				heartbeat = setInterval(() => send({ waiting: true }), HEARTBEAT_MS);
				try {
					await run(send);
				} finally {
					clearInterval(heartbeat);
				}
				if (open) controller.close();
				open = false;
			},
			cancel() {
				open = false;
				clearInterval(heartbeat);
				cancel?.();
			},
		}),
		{ headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache' } },
	);
};

// The request waits on someone in the asking session; the answer streams back as lines of JSON, and the request is
// withdrawn if the asker stops listening
const asked = (parent, request) =>
	lineStream(
		async send => {
			send({ asked: true });

			const answer = await askToStart(parent.id, request);

			if (answer.busy) send({ error: 'This session is already asking something of paude; wait for that answer first' });
			else if (answer.declined) send({ declined: true, by: answer.by });
			else if (!answer.withdrawn)
				await carryOut(
					request,
					{ id: parent.id, title: parent.title, project: projectOf(parent.cwd), by: answer.by },
					send,
				);
		},
		() => withdrawStart(parent.id),
	);

const text = (value, max = 200) => (typeof value === 'string' ? value.slice(0, max) : '');

// The session another paude says asked, as it says: { id, title, project, by, server: { id, name, page } }, or null
const originOf = from => {
	if (!from || typeof from.id !== 'string' || !/^[\w-]+$/.test(from.id) || typeof from.by !== 'string') return null;
	if (!from.server || typeof from.server.id !== 'string') return null;

	return {
		id: from.id,
		title: text(from.title),
		project: text(from.project),
		by: text(from.by, 100),
		server: {
			id: text(from.server.id, 100),
			name: text(from.server.name, 100) || 'another paude',
			page: text(from.server.page, 500),
		},
	};
};

// A start or a send another paude forwards once someone there said yes, on its owner's login here, and its lineage
// asked after: the session is this paude's owner's, as one asked for here is. { check: true } asks only whether it
// would be taken, before anyone there is asked.
const forwardedRoutes = async request => {
	const describe = requestMatch('GET', `${FORWARDED}/:id`, request);
	const look = requestMatch('GET', `${FORWARDED}/:id/screen`, request);
	const take = requestMatch('POST', FORWARDED, request);

	if (!describe && !look && !take) return null;

	const identity = identityOf(credentialOf(request));

	if (!identity) return new Response('Log in first', { status: 401 });
	if (!identity.owner) return new Response("Only this paude's owner's login can start or send here", { status: 403 });
	if (describe) return Response.json(await described(describe.id));
	if (look) return screenHere(look.id);

	const body = await request.json().catch(() => ({}));
	const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT) : '';
	let wanted;

	if (body.answer !== undefined) {
		const target =
			typeof body.answer === 'string' && /^[\w-]+$/.test(body.answer) && (await sessionRecord(body.answer));
		const choice = target ? choiceOf(body.answer, body.key) : { refused: `No session here is ${body.answer}` };

		if (choice.refused) return new Response(choice.refused, { status: 400 });
		if (!body.check && !choice.label) return new Response('Say which to choose', { status: 400 });
		wanted = { answer: body.answer, title: target.title, ...choice };
	} else if (!prompt) return new Response('Say what to do', { status: 400 });
	else if (body.ask !== undefined) {
		const target = typeof body.ask === 'string' && /^[\w-]+$/.test(body.ask) && (await sessionRecord(body.ask));

		if (!target) return new Response(`No session here is ${body.ask}`, { status: 400 });
		wanted = { ask: body.ask, prompt, title: target.title };
	} else {
		const project = typeof body.project === 'string' ? body.project.trim() : '';
		const how = howOf(body);

		if (!project || project.includes('/') || !(await isFolder(projectPath(project))))
			return new Response(`No project here is called ${project}`, { status: 400 });
		if (how.refused) return new Response(how.refused, { status: 400 });
		wanted = { prompt, project, ...how };
	}

	if (body.check)
		return Response.json({ ready: true, title: wanted.title, asking: wanted.asking, label: wanted.label });

	const origin = originOf(body.from);

	if (!origin) return new Response('Say which session asked, on which paude', { status: 400 });

	return lineStream(send => carryOut(wanted, origin, send));
};

// The sessions a session started on other paudes, asked of each there; one that can't be reached is still listed
const describedElsewhere = id =>
	Promise.all(
		startedElsewhere(id).map(async ({ id: there, server: url, name, at }) => {
			const server = await remoteServer(url);

			if (!server) return { id: there, server: name, at, unreachable: `this machine is no longer logged into ${url}` };

			try {
				const response = await remoteCall(server, `${FORWARDED}/${there}`);

				if (!response.ok) throw new Error(`it answered ${response.status}`);

				return { ...atRemote(await response.json(), { server, name }), at };
			} catch (error) {
				return {
					id: there,
					server: name,
					at,
					unreachable: error.name === 'TimeoutError' ? 'not answering' : error.message,
				};
			}
		}),
	);

// The session one was started from: here, or on another paude, asked of it there when this machine is logged into it
// and otherwise as it was when it asked
const describedFrom = async from => {
	if (!from.fromServer) return { ...(await described(from.from)), by: from.by, at: from.at };

	const told = {
		id: from.from,
		title: from.fromTitle,
		project: from.fromProject,
		page: pageFromElsewhere(from.fromServer.page),
		server: from.fromServer.name,
		by: from.by,
		at: from.at,
	};
	const login = await remoteWithId(from.fromServer.id);

	if (!login) return { ...told, unreachable: `this machine isn't logged into ${from.fromServer.name}` };

	try {
		const response = await remoteCall(login.server, `${FORWARDED}/${from.from}`);

		if (!response.ok) throw new Error(`it answered ${response.status}`);

		return { ...atRemote(await response.json(), login), by: from.by, at: from.at };
	} catch (error) {
		return { ...told, unreachable: error.name === 'TimeoutError' ? 'not answering' : error.message };
	}
};

const screenHere = async id => {
	const session = await described(id);
	const running = runningSession(id);

	if (session.gone) return new Response(`No session here is ${id}`, { status: 404 });
	if (!running)
		return new Response(
			`"${session.title || 'untitled'}" (${id}) isn't running, so it has no screen. ${session.transcript ? `Its transcript: ${session.transcript}` : 'It has no transcript yet.'}`,
			{ status: 409 },
		);

	return Response.json({ session, ...(await running.screen()) });
};

const screenThere = async ({ server, name }, id) => {
	let response;

	try {
		response = await remoteCall(server, `${FORWARDED}/${encodeURIComponent(id)}/screen`);
	} catch (error) {
		return new Response(reachFailed(name, server, error), { status: 502 });
	}

	// Its own refusal is plain text; an older paude answers a route it doesn't know with its page, or a bare Not Found
	const type = response.headers.get('content-type') ?? '';

	if (response.ok && type.startsWith('application/json')) {
		const screen = await response.json();

		return Response.json({ ...screen, session: atRemote(screen.session, { server, name }) });
	}

	const why = response.ok ? '' : (await response.text()).trim();

	return new Response(
		!why || why === 'Not Found'
			? `${name}'s paude is too old to show a session's screen; update it first`
			: `On ${name}: ${why}`,
		{ status: 502 },
	);
};

// A session's screen for another to read. Any here: its transcript is already this machine's to read. On another paude
// only one in the asker's lineage: the login there is this paude's, not the asker's to look around with.
const screenFor = async (asker, given) => {
	if (!given) return new Response('Say which session to look at', { status: 400 });

	const named = elsewhereOf(given);
	const login = named && (await loginNamed(named.there));

	if (login?.refused) return new Response(login.refused, { status: 400 });

	const id = named?.name ?? given;

	if ((!named || login.here) && (await sessionRecord(id))) return screenHere(id);

	const elsewhere = login?.here ? null : await sessionElsewhere(id, { id: asker });

	if (elsewhere?.refused) return new Response(elsewhere.refused, { status: 400 });
	if (elsewhere?.remote) return screenThere(elsewhere.remote, id);

	return new Response(
		named && !login.here
			? `${given} isn't a session this one started or was started from; on another paude, only those can be looked at`
			: `No session here is ${id}`,
		{ status: 404 },
	);
};

// Where a session's Claude asks to start another, and finds the sessions it came from and started: the address it was
// given (its id and token, as $PAUDE_START) is the login, so no owner's token is handed to a session
const sessionStartsRoutes = async request => {
	const forwarded = await forwardedRoutes(request);

	if (forwarded) return forwarded;

	const look = requestMatch('GET', '/api/session-starts/:session/:token/screen', request);

	if (look)
		return look.token === startToken(hookSecret, look.session)
			? screenFor(look.session, look.of?.trim())
			: new Response('Not Found', { status: 404 });

	// Kept warm to go, as Claude asks before a long task: short, so nobody is asked
	const toGo = requestMatch('POST', '/api/session-starts/:session/:token/to-go', request);

	if (toGo) {
		if (toGo.token !== startToken(hookSecret, toGo.session)) return new Response('Not Found', { status: 404 });
		if (!runningSession(toGo.session)) return new Response('Only a running session stays warm', { status: 409 });

		return Response.json(await keepToGo(toGo.session));
	}

	// A watch's session setting one of its watch's values: its own watch's, no other's
	const value = requestMatch('POST', '/api/session-starts/:session/:token/watch-values', request);

	if (value) {
		if (value.token !== startToken(hookSecret, value.session)) return new Response('Not Found', { status: 404 });

		const name = watchOfSession(value.session);

		if (!name) return new Response("This session isn't a watch's", { status: 409 });

		const { key, value: text } = await request.json();

		try {
			return Response.json(await setValue(name, key, String(text ?? '')));
		} catch (error) {
			return new Response(error.message, { status: 400 });
		}
	}

	const match =
		requestMatch('POST', '/api/session-starts/:session/:token', request) ||
		requestMatch('GET', '/api/session-starts/:session/:token', request);

	if (!match) return null;
	if (match.token !== startToken(hookSecret, match.session)) return new Response('Not Found', { status: 404 });

	if (request.method === 'GET') {
		const from = startedFrom(match.session);

		const [session, origin, here, elsewhere] = await Promise.all([
			described(match.session),
			from && describedFrom(from),
			Promise.all(startedBy(match.session).map(async ({ id, at }) => ({ ...(await described(id)), at }))),
			describedElsewhere(match.session),
		]);

		return Response.json({
			session,
			from: origin,
			started: [...here, ...elsewhere].sort((a, b) => String(a.at).localeCompare(String(b.at))),
		});
	}

	// Asked of the people in it, so only while it runs: a session that isn't running has no one to ask
	if (!runningSession(match.session))
		return new Response('Only a running session can ask to start or send to another', { status: 409 });

	const parent = await sessionRecord(match.session);
	const wanted = await requestOf(await request.json().catch(() => ({})), parent);

	if (wanted.refused) return new Response(wanted.refused, { status: 400 });
	if (wanted.answer && !wanted.label) return Response.json({ asking: wanted.asking });
	if ((wanted.ask || wanted.answer) && !wanted.remote && inLineage(parent.id, wanted.ask ?? wanted.answer))
		return lineStream(send =>
			carryOut(wanted, { id: parent.id, title: parent.title, project: projectOf(parent.cwd) }, send),
		);

	return asked(parent, wanted);
};

export default sessionStartsRoutes;
