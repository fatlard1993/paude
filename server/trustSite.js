import os from 'os';

import { cleanPublicUrl, requestOrigin } from './publicOrigin';

const PROBE_TIMEOUT_MS = 1000;
const REMEMBERED_MS = 30_000;
const remembered = new Map();

// Whether Caddy's plain-HTTP site on this machine offers paude's certificate for this name (the README's Caddy setup).
// Asked of port 80 here under that name, so it holds whatever the name resolves to elsewhere.
export const trustSiteServes = async hostname => {
	const port = process.env.PAUDE_TRUST_PORT || 80;
	const key = `${hostname}:${port}`;
	const known = remembered.get(key);

	if (known && known.until > Date.now()) return known.serves;

	const serves = await fetch(`http://127.0.0.1:${port}/certificate.crt`, {
		headers: { host: hostname },
		redirect: 'manual',
		signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
	})
		.then(response => response.status === 200 && response.headers.get('content-type') === 'application/x-x509-ca-cert')
		.catch(() => false);

	remembered.set(key, { serves, until: Date.now() + REMEMBERED_MS });

	return serves;
};

// A paude link as it's best sent to a phone: by way of the trust page when this name has one, which goes on to the link
// itself at once on a device that trusts paude already. The link rides in the fragment, which never leaves the phone,
// so an invite's token doesn't cross the network over plain HTTP.
export const throughTrust = async link => {
	const { hostname } = new URL(link);

	return (await trustSiteServes(hostname)) ? `http://${hostname}/#to=${encodeURIComponent(link)}` : link;
};

const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

// Where a phone reaches this paude, seen from a page that may itself be on localhost (paude web): server.json's
// publicUrl, else the address this page came in on, else this machine's own .local name when Caddy serves it; or null
export const phoneOrigin = async (request, settings) => {
	const configured = cleanPublicUrl(settings.publicUrl);

	if (configured) return configured;

	const here = new URL(requestOrigin(request));

	if (here.protocol === 'https:' && !LOOPBACK.test(here.hostname)) return here.origin;

	const name = `${os.hostname().split('.')[0]}.local`;

	return (await trustSiteServes(name)) ? `https://${name}` : null;
};
