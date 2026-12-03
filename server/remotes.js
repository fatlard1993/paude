import os from 'os';

import { allTokens, normalizeUrl, saveToken, serverNames } from '../shared/credentials';
import { trustedCertificates } from '../shared/certificates';
import { serverApi, serverFetch, serverPage, visitServer } from '../shared/serverClient';
import { getServerId } from './auth';

// The tokens in the paude command's credentials file stay on this server; the browser only gets what they fetch
const remoteServers = async () => {
	const names = await serverNames();

	return Object.entries(await allTokens()).map(([url, token]) => ({
		url,
		token,
		alias: names[url],
	}));
};

// One reached by another address that turns out to be this server is left out
export const listRemotes = async () => {
	const remotes = await Promise.all(
		(await remoteServers()).map(async server => {
			const { serverId, name, watching, sessions, projects, error } = await visitServer(server);

			if (serverId && serverId === getServerId()) return null;

			return {
				url: server.url,
				name: server.alias ?? name ?? new URL(server.url).host,
				...(error ? { error } : { watching, sessions, projects }),
			};
		}),
	);

	return remotes.filter(Boolean);
};

// A link that logs this browser in there and opens a session (or its arcade), a project page, or its home page
export const remoteLink = async (url, { sessionId, arcade, project, home, draft, lifetime }) => {
	const server = (await remoteServers()).find(remote => remote.url === url);
	const to =
		(typeof arcade === 'string' && /^[\w-]+$/.test(arcade) && `/arcade/${arcade}`) ||
		(typeof sessionId === 'string' && /^[\w-]+$/.test(sessionId) && `/sessions/${sessionId}`) ||
		(typeof project === 'string' && project && !project.includes('/') && `/projects/${encodeURIComponent(project)}`) ||
		(home === true && '');

	if (!server || typeof to !== 'string') return null;

	const { code } = await serverApi(server, '/api/handoff', { method: 'POST' });

	// A prompt for the project page to start with, carried in the link since the page there can't read this one's storage
	const forProject = to.startsWith('/projects/');
	const carried = [
		forProject && /^(warm|brief)$/.test(lifetime ?? '') && `/lifetime/${lifetime}`,
		forProject && draft && `/draft/${encodeURIComponent(draft)}`,
	]
		.filter(Boolean)
		.join('');

	return `${server.url}/#/handoff/${code}${to}${carried}`;
};

// A page of a server's sessions (newest first, searched by q), as its /api/sessions answers it; null for a server
// this machine isn't logged into
export const remoteSessions = async (url, { q, filter, project, offset, limit }) => {
	const server = (await remoteServers()).find(remote => remote.url === url);

	if (!server) return null;

	const query = new URLSearchParams(
		Object.entries({ q, filter, project, offset, limit }).filter(([, value]) => value !== undefined),
	);

	return serverPage(server, `/api/sessions?${query}`);
};

// Every other server this machine is logged into as its owner, with the name it goes by: { server, name }
export const ownedRemotes = async () => {
	const visited = await Promise.all(
		(await remoteServers()).map(async server => {
			try {
				const { identity, serverId, name } = await serverApi(server, '/api/auth');

				if (!identity?.owner || serverId === getServerId()) return null;

				return { server, name: server.alias ?? name ?? new URL(server.url).host };
			} catch {
				return null;
			}
		}),
	);

	return visited.filter(Boolean);
};

// A call to one of those servers, as its owner: its JSON, null for no content, and undefined for a server this
// machine isn't logged into
export const remoteServer = async url => (await remoteServers()).find(remote => remote.url === url);

export const remoteApi = async (url, route, init) => {
	const server = await remoteServer(url);

	return server ? serverApi(server, route, init) : undefined;
};

const CONNECT_TIMEOUT_MS = 10_000;

// This machine logged into another paude with its owner password, as `paude login <url>` does, so it joins the
// universe as an engine; the command's default server is left as it was. { name } once done, or { status, error } with
// what to tell the person
export const connectRemote = async ({ url: given, password, name }) => {
	if (typeof given !== 'string' || !given.trim()) return { status: 400, error: 'Give its address' };
	if (typeof password !== 'string' || !password) return { status: 400, error: 'Give its password' };

	let url;

	try {
		url = normalizeUrl(given.trim());
		new URL(url);
	} catch {
		return { status: 400, error: "That isn't an address" };
	}

	const reach = (route, init = {}) =>
		fetch(`${url}${route}`, { ...init, tls: trustedCertificates(), signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS) });
	let response;

	try {
		const auth = await reach('/api/auth');
		const { serverId } = await auth.json().catch(() => ({}));

		if (serverId && serverId === getServerId()) return { status: 400, error: "That's this paude" };

		response = await reach('/api/tokens', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ password, name: os.hostname() }),
		});
	} catch (error) {
		return {
			status: 502,
			error: /CERT|SELF_SIGNED|ALTNAME/.test(error?.code ?? '')
				? "It answered with a certificate this machine doesn't trust"
				: `Nothing answered at ${url}`,
		};
	}

	// Not 401: to the browser that means its own login here has ended
	if (response.status === 401) return { status: 422, error: 'Wrong password' };
	if (response.status === 429)
		return { status: 429, error: `Too many tries; wait ${response.headers.get('retry-after') ?? 'a while'}s` };
	if (!response.ok) return { status: 502, error: `${url} answered ${response.status}; is it a paude?` };

	const { token } = await response.json();

	await saveToken(url, token, name?.trim() || undefined, { makeDefault: false });

	return { url, name: name?.trim() || new URL(url).host };
};

// How long making a game there may take: the scaffold's install, mostly
const ARCADE_TIMEOUT_MS = 10 * 60 * 1000;

// A new arcade game made on another server, as its owner: its streamed answer (what the install prints, then the
// session's id), passed through as it comes; undefined for a server this machine isn't logged into
export const remoteArcade = async (url, body) => {
	const server = await remoteServer(url);

	if (!server) return undefined;

	return serverFetch(server, '/api/arcade', {
		method: 'POST',
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(ARCADE_TIMEOUT_MS),
	});
};

const NAMING_TIMEOUT_MS = 5000;

// Each login with what its server says of itself: { server, name, serverId }, or { server, name, error } for one that
// didn't answer (named by its alias, else its host)
const namedRemotes = () =>
	remoteServers().then(servers =>
		Promise.all(
			servers.map(async server => {
				const host = new URL(server.url).host;

				try {
					const { serverId, name } = await serverApi(server, '/api/auth', {
						signal: AbortSignal.timeout(NAMING_TIMEOUT_MS),
					});

					return { server, name: server.alias ?? name ?? host, serverId };
				} catch (error) {
					return {
						server,
						name: server.alias ?? host,
						error:
							(error.name === 'TimeoutError' && 'not answering') ||
							(error instanceof SyntaxError && 'it answered, but not as a paude') ||
							error.message,
					};
				}
			}),
		),
	);

// What a login can be named by, as `paude update` matches them: its own name here, the name its server gives itself,
// its address, host or hostname, case aside
const callsOf = ({ server, name }) =>
	[server.alias, name, server.url, new URL(server.url).host, new URL(server.url).hostname]
		.filter(Boolean)
		.map(call => call.toLowerCase());

// The other paude this machine is logged into that goes by that name: { server, name }, or { refused } saying why
// there's none
export const remoteNamed = async given => {
	const wanted = given.toLowerCase();
	const aliased = (await remoteServers()).find(server => server.alias?.toLowerCase() === wanted);

	if (aliased) return { server: aliased, name: aliased.alias };

	const named = await namedRemotes();
	const found = named.find(remote => callsOf(remote).includes(wanted));

	if (found?.error) return { refused: `${given} (${found.server.url}) can't be reached: ${found.error}` };
	if (found) return { server: found.server, name: found.name };

	const unreached = named.filter(remote => remote.error).map(remote => `${remote.server.url} (${remote.error})`);
	const known = named.filter(remote => !remote.error).map(remote => remote.name);

	return {
		refused: [
			`This machine isn't logged into a paude called ${given}.`,
			known.length ? `It's logged into ${known.join(', ')}.` : "It isn't logged into any other paude.",
			unreached.length ? `It couldn't reach ${unreached.join(', ')} to learn its name.` : '',
			'`paude login <url>` on this machine logs into another.',
		]
			.filter(Boolean)
			.join(' '),
	};
};

// The login, if this machine has one, to the paude with that id: { server, name }, or null
export const remoteWithId = async serverId =>
	(await namedRemotes()).find(remote => !remote.error && remote.serverId === serverId) ?? null;

// A call to another paude on this machine's login there, its answer whatever it is: the caller tells a refusal from a
// server too old to have the route. Throws only when nothing answers.
export const remoteCall = (server, route, init = {}) =>
	fetch(`${server.url}${route}`, {
		...init,
		tls: trustedCertificates(),
		signal: init.signal ?? AbortSignal.timeout(NAMING_TIMEOUT_MS),
		headers: { authorization: `Bearer ${server.token}`, 'content-type': 'application/json', ...init.headers },
	});
