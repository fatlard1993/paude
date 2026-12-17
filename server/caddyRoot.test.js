import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';

import { caddyRoot } from './caddyRoot';

const DER = Buffer.from('a root certificate, as bytes');
const PEM = `-----BEGIN CERTIFICATE-----\n${DER.toString('base64').replace(/(.{8})/g, '$1\n')}\n-----END CERTIFICATE-----\n`;

let admin;
let answer;
const before = process.env.CADDY_ADMIN;

beforeAll(() => {
	admin = Bun.serve({
		port: 0,
		fetch: request =>
			new URL(request.url).pathname === '/pki/ca/local' ? answer() : new Response(null, { status: 404 }),
	});
});

afterEach(() => {
	process.env.CADDY_ADMIN = before ?? '';
});

afterAll(() => admin.stop(true));

test("Caddy's local root comes back as DER, from CADDY_ADMIN given as Caddy writes it", async () => {
	answer = () => Response.json({ id: 'local', root_certificate: PEM, intermediate_certificate: 'not this one' });
	process.env.CADDY_ADMIN = `localhost:${admin.port}`;

	expect(await caddyRoot()).toEqual(DER);
});

test('no Caddy, or one without a local authority, is null', async () => {
	answer = () => new Response('no such CA', { status: 404 });
	process.env.CADDY_ADMIN = `http://localhost:${admin.port}`;

	expect(await caddyRoot()).toBeNull();

	admin.stop(true);
	expect(await caddyRoot()).toBeNull();
});
