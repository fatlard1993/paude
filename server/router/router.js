import { requestMatch, serveApp } from '@vanilla-bean/components/app';
import QRCode from 'qrcode';

import { setPeerAddress } from '../auth';
import { caddyRoot } from '../caddyRoot';
import { ClaudeLoggedOut } from '../claudeLogin';
import { trustPage } from '../trustPage';
import authRoutes, { guard } from './auth';
import filesRoutes from './files';
import gitRoutes from './git';
import sharesRoutes from './shares';
import tasksRoutes from './tasks';
import updateRoutes from './update';
import hooksRoutes from './hooks';
import soundsRoutes from './sounds';
import sessionStartsRoutes from './sessionStarts';
import gameSpeechRoutes from './gameSpeech';
import sessionsRoutes from './sessions';

// The page, revalidated on every load, and the built files. Forms post only here, nothing frames the page, no <base>
// can repoint its links, and images come only from here: one in a reply's markdown can't call out to anywhere else
// as it's opened
const page = request =>
	serveApp(request, {
		headers: {
			'Content-Security-Policy':
				"form-action 'self'; frame-ancestors 'none'; base-uri 'self'; img-src 'self' data: blob:",
		},
	});

const router = async (request, server) => {
	let response;

	setPeerAddress(request, server?.requestIP?.(request)?.address);

	if (requestMatch('GET', '/', request)) return page(request);

	// At the root so it may show notifications for every page
	if (requestMatch('GET', '/sw.js', request))
		return new Response(Bun.file('client/sw.js'), {
			headers: { 'content-type': 'text/javascript', 'cache-control': 'no-cache' },
		});

	// Open to all: a phone fetches it before it trusts this page enough to log in, and a root certificate is no secret
	if (requestMatch('GET', '/certificate.crt', request)) {
		const root = await caddyRoot();

		return root
			? new Response(root, {
					headers: {
						'content-type': 'application/x-x509-ca-cert',
						'content-disposition': 'attachment; filename="paude-root.crt"',
						'cache-control': 'no-cache',
					},
				})
			: new Response('No Caddy local authority here', { status: 404 });
	}

	if (requestMatch('GET', '/trust', request)) {
		const root = await caddyRoot();

		return root ? trustPage(request, root) : new Response('No Caddy local authority here', { status: 404 });
	}

	// The bundler copies the manifest but not the icons it names, so they're served from where they sit
	const icon =
		request.method === 'GET' && new URL(request.url).pathname.match(/^\/(icon-(?:192|512|maskable-512)\.png)$/);

	if (icon) return new Response(Bun.file(`client/${icon[1]}`), { headers: { 'cache-control': 'no-cache' } });

	response = await hooksRoutes(request);
	if (response) return response;

	response = await soundsRoutes(request);
	if (response) return response;

	response = await sessionStartsRoutes(request);
	if (response) return response;

	response = await gameSpeechRoutes(request);
	if (response) return response;

	response = guard(request);
	if (response) return response;

	// A link as a QR code, for a phone to open what's on this screen
	if (requestMatch('GET', '/api/qr', request)) {
		const text = new URL(request.url).searchParams.get('text') ?? '';

		if (!text || text.length > 2000)
			return new Response('A QR code needs text, at most 2000 characters', { status: 400 });

		return new Response(await QRCode.toString(text, { type: 'svg', margin: 2 }), {
			headers: { 'content-type': 'image/svg+xml', 'cache-control': 'private, max-age=600' },
		});
	}

	response = await authRoutes(request);
	if (response) return response;

	response = await filesRoutes(request);
	if (response) return response;

	response = await gitRoutes(request);
	if (response) return response;

	response = await sharesRoutes(request);
	if (response) return response;

	response = await tasksRoutes(request);
	if (response) return response;

	response = await updateRoutes(request);
	if (response) return response;

	response = await sessionsRoutes(request, server).catch(error => {
		if (error instanceof ClaudeLoggedOut) return new Response(error.message, { status: 503 });
		throw error;
	});
	if (response !== null) return response;

	return page(request);
};

export default router;
