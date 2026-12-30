import path from 'path';

import * as webPush from 'web-push';
import Log from '@vanilla-bean/log';

import readJsonFile from '../shared/readJsonFile';
import watchChanges, { lookedAt } from '../shared/watchChanges';
import writeJsonFile from '../shared/writeJsonFile';
import { onActivity } from './activity';
import { credentialValid, identityOf } from './auth';

const log = new Log({ tag: 'push' });

// Alerts for a phone with no page open: each browser whose bell is on leaves a subscription here, and what happens in
// a watched session goes to it through its maker's push service, encrypted so that service can't read it.

// A question answered at once by whoever is there isn't worth a buzz
const SETTLE_MS = 10_000;
const LASTS_SECONDS = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 20_000;
// Who runs the sender, which a push service wants an address for: paude's own page, never the owner's email
const SENDER = 'https://fatlard1993.github.io/paude/';
// The makers' own services, so a subscription can't have paude post to an address of someone's choosing
const SERVICES = [
	/^fcm\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	/\.push\.apple\.com$/,
	/\.notify\.windows\.com$/,
];
// Said by a push service of a subscription that has ended
const GONE = [404, 410];

let file;
// { keys: { publicKey, privateKey }, subscriptions: [{ endpoint, keys: { p256dh, auth }, credential }] }
let state = { keys: null, subscriptions: [] };
let summaryOf = async () => null;
// How each session was when it was last looked at, for watchChanges
let previous = new Map();
const settling = new Map();
const failures = new Set();

const save = () => writeJsonFile(file, () => state);
const keyOf = ({ id }) => id;

export const pushKey = () => state.keys?.publicKey ?? null;

const isText = value => typeof value === 'string' && value.length > 0 && value.length < 1000;

export const isSubscription = given => {
	if (!isText(given?.endpoint) || !isText(given.keys?.p256dh) || !isText(given.keys?.auth)) return false;

	try {
		const { protocol, hostname, port } = new URL(given.endpoint);

		return protocol === 'https:' && !port && SERVICES.some(service => service.test(hostname));
	} catch {
		return false;
	}
};

// Lasts as long as the login it came with
export const subscribe = async ({ endpoint, keys: { p256dh, auth } }, credential) => {
	state.subscriptions = [
		...state.subscriptions.filter(each => each.endpoint !== endpoint),
		{ endpoint, keys: { p256dh, auth }, credential },
	];
	await save();
};

const forgetSubscription = async endpoint => {
	state.subscriptions = state.subscriptions.filter(each => each.endpoint !== endpoint);
	await save();
};

const send = async (subscription, notice) => {
	const { hostname } = new URL(subscription.endpoint);
	let why;

	try {
		const { endpoint, method, headers, body } = webPush.generateRequestDetails(subscription, JSON.stringify(notice), {
			vapidDetails: { subject: SENDER, ...state.keys },
			TTL: LASTS_SECONDS,
			urgency: 'high',
			// A later word on a session takes the place of one the phone hasn't had yet
			topic: notice.id.replace(/[^\w-]/g, '').slice(-32),
		});
		const response = await fetch(endpoint, {
			method,
			headers,
			body,
			redirect: 'error',
			signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
		});

		if (response.ok) return failures.delete(hostname);
		if (GONE.includes(response.status)) return forgetSubscription(subscription.endpoint);
		why = `it answered ${response.status} ${(await response.text()).slice(0, 200)}`.trim();
	} catch (error) {
		why = error.message;
	}

	if (!failures.has(hostname)) log.error(`A push alert couldn't be sent through ${hostname}: ${why}`);
	failures.add(hostname);
};

// What a phone is shown of a session's change: { id, title, body, url }
export const noticeOf = ({ session, what }) => ({
	id: session.id,
	title: `${session.title || 'A session'}${what === 'needs you' ? ` ${what}` : `: ${what}`}`.slice(0, 200),
	body: [what === 'needs you' && session.asking?.question, session.project].filter(Boolean).join('\n').slice(0, 1000),
	url: `/#/sessions/${session.id}`,
});

// A session looked at once what happened in it has settled: what's news to its watchers goes to each subscription
export const look = async (id, { deliver = send } = {}) => {
	const session = await summaryOf(id);

	if (!session) return previous.delete(id);

	const before = previous.get(id) ?? { ...session, status: 'ready', unseen: 0 };
	const told = new Map([[id, before]]);
	const [change] = session.watching ? watchChanges({ previous: told, sessions: [session], keyOf }) : [];

	previous.set(id, lookedAt(told, [session], keyOf).get(id));
	if (!change) return;

	const live = state.subscriptions.filter(
		({ credential }) => credentialValid(credential) && identityOf(credential)?.owner,
	);

	if (live.length !== state.subscriptions.length) {
		state.subscriptions = live;
		await save();
	}

	await Promise.all(live.map(subscription => deliver(subscription, noticeOf(change))));
};

const lookSoon = id => {
	if (settling.has(id)) return;
	settling.set(
		id,
		setTimeout(() => {
			settling.delete(id);
			look(id).catch(error => log.error('Looking for a push alert failed:', error));
		}, SETTLE_MS),
	);
};

// `summary(id)` is a session as its owner's list has it, or null; `running`, the ids of those running now, looked at
// first so what they were already waiting on isn't news
export const initPush = async (dataDir, { summary, running = [] }) => {
	file = path.join(dataDir, 'push.json');
	state = { keys: null, subscriptions: [], ...(await readJsonFile(file, {})) };
	summaryOf = summary;
	if (!state.keys) {
		state.keys = webPush.generateVAPIDKeys();
		await save();
	}

	const now = await Promise.all(running.map(id => summary(id).catch(() => null)));

	previous = new Map(now.filter(Boolean).map(session => [session.id, session]));

	const stop = onActivity(lookSoon);

	return () => {
		stop();
		for (const timer of settling.values()) clearTimeout(timer);
		settling.clear();
	};
};
