import { afterAll, beforeAll, expect, test } from 'bun:test';

import { phoneOrigin, throughTrust, trustSiteServes } from './trustSite';

// Caddy's port 80 as the README sets it up: the certificate for the names it serves, HTTPS for the rest
let caddy;

beforeAll(() => {
	caddy = Bun.serve({
		port: 0,
		fetch: request =>
			request.headers.get('host') === 'workbook.local'
				? new Response('root', { headers: { 'content-type': 'application/x-x509-ca-cert' } })
				: new Response(null, { status: 308, headers: { location: 'https://elsewhere/' } }),
	});
	process.env.PAUDE_TRUST_PORT = String(caddy.port);
});

afterAll(() => {
	caddy.stop(true);
	delete process.env.PAUDE_TRUST_PORT;
});

test('a name Caddy offers the certificate for is known; one it sends on to HTTPS is not', async () => {
	expect(await trustSiteServes('workbook.local')).toBe(true);
	expect(await trustSiteServes('vps.example.com')).toBe(false);
});

test('a link goes by way of the trust page, carried in the fragment so its token stays on the phone', async () => {
	const link = 'https://workbook.local/#/join/secret';
	const wrapped = await throughTrust(link);

	expect(new URL(wrapped).origin).toBe('http://workbook.local');
	expect(new URL(wrapped).search).toBe('');
	expect(new URLSearchParams(new URL(wrapped).hash.slice(1)).get('to')).toBe(link);
	expect(await throughTrust('https://vps.example.com/#/join/secret')).toBe('https://vps.example.com/#/join/secret');
});

test("a phone is sent to publicUrl, or the HTTPS address this page is on, never this machine's loopback", async () => {
	const from = url => new Request(url);

	expect(
		await phoneOrigin(from('http://127.0.0.1:8044/api/phone-link'), { publicUrl: 'https://box.tail.ts.net' }),
	).toBe('https://box.tail.ts.net');
	expect(await phoneOrigin(from('https://workbook.local/api/phone-link'), {})).toBe('https://workbook.local');
	expect(String(await phoneOrigin(from('http://127.0.0.1:8044/api/phone-link'), {}))).not.toMatch(/127\.0\.0\.1/);
});
