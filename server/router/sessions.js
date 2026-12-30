import os from 'os';
import { basename } from 'path';

import { forkSession } from '@anthropic-ai/claude-agent-sdk';

import { requestMatch } from '@vanilla-bean/components/app';

import { delay } from '@vanilla-bean/components/utils/data';
import Log from '@vanilla-bean/log';
import {
	activitySummary,
	forgetProjectWatches,
	markSeen,
	setProjectWatching,
	setWatching,
	watchedBy,
	watchProjectIfNew,
	watchesAnyProject,
	watchesProject,
} from '../activity';
import { setArchived } from '../archive';
import { addMakerGame, credentialOf, identityOf } from '../auth';
import { sessionHue } from '../../shared/hues';
import { brandFields, iconOf } from '../brand';
import { FILTERS, matchesFilter, matchesQuery } from '../../shared/sessionSearch';
import { warmUntil } from '../keepWarm';
import { continueSession } from '../usageLimit';
import { LIFETIMES, WARM_LIFETIMES, lastSwitch, lifetimeOf, setLifetime, switchLifetime } from '../lifetime';
import { MODEL_NAMES } from '../../shared/models';
import { setModel } from '../sessionModels';
import { setArcadeMode } from '../arcadeMode';
import { CABINET_ACTIONS, cabinetIcon, manageCabinet, watchCabinet, watchedCabinets } from '../cabinets';
import { READING } from '../../shared/arcade';
import removeSession from '../removeSession';
import { meterOf } from '../cacheMeter';
import { catchUp } from '../catchUp';
import { sessionDecisions } from '../decisions';
import { findHome, localCandidates } from '../promptHome';

import { askClaude, cancelAsk } from '../claudeInbox';
import {
	ArcadeError,
	adoptArcade,
	releaseArcade,
	arcadeFor,
	arcadeLaunch,
	adoptedOpeningPrompt,
	arcadeOf,
	createArcadeProject,
	hostingNow,
	startHosting,
	isArcade,
	isArcadeSession,
	openingPrompt,
	refreshArcade,
	undoLastTurn,
	workingTitle,
} from '../arcade';
import { hubLink } from '../motherHub';
import { SpeechError, hear, readAloud } from '../speech';
import { askingAsWritten } from '../sessions/askedQuestion';
import { runTask } from '../tasks';
import { LISTED, SHIP_LISTED, tidyBrief, tidyOnce, tidyShipBrief } from '../tidy';
import { anyOpen, openCounts, openWorkOf } from '../openWork';
import { noteTidy } from '../sessionSignals';
import { signalsSummary, tidyLookBack } from '../signalsSummary';
import { pinName, pinnedName } from '../names';
import { may, ownsSession } from '../permissions';
import {
	connectRemote,
	listRemotes,
	remoteApi,
	remoteArcade,
	remoteLink,
	remoteServer,
	remoteSessions,
} from '../remotes';
import { trustedCertificates } from '../../shared/certificates';
import { mayListRemotes, ownerName } from '../serverSettings';
import { answerStart, startAsking } from '../sessionStarts';
import { sessionTurns } from '../sessions/history';
import {
	FolderError,
	NoFolderError,
	listFolders,
	listProjects,
	projectOf,
	projectPath,
	addFolders,
	registeredFolders,
	noteProjectActivity,
	projectActivity,
	removeProject,
} from '../projects';
import { isSubscription, pushKey, subscribe } from '../push';
import { sessionRecord } from '../sessions/record';
import { acceptTrust } from '../sessions/trust';
import { GitError, headCommit } from '../git';
import { isMoving, letOneHaveIt, split } from '../clashSettle';
import { builtInNamed, builtInWatches, pullRequestWatch } from '../watch';
import { newWatchBrief } from '../newWatch';
import { BUILT_IN, WATCH_WORDS, watchOfSession } from '../watchSessions';
import { runNow } from '../followedSessions';
import {
	definedOff,
	definedOn,
	definedState,
	definitionsFolder,
	listDefinitions,
	setFollowing,
	setValue,
} from '../definedWatches';
import { forgetStoredSessions, listAllSessions, listProjectSessions, toSummary } from '../sessions/stored';
import {
	allRunning,
	openSession,
	runningSession,
	startFailureOf,
	startSession,
	stopSession,
} from '../sessions/running';
import {
	WorktreeError,
	checkoutsOf,
	createWorktree,
	joinWorktree,
	listWorktrees,
	pullRequestStartFiles,
	startFilesWarning,
	startingPoint,
	validWorktreeName,
	worktreeNameFrom,
} from '../worktrees';
import { markProjectLink, projectLinks } from '../links';
import { projectArtifacts } from '../artifacts';
import { briefOf, clashingFiles, universe } from '../universe';
import { serverName } from '../serverSettings';
import { ClaudeLoggedOut, assertClaudeLoggedIn } from '../claudeLogin';
import { placeFolder, placeMark, placeMatch, placeMissing } from './place';

const log = new Log({ tag: 'sessions' });

// Given Claude Code to close a question turned away (Escape) before the words that follow it are typed in
const DISMISS_SETTLE_MS = 500;

// How long a request relayed to another paude's session may take: a file dropped on its terminal goes this way too
const RELAY_MS = 60_000;

const isFolder = async path =>
	Boolean(
		path &&
		(
			await Bun.file(path)
				.stat()
				.catch(() => null)
		)?.isDirectory(),
	);

// A page of sessions, newest first, narrowed by ?q= (see matchesQuery), ?filter= (see matchesFilter) and ?project=;
// x-total-count says how many match in all
const sessionPage = (sessions, { q, filter, project, offset, limit }, pageSize) => {
	const matching = sessions.filter(
		session =>
			matchesQuery(session, q) &&
			matchesFilter(session, FILTERS.includes(filter) ? filter : undefined, q) &&
			(!project || session.project === project),
	);
	const from = Math.max(Number(offset) || 0, 0);
	const count = Math.min(Math.max(Number(limit) || pageSize, 1), 500);

	return Response.json(matching.slice(from, from + count), { headers: { 'x-total-count': String(matching.length) } });
};

const runningFolders = () => [...allRunning()].map(session => session.cwd);

// A worktree named from the first words of the prompt, or at random when there is none
const worktreeNameFor = text => {
	const words = (text ?? '')
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, ' ')
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 4)
		.join('-')
		.slice(0, 40)
		.replace(/-+$/, '');

	return words || `session-${crypto.randomUUID().slice(0, 6)}`;
};

// Making a worktree can take minutes (a repo's own setup), so the answer streams: { output } lines as the command
// prints them, then { id } for the new session or { error }. A quiet stretch sends { waiting }, or the connection
// would be dropped as idle. A reader who leaves doesn't stop the worktree being made; only the session waits.
// A pull request that brings files Claude Code reads on start (its hooks among them) starts nothing: the answer is
// { id: null, worktree, files, warning }, and joining that worktree is starting Claude in it anyway.
const HEARTBEAT_MS = 5000;

const arcadeDefaultOf = async name => {
	const marker = await arcadeOf(projectPath(name)).catch(() => null);

	return marker ? { arcade: marker.adopted ? 'default' : 'game' } : {};
};

// A new session, kept warm, kept going, fabled or short-lived from the start when asked, on the model asked for: mode
// is 'warm', 'to-go', 'going', 'fabled', 'brief' or anything else for none, model one of MODEL_NAMES or anything else for the default.
// Whoever starts it watches its project from then on, unless they turned that off themselves
// A watch whose session was deleted says so: `paude watch on` or opening the watch starts a new one
const withSessionGone = async watch =>
	watch.session && !(await sessionRecord(watch.session)) ? { ...watch, sessionGone: true } : watch;

export const startWith = async (
	folder,
	text,
	{ mode, model, identity, project = projectOf(folder), arcade, setup } = {},
) => {
	await assertClaudeLoggedIn();

	const known = MODEL_NAMES.includes(model) ? model : undefined;
	const id = crypto.randomUUID();

	// An arcade's rules and permissions, current before Claude reads them; a session started in the arcade is in it from
	// its first word ({ reading }), and one started out of it stays out even in a project that defaults to it (false)
	await refreshArcade(folder).catch(error => log.error("The arcade's files could not be refreshed:", error));
	if (arcade === false) await setArcadeMode(id, { on: false });
	else if (arcade && READING[arcade.reading]) await setArcadeMode(id, { on: true, reading: arcade.reading });

	startSession(folder, text?.trim(), known, {
		id,
		setup: setup ?? (await arcadeLaunch(id, folder).catch(() => null)),
	});

	await setModel(id, known);
	if (LIFETIMES.includes(mode)) await setLifetime(id, mode);
	await watchProjectIfNew(identity, project);

	return id;
};

// A built-in watch turned on or off, or told whose words aren't feedback, and how it then stands
const setBuiltIn = async (identity, watch, { on, ignore }) => {
	if (Array.isArray(ignore)) await watch.setIgnored(ignore);
	if (on === false) return watch.watchOff();
	if (on === true)
		return watch.watchOn(identity, {
			start: brief => startWith(os.homedir(), brief, { identity, project: null, setup: watch.setup, mode: 'warm' }),
		});

	return watch.watchState();
};

const streaming = (work, { failed }) => {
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
					await work(send);
				} catch (error) {
					const told =
						error instanceof WorktreeError || error instanceof ArcadeError || error instanceof ClaudeLoggedOut;

					if (!told) log.error(failed, error);
					send({ error: told ? error.message : failed });
				}

				clearInterval(heartbeat);
				if (open) controller.close();
			},
			cancel() {
				open = false;
				clearInterval(heartbeat);
			},
		}),
		{ headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache' } },
	);
};

const creatingSession = (create, text, how) =>
	streaming(
		async send => {
			const { folder, files = [] } = await create(output => output && send({ output }));

			if (files.length) return send({ id: null, worktree: folder, files, warning: startFilesWarning(files) });

			// Started whether or not anyone is still reading
			const id = await startWith(folder, text, how);

			await how.started?.(id, folder);
			send({ id });
		},
		{ failed: 'The session could not be made.' },
	);

// A clash the person settles: `id` leaves the files it and `other` are both changing to it, or moves to a worktree of
// its own, streamed as a session's making is since a worktree can take minutes
const settleClash = async (id, { with: other, how }) => {
	if (!['leave', 'split'].includes(how)) return new Response('Leave it or split?', { status: 400 });

	const [mine, theirs] = [id, other].map(each => typeof each === 'string' && runningSession(each));

	if (!mine || !theirs || id === other)
		return new Response('Both sessions have to be running to settle it', { status: 409 });

	if (isMoving(id) || isMoving(other))
		return new Response('They are being split already: one is moving to its own worktree', { status: 409 });

	const files = await clashingFiles(id, other);

	if (!files.length) return new Response("They're no longer changing the same file", { status: 409 });
	if (how === 'leave') {
		await letOneHaveIt({ keeper: briefOf(theirs), leaver: briefOf(mine), files, ask: askClaude });

		return new Response(null, { status: 204 });
	}

	const project = projectOf(mine.cwd);

	if (!project) return new Response("They're in no project to make a worktree in", { status: 409 });

	return streaming(
		async send => {
			const { worktree } = await split({
				mover: briefOf(mine),
				stayer: briefOf(theirs),
				files,
				ask: askClaude,
				make: async () => {
					// Apart from any branch left by an earlier one of the same name
					const name = `${worktreeNameFor(briefOf(mine).title)}-${crypto.randomUUID().slice(0, 4)}`;
					const made = await createWorktree(projectPath(project), project, name, {
						base: await headCommit(mine.cwd),
						onOutput: output => output && send({ output }),
					});

					return { path: made, branch: (await listWorktrees(made)).find(each => each.path === made)?.branch };
				},
			});

			send({ id, worktree });
		},
		{ failed: 'They could not be split.' },
	);
};

// What each listed session left open, for a tidy brief, a few read at once: { [id]: openWorkOf's }
const OPEN_AT_ONCE = 6;
const openWorkFor = async sessions => {
	const open = {};
	const queue = sessions.filter(session => session.lastModified || session.live);

	await Promise.all(
		Array.from({ length: OPEN_AT_ONCE }, async () => {
			for (let session = queue.shift(); session; session = queue.shift()) {
				const cwd = (await sessionRecord(session.id))?.cwd;

				open[session.id] = cwd ? await openWorkOf(session.id, cwd).catch(() => null) : null;
			}
		}),
	);

	return open;
};

// What a tidy-up was handed, kept beside the signals of what it deleted
const tidyRun = (id, projects, sessions, open) => ({
	id,
	projects,
	sessions: sessions.length,
	read: Object.keys(open).length,
	withOpen: Object.values(open).filter(work => work && anyOpen(work)).length,
	open: Object.values(open)
		.filter(Boolean)
		.map(openCounts)
		.reduce(
			(sum, counts) => ({
				questions: sum.questions + counts.questions,
				unrecorded: sum.unrecorded + counts.unrecorded,
				deferred: sum.deferred + counts.deferred,
				unpushed: sum.unpushed + (counts.git?.unpushed ?? 0),
			}),
			{ questions: 0, unrecorded: 0, deferred: 0, unpushed: 0 },
		),
});

const sessionsRoutes = async (request, server) => {
	let match;
	const identity = identityOf(credentialOf(request));
	const { pathname } = new URL(request.url);

	if (requestMatch('GET', '/api/projects', request)) {
		const [projects, sessions] = await Promise.all([listProjects(), listAllSessions(identity)]);
		const registered = new Map(registeredFolders().map(folder => [folder.name, folder.path]));

		await noteProjectActivity(
			Object.fromEntries(
				projects.map(name => [name, sessions.find(session => session.project === name)?.lastModified]),
			),
		);

		return Response.json(
			await Promise.all(
				projects.map(async name => {
					const own = sessions.filter(session => session.project === name);

					return {
						name,
						lastActivity: projectActivity(name),
						sessionCount: own.length,
						liveCount: own.filter(session => session.live).length,
						...(await brandFields(name)),
						watching: watchesProject(identity, name),
						// Its sessions start in the arcade: a game paude made ('game'), or a project brought in ('default')
						...(await arcadeDefaultOf(name)),
						...(registered.has(name) && { registered: true, path: registered.get(name) }),
					};
				}),
			),
		);
	}

	if (requestMatch('POST', '/api/projects', request)) {
		try {
			const { path, create } = await request.json();
			const names = await addFolders(path, { create: create === true });

			return Response.json({ name: names[0], names });
		} catch (error) {
			// No folder there is its own answer, so whoever asked can be offered its making
			if (error instanceof NoFolderError) return new Response(error.message, { status: 404 });
			if (error instanceof FolderError) return new Response(error.message, { status: 400 });
			throw error;
		}
	}

	// A folder's folders, for picking one to add or a place to make one: ?path=, the home folder without it
	if (requestMatch('GET', '/api/folders', request)) {
		try {
			return Response.json(await listFolders(new URL(request.url).searchParams.get('path')));
		} catch (error) {
			if (error instanceof NoFolderError) return new Response(error.message, { status: 404 });
			if (error instanceof FolderError) return new Response(error.message, { status: 400 });
			throw error;
		}
	}

	match = requestMatch('DELETE', '/api/projects/:project', request);
	if (match) {
		const removed = await removeProject(match.project);

		if (removed) await forgetProjectWatches(match.project);

		return removed ? Response.json({ removed }) : new Response('No such project', { status: 404 });
	}

	// Only from this machine's own token: the owner password of a server reached from elsewhere doesn't open the
	// other servers this machine happens to be logged into, unless this machine says it may (shareRemotes)
	if (pathname.startsWith('/api/remotes') && !(await mayListRemotes(identity)))
		return new Response('Only from this machine: the paude command, or paude web', { status: 403 });

	if (requestMatch('GET', '/api/remotes', request)) return Response.json(await listRemotes());

	// Another paude logged into from here, so it joins as an engine: { url, password, name }
	if (requestMatch('POST', '/api/remotes', request)) {
		const connected = await connectRemote(await request.json());

		return connected.error ? new Response(connected.error, { status: connected.status }) : Response.json(connected);
	}

	if (requestMatch('POST', '/api/remotes/open', request)) {
		const { url, sessionId, arcade, project, home, draft, lifetime } = await request.json();
		const link = await remoteLink(url, { sessionId, arcade, project, home, draft, lifetime });

		return link ? Response.json({ link }) : new Response('Not one of your servers', { status: 404 });
	}

	// A prompt for a session on another server, sent there as its owner
	if (requestMatch('POST', '/api/remotes/prompt', request)) {
		const { url, sessionId, text } = await request.json();

		if (typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId))
			return new Response('No such session', { status: 400 });

		try {
			const sent = await remoteApi(url, `/api/sessions/${sessionId}/prompt`, {
				method: 'POST',
				body: JSON.stringify({ text }),
			});

			return sent === undefined
				? new Response('Not one of your servers', { status: 404 })
				: new Response(null, { status: 204 });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// A new arcade game on another server, made there as its owner: its progress streamed through, then { id }
	if (requestMatch('POST', '/api/remotes/arcade', request)) {
		const { url, ...game } = await request.json();

		try {
			const there = await remoteArcade(url, game);

			if (there === undefined) return new Response('Not one of your servers', { status: 404 });

			return new Response(there.body, {
				status: there.status,
				headers: {
					'content-type': there.headers.get('content-type') ?? 'application/x-ndjson',
					'cache-control': 'no-cache',
				},
			});
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// A new session in a project on another server, in its own folder, started there as its owner: { id }
	if (requestMatch('POST', '/api/remotes/start', request)) {
		const { url, project, text, mode, model } = await request.json();

		if (typeof project !== 'string' || !project || project.includes('/'))
			return new Response('No such project', { status: 400 });

		try {
			const started = await remoteApi(url, `/api/projects/${encodeURIComponent(project)}/sessions`, {
				method: 'POST',
				body: JSON.stringify({ text, mode, model }),
			});

			return started === undefined
				? new Response('Not one of your servers', { status: 404 })
				: Response.json({ id: started.id });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// A tidy-up on another server, of one of its projects or all of them, started there as its owner: { id }
	if (requestMatch('POST', '/api/remotes/tidy', request)) {
		const { url, project } = await request.json();

		if (project !== undefined && (typeof project !== 'string' || !project || project.includes('/')))
			return new Response('No such project', { status: 400 });

		try {
			const started = await remoteApi(
				url,
				project ? `/api/projects/${encodeURIComponent(project)}/tidy` : '/api/tidy',
				{ method: 'POST' },
			);

			return started === undefined
				? new Response('Not one of your servers', { status: 404 })
				: Response.json({ id: started.id });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	match = requestMatch('GET', '/api/remotes/universe', request);
	if (match) {
		try {
			const there = await remoteApi(match.url, '/api/universe');

			return there === undefined ? new Response('Not one of your servers', { status: 404 }) : Response.json(there);
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// A session there, attached from here as on this server, or a side shell in its folder there: its socket relayed on
	// this machine's login there, and its state asked there, so a socket refused for good says why
	for (const path of ['attach', 'shell']) {
		match = requestMatch('GET', `/api/remotes/at/:url/api/sessions/:id/${path}`, request);
		if (!match) continue;

		const remote = /^[\w-]+$/.test(match.id) && (await remoteServer(match.url));

		if (!remote) return new Response('Not one of your servers', { status: 404 });

		const upgraded = server.upgrade(request, {
			data: { route: 'remoteAttach', server: remote, sessionId: match.id, path },
		});

		return upgraded ? undefined : new Response('WebSocket upgrade failed', { status: 400 });
	}

	// A shell in the home folder there, relayed as a session's is
	match = requestMatch('GET', '/api/remotes/at/:url/api/machine/shell', request);
	if (match) {
		const remote = await remoteServer(match.url);

		if (!remote) return new Response('Not one of your servers', { status: 404 });

		const upgraded = server.upgrade(request, {
			data: { route: 'remoteAttach', server: remote, far: '/api/machine/shell' },
		});

		return upgraded ? undefined : new Response('WebSocket upgrade failed', { status: 400 });
	}

	// A session there, its projects, or the machine itself, asked of as here: any of their routes, by any method, and its
	// watches, and its lounge cabinets' (icon, play, frame, lounge and the hub's actions), relayed on this machine's login there, so a
	// session's panels and a cabinet's game work in the universe as this server's own do, and a folder there can be added
	// and watched. Never a way out of those routes: a dot segment, spelled out or escaped, is refused before the far end
	// could resolve it.
	const relayed =
		/^\/api\/remotes\/at\/([^/]+)(\/api\/(?:(?:sessions\/[\w-]+|projects|machine)(?:\/.*)?|folders|watches(?:\/[\w-]+)?|cabinets\/[\w.-]+\/\w+))$/.exec(
			pathname,
		);

	if (relayed) {
		const [, url, route] = relayed;

		// Nor an escaped separator, which the far end has no business being handed
		if (/(^|\/)(\.|%2e){2}(\/|$)|%2f|%5c|\\/i.test(route)) return new Response('No such route', { status: 400 });

		let address;

		try {
			address = decodeURIComponent(url);
		} catch {
			return new Response('Not one of your servers', { status: 404 });
		}

		const remote = await remoteServer(address);

		if (!remote) return new Response('Not one of your servers', { status: 404 });

		const { method } = request;

		try {
			const there = await fetch(`${remote.url}${route}${new URL(request.url).search}`, {
				method,
				headers: {
					authorization: `Bearer ${remote.token}`,
					...(request.headers.get('content-type') && { 'content-type': request.headers.get('content-type') }),
				},
				...(method !== 'GET' && method !== 'HEAD' && { body: request.body }),
				tls: trustedCertificates(),
				signal: AbortSignal.timeout(RELAY_MS),
			});

			// With the headers that keep a served file what it is: its name, its type as said, a made page sandboxed
			const headers = { 'content-type': there.headers.get('content-type') ?? 'application/json' };

			for (const name of ['content-disposition', 'content-security-policy', 'x-content-type-options'])
				if (there.headers.has(name)) headers[name] = there.headers.get(name);

			return new Response(there.body, { status: there.status, headers });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// Watched there, or not, as by its owner
	if (requestMatch('PUT', '/api/remotes/watch', request)) {
		const { url, sessionId, watching } = await request.json();

		if (typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId))
			return new Response('No such session', { status: 400 });

		try {
			const set = await remoteApi(url, `/api/sessions/${sessionId}/watch`, {
				method: 'PUT',
				body: JSON.stringify({ watching: Boolean(watching) }),
			});

			return set === undefined
				? new Response('Not one of your servers', { status: 404 })
				: new Response(null, { status: 204 });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	// Read there: its changes are seen, as by its owner
	if (requestMatch('POST', '/api/remotes/seen', request)) {
		const { url, sessionId } = await request.json();

		if (typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId))
			return new Response('No such session', { status: 400 });

		try {
			const seen = await remoteApi(url, `/api/sessions/${sessionId}/seen`, { method: 'PUT' });

			return seen === undefined
				? new Response('Not one of your servers', { status: 404 })
				: new Response(null, { status: 204 });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	match = requestMatch('GET', '/api/remotes/sessions', request);
	if (match) {
		try {
			const page = await remoteSessions(match.url, match);

			if (!page) return new Response('Not one of your servers', { status: 404 });

			return Response.json(page.items, { headers: { 'x-total-count': String(page.total) } });
		} catch (error) {
			return new Response(error.message, { status: 502 });
		}
	}

	match = requestMatch('GET', '/api/sessions', request);
	if (match) return sessionPage(await listAllSessions(identity), match, 8);

	if (requestMatch('GET', '/api/universe', request)) return Response.json(await universe(identity));

	// A frame the owner's universe view couldn't draw, into this log, since the browser shows no one
	if (requestMatch('POST', '/api/universe/failed', request)) {
		if (!identity.owner) return new Response("The universe's failures are the owner's to report", { status: 403 });

		const { message, stack } = await request.json().catch(() => ({}));

		log.error(
			`The universe view could not draw a frame: ${String(message).slice(0, 500)}\n${String(stack ?? '').slice(0, 4000)}`,
		);

		return new Response(null, { status: 204 });
	}

	// Alerts to a browser with no page open: the key its subscription is made with, and that subscription left here. One
	// the browser ends is forgotten when its push service says so. The owner's: a guest's alerts come from their open page
	if (pathname === '/api/push') {
		if (!identity.owner) return new Response("Push alerts are the owner's", { status: 403 });
		if (request.method === 'GET') return Response.json({ key: pushKey() });

		const given = await request.json().catch(() => null);

		if (request.method !== 'POST' || !isSubscription(given))
			return new Response("That isn't a subscription at a push service paude knows", { status: 400 });

		await subscribe(given, credentialOf(request));

		return new Response(null, { status: 204 });
	}

	if (requestMatch('GET', '/api/watching', request)) {
		const byHand = await Promise.all(
			watchedBy(identity).map(async id => {
				const record = await sessionRecord(id);

				return record && toSummary(identity)({ sessionId: id, ...record.stored, cwd: record.cwd });
			}),
		);
		const watched = byHand.filter(Boolean);
		const listed = new Set(watched.map(({ id }) => id));
		// The sessions a watched project covers that nobody set by hand
		const covered = watchesAnyProject(identity)
			? (await listAllSessions(identity)).filter(session => session.watching && !listed.has(session.id))
			: [];

		return Response.json([...watched, ...covered]);
	}

	// A project's icon, as its folder keeps it (a favicon), for wherever the project is named
	match = requestMatch('GET', '/api/projects/:project/icon', request);
	if (match) {
		// A guest sees their own session's project's, no other's
		if (!identity.owner && projectOf((await sessionRecord(identity.sessionId))?.cwd) !== match.project)
			return new Response('Not your project', { status: 403 });

		const folder = projectPath(match.project);
		const icon = folder && (await listProjects()).includes(match.project) ? await iconOf(folder) : null;

		if (!icon) return new Response('No icon', { status: 404 });

		return new Response(Bun.file(icon.path), {
			headers: { 'content-type': icon.type, 'cache-control': 'private, max-age=600' },
		});
	}

	// A cabinet's game icon, from paude's own origin for the universe to draw: the owner's, or a guest's for a game in
	// the lounge
	match = requestMatch('GET', '/api/cabinets/:id/icon', request);
	if (match) {
		const inLounge = (await watchedCabinets()).some(({ id }) => id === match.id);

		if (!identity.owner && !inLounge) return new Response('No icon', { status: 404 });

		const icon = await cabinetIcon(match.id);

		if (!icon) return new Response('No icon', { status: 404 });

		return new Response(icon.body, {
			headers: { 'content-type': icon.type, 'cache-control': 'private, max-age=86400' },
		});
	}

	// A cabinet's game turned on or off, restarted or updated on its hub: the owner's
	match = requestMatch('POST', '/api/cabinets/:id/:action', request);
	if (match && CABINET_ACTIONS.includes(match.action)) {
		if (!identity.owner) return new Response("The lounge's cabinets are the owner's", { status: 403 });

		try {
			return Response.json(await manageCabinet(match.id, match.action), { status: 202 });
		} catch (error) {
			return new Response(error.message, { status: error.status ?? 502 });
		}
	}

	// A mother-hub game's cabinet in the lounge, watched or not ({ watch }): the owner's
	match = requestMatch('PUT', '/api/cabinets/:id/watch', request);
	if (match) {
		if (!identity.owner) return new Response("The lounge's cabinets are the owner's", { status: 403 });

		const { watch } = await request.json().catch(() => ({}));

		await watchCabinet(match.id, Boolean(watch));

		return new Response(null, { status: 204 });
	}

	match = requestMatch('PUT', '/api/projects/:project/watch', request);
	if (match) {
		if (!(await listProjects()).includes(match.project)) return new Response('No such project', { status: 404 });

		const sessions = (await listAllSessions(identity)).filter(session => session.project === match.project);

		await setProjectWatching(
			identity,
			match.project,
			Boolean((await request.json()).watching),
			sessions.map(({ id }) => id),
		);

		return new Response(null, { status: 204 });
	}

	// Read somewhere other than the session itself (the universe view's reply card): what changed is seen
	match = requestMatch('PUT', '/api/sessions/:id/seen', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		await markSeen(identity, match.id);

		return new Response(null, { status: 204 });
	}

	match = requestMatch('PUT', '/api/sessions/:id/watch', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });
		if (!(await sessionRecord(match.id))) return new Response('Session not found', { status: 404 });

		await setWatching(identity, match.id, Boolean((await request.json()).watching));

		return new Response(null, { status: 204 });
	}

	match = requestMatch('GET', '/api/sessions/:id/asking', request);
	if (match) {
		// Anyone in the session sees the question on its screen anyway
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		const session = runningSession(match.id);

		return Response.json({ asking: await askingAsWritten(session?.asking() ?? null, match.id, session?.cwd) });
	}

	// A text said by this paude's voice, for anyone in the session; 404 when it has none, and the page uses its own
	match = requestMatch('POST', '/api/sessions/:id/speech', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		try {
			return Response.json(await readAloud((await request.json()).text));
		} catch (error) {
			if (error instanceof SpeechError) return new Response(error.message, { status: error.status });
			throw error;
		}
	}

	// What was said into a page's microphone, as text, by this paude's ear, for the owner anywhere; 404 when it has none
	if (requestMatch('POST', '/api/hear', request)) {
		if (!identity.owner) return new Response("The ear is the owner's, or a session's", { status: 403 });

		try {
			return Response.json(
				await hear(await request.arrayBuffer(), request.headers.get('content-type') || 'audio/webm'),
			);
		} catch (error) {
			if (error instanceof SpeechError) return new Response(error.message, { status: error.status });
			throw error;
		}
	}

	// What was said into a page's microphone, as text, by this paude's ear; 404 when it has none
	match = requestMatch('POST', '/api/sessions/:id/hear', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		try {
			const type = request.headers.get('content-type') || 'audio/webm';

			return Response.json(await hear(await request.arrayBuffer(), type));
		} catch (error) {
			if (error instanceof SpeechError) return new Response(error.message, { status: error.status });
			throw error;
		}
	}

	// What arcade a session's folder is, for the arcade page: who it's for, how they read, where it's shelved
	match = requestMatch('GET', '/api/sessions/:id/arcade', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		const arcade = await arcadeFor(match.id, record.cwd);
		// Only a game paude made is hosted by the house
		const hosted = arcade && !arcade.adopted && !arcade.session;

		return Response.json({
			arcade,
			host: identity.owner && hosted ? { hub: await hubLink(), hosting: await hostingNow(record.cwd) } : null,
		});
	}

	// The game put back to before Claude's last turn, for whoever may drive
	match = requestMatch('POST', '/api/sessions/:id/arcade/undo', request);
	if (match) {
		if (!may(identity, 'talk', match.id))
			return new Response('Your invite does not include putting it back', { status: 403 });

		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		try {
			return Response.json(await undoLastTurn(match.id, record.cwd));
		} catch (error) {
			if (error instanceof ArcadeError) return new Response(error.message, { status: 409 });
			throw error;
		}
	}

	// The game put with the house's games, hosted by the mother hub; the owner's
	match = requestMatch('POST', '/api/sessions/:id/arcade/host', request);
	if (match) {
		if (!identity.owner) return new Response("Hosting is the owner's", { status: 403 });

		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		// On purpose (again): a game forgotten in the hub comes back. It runs on after the answer, since a first build
		// takes longer than a request may; the page follows it in the arcade's hosting
		if (!startHosting(record.cwd, projectOf(record.cwd))) return new Response('Already updating', { status: 409 });

		return Response.json({ started: true }, { status: 202 });
	}

	match = requestMatch('POST', '/api/sessions/:id/answer', request);
	if (match) {
		if (!may(identity, 'talk', match.id))
			return new Response('Your invite does not include answering Claude', { status: 403 });

		const session = runningSession(match.id);
		const { question, key, text } = await request.json();

		// Whether this session may start another takes what typing into it takes: the new session runs on the machine
		// as the owner's, as anything Claude is let run from here does
		if (startAsking(match.id)?.question === String(question)) {
			if (!may(identity, 'type', match.id))
				return new Response('Starting a session takes an invite that types into this one', { status: 403 });
			if (!answerStart(match.id, String(question), String(key), identity.owner ? await ownerName() : identity.name))
				return new Response('That is no longer asked', { status: 409 });

			return new Response(null, { status: 204 });
		}
		// Trusting a folder lets what's in it run, as does each other thing asked before a session starts
		if (session?.startQuestion()?.question === String(question) && !may(identity, 'type', match.id))
			return new Response('Answering this takes an invite that types into the session', { status: 403 });

		const words = typeof text === 'string' ? text.trim().slice(0, 4000) : '';

		if (!session?.answer(String(question), String(key), words || undefined))
			return new Response('Claude is no longer asking that', { status: 409 });

		return new Response(null, { status: 204 });
	}

	// Where a prompt belongs: a session it carries on, or a new one (in which project, unless one is given)
	if (requestMatch('POST', '/api/prompt-home', request)) {
		const { prompt, project } = await request.json();

		if (!String(prompt ?? '').trim()) return new Response('Say what Claude should do', { status: 400 });
		if (project && !projectPath(project)) return new Response('Unknown project', { status: 404 });

		const home = await findHome({
			prompt: String(prompt).trim(),
			project,
			identity,
			remotes: await mayListRemotes(identity),
		});

		return home ? Response.json(home) : new Response("Haiku couldn't place it just now", { status: 502 });
	}

	// This server's sessions a prompt might carry on, for another server placing one (what it has been about lately)
	match = requestMatch('GET', '/api/prompt-candidates', request);
	if (match) {
		if (match.project && !projectPath(match.project)) return Response.json([]);

		return Response.json(await localCandidates({ project: match.project, identity }));
	}

	// A prompt for a session, typed in once its prompt box is free (taken back up first if it isn't running)
	match = requestMatch('POST', '/api/sessions/:id/prompt', request);
	if (match) {
		if (!may(identity, 'talk', match.id))
			return new Response('Your invite does not include talking to Claude', { status: 403 });

		const { text, hold } = await request.json();

		if (!String(text ?? '').trim()) return new Response('Nothing to send', { status: 400 });
		if (!(await openSession(match.id))) return new Response('Session not found', { status: 404 });

		// A question for the player still open with a field for words takes them as its answer (the inbox types them
		// there), so Claude reads them as what was said to what it asked rather than as a question refused, and learns
		// nothing from it about asking. One with no such field is turned away, so the words go in as the next prompt
		// rather than waiting behind it.
		const running = runningSession(match.id);
		const asked = running?.asking();
		const turnedAway = Boolean(asked && !asked.typing && running.dismiss(asked.question));

		if (turnedAway) await delay(DISMISS_SETTLE_MS);

		// { id } while it's still waiting to be typed in, so it can be taken back; null once it has been
		return Response.json({
			id: await askClaude(match.id, { prompt: String(text).trim(), hold: hold === true && !turnedAway }),
		});
	}

	// A prompt taken back before it was typed in: not once Claude has it
	match = requestMatch('DELETE', '/api/sessions/:id/prompt/:message', request);
	if (match) {
		if (!may(identity, 'talk', match.id))
			return new Response('Your invite does not include talking to Claude', { status: 403 });

		if (!(await cancelAsk(match.id, match.message))) return new Response('Claude has it already', { status: 409 });

		return new Response(null, { status: 204 });
	}

	// A tour of what happened since a time (or lately), for anyone in the session: Haiku tells it, on the owner's login
	match = requestMatch('POST', '/api/sessions/:id/catch-up', request);
	if (match) {
		if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });

		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		const { since } = await request.json();
		const { decisions } = await sessionDecisions(match.id, record.cwd).catch(() => ({ decisions: [] }));
		const tour = await catchUp(match.id, record.cwd, { since: Number(since) || undefined, decisions });

		return tour ? Response.json(tour) : new Response("Haiku couldn't tell it just now", { status: 502 });
	}

	// The conversation's size, whether Claude's cache still holds it, and what it has cost: the owner's usage
	match = requestMatch('GET', '/api/sessions/:id/meter', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner sees what a session costs', { status: 403 });

		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		// With when it's kept warm until, which each real prompt moves on, and whether it keeps going besides
		return Response.json({
			meter: await meterOf(match.id, record.cwd),
			warmUntil: warmUntil(match.id),
			lifetime: lifetimeOf(match.id),
		});
	}

	// How long the session lasts, changed: kept warm, going or fabled (whose pings and nudges spend the owner's usage),
	// short-lived, or ordinary
	match = requestMatch('PUT', '/api/sessions/:id/lifetime', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner sets how long a session lasts', { status: 403 });

		const { lifetime } = await request.json();

		if (!LIFETIMES.includes(lifetime))
			return new Response('Ordinary, warm, to-go, going, fabled or brief', { status: 400 });
		if (WARM_LIFETIMES.includes(lifetime) && !runningSession(match.id))
			return new Response('Only a running session stays warm, keeps going or is fabled', { status: 409 });

		return Response.json({
			lifetime: await switchLifetime(match.id, lifetime),
			warmUntil: warmUntil(match.id),
			switched: lastSwitch(match.id),
		});
	}

	// After a usage limit: carry on now ('now'), once it resets ('reset'), or stop waiting for that ('cancel')
	// Claude started over in the same conversation: ended and resumed, so it reads its settings and instructions
	// again, and a hung one comes back. The owner's: it ends whatever Claude was doing.
	// Switching a session into the arcade or out of it ({ on, reading }): Claude starts again in the same conversation,
	// with the arcade's rules and settings or without them
	match = requestMatch('POST', '/api/sessions/:id/arcade', request);
	if (match) {
		if (!may(identity, 'type', match.id)) return new Response('Switching the arcade takes Pair', { status: 403 });
		if (!(await sessionRecord(match.id))) return new Response('Session not found', { status: 404 });

		const { on, reading } = await request.json().catch(() => ({}));

		if (reading !== undefined && !READING[reading])
			return new Response(`Pick how Claude writes to them: ${Object.keys(READING).join(', ')}`, { status: 400 });
		await setArcadeMode(match.id, { on, reading });
		if (runningSession(match.id)) {
			await stopSession(match.id);
			if (!(await openSession(match.id))) return new Response('Claude could not be started again', { status: 502 });
		}

		return new Response(null, { status: 204 });
	}

	match = requestMatch('POST', '/api/sessions/:id/restart', request);
	if (match) {
		if (!identity.owner) return new Response("Restarting Claude is the owner's", { status: 403 });
		if (!(await sessionRecord(match.id))) return new Response('Session not found', { status: 404 });

		await stopSession(match.id);

		const session = await openSession(match.id);

		return session
			? new Response(null, { status: 204 })
			: new Response('Claude could not be started again', { status: 502 });
	}

	match = requestMatch('POST', '/api/sessions/:id/continue', request);
	if (match) {
		if (!may(identity, 'talk', match.id))
			return new Response('Your invite does not include carrying on', { status: 403 });

		const { when } = await request.json();

		if (!(await continueSession(match.id, runningSession(match.id), when)))
			return new Response("Claude can't take it now: it's busy, asking something, or something is typed", {
				status: 409,
			});

		return new Response(null, { status: 204 });
	}

	// Everything the project's sessions made, as one list
	match = requestMatch('GET', '/api/projects/:project/artifacts', request);
	if (match) {
		if (!projectPath(match.project)) return new Response('Unknown project', { status: 404 });

		return Response.json(await projectArtifacts(match.project));
	}

	// Every link the project's sessions brought up, as one list; pinned and hidden for the project
	match = requestMatch('GET', '/api/projects/:project/links', request);
	if (match) {
		if (!projectPath(match.project)) return new Response('Unknown project', { status: 404 });

		return Response.json(await projectLinks(match.project, { withHidden: match.all === '1' }));
	}

	match = requestMatch('POST', '/api/projects/:project/links/mark', request);
	if (match) {
		const { url, pinned, hidden } = await request.json();

		if (typeof url !== 'string') return new Response('Which link?', { status: 400 });
		await markProjectLink(match.project, url, { pinned, hidden });

		return new Response(null, { status: 204 });
	}

	match = requestMatch('GET', '/api/projects/:project/sessions', request);
	if (match) {
		const cwd = projectPath(match.project);

		if (!cwd) return new Response('Unknown project', { status: 404 });

		return sessionPage(await listProjectSessions(cwd, identity), match, 50);
	}

	// Where a new session could go: the main checkout and the worktrees inside the project, with what runs in each
	match = requestMatch('GET', '/api/projects/:project/checkouts', request);
	if (match) {
		const cwd = projectPath(match.project);

		if (!(await isFolder(cwd))) return new Response('Unknown project', { status: 404 });

		return Response.json({ checkouts: await checkoutsOf(cwd, runningFolders()) });
	}

	// What deleted sessions' signals say, read together, with what tidy-ups and the sweep did: the owner's, as the
	// sessions were
	if (requestMatch('GET', '/api/signals', request)) {
		if (!identity.owner) return new Response("Only the owner reads the sessions' signals", { status: 403 });

		return Response.json(await signalsSummary());
	}

	// A short-lived session that goes over the project's sessions, worktrees and branches with the owner, and cleans
	// up what's done: deleting is the owner's, so tidying is too
	match = requestMatch('POST', '/api/projects/:project/tidy', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner tidies a project', { status: 403 });

		const cwd = projectPath(match.project);

		if (!(await isFolder(cwd))) return new Response('Unknown project', { status: 404 });

		const id = await tidyOnce(
			`project ${match.project}`,
			async () => {
				const sessions = await listProjectSessions(cwd, identity);
				const open = await openWorkFor(sessions.slice(0, LISTED));
				const brief = tidyBrief({
					project: match.project,
					cwd,
					sessions,
					checkouts: await checkoutsOf(cwd, runningFolders()),
					open,
					lookBack: tidyLookBack(await signalsSummary()),
				});
				const started = await startWith(cwd, brief, { mode: 'brief', identity, project: match.project });

				await noteTidy(tidyRun(started, [match.project], sessions, open)).catch(() => {});

				return started;
			},
			{ isRunning: id => Boolean(runningSession(id)) },
		);

		return Response.json({ id });
	}

	// The owner's pull request watch, in a session of the machine's own as a ship-wide tidy-up is: what it knows, and
	// turning it on or off, or naming the accounts whose words aren't feedback ({ on } or { ignore })
	if (requestMatch('GET', '/api/watch', request)) {
		if (!identity.owner) return new Response('Only the owner reads the pull request watch', { status: 403 });

		return Response.json(await withSessionGone(pullRequestWatch.watchState()));
	}
	// Every watch as it stands: those built in, then those defined in ~/.config/paude/watches
	if (requestMatch('GET', '/api/watches', request)) {
		if (!identity.owner) return new Response('Only the owner reads the watches', { status: 403 });

		return Response.json(
			await Promise.all([
				...builtInWatches.map(watch => withSessionGone(watch.watchState())),
				...(await listDefinitions()).map(async ({ name }) => withSessionGone(await definedState(name))),
			]),
		);
	}
	// A new watch, described: a session that writes it with the person. It turns nothing on
	if (requestMatch('POST', '/api/watches', request)) {
		if (!identity.owner) return new Response('Only the owner sets the watches', { status: 403 });

		const { describe } = await request.json();

		if (typeof describe !== 'string' || !describe.trim()) return new Response('Say what to watch', { status: 400 });

		const defined = (await listDefinitions()).map(({ name }) => name);
		const brief = newWatchBrief(describe, {
			folder: definitionsFolder(),
			taken: [...BUILT_IN, ...WATCH_WORDS, ...defined],
		});

		try {
			return Response.json({ id: await startWith(os.homedir(), brief, { identity, project: null }) });
		} catch (error) {
			if (error instanceof ClaudeLoggedOut) return new Response(error.message, { status: 409 });
			throw error;
		}
	}
	match = requestMatch('POST', '/api/watches/:name', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner sets the watches', { status: 403 });

		const { on, set, run, ignore, follow, unfollow } = await request.json();
		const { name } = match;
		const own = builtInNamed(name);

		if (own && (set || run || follow || unfollow))
			return new Response(
				`The ${name} watch is built in: it has no values to set, checks to run or sessions to follow`,
				{
					status: 400,
				},
			);

		try {
			if (own) return Response.json(await setBuiltIn(identity, own, { on, ignore }));
			if (set) await setValue(name, set.key, String(set.value ?? ''));
			if (run) {
				const ran = await runNow(name, run);

				if (ran.busy) return new Response(`The ${run} check of the ${name} watch is running already`, { status: 409 });
			}
			if (follow || unfollow) {
				const id = String(follow ?? unfollow);

				if (follow && !(await sessionRecord(id))) return new Response(`No session here is ${id}`, { status: 404 });
				if (follow && watchOfSession(id))
					return new Response("That's a watch's own session: following it would wake the watch without end", {
						status: 400,
					});

				return Response.json(await setFollowing(name, id, Boolean(follow)));
			}
			if (on === false) return Response.json(await definedOff(name));
			if (on === true)
				return Response.json(
					await definedOn(identity, name, {
						start: (brief, setup) => startWith(os.homedir(), brief, { identity, project: null, setup, mode: 'warm' }),
					}),
				);

			return Response.json(await definedState(name));
		} catch (error) {
			if (error instanceof ClaudeLoggedOut) return new Response(error.message, { status: 409 });

			return new Response(error.message, { status: 400 });
		}
	}
	if (requestMatch('POST', '/api/watch', request)) {
		if (!identity.owner) return new Response('Only the owner sets the pull request watch', { status: 403 });

		const { on, ignore } = await request.json();

		try {
			return Response.json(await setBuiltIn(identity, pullRequestWatch, { on, ignore }));
		} catch (error) {
			if (error instanceof GitError || error instanceof ClaudeLoggedOut)
				return new Response(error.message, { status: 409 });
			throw error;
		}
	}

	// The same over every project on this machine at once, in a session of the machine's own: in its home folder, in no
	// project
	if (requestMatch('POST', '/api/tidy', request)) {
		if (!identity.owner) return new Response('Only the owner tidies the ship', { status: 403 });

		const id = await tidyOnce(
			'ship',
			async () => {
				const sessions = await listAllSessions(identity);
				const projects = (
					await Promise.all(
						(await listProjects()).map(async project => {
							const cwd = projectPath(project);

							return (
								(await isFolder(cwd)) && {
									project,
									cwd,
									sessions: sessions.filter(session => session.project === project),
									checkouts: await checkoutsOf(cwd, runningFolders()),
								}
							);
						}),
					)
				).filter(Boolean);
				const listed = projects.flatMap(project => project.sessions.slice(0, SHIP_LISTED));
				const open = await openWorkFor(listed);
				const brief = tidyShipBrief({
					machine: await serverName(),
					projects,
					open,
					lookBack: tidyLookBack(await signalsSummary()),
				});
				const started = await startWith(os.homedir(), brief, { mode: 'brief', identity, project: null });

				await noteTidy(
					tidyRun(
						started,
						projects.map(({ project }) => project),
						projects.flatMap(project => project.sessions),
						open,
					),
				).catch(() => {});

				return started;
			},
			{ isRunning: id => Boolean(runningSession(id)) },
		);

		return Response.json({ id });
	}

	// `checkout` is { join: name } for a worktree in the project, { create: name } for a new one (with `from`, on
	// that branch, ref or pull request), or absent for the project folder itself
	// A new arcade game: a project from the game scaffold, its session started on the opening prompt, and its dev server
	// run as the project's task so the arcade page has the game to show. Streamed, as a worktree's creation is.
	if (requestMatch('POST', '/api/arcade', request)) {
		const asked = await request.json();
		const { name, idea, model } = asked;
		// Whoever makes it is who builds it, by the name they go by here (the owner's, or their invite's); a game maker
		// writes as their invite says, whatever's sent
		const player = identity.owner ? await ownerName() : identity.name;
		const reading = identity.maker ? identity.reading : asked.reading;
		const named = Boolean(String(name ?? '').trim());

		return creatingSession(
			async onOutput => ({
				folder: (await createArcadeProject({ name, idea, player, reading }, onOutput)).folder,
			}),
			openingPrompt({ title: workingTitle({ name, idea }), named, idea, player: String(player ?? '').trim() }),
			{
				model,
				identity,
				started: async (id, folder) => {
					// The game is theirs from here on: its session joins the ones their invite reaches
					if (identity.maker) await addMakerGame(identity.inviteId, id);

					await runTask(id, folder, 'package.json:dev').catch(error => log.error('The game could not start', error));
					// Not awaited: the session's first screen takes a moment, and the answer is sent the moment it asks
					acceptTrust(runningSession(id)).catch(() => {});
				},
			},
		);
	}

	// A game maker's games, one session each, newest first: what each is called and whether it's running now
	if (requestMatch('GET', '/api/arcade/mine', request)) {
		if (!identity.maker) return Response.json([]);

		const games = await Promise.all(
			identity.sessionIds.map(async id => {
				const record = await sessionRecord(id);
				const arcade = record && (await arcadeOf(record.cwd));

				return arcade && { id, title: arcade.title, made: arcade.made ?? null, running: Boolean(runningSession(id)) };
			}),
		);

		return Response.json(games.filter(Boolean).sort((a, b) => String(b.made).localeCompare(String(a.made))));
	}

	match = requestMatch('POST', '/api/projects/:project/sessions', request);
	if (match) {
		const cwd = projectPath(match.project);
		const { text, checkout, mode, model, arcade } = await request.json();

		if (!(await isFolder(cwd))) return new Response('Unknown project', { status: 404 });

		if (checkout && 'create' in checkout) {
			const start = checkout.from ? startingPoint(checkout.from) : undefined;

			if (start === null)
				return new Response('Start it from a branch, tag, commit or pull request number.', { status: 400 });

			const name = checkout.create?.trim() || (start ? worktreeNameFrom(start) : worktreeNameFor(text));

			if (!validWorktreeName(name))
				return new Response('Name it with letters, digits, dots, dashes and underscores (up to 64).', { status: 400 });

			return creatingSession(
				async onOutput => {
					const folder = await createWorktree(cwd, match.project, name, { start, onOutput });

					return { folder, files: start?.pr ? await pullRequestStartFiles(folder, start.pr, { onOutput }) : [] };
				},
				text,
				{ mode, model, identity, project: match.project, arcade },
			);
		}

		let folder = cwd;

		if (checkout?.join) {
			const joined = (await checkoutsOf(cwd))?.find(found => !found.main && found.path === checkout.join);

			if (!joined) return new Response('That worktree is gone.', { status: 404 });
			await joinWorktree(joined.path, match.project);
			folder = joined.path;
		}

		// Started in the arcade with nothing said: Claude opens it, saying hello and asking what to do (the arcade has no
		// terminal for a trust question, so that's answered for it)
		const inArcade = arcade === false ? false : Boolean(arcade) || (await isArcade(folder));
		const opening =
			inArcade && !text?.trim() ? adoptedOpeningPrompt({ title: basename(folder), player: await ownerName() }) : text;
		const id = await startWith(folder, opening, { mode, model, identity, project: match.project, arcade });

		if (inArcade) acceptTrust(runningSession(id)).catch(() => {});

		return Response.json({ id });
	}

	// A project's sessions starting in the arcade by default ({ reading }), or not (DELETE): a project that was here before
	// gets the arcade's marker and rules (its own settings and README untouched, paude's files kept out of its git status),
	// or loses them again. A game paude made is always in the arcade.
	match = requestMatch('POST', '/api/projects/:project/arcade', request);
	if (match) {
		if (!identity.owner) return new Response("A project's arcade default is the owner's", { status: 403 });

		const cwd = projectPath(match.project);

		if (!(await isFolder(cwd))) return new Response('Unknown project', { status: 404 });

		const { reading = 'reading' } = await request.json().catch(() => ({}));

		try {
			return Response.json(await adoptArcade(cwd, { player: await ownerName(), reading }));
		} catch (error) {
			if (error instanceof ArcadeError) return new Response(error.message, { status: 400 });
			throw error;
		}
	}

	match = requestMatch('DELETE', '/api/projects/:project/arcade', request);
	if (match) {
		if (!identity.owner) return new Response("A project's arcade default is the owner's", { status: 403 });

		const cwd = projectPath(match.project);

		if (!(await isFolder(cwd))) return new Response('Unknown project', { status: 404 });
		if (!(await releaseArcade(cwd))) return new Response('A game paude made stays in the arcade', { status: 400 });

		return new Response(null, { status: 204 });
	}

	// Who's in the session now: each page or terminal attached and each game reading its feed, under the name they go
	// by, where from, their role and the invite they came in on (none for the owner), and which of them it's sized for
	match = requestMatch('GET', '/api/sessions/:id/people', request);
	if (match) {
		const session = runningSession(match.id);
		const here = session
			? [...session.clients, ...session.readers.values()].map(client => ({
					name: client.name,
					device: client.label,
					role: client.role,
					reading: client.kind === 'feed',
					driving: client === session.driver,
					invite: (client.identity ?? client.socket?.data.identity)?.inviteId ?? null,
				}))
			: [];

		return Response.json({ here });
	}

	match = requestMatch('GET', '/api/sessions/:id/attach', request);
	if (match) {
		const session = await openSession(match.id);

		if (!session) return new Response('Session not found', { status: 404 });

		// undefined tells the router the request was answered by the upgrade
		const upgraded = server.upgrade(request, {
			data: { route: 'attach', sessionId: session.id, credential: credentialOf(request) },
		});

		return upgraded ? undefined : new Response('WebSocket upgrade failed', { status: 400 });
	}

	// A session's own side terminal, or one on the project's page, in its folder or the worktree picked there
	match = placeMatch('GET', '/shell', request);
	if (match) {
		if (!may(identity, 'type', match.id))
			return new Response('Your invite does not include a terminal', { status: 403 });

		const cwd = await placeFolder(match);

		if (!cwd) return placeMissing(match);

		const upgraded = server.upgrade(request, {
			data: {
				route: 'shell',
				sessionId: match.id,
				mark: placeMark(match, cwd),
				cwd,
				credential: credentialOf(request),
			},
		});

		return upgraded ? undefined : new Response('WebSocket upgrade failed', { status: 400 });
	}

	match = requestMatch('GET', '/api/sessions/:id/turns', request);
	if (match) {
		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		const { cwd } = record;

		return Response.json({ turns: await sessionTurns(match.id, cwd), busy: Boolean(runningSession(match.id)?.busy) });
	}

	match = requestMatch('POST', '/api/sessions/:id/fork', request);
	if (match) {
		const { upToMessageId } = await request.json();
		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		const { cwd } = record;
		if (typeof upToMessageId !== 'string') return new Response('Which message to fork after?', { status: 400 });

		const { sessionId } = await forkSession(match.id, { dir: cwd, upToMessageId });

		forgetStoredSessions();

		await watchProjectIfNew(identity, projectOf(cwd));

		return Response.json({ id: sessionId });
	}

	// One in use (working, asking, someone attached) only with ?force=1: deleting it ends what's going on in it.
	// ?session=<id> when Claude in that session deletes it (paude delete), which its signals keep.
	match = requestMatch('DELETE', '/api/sessions/:id', request);
	if (match) {
		const search = new URL(request.url).searchParams;
		const from = search.get('session');
		const removed = await removeSession(match.id, {
			force: search.get('force') === '1',
			by: from && /^[\w-]{1,64}$/.test(from) ? `session ${from}` : 'person',
		});

		if (removed === null) return new Response('Session not found', { status: 404 });
		if (removed.inUse) return new Response(`In use: ${removed.inUse}`, { status: 409 });

		return removed.released ? Response.json(removed.released) : new Response(null, { status: 204 });
	}

	// Put away, or brought back: several at once, by the owner, as deleting is
	match = requestMatch('POST', '/api/sessions/archive', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner archives sessions', { status: 403 });

		const { ids, archived } = await request.json().catch(() => ({}));

		if (!Array.isArray(ids) || !ids.every(id => typeof id === 'string') || typeof archived !== 'boolean')
			return new Response('Which sessions, and archived or not?', { status: 400 });

		await setArchived(ids, archived);

		return new Response(null, { status: 204 });
	}

	// Two sessions changing the same file, settled by the owner: { with: the other, how: 'leave' or 'split' }, this one
	// the one that leaves the file or moves
	match = requestMatch('POST', '/api/sessions/:id/clash', request);
	if (match) {
		if (!identity.owner) return new Response('Only the owner settles a clash', { status: 403 });

		return settleClash(match.id, await request.json().catch(() => ({})));
	}

	// An empty name goes back to the automatic one
	match = requestMatch('PUT', '/api/sessions/:id/name', request);
	if (match) {
		const { name } = await request.json();
		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		await pinName(match.id, name);
		runningSession(match.id)?.broadcastPresence();

		return new Response(null, { status: 204 });
	}

	match = requestMatch('GET', '/api/sessions/:id', request);
	if (match) {
		const record = await sessionRecord(match.id);

		if (!record) return new Response('Session not found', { status: 404 });

		const { cwd, running, title } = record;

		return Response.json({
			id: match.id,
			project: projectOf(cwd),
			live: Boolean(running),
			arcade: (await isArcadeSession(match.id, cwd)) || undefined,
			watch: (identity.owner && watchOfSession(match.id)) || undefined,
			title,
			hue: sessionHue(match.id),
			pinned: Boolean(pinnedName(match.id)),
			startFailure: running ? undefined : startFailureOf(match.id),
			warmUntil: identity.owner ? warmUntil(match.id) : undefined,
			lifetime: lifetimeOf(match.id),
			switched: identity.owner ? lastSwitch(match.id) : undefined,
			...activitySummary(identity, match.id, {
				running: Boolean(running),
				busy: running?.busy,
				project: projectOf(cwd),
			}),
		});
	}

	return null;
};

export default sessionsRoutes;
