import * as requests from '@vanilla-bean/components';

import { readProgress } from '../shared/progress';
import { searchParameters } from '../shared/searchQuery';

// Sessions on another paude, by id, and its address: their routes go through this one's relay to it, on this
// machine's login there, so their panels work as this server's own sessions' do
const elsewhere = new Map();

export const sessionElsewhere = (id, url) => (url ? elsewhere.set(id, url) : elsewhere.delete(id));

const sessionBase = id => (elsewhere.has(id) ? `/api/remotes/at/${encodeURIComponent(elsewhere.get(id))}` : '');

// Where a session's socket is opened from this page: this server, or this server's relay to the one that has it
export const sessionOrigin = id => `${window.location.origin}${sessionBase(id)}`;

// The other paude a session is on, by its address, or null for one of this paude's own
export const sessionRemote = id => elsewhere.get(id) ?? null;

const routed =
	method =>
	(path, options = {}) =>
		method(
			path.startsWith('/api/sessions/:id') && options.urlParameters?.id
				? `${sessionBase(options.urlParameters.id)}${path}`
				: path,
			options,
		);
const [GET, POST, PUT, PATCH, DELETE] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(name => routed(requests[name]));

// The machine a place is on, by its relay: this paude's (''), or another's through this one
const machineBase = remote => (remote ? `/api/remotes/at/${encodeURIComponent(remote)}` : '');

// Where the files, Git and Tasks panels and the side terminal work: a session, by its id, a project's page, as
// { project, checkout } (a worktree's path, or none for the project folder), or a machine's home folder, as
// { machine: true, remote } (another paude's address, or none for this one). Answers a request's url and options.
const placed = (place, rest, { urlParameters, searchParameters: search, ...options } = {}) => {
	if (place?.machine)
		return [
			`${machineBase(place.remote)}/api/machine${rest}`,
			{ ...options, urlParameters, ...(search && Object.keys(search).length && { searchParameters: search }) },
		];

	const project = typeof place === 'object';
	const query = { ...search, ...(project && place.checkout && { checkout: place.checkout }) };

	return [
		project ? `/api/projects/:project${rest}` : `/api/sessions/:id${rest}`,
		{
			...options,
			urlParameters: { ...urlParameters, ...(project ? { project: place.project } : { id: place }) },
			...(Object.keys(query).length && { searchParameters: query }),
		},
	];
};

// The session a place is, or undefined for a project's page, which has none of a session's own work
export const sessionOf = place => (typeof place === 'string' ? place : undefined);

// A place as a word, to keep things under: a session's id as it is
export const placeKey = place =>
	sessionOf(place) ?? (place.machine ? `machine:${place.remote ?? ''}` : `${place.project}:${place.checkout ?? ''}`);

// The same, as an address to open or fetch directly
export const placeUrl = (place, rest, search) => {
	const [url, { urlParameters, searchParameters: query }] = placed(place, rest, { searchParameters: search });
	const path = url.replace(/:(\w+)/g, (_, name) => encodeURIComponent(urlParameters?.[name]));

	const base = sessionOf(place) ? sessionBase(place) : '';

	return query ? `${base}${path}?${new URLSearchParams(query)}` : `${base}${path}`;
};

// { authenticated, passwordSet, identity, name }
export const getAuth = async () => await GET('/api/auth', { invalidateAfter: 0 });

export const login = async password => await POST('/api/login', { body: { password } });

export const logout = async () => await POST('/api/logout');

// An invite link's token; { sessionId } it was made for
export const joinInvite = async token => await POST('/api/join', { body: { token } });

export const redeemHandoff = async code => await POST('/api/handoff/redeem', { body: { code } });

// { link } that opens this paude on a phone, logged in, at `to` (/sessions/<id> and the like)
export const phoneLink = async to => await POST('/api/phone-link', { body: { to } });

export const getProjects = async options =>
	await GET('/api/projects', { apiId: 'projects', invalidateAfter: 0, ...options });

export const getRecentSessions = async options =>
	await GET('/api/sessions', { apiId: 'recentSessions', invalidateAfter: 0, ...options });

export const getProjectSessions = async (project, options) =>
	await GET('/api/projects/:project/sessions', {
		apiId: ['sessions', project],
		invalidateAfter: 0,
		urlParameters: { project },
		...options,
	});

export const getCheckouts = async project =>
	await GET('/api/projects/:project/checkouts', { urlParameters: { project }, invalidateAfter: 0 });

// mode: 'warm' (kept warm), 'going' (kept warm and nudged on), 'fabled' (kept going by a Fable monitor), 'brief'
// (short-lived), or nothing for an ordinary session;
// model: one of shared/models' MODEL_NAMES, or nothing for the default
// A project's sessions starting in the arcade by default (reading: one of shared/arcade's READING keys), or not (null)
export const setProjectArcade = async (project, reading) =>
	reading
		? await POST('/api/projects/:project/arcade', {
				urlParameters: { project },
				body: { reading },
				invalidates: ['projects'],
			})
		: await DELETE('/api/projects/:project/arcade', { urlParameters: { project }, invalidates: ['projects'] });

export const createSession = async (project, text, checkout, mode, model, arcade) =>
	await POST('/api/projects/:project/sessions', {
		urlParameters: { project },
		body: { text, checkout, mode, model, ...(arcade !== undefined && { arcade }) },
		invalidates: [['sessions', project]],
	});

// Every project on this machine gone over at once: { id }
export const tidyMachine = async () => await POST('/api/tidy', { invalidates: [['sessions']] });

// Every watch on this paude, or on another (`remote`, its address) by way of this one, those built in first: whether
// each is on, what it found and its settings
export const getWatches = async remote => await GET(`${remoteBase(remote)}/api/watches`, { invalidateAfter: 0 });

// A new watch there from a description, in a session that writes it with the person: { id }
export const describeWatch = async (describe, remote) =>
	await POST(`${remoteBase(remote)}/api/watches`, { body: { describe } });

// { on }, { set: { key, value } } or, for the pull request watch, { ignore }: the whole list of logins
export const setWatch = async (name, body, remote) =>
	await POST(`${remoteBase(remote)}/api/watches/${encodeURIComponent(name)}`, { body });

// What deleted sessions' signals say, read together, with what tidy-ups and the sweep did
export const getSignals = async () => await GET('/api/signals', { invalidateAfter: 0 });

// A tidy-up on another server, of `project` there or of all of them: { id } there
export const tidyRemote = async (url, project) => await POST('/api/remotes/tidy', { body: { url, project } });

export const tidyProject = async project =>
	await POST('/api/projects/:project/tidy', { urlParameters: { project }, invalidates: [['sessions', project]] });

export const getSession = async id => await GET('/api/sessions/:id', { urlParameters: { id }, invalidateAfter: 0 });

export const getInvites = async sessionId =>
	await GET('/api/sessions/:id/invites', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const createInvite = async (sessionId, invite) =>
	await POST('/api/sessions/:id/invites', { urlParameters: { id: sessionId }, body: invite });

// Under the session's path, so another paude's invites are reached through this one
export const revokeInvite = async (sessionId, invite) =>
	await DELETE('/api/sessions/:id/invites/:invite', { urlParameters: { id: sessionId, invite } });

// `change`: { role } or { hours }, either or both
export const changeInvite = async (sessionId, invite, change) =>
	await PATCH('/api/sessions/:id/invites/:invite', { urlParameters: { id: sessionId, invite }, body: change });

// A new link for an invite, the old one no longer letting anyone in: { link }
export const renewInviteLink = async (sessionId, invite) =>
	await POST('/api/sessions/:id/invites/:invite/link', { urlParameters: { id: sessionId, invite } });

// Who's in the session now: { here: [{ name, device, role, reading, driving, invite }] }
export const getPeopleHere = async sessionId =>
	await GET('/api/sessions/:id/people', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const listFiles = async place => await GET(...placed(place, '/files', { invalidateAfter: 0 }));

export const getChanges = async place => await GET(...placed(place, '/changes', { invalidateAfter: 0 }));

// `source` is { source: 'changes', path }, { source: 'turn', turn }, { source: 'files', a, b } or { source: 'proposal' }
// The Git panel: `what` is status, log, commit, branches, stashes, blame or repos
export const getGit = async (place, what, search = {}) =>
	await GET(...placed(place, '/git/:what', { urlParameters: { what }, searchParameters: search, invalidateAfter: 0 }));

// Resolves to { ok, output }: git's own words, for the panel to show. Either may name another repository the session
// worked in, by its top, as { repo } in `search`.
export const runGit = async (place, action, body = {}, search = undefined) =>
	await POST(...placed(place, '/git/:action', { urlParameters: { action }, body, searchParameters: search }));

// A machine's paude against what it would pull ({ kind, running, last, head, behind, incoming }), asked of its remote
// again when `fresh`; and updating it, which the installer does there
export const getUpdate = async (place, fresh) =>
	await GET(...placed(place, '/update', { invalidateAfter: 0, ...(fresh && { searchParameters: { fresh: '1' } }) }));

export const startUpdate = async place => await POST(...placed(place, '/update'));

// { turns: [{ id, prompt, at, endedAt, steps: [{ tool, summary, file, ok, output }] }], context: { tokens, model } }
export const getTimeline = async sessionId =>
	await GET('/api/sessions/:id/timeline', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// Whether what changed was tested since: { state, run, edited, said }, or null
export const getVerification = async sessionId =>
	await GET('/api/sessions/:id/verification', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// Symbols: { q } names matching, { name, from } where one is defined, { file } a file's outline
export const getSymbols = async (place, search) =>
	await GET(...placed(place, '/symbols', { searchParameters: search, invalidateAfter: 0 }));

// What the session settled, newest first, and whether each is recorded: { reading, decisions: [{ id, kind, chose,
// rejected, because, asked, at, place, filed, question, looking }] }
export const getDecisions = async sessionId =>
	await GET('/api/sessions/:id/decisions', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const dismissDecision = async (sessionId, id) =>
	await POST('/api/sessions/:id/decisions/dismiss', { urlParameters: { id: sessionId }, body: { id } });

// Typed into Claude once its prompt box is free: write this one down where it belongs
export const writeDownDecision = async (sessionId, id) =>
	await POST('/api/sessions/:id/decisions/write', { urlParameters: { id: sessionId }, body: { id } });

// The person's answer to what filing one into its commit asked them
export const answerDecision = async (sessionId, id, answer) =>
	await POST('/api/sessions/:id/decisions/answer', { urlParameters: { id: sessionId }, body: { id, answer } });

// The links that came up in the session, newest first: [{ url, kind, context, by, count, firstAt, pinned }]
export const getLinks = async sessionId =>
	await GET('/api/sessions/:id/links', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// Across a project's sessions, each link naming the sessions it came up in
export const getProjectLinks = async project =>
	await GET('/api/projects/:project/links', { urlParameters: { project }, invalidateAfter: 0 });

export const markProjectLink = async (project, url, change) =>
	await POST('/api/projects/:project/links/mark', { urlParameters: { project }, body: { url, ...change } });

export const markLink = async (sessionId, url, change) =>
	await POST('/api/sessions/:id/links/mark', { urlParameters: { id: sessionId }, body: { url, ...change } });

// The Tasks panel: { tasks, runs, processes }
export const getTasks = async place => await GET(...placed(place, '/tasks', { invalidateAfter: 0 }));

// A run's summary and what it printed from `from` on
export const getRun = async (place, runId, from = 0) =>
	await GET(
		...placed(place, '/tasks/runs/:run', {
			urlParameters: { run: runId },
			searchParameters: { from },
			invalidateAfter: 0,
		}),
	);

export const runTask = async (place, task) => await POST(...placed(place, '/tasks/run', { body: { task } }));

export const stopRun = async (place, runId) =>
	await POST(...placed(place, '/tasks/runs/:run/stop', { urlParameters: { run: runId } }));

export const setAfterTurn = async (place, task, on) =>
	await POST(...placed(place, '/tasks/after-turn', { body: { task, on } }));

export const stopProcess = async (place, pid) =>
	await POST(...placed(place, '/processes/:pid/stop', { urlParameters: { pid } }));

// { shares: [{ id, name, kind, port, path, auto, url }], origin }
export const getShares = async sessionId =>
	await GET('/api/sessions/:id/shares', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// A share's address with a one-use ticket on it, for a frame on this page when the share is on another paude, which
// this page's frame brings no cookies to: { url }
export const frameShare = async (sessionId, share) =>
	await POST('/api/sessions/:id/shares/:share/frame', { urlParameters: { id: sessionId, share } });

// `share` is { kind: 'port', port } or { kind: 'download' | 'site', path }
export const addShare = async (sessionId, share) =>
	await POST('/api/sessions/:id/shares', { urlParameters: { id: sessionId }, body: share });

export const renameShare = async (sessionId, shareId, name) =>
	await PATCH('/api/sessions/:id/shares/:share', { urlParameters: { id: sessionId, share: shareId }, body: { name } });

export const stopShare = async (sessionId, shareId) =>
	await DELETE('/api/sessions/:id/shares/:share', { urlParameters: { id: sessionId, share: shareId } });

export const getDiffSet = async (place, source) =>
	await GET(...placed(place, '/diffs', { searchParameters: source, invalidateAfter: 0 }));

export const getTurnChanges = async sessionId =>
	await GET('/api/sessions/:id/turn-changes', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// `hash` is the one the file was read with; a 409 answers with the newer text and its hash
export const saveFile = async (place, path, text, hash) =>
	await PUT(...placed(place, '/file', { body: { path, text, hash } }));

// Resolves to { path, listed, hash }: whether git lets the new file show in the listing (a folder never says), and
// the hash of what the file holds: `text`, for an edit begun before the file was there, or nothing
export const createEntry = async (place, path, folder, text) =>
	await POST(...placed(place, '/files', { body: { path, folder, ...(text !== undefined && { text }) } }));

// `action` is move ({ moves: [{ from, to }] }), copy ({ copies }), delete ({ paths }, answering { trash }) or restore
// ({ trash }); a refusal answers with why, as text
export const manageFiles = async (place, action, body) =>
	await POST(...placed(place, '/files/:action', { urlParameters: { action }, body }));

// A file from this computer into the project at `path`; a 409 means something is there, which `replace` writes over
export const uploadFile = async (place, path, file, { replace = false } = {}) => {
	const response = await fetch(placeUrl(place, '/files/upload', { path, ...(replace && { replace: 1 }) }), {
		method: 'PUT',
		body: file,
	}).catch(() => null);

	return { response, body: response?.ok ? await response.json() : await response?.text() };
};

export const readFile = async (place, path) =>
	await GET(...placed(place, '/file', { searchParameters: { path }, responseType: 'text', invalidateAfter: 0 }));

// Every match of a search across the project replaced: { files, replacements }
export const replaceInFiles = async (place, query, options, replacement) =>
	await POST(...placed(place, '/replace', { body: { ...searchParameters(query, options), replacement } }));

// What the session's processes see, and the project's .env files, secrets masked: { variables, files }
export const getEnvironment = async place => await GET(...placed(place, '/environment', { invalidateAfter: 0 }));

export const searchFiles = async (place, query, options) =>
	await GET(
		...placed(place, '/search', {
			searchParameters: searchParameters(query, options),
			responseType: 'text',
			invalidateAfter: 0,
		}),
	);

export const getTurns = async sessionId =>
	await GET('/api/sessions/:id/turns', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const forkSession = async (sessionId, upToMessageId) =>
	await POST('/api/sessions/:id/fork', { urlParameters: { id: sessionId }, body: { upToMessageId } });

// Asked of a person, who confirmed it: in use or not, it goes
// `remote`, another paude's address, deletes it there, through this one
export const deleteSession = async (sessionId, remote) =>
	await DELETE(`${remoteBase(remote)}/api/sessions/:id`, {
		urlParameters: { id: sessionId },
		searchParameters: { force: 1 },
	});

// Two sessions changing the same file, settled: `id` leaves it to the other
export const leaveClash = async (id, other, remote) =>
	await POST(`${remoteBase(remote)}/api/sessions/:id/clash`, {
		urlParameters: { id },
		body: { with: other, how: 'leave' },
	});

// Or `id` moves to a worktree of its own, whose making can take minutes: { id, worktree } or { error }
export const splitClash = async (id, other, remote) => {
	const response = await fetch(`${remoteBase(remote)}/api/sessions/${encodeURIComponent(id)}/clash`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ with: other, how: 'split' }),
	}).catch(() => null);

	if (!response) return { error: 'Could not reach the server.' };
	if (!response.ok) return { error: await response.text() };
	// Its page, from a paude too old to split them
	if (!response.headers.get('content-type')?.includes('ndjson')) return { error: 'its paude needs an update first.' };

	return readProgress(response, () => {});
};

// The key a browser's push subscription is made with: { key }
export const getPushKey = async () => await GET('/api/push', { invalidateAfter: 0 });
export const addPush = async subscription => await POST('/api/push', { body: subscription });

// Out of the lists, or back in: several at once
export const archiveSessions = async (ids, archived) =>
	await POST('/api/sessions/archive', { body: { ids, archived } });

export const nameSession = async (sessionId, name) =>
	await PUT('/api/sessions/:id/name', { urlParameters: { id: sessionId }, body: { name } });

export const rawFileUrl = (place, path, { download = false } = {}) =>
	placeUrl(place, '/raw', { path, ...(download && { download: 1 }) });

// A file a session made, served as it is; through the relay when the session is on another paude
export const artifactUrl = (sessionId, path, { download = false } = {}) =>
	placeUrl(sessionId, '/artifact', { path, ...(download && { download: 1 }) });

// A file a session made, read to edit: its text, the hash to save over (x-content-hash), and why it can't be saved
// (x-read-only, URI-encoded), if it can't
export const readArtifact = async (sessionId, path) =>
	await GET(
		...placed(sessionId, '/artifact', {
			searchParameters: { path, text: 1 },
			responseType: 'text',
			invalidateAfter: 0,
		}),
	);

// Over the version read (`hash`); a 409 answers with the newer text and its hash, as a project file's save does
export const saveArtifact = async (sessionId, path, text, hash) =>
	await PUT(...placed(sessionId, '/artifact', { body: { path, text, hash } }));

export const getWatching = async () => await GET('/api/watching', { invalidateAfter: 0 });

export const setWatching = async (sessionId, watching) =>
	await PUT('/api/sessions/:id/watch', { urlParameters: { id: sessionId }, body: { watching } });

// What Claude is asking in a session now ({ asking: null } for nothing), and the answer to it, by its number
// What a session said and did from a cursor on (none: from now), for a page following it without its screen
export const getFeed = async (sessionId, after) =>
	await GET('/api/sessions/:id/feed', {
		urlParameters: { id: sessionId },
		...(after !== undefined && { searchParameters: { after } }),
		invalidateAfter: 0,
	});

// A text said by this paude's voice, for the arcade: { audio, words }, or 404 when it has none
export const readAloud = async (sessionId, text) =>
	await POST('/api/sessions/:id/speech', { urlParameters: { id: sessionId }, body: { text } });

// What arcade a session's folder is, for the arcade page: { arcade: { title, player, reading, hosted? } | null, host }
export const getArcade = async sessionId =>
	await GET('/api/sessions/:id/arcade', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const undoArcadeTurn = async sessionId =>
	await POST('/api/sessions/:id/arcade/undo', { urlParameters: { id: sessionId } });

export const hostArcadeGame = async sessionId =>
	await POST('/api/sessions/:id/arcade/host', { urlParameters: { id: sessionId } });

// A recording from the page's microphone, heard by this paude's ear (a session's, or this paude's own for the owner):
// { text }, or 404 when it has none
export const hear = async (sessionId, blob) => {
	const route = sessionId
		? `${sessionBase(sessionId)}/api/sessions/${encodeURIComponent(sessionId)}/hear`
		: '/api/hear';
	const response = await fetch(route, {
		method: 'POST',
		headers: { 'content-type': blob.type || 'audio/webm' },
		body: blob,
	}).catch(() => null);

	return { response, body: response?.ok ? await response.json() : await response?.text() };
};

export const getAsking = async sessionId =>
	await GET('/api/sessions/:id/asking', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// An answer to what Claude asks: an option by its key, or words (`text`) into the question's typing option
export const answerAsking = async (sessionId, question, key, text) =>
	await POST('/api/sessions/:id/answer', {
		urlParameters: { id: sessionId },
		body: { question, key, ...(text && { text }) },
	});

// After a usage limit: 'now', 'reset' (carry on when it resets) or 'cancel' (stop waiting for that)
// Claude ended and resumed in the same conversation, as the owner: its settings read again, a hung one back
// A session switched into the arcade ({ on: true, reading }) or out of it ({ on: false }); Claude starts again in the
// same conversation, with the arcade's rules or without
export const setSessionArcade = async (sessionId, { on, reading }) =>
	await POST('/api/sessions/:id/arcade', {
		urlParameters: { id: sessionId },
		body: { on, ...(reading && { reading }) },
		invalidates: [['sessions']],
	});

export const restartSession = async sessionId =>
	await POST('/api/sessions/:id/restart', { urlParameters: { id: sessionId } });

export const continueAfterLimit = async (sessionId, when) =>
	await POST('/api/sessions/:id/continue', { urlParameters: { id: sessionId }, body: { when } });

// The conversation's size, its cache, and what it has cost ({ meter: null } before Claude's first answer)
export const getMeter = async sessionId =>
	await GET('/api/sessions/:id/meter', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

// A tour of what happened in a session since a time (ms), or lately without one: { overview, stops }
export const catchUpOn = async (sessionId, since) =>
	await POST('/api/sessions/:id/catch-up', { urlParameters: { id: sessionId }, body: { since } });

// A guided tour of code: { file: { path, from, to, focus } } or { diff: source }; { overview, stops, leftOut }
export const tourOf = async (place, subject) => await POST(...placed(place, '/tour', { body: subject }));

// What to open for a few words asked aside: { said, opened: [{ file, line, title } | { diff, title }], dropped }
export const findToOpen = async (sessionId, { ask, viewing, screen }) =>
	await POST('/api/sessions/:id/open-asked', { urlParameters: { id: sessionId }, body: { ask, viewing, screen } });

// Where a prompt belongs: { matches: [{ session, why, meter }], fresh: { project, why } }; project keeps it to one
export const findPromptHome = async (prompt, project) => await POST('/api/prompt-home', { body: { prompt, project } });

// A prompt typed into a session once its prompt box is free (taken back up first if it isn't running)
// hold: one sent while Claude works waits its turn, so it can be taken back (cancelPrompt) until Claude has it
export const sendPrompt = async (sessionId, text, { hold = false } = {}) =>
	await POST('/api/sessions/:id/prompt', { urlParameters: { id: sessionId }, body: { text, hold } });

export const cancelPrompt = async (sessionId, messageId) =>
	await DELETE('/api/sessions/:id/prompt/:message', { urlParameters: { id: sessionId, message: messageId } });

export const sendRemotePrompt = async (url, sessionId, text) =>
	await POST('/api/remotes/prompt', { body: { url, sessionId, text } });

// A new session in a project on another server, in its own folder: { id } there
export const startRemoteSession = async (url, project, text, mode, model) =>
	await POST('/api/remotes/start', { body: { url, project, text, mode, model } });

export const getArtifacts = async sessionId =>
	await GET('/api/sessions/:id/artifacts', { urlParameters: { id: sessionId }, invalidateAfter: 0 });

export const getProjectArtifacts = async project =>
	await GET('/api/projects/:project/artifacts', { urlParameters: { project }, invalidateAfter: 0 });

// How long a session lasts: 'ordinary', 'warm', 'going', 'fabled' or 'brief'; { lifetime, warmUntil }
// `remote`, another paude's address, sets it there, through this one
export const setLifetime = async (sessionId, lifetime, remote) =>
	await PUT(`${remoteBase(remote)}/api/sessions/:id/lifetime`, {
		urlParameters: { id: sessionId },
		body: { lifetime },
	});

// `remote`, another paude's address, adds it there, through this one
export const remoteBase = remote => (remote ? `/api/remotes/at/${encodeURIComponent(remote)}` : '');

// The folders in a folder there (the home folder without one): { path, parent, home, folders: [{ name, project }] }
export const listFolders = async (path, remote) =>
	await GET(`${remoteBase(remote)}/api/folders`, { searchParameters: path ? { path } : {}, invalidateAfter: 0 });

// `create` makes the folder first when it isn't there; without it a folder that isn't there is a 404
export const addFolder = async (path, remote, { create = false } = {}) =>
	await POST(`${remoteBase(remote)}/api/projects`, { body: { path, ...(create && { create }) }, responseType: 'text' });

export const removeFolder = async name => await DELETE('/api/projects/:name', { urlParameters: { name } });

export const setProjectWatching = async (name, watching, remote) =>
	await PUT(`${remoteBase(remote)}/api/projects/:name/watch`, { urlParameters: { name }, body: { watching } });

export const getRemotes = async () => await GET('/api/remotes', { invalidateAfter: 0 });

// What runs on this server, what its Claude can do, and who's watching: { name, tools, sessions, people }
export const getUniverse = async () => await GET('/api/universe', { invalidateAfter: 0 });

// A frame the universe view couldn't draw, for this server's log
export const universeFailed = async ({ message, stack }) =>
	await POST('/api/universe/failed', { body: { message, stack } });

// Read in the universe view: its changes are seen, here or on the server it runs on
export const markSeen = async sessionId => await PUT('/api/sessions/:id/seen', { urlParameters: { id: sessionId } });

export const setRemoteWatching = async (url, sessionId, watching) =>
	await PUT('/api/remotes/watch', { body: { url, sessionId, watching } });

export const markRemoteSeen = async (url, sessionId) => await POST('/api/remotes/seen', { body: { url, sessionId } });

// This machine logged into another paude, by its address and owner password: { url, name }
export const connectRemote = async ({ url, password, name }) =>
	await POST('/api/remotes', { body: { url, password, name }, responseType: 'text' });

export const getRemoteUniverse = async url =>
	await GET('/api/remotes/universe', { invalidateAfter: 0, searchParameters: { url } });

export const getRemoteSessions = async (url, { searchParameters: page }) =>
	await GET('/api/remotes/sessions', { invalidateAfter: 0, searchParameters: { url, ...page } });

// Where to go there: { sessionId } or { project }
export const openRemote = async (url, to) => await POST('/api/remotes/open', { body: { url, ...to } });

// A dropped or pasted file, saved where Claude can read it: { path }
// `base` reaches another paude's session through this one
export const attachFile = async (sessionId, file, base = sessionBase(sessionId)) => {
	const response = await fetch(
		`${base}/api/sessions/${encodeURIComponent(sessionId)}/attachments?name=${encodeURIComponent(file.name)}`,
		{ method: 'POST', body: file },
	);

	return { response, body: response.ok ? await response.json() : await response.text() };
};

// A cabinet's routes are on the paude whose hub it's from: this one, or another (`remote`, its address) by way of this
// one's relay to it

// A mother-hub game's cabinet in the universe's lounge, watched or not
export const setCabinetWatched = async (id, watch, remote) =>
	await PUT(`${remoteBase(remote)}/api/cabinets/:id/watch`, { urlParameters: { id }, body: { watch } });

// A cabinet's game turned on or off, restarted or updated on its hub (`action`: turnOn, turnOff, restart or update);
// answered once it's begun there
export const manageCabinet = async (id, action, remote) =>
	await POST(`${remoteBase(remote)}/api/cabinets/:id/:action`, { urlParameters: { id, action } });

// Where a cabinet's game is played inside paude's page: { url } on the preview listener
export const getCabinetPlay = async (id, remote) =>
	await GET(`${remoteBase(remote)}/api/cabinets/:id/play`, { urlParameters: { id }, invalidateAfter: 0 });

// Where another paude's cabinet is played in a frame on this page, or a tab from it: { url } with a ticket for one use,
// since neither brings that paude's login cookie
export const frameCabinet = async (id, remote) =>
	await POST(`${remoteBase(remote)}/api/cabinets/:id/frame`, { urlParameters: { id } });
