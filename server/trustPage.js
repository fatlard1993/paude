import { CERTIFICATE_STEPS, deviceOf } from '../shared/certificateSteps';

const escape = text =>
	String(text).replace(
		/[&<>"']/g,
		char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
	);

const fingerprintOf = async certificate =>
	[...new Uint8Array(await crypto.subtle.digest('SHA-256', certificate))]
		.map(byte => byte.toString(16).padStart(2, '0').toUpperCase())
		.join(':');

// Where a phone goes on to (#to=, a paude link on this same name), and on to at once from a device that trusts paude
// already: the icon over HTTPS loads only for one that does. Tried again each time the page is back in view, as it is
// when its person returns from the phone's settings. The link stays in the fragment, which never leaves the phone.
const ONWARD = `
const fallback = 'https://' + location.hostname + '/';
const given = new URLSearchParams(location.hash.slice(1)).get('to');
let to = fallback;
try {
	const url = given && new URL(given);
	if (url && url.protocol === 'https:' && url.hostname === location.hostname) to = url.href;
} catch {}
const onward = document.getElementById('onward');
onward.href = to;
if (to !== fallback) onward.textContent = 'Continue to paude';
const tryOnward = () => {
	const icon = new Image();
	icon.onload = () => location.replace(to);
	icon.src = new URL('/icon-192.png?trusted=' + Date.now(), to).href;
};
addEventListener('pageshow', tryOnward);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && tryOnward());
`;

// Served over plain HTTP, where a phone that doesn't trust Caddy yet arrives without a warning, so it needs no login.
// HTTP can be tampered with on the way: the fingerprint is there to check against a trusting device.
export const trustPage = async (request, root) => {
	const { hostname } = new URL(request.url);
	const nonce = crypto.randomUUID();
	const here = deviceOf({ userAgent: request.headers.get('user-agent') ?? '' });
	const sections = Object.entries(CERTIFICATE_STEPS)
		.sort(([a], [b]) => (b === here) - (a === here))
		.map(
			([device, { name, steps }]) =>
				`<details${device === here ? ' open' : ''}><summary>${name}</summary><ol>${steps
					.map(step => `<li>${escape(step)}</li>`)
					.join('')}</ol></details>`,
		)
		.join('');

	return new Response(
		`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trust paude</title>
<style>
	:root { color-scheme: dark; }
	body { margin: 0 auto; padding: 32px 20px; max-width: 420px; font: 16px/1.5 system-ui, sans-serif; background: #1b2230; color: #e8eaee; }
	h1 { font-size: 1.4em; margin: 0 0 8px; }
	p { color: #aab2c0; }
	.download { display: block; margin: 20px 0; padding: 14px; border-radius: 10px; background: #3475b2; color: #fff; text-align: center; font-weight: 600; text-decoration: none; }
	details { margin: 12px 0; padding: 4px 12px; border-radius: 10px; background: #252e3f; }
	summary { padding: 8px 0; cursor: pointer; font-weight: 600; }
	li { margin: 6px 0; }
	a { color: #8fb8ff; }
	.fingerprint { font: 11px/1.4 ui-monospace, monospace; word-break: break-all; color: #7d8696; }
</style>
</head>
<body>
<h1>Trust paude on this device</h1>
<p>paude on ${escape(hostname)} signs its own HTTPS certificate. Once this device trusts it, paude opens without a warning and installs as an app.</p>
<a class="download" href="/certificate.crt">Download the certificate</a>
${sections}
<p>Then open paude: <a id="onward" href="https://${escape(hostname)}/">https://${escape(hostname)}</a></p>
<p class="fingerprint">SHA-256 ${await fingerprintOf(root)}</p>
<script nonce="${nonce}">${ONWARD}</script>
</body>
</html>
`,
		{
			headers: {
				'content-type': 'text/html; charset=utf-8',
				'cache-control': 'no-cache',
				'content-security-policy':
					`default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; ` +
					`img-src https://${hostname}:*; form-action 'none'; frame-ancestors 'none'`,
			},
		},
	);
};
