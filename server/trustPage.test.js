import { expect, test } from 'bun:test';

import { trustPage } from './trustPage';

const ROOT = new TextEncoder().encode('a root certificate');
const pageFor = async (userAgent, url = 'http://dellbook.local/trust') =>
	await (await trustPage(new Request(url, { headers: { 'user-agent': userAgent } }), ROOT)).text();

test("this device's steps come first and open, the others folded after", async () => {
	const page = await pageFor('Mozilla/5.0 (Linux; Android 16; Pixel 9)');

	expect(page.indexOf('<details open><summary>Android')).toBeGreaterThan(-1);
	expect(page.indexOf('Android')).toBeLessThan(page.indexOf('iPhone or iPad'));
	expect(page.match(/<details open>/g)).toHaveLength(1);
});

test('it offers the certificate, the way on to paude over HTTPS, and the fingerprint to check', async () => {
	const page = await pageFor('Mozilla/5.0 (iPhone)');
	const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', ROOT));

	expect(page).toContain('href="/certificate.crt"');
	expect(page).toContain('href="https://dellbook.local/"');
	expect(page).toContain(`${digest[0].toString(16).padStart(2, '0').toUpperCase()}:`);
});

test('its one script runs by the nonce the policy names, and may only load images from paude over HTTPS', async () => {
	const response = await trustPage(new Request('http://workbook.local/trust'), ROOT);
	const policy = response.headers.get('content-security-policy');
	const nonce = policy.match(/'nonce-([^']+)'/)[1];

	expect(await response.text()).toContain(`<script nonce="${nonce}">`);
	expect(policy).toContain('img-src https://workbook.local:*');
});
