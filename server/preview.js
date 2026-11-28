import { readdir, realpath, stat } from 'fs/promises';
import path from 'path';
import { builtChunks } from '../shared/builtChunks';
import { ownsSession } from './permissions';

import { credentialOf, identityOf } from './auth';
import { isSecret } from './files';
import { sessionRecord } from './sessions/record';
import { isArcadeSession } from './arcade';
import { cabinetShare, inLounge } from './cabinets';
import { FRAME_TICKET, frameCookieName, frameGrant, redeemFrameTicket } from './frameTickets';
import { shareNamed } from './shares';
import { zipStream } from './zip';

// What sessions share, served on a listener of its own (the preview port): a different origin from paude, so the
// apps shown there (code Claude just wrote) can't reach paude's API as whoever is looking. The login cookie still
// comes along, being the same site, so only people logged in who can see the session get in.
//
// Each share is at /s/<name>/. An app that asks for an absolute path (/assets/app.js, /@vite/client) is routed by
// the page asking (its Referer), or failing that by a cookie naming the share last opened.
//
// A frame on another paude's page is another site, and brings none of those cookies: it opens its share with a ticket,
// traded here for a cookie of its own that a frame may send (frameTickets). That cookie lets it in, and routes what it
// asks for that names no share (its socket, say), as the share cookie would.
const PREFIX = /^\/s\/([^/]+)(\/.*)?$/;
const SHARE_COOKIE = 'paude-share';
const LOGIN_COOKIE = 'paude_login';
const MAX_ZIP_FILES = 20_000;

const cookies = request =>
	Object.fromEntries(
		(request.headers.get('cookie') ?? '')
			.split(';')
			.map(part => part.trim().split('='))
			.filter(([name]) => name)
			.map(([name, ...value]) => [name, value.join('=')]),
	);

const page = (status, title, text) =>
	new Response(
		`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>` +
			`<body style="font:16px system-ui;background:#1b1b1b;color:#ddd;padding:2em"><h1>${title}</h1><p>${text}</p>`,
		{ status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
	);

// The share a request is for, and the path within it
const routeOf = request => {
	const url = new URL(request.url);
	const prefixed = PREFIX.exec(url.pathname);

	if (prefixed) return { name: decodeURIComponent(prefixed[1]), rest: prefixed[2], prefixed: true };

	const from = request.headers.get('referer');
	const referred = from && PREFIX.exec(new URL(from).pathname);

	return {
		name: referred ? decodeURIComponent(referred[1]) : (cookies(request)[SHARE_COOKIE] ?? framedShare(request)),
		rest: url.pathname,
	};
};

// The share a framed page was let into most recently, from its frame cookies: for what it asks that names no share
const framedShare = request => {
	let newest = null;

	for (const [name, value] of Object.entries(cookies(request))) {
		if (!name.startsWith(frameCookieName(''))) continue;

		const grant = frameGrant(decodeURIComponent(value));

		if (grant && grant.shareName === name.slice(frameCookieName('').length) && (!newest || grant.at > newest.at))
			newest = grant;
	}

	return newest?.shareName;
};

// Who may see a mother-hub game from the lounge's cabinets: the owner, and anyone logged in while it's in the lounge
const seesCabinet = (identity, share) => Boolean(identity?.owner || (identity && inLounge(share.cabinet)));

// A framed page's grant for this share, and whether it still lets them in
const framedIn = (request, share) => {
	const value = cookies(request)[frameCookieName(share.name)];
	const grant = value && frameGrant(decodeURIComponent(value));

	if (!grant || grant.shareName !== share.name) return false;

	const identity = identityOf(grant.credential);

	return share.cabinet ? seesCabinet(identity, share) : ownsSession(identity, share.sessionId);
};

// A ticket brought by a frame, traded for its cookie, and the frame sent on to the same address without it. Null when
// the request brings none.
const redeemed = (request, share) => {
	const url = new URL(request.url);
	const ticket = url.searchParams.get(FRAME_TICKET);

	if (ticket === null) return null;

	const granted = redeemFrameTicket(ticket, share.name);

	if (!granted)
		return page(401, 'Open it from paude again', 'This link has been used, or is too old. Open it from paude again.');
	url.searchParams.delete(FRAME_TICKET);

	return new Response(null, {
		status: 302,
		headers: {
			location: `${url.pathname}${url.search}`,
			'cache-control': 'no-store',
			// Partitioned: kept for the page framing it, so it lets this share in there and nowhere else
			'set-cookie': `${frameCookieName(share.name)}=${encodeURIComponent(granted.grant)}; Path=/; Max-Age=${granted.seconds}; HttpOnly; Secure; SameSite=None; Partitioned`,
		},
	});
};

const secure = request =>
	request.headers.get('x-forwarded-proto') === 'https' || new URL(request.url).protocol === 'https:';

const remember = (response, request, name) => {
	response.headers.append(
		'set-cookie',
		`${SHARE_COOKIE}=${encodeURIComponent(name)}; Path=/; HttpOnly; SameSite=Lax${secure(request) ? '; Secure' : ''}`,
	);

	return response;
};

// The app sees an ordinary request for itself: its own host, none of paude's cookies
const forwardedHeaders = (request, { port }) => {
	const headers = new Headers(request.headers);
	// paude's own cookies never reach the app: the login, the share last opened, and a frame's grants
	const kept = Object.entries(cookies(request)).filter(
		([name]) => ![LOGIN_COOKIE, SHARE_COOKIE].includes(name) && !name.startsWith(frameCookieName('')),
	);

	headers.set('host', `localhost:${port}`);
	if (headers.has('origin')) headers.set('origin', `http://localhost:${port}`);
	headers.delete('referer');
	headers.delete('cookie');
	if (kept.length) headers.set('cookie', kept.map(([name, value]) => `${name}=${value}`).join('; '));
	for (const name of ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'via']) headers.delete(name);

	return headers;
};

// The app's redirects to its own absolute paths stay under its share
const relocated = (location, name, { host, port }) => {
	if (!location) return location;

	const own = [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://${host}:${port}`].find(origin =>
		location.startsWith(origin),
	);
	const pathPart = own ? location.slice(own.length) || '/' : location;

	return pathPart.startsWith('/') && !pathPart.startsWith('//') ? `/s/${name}${pathPart}` : location;
};

// Shares whose app has a newer version ready that its page hasn't loaded yet. An arcade game's app doesn't reload itself
// for one (a rebuild, a restarted server): the arcade page says so, and its player loads it when they're ready. The
// page's own load of the app clears it.
const newer = new Set();

export const newVersionReady = name => newer.has(name);

// A held game's page as it was loaded: where, and a fingerprint of it and the code it names. A rebuild or a restart
// is a newer version only when what that page would load now is different; a game's files may not be named by their
// contents, so what they hold is fingerprinted, not just their names. Null when the page couldn't be read.
const shown = new Map();

const fingerprint = async (origin, at) => {
	const read = async url => {
		const response = await fetch(url, { redirect: 'manual' });

		return response.ok ? response.text() : null;
	};

	try {
		const page = new URL(at, origin);
		const html = await read(page);

		if (html === null) return null;

		const hash = new Bun.CryptoHasher('sha256').update(html);

		for (const ref of [...builtChunks(html)].sort()) {
			const url = new URL(ref, page);

			if (url.origin === page.origin) hash.update(`\0${ref}\0${(await read(url)) ?? ''}`);
		}

		return hash.digest('hex');
	} catch {
		return null;
	}
};

export const pageShown = (name, origin, at) => shown.set(name, { at, fingerprint: fingerprint(origin, at) });

const offerIfChanged = async (name, origin) => {
	const loaded = shown.get(name);
	const [before, now] = loaded ? await Promise.all([loaded.fingerprint, fingerprint(origin, loaded.at)]) : [];

	// The page loaded again meanwhile: that load is what it shows
	if (shown.get(name) !== loaded) return;
	if (!before || before !== now) newer.add(name);
};

// Only an arcade game's app holds its reloads: a session's own preview (a dev server's live reload) goes on as it does
const holdsReload = async share => {
	if (!share.sessionId) return false;

	const record = await sessionRecord(share.sessionId);

	return isArcadeSession(share.sessionId, record?.cwd);
};

const proxy = async (request, share, target) => {
	let response;

	try {
		response = await fetch(`http://${share.host}:${share.port}${target}`, {
			method: request.method,
			headers: forwardedHeaders(request, share),
			body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
			redirect: 'manual',
			decompress: false,
		});
	} catch {
		return page(502, 'Nothing answers', `Nothing is listening on port ${share.port} right now.`);
	}

	const headers = new Headers(response.headers);

	if (headers.has('location')) headers.set('location', relocated(headers.get('location'), share.name, share));

	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

// A shared path, resolved inside its session's folder (never out of it through a link, never a secret)
const sharedPath = async (share, within = '') => {
	const cwd = (await sessionRecord(share.sessionId))?.cwd;

	if (!cwd) return null;

	try {
		const root = await realpath(cwd);
		const base = await realpath(path.resolve(root, share.path));
		const target = await realpath(path.resolve(base, `.${path.posix.normalize(`/${within}`)}`));
		const inside = rel => !rel.startsWith('..') && !path.isAbsolute(rel);

		if (!inside(path.relative(root, base)) || !inside(path.relative(base, target))) return null;
		if (isSecret(path.relative(root, target))) return null;

		return { base, target };
	} catch {
		return null;
	}
};

const download = (file, name) =>
	new Response(file, {
		headers: {
			'content-type': file.type || 'application/octet-stream',
			'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
			'cache-control': 'private, no-cache',
		},
	});

const folderEntries = async function* folderEntries(folder) {
	const names = (await readdir(folder, { recursive: true })).sort();
	let count = 0;

	for (const name of names) {
		const parts = name.split(path.sep);

		if (parts.includes('.git') || isSecret(name)) continue;

		const full = path.join(folder, name);
		const info = await stat(full).catch(() => null);

		if (!info?.isFile()) continue;
		if (++count > MAX_ZIP_FILES) throw new Error('Too many files to zip');

		yield { name: parts.join('/'), modified: info.mtime, bytes: () => Bun.file(full).bytes() };
	}
};

const zipped = (folder, name) =>
	new Response(zipStream(folderEntries(folder)), {
		headers: {
			'content-type': 'application/zip',
			'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.zip`)}`,
			'cache-control': 'private, no-cache',
		},
	});

// A folder as a website: a folder's index.html for a folder, and a single-page app's index.html for a path that
// isn't a file (no extension) when there's one at the top
const site = async (share, rest) => {
	const found = await sharedPath(share, rest);
	const info = found && (await stat(found.target).catch(() => null));

	if (info?.isFile()) return new Response(Bun.file(found.target), { headers: { 'cache-control': 'no-cache' } });

	if (info?.isDirectory()) {
		const index = Bun.file(path.join(found.target, 'index.html'));

		if (await index.exists()) return new Response(index, { headers: { 'cache-control': 'no-cache' } });
	}

	const top = await sharedPath(share, 'index.html');

	if (top && !path.extname(rest) && (await Bun.file(top.target).exists()))
		return new Response(Bun.file(top.target), { headers: { 'cache-control': 'no-cache' } });

	return page(404, 'Not found', 'Nothing at this path in the shared folder.');
};

// Logged in, and able to see the session the share is in
const allowedTo = (request, share) => {
	const identity = identityOf(credentialOf(request));

	if (share.cabinet) return seesCabinet(identity, share) || framedIn(request, share);

	return ownsSession(identity, share.sessionId) || framedIn(request, share);
};

export const previewFetch = async (request, server) => {
	const { name, rest, prefixed } = routeOf(request);
	const share = name && (shareNamed(name) ?? cabinetShare(name));

	if (!share) return page(404, 'Not shared', 'Nothing is shared at this address (any more).');

	const framing = redeemed(request, share);

	if (framing) return framing;
	if (!allowedTo(request, share))
		return page(401, 'Log in to paude first', 'Open paude in this browser and log in, then come back to this page.');

	// Relative links resolve against a folder
	if (prefixed && rest === undefined && ['port', 'site'].includes(share.kind))
		return Response.redirect(`/s/${encodeURIComponent(share.name)}/${new URL(request.url).search}`, 302);

	const target = `${rest ?? '/'}${new URL(request.url).search}`;

	if (share.kind === 'port') {
		if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') {
			const protocols = request.headers.get('sec-websocket-protocol');
			const upgraded = server.upgrade(request, {
				data: {
					route: 'preview',
					name: share.name,
					hold: await holdsReload(share),
					target: `ws://${share.host}:${share.port}${target}`,
					protocols: protocols ? protocols.split(',').map(protocol => protocol.trim()) : [],
					headers: Object.fromEntries(forwardedHeaders(request, share)),
				},
				...(protocols && { headers: { 'Sec-WebSocket-Protocol': protocols.split(',')[0].trim() } }),
			});

			return upgraded ? undefined : new Response('Upgrade failed', { status: 400 });
		}

		// The app's page loaded (the frame, or the tab): whatever version it has now is the one shown
		if (request.method === 'GET' && ['iframe', 'document'].includes(request.headers.get('sec-fetch-dest'))) {
			newer.delete(share.name);
			if (await holdsReload(share)) pageShown(share.name, `http://${share.host}:${share.port}`, target);
		}

		return remember(await proxy(request, share, target), request, share.name);
	}

	if (share.kind === 'site') return remember(await site(share, rest ?? '/'), request, share.name);

	const found = await sharedPath(share);

	if (!found) return page(404, 'Gone', 'What was shared here is no longer there.');

	const info = await stat(found.target).catch(() => null);

	if (share.kind === 'file' && info?.isFile()) return download(Bun.file(found.target), path.basename(found.target));
	if (share.kind === 'folder' && info?.isDirectory()) return zipped(found.target, path.basename(found.target));

	return page(404, 'Gone', 'What was shared here is no longer there.');
};

// A WebSocket through to the app (Vite's live reload, say): what each side says goes to the other, and when one
// closes so does the other
// A held app (an arcade game): its live reload is kept from the page, and the page stays up while the app's server
// restarts, reconnecting to it as it comes back. What it had changed is then shown as ready, not loaded.
const RECONNECT_MS = 1000;
const RECONNECT_MAX_MS = 5000;

const holdOpen = (socket, { name, target, protocols, headers }) => {
	const origin = `http://${new URL(target).host}`;
	let wait = RECONNECT_MS;
	let reconnecting = false;

	const connect = reopened => {
		const upstream = new WebSocket(target, { protocols, headers });

		socket.data.upstream = upstream;
		upstream.binaryType = 'arraybuffer';
		upstream.addEventListener('open', () => {
			wait = RECONNECT_MS;
			reconnecting = false;
			// Back after its server restarted: the code it serves now may be newer than the page's
			if (reopened) offerIfChanged(name, origin);
			for (const message of socket.data.pending.splice(0)) upstream.send(message);
		});
		upstream.addEventListener('message', event => {
			if (event.data === 'hotReload') return offerIfChanged(name, origin);
			socket.send(event.data);
		});
		const lost = () => {
			if (socket.data.closed || reconnecting) return;
			reconnecting = true;
			setTimeout(() => connect(true), wait);
			wait = Math.min(wait * 2, RECONNECT_MAX_MS);
		};

		upstream.addEventListener('close', lost);
		upstream.addEventListener('error', () => {});
	};

	connect(false);
};

export const previewSocket = {
	open(socket) {
		const { target, protocols, headers, hold, name } = socket.data;

		socket.data.pending = [];
		socket.data.closed = false;
		if (hold) return holdOpen(socket, { name, target, protocols, headers });

		const upstream = new WebSocket(target, { protocols, headers });
		const pending = socket.data.pending;

		socket.data.upstream = upstream;
		upstream.binaryType = 'arraybuffer';
		upstream.addEventListener('open', () => {
			for (const message of pending.splice(0)) upstream.send(message);
		});
		upstream.addEventListener('message', event => socket.send(event.data));
		// 1005 and 1006 report a close without a code; they can't be sent on
		upstream.addEventListener('close', event =>
			socket.close(event.code >= 1000 && event.code < 1005 ? event.code : 1000, event.reason),
		);
		upstream.addEventListener('error', () => socket.close(1011, 'The app closed the connection'));
	},
	message(socket, message) {
		const { upstream, pending } = socket.data;

		if (upstream?.readyState === WebSocket.OPEN) upstream.send(message);
		else pending.push(message);
	},
	close(socket) {
		socket.data.closed = true;
		socket.data.upstream?.close();
	},
};

export const startPreview = ({ host, port }) =>
	Bun.serve({
		hostname: host,
		port,
		maxRequestBodySize: 64 * 1024 * 1024,
		fetch: previewFetch,
		websocket: previewSocket,
	});
