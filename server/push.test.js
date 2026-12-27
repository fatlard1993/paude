import { createECDH, randomBytes } from 'crypto';
import { mkdtemp, stat } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, expect, test } from 'bun:test';

import ece from 'http_ece';

import { createInvite, createLogin, createToken, initAuth, setPassword } from './auth';
import { initPush, isSubscription, look, noticeOf, pushKey, subscribe } from './push';

const realFetch = globalThis.fetch;
const base64url = bytes => Buffer.from(bytes).toString('base64url');
let data;
let stop;
let sessions;
let credential;
let sent;

// A browser's subscription, with what it reads a push by
const browser = (name = 'one') => {
	const own = createECDH('prime256v1');

	own.generateKeys();

	const auth = randomBytes(16);

	return {
		subscription: {
			endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
			keys: { p256dh: base64url(own.getPublicKey()), auth: base64url(auth) },
		},
		read: body =>
			JSON.parse(ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: own, authSecret: auth })),
	};
};

const credentialFor = token => `token:${new Bun.CryptoHasher('sha256').update(token).digest('hex')}`;
const session = more => ({
	id: 's1',
	title: 'Cart total',
	project: 'shop',
	watching: true,
	status: 'ready',
	unseen: 0,
	...more,
});
const start = async (running = []) => {
	stop?.();
	stop = await initPush(data, { summary: async id => sessions[id] ?? null, running });
};

beforeEach(async () => {
	data = await mkdtemp(path.join(os.tmpdir(), 'paude-push-'));
	await initAuth(data);
	credential = credentialFor(await createToken('phone'));
	sessions = { s1: session() };
	sent = [];
	globalThis.fetch = async (url, options) => {
		sent.push({ url: String(url), ...options });

		return new Response(null, { status: 201 });
	};
	await start(['s1']);
});

afterEach(() => {
	stop();
	stop = null;
	globalThis.fetch = realFetch;
});

test('a watched session that starts asking reaches the phone, readable only there', async () => {
	const phone = browser();

	await subscribe(phone.subscription, credential);
	sessions.s1 = session({ status: 'waiting', asking: { question: 'Per user or per session?' } });
	await look('s1');

	expect(sent).toHaveLength(1);
	expect(sent[0].url).toBe(phone.subscription.endpoint);
	expect(Buffer.from(sent[0].body).toString('latin1')).not.toContain('Cart total');
	expect(phone.read(sent[0].body)).toEqual({
		id: 's1',
		title: 'Cart total needs you',
		body: 'Per user or per session?\nshop',
		url: '/#/sessions/s1',
	});
	// Still asking is no news
	await look('s1');
	expect(sent).toHaveLength(1);
});

test("what a session was already asking when paude started isn't news; one answered meanwhile isn't either", async () => {
	await subscribe(browser().subscription, credential);
	sessions.s1 = session({ status: 'waiting' });
	await start(['s1']);
	await look('s1');
	sessions.s1 = session({ status: 'working' });
	await look('s1');
	expect(sent).toEqual([]);
});

test('news comes with how much of it there is, and an unwatched session says nothing', async () => {
	await subscribe(browser().subscription, credential);
	sessions.s1 = session({ unseen: 2 });
	await look('s1');
	expect(sent).toHaveLength(1);
	expect(noticeOf({ session: sessions.s1, what: '2 new since you looked' }).title).toBe(
		'Cart total: 2 new since you looked',
	);
	sessions.s1 = session({ watching: false, status: 'waiting' });
	await look('s1');
	expect(sent).toHaveLength(1);
});

test('a subscription ends with its login, and with word from its push service that it has', async () => {
	await subscribe(browser('gone').subscription, credential);
	globalThis.fetch = async () => new Response(null, { status: 410 });
	sessions.s1 = session({ unseen: 1 });
	await look('s1');

	const delivered = [];
	const deliver = async ({ endpoint }) => delivered.push(endpoint);

	sessions.s1 = session({ unseen: 2 });
	await look('s1', { deliver });
	expect(delivered).toEqual([]);

	await subscribe(browser('logged-out').subscription, credential);
	await setPassword('another password');
	sessions.s1 = session({ unseen: 3 });
	await look('s1', { deliver });
	expect(delivered).toEqual([]);
});

test("one left by a guest's login, however it got here, is sent nothing", async () => {
	const { invite } = await createInvite({ sessionId: 's1', name: 'Ana', role: 'watch', hours: 1 });
	const guest = await createLogin({ invite });

	await subscribe(browser().subscription, `login:${new Bun.CryptoHasher('sha256').update(guest).digest('hex')}`);
	sessions.s1 = session({ unseen: 1 });
	await look('s1');
	expect(sent).toEqual([]);
});

test("only the makers' own push services are sent to", () => {
	const { subscription } = browser();
	const at = endpoint => isSubscription({ ...subscription, endpoint });

	expect(isSubscription(subscription)).toBe(true);
	expect(at('https://web.push.apple.com/abc')).toBe(true);
	expect(at('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
	expect(at('http://fcm.googleapis.com/abc')).toBe(false);
	expect(at('https://127.0.0.1/abc')).toBe(false);
	expect(at('https://fcm.googleapis.com.example.com/abc')).toBe(false);
	expect(at('https://fcm.googleapis.com:8443/abc')).toBe(false);
	expect(isSubscription({ endpoint: subscription.endpoint })).toBe(false);
});

test('the key outlasts a restart, in a file only its owner reads', async () => {
	const key = pushKey();

	await start();
	expect(pushKey()).toBe(key);
	expect((await stat(path.join(data, 'push.json'))).mode & 0o777).toBe(0o600);
});
