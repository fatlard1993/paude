#!/usr/bin/env bun

import os from 'os';
import path from 'path';

import Argi from 'argi-cli';

import packageJSON from '../package.json';

import attachSession from '../cli/attach';
import { forget, nameServer, normalizeUrl, resolveServer, saveToken } from '../shared/credentials';
import { allServers, api, ensureLocalServer, stopLocalServer } from '../cli/servers';
import doctor from '../cli/doctor';
import tailscale from '../cli/tailscale';
import update from '../cli/update';
import pickSession from '../cli/picker';
import startWatchAlerts from '../cli/watchAlerts';
import { loadPrefs, savePrefs } from '../cli/prefs';
import openLocally from '../cli/openLocally';
import { readHidden } from '../cli/screen';
import { certificatesFile, needsRestartForCertificates } from '../shared/certificates';
import { serverName, setServerName } from '../server/serverSettings';
import { START_USAGE, answerFromSession, askFromSession, lineage, startFromSession, toGo } from '../cli/sessionStart';
import { SCREEN_USAGE, showScreen } from '../cli/sessionScreen';
import { showSignals } from '../cli/signals';
import { showWatch } from '../cli/watch';

// Started again with the certificates in its environment, so every connection to a server trusts them; the terminal
// is the new process's, so Ctrl+C reaches it and this one just waits
if (needsRestartForCertificates()) {
	const child = Bun.spawn(process.argv, {
		env: { ...process.env, NODE_EXTRA_CA_CERTS: certificatesFile },
		stdio: ['inherit', 'inherit', 'inherit'],
	});

	process.on('SIGINT', () => {});
	for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
	process.exit(await child.exited);
}

const KEY_HINTS = 3;

const USAGE = `paude                    pick a session from this machine and every server you're logged into
paude add [folder...]    make folders (default: this one) projects on this machine's paude; ~/mods/* adds each
paude remove <name...>   take projects off the list (nothing on disk changes)
paude delete <id...>     end sessions on this machine's paude and delete them for good (not one working, asking or attached
                         to, unless --force)
paude web [url]          open a paude in the browser, already logged in (default: this machine's)
paude login <url>        log in to a paude server (e.g. https://paude.example.com); --name <name> shows it by that name
paude login <invite>     join with an invite link someone sent you
paude name <name>        what this machine's paude goes by, in tab titles and on other machines ("" for none)
paude name <url> <name>  show a server you're logged into by a name of your own
paude logout [url]       sign this machine out of a server and forget the login
paude --url <url>        pick from that server only
paude --url <url> -s <id>  attach straight to a session there
paude update [server...]  bring this machine's paude and every server you're logged into (or those named) up to date
paude stop               stop this machine's background paude (after an update, say)
paude doctor             what works on this machine, and what to install for the rest
paude signals [--json]   what deleted sessions left behind: how they ended, what tidy-ups and the sweep did, what gets used
paude watch [on|off]     watch your open pull requests, in a session of this machine's own;
                         "ignore <login...>" names accounts whose words aren't feedback; --json for a script
paude watch reviews [on|off]
                         watch for reviews asked of you, in a session of its own
paude watch new "<what to watch>"
                         describe a watch: a session writes it with you, and it stays off until you turn it on
paude watch <name> [on|off|set <NAME> <value>|run <check>|follow <session>|unfollow <session>]
                         a watch defined in ~/.config/paude/watches/<name>: its checks run on their schedules, or as
                         the sessions it follows go on, what's new reaches its session; "paude watch list" shows every watch
paude tailscale [off]    put this machine's paude on your tailnet with HTTPS, as https://<machine>.<tailnet>.ts.net; --preview-port <port> for shares when 8444 isn't allowed
paude serve              run this machine's paude in the foreground instead (--projects, --host, --port, --data, --claude)

${START_USAGE}
${SCREEN_USAGE}`;

// An invite link (https://host/#/join/<token>) logs its guest in without a password
const parseTarget = target => {
	const [base, inviteToken] = target.split(/\/?#?\/join\//);

	return { url: normalizeUrl(base), inviteToken };
};

// Why a server couldn't be reached, as what to do about it
const unreachable = (url, error) =>
	/CERT|SELF_SIGNED|ALTNAME/.test(error?.code ?? '')
		? `${url} answered, but with a certificate this machine doesn't trust (${error.message}). Put the authority that signed it in ${certificatesFile}: for Caddy's own, its pki/authorities/local/root.crt.`
		: `Nothing answered at ${url}. Is the address right?`;

const login = async (target, name) => {
	if (!target) return console.log(USAGE);

	const { url, inviteToken } = parseTarget(target);

	// Reached before the password is asked for, so nobody types it only to learn the address was wrong
	try {
		await fetch(`${url}/api/auth`, { signal: AbortSignal.timeout(10_000) });
	} catch (error) {
		return console.error(unreachable(url, error));
	}

	const credentials = inviteToken ? { invite: inviteToken } : { password: await readHidden(`Password for ${url}: `) };
	let response;

	try {
		response = await fetch(`${url}/api/tokens`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ ...credentials, name: os.hostname() }),
		});
	} catch (error) {
		return console.error(unreachable(url, error));
	}

	if (response.status === 401) return console.error('Wrong password.');
	if (response.status === 410) return console.error('That invite has expired or was revoked. Ask for a new one.');
	if (response.status === 429) return console.error(`Too many tries. Wait ${response.headers.get('retry-after')}s.`);
	if (!response.ok) return console.error(`${url} answered ${response.status}. Is that a paude server?`);

	await saveToken(url, (await response.json()).token, name);
	console.log(inviteToken ? 'Joined. Run paude to open the session.' : 'Logged in. Run paude to pick a session.');
};

const logout = async target => {
	const { url, token } = await resolveServer(target);

	if (!url) return console.log('Not logged in.');

	// The token stays valid on the server until it's revoked there; forgetting it locally isn't enough
	const revoked = await fetch(`${url}/api/tokens/current`, {
		method: 'DELETE',
		headers: { authorization: `Bearer ${token}` },
	}).then(
		response => response.ok,
		() => false,
	);

	await forget(url);
	console.log(revoked ? `Signed out of ${url}.` : `Forgot ${url}, but couldn't reach it to revoke the token.`);
};

const OUTCOMES = {
	detach: 'Detached. The session keeps running.',
	ended: 'The session ended. Open it again to resume.',
	unauthorized: 'Your login ended (signed out, or the password changed). Run: paude login <url>',
};

let attachedTo = null;

const attachLoop = async (pick, first) => {
	let chosen = first;

	while (true) {
		attachedTo = null;
		chosen ??= await pick();

		if (!chosen) return;

		attachedTo = chosen.id;

		const { server, id, identity } = chosen;
		const guest = !identity.owner;
		const prefs = await loadPrefs();
		const showKeyHint = guest || (prefs.keyHints ?? 0) < KEY_HINTS;

		if (!guest && showKeyHint) await savePrefs({ ...prefs, keyHints: (prefs.keyHints ?? 0) + 1 });

		const outcome = await attachSession(server, id, {
			canSwitch: !guest,
			role: guest ? identity.role : 'owner',
			showKeyHint,
		});

		if (outcome.failed) return console.log(`The session wouldn't start: ${outcome.failed}`);
		if (outcome !== 'switch') return console.log(OUTCOMES[outcome]);

		chosen = null;
	}
};

const runOne = async options => {
	const server = await resolveServer(options.url);

	if (!server.url || !server.token) {
		return console.log(
			options.url
				? `Not logged in to ${options.url}. Run: paude login ${options.url}`
				: 'Which server? Add --url <url>, or run paude login <url> first.',
		);
	}

	const { identity } = await api(server, '/api/auth');

	if (!identity) return console.log(OUTCOMES.unauthorized);

	const id = identity.owner ? options.session : identity.sessionId;
	const one = [{ ...server, label: new URL(server.url).host }];

	startWatchAlerts(one, () => attachedTo);

	return attachLoop(() => pickSession(one), id ? { server, id, identity } : null);
};

const run = async () => {
	const { options } = new Argi({
		// Otherwise argi looks for one above the command's path, which may be a link to paude from elsewhere
		packageJSON,
		options: {
			url: { type: 'string', defaultValue: process.env.PAUDE_URL, description: 'paude server (env: PAUDE_URL)' },
			session: { type: 'string', alias: 's', description: 'Attach straight to this session id' },
		},
	});

	if (options.url || options.session) return runOne(options);

	const servers = await allServers();

	if (!servers.length) {
		return console.log(
			`Nothing to show yet. Run paude add in a folder to work on it here, or paude login <url> for a hosted paude.\n\n${USAGE}`,
		);
	}

	startWatchAlerts(servers, () => attachedTo);

	return attachLoop(() => pickSession(servers));
};

// Each a folder or a pattern for several ("~/Projects/mods/*"); a pattern the shell already expanded arrives as many
const add = async requested => {
	const server = await ensureLocalServer();

	for (const folder of requested.length ? requested : [process.cwd()]) {
		// A pattern is resolved but left for the server to expand; ~ works quoted or not
		const full = path.resolve(folder.replace(/^~(?=\/|$)/, os.homedir()));
		const { names } = await api(server, '/api/projects', { method: 'POST', body: JSON.stringify({ path: full }) });

		console.log(
			names.length === 1
				? `${full} is the project "${names[0]}" on this machine's paude.`
				: `${names.length} projects from ${folder}: ${names.join(', ')}`,
		);
	}

	console.log('Run paude to open a session in one.');
};

// Off the list, not off the disk: an added folder is forgotten, one in the projects folder is hidden
const remove = async names => {
	if (!names.length) return console.log('Which project? paude remove <name>...');

	const server = await ensureLocalServer();

	for (const name of names) {
		const response = await fetch(`${server.url}/api/projects/${encodeURIComponent(name)}`, {
			method: 'DELETE',
			headers: { authorization: `Bearer ${server.token}` },
		});

		if (response.status === 404) console.log(`"${name}" isn't a project here.`);
		else if (!response.ok) throw new Error(`This machine's paude answered ${response.status}.`);
		else if ((await response.json()).removed === 'hidden')
			console.log(`"${name}" is hidden from the list; paude add brings it back. Nothing was deleted.`);
		else console.log(`"${name}" is no longer a project. Its folder and sessions are untouched.`);
	}
};

// For good: Claude ended, its transcript, notes and shares gone, and a worktree paude made for it with them, once
// clean and no other session uses it. Never the session it's run from, which would end mid-turn.
const deleteSessions = async args => {
	const force = args.includes('--force');
	const ids = args.filter(arg => arg !== '--force');

	if (!ids.length) return console.log('Which session? paude delete [--force] <id>...');

	const server = await ensureLocalServer();

	for (const id of ids) {
		if (id === process.env.PAUDE_SESSION) {
			console.log(`${id} is the session this runs in; it isn't deleted.`);
			continue;
		}

		const search = new URLSearchParams({
			...(force && { force: '1' }),
			...(process.env.PAUDE_SESSION && { session: process.env.PAUDE_SESSION }),
		});
		const response = await fetch(`${server.url}/api/sessions/${encodeURIComponent(id)}?${search}`, {
			method: 'DELETE',
			headers: { authorization: `Bearer ${server.token}` },
		});

		if (response.status === 404) console.log(`${id} isn't a session here.`);
		else if (response.status === 409)
			console.log(
				`${id} isn't deleted: ${(await response.text()).replace(/^In use: /, '')}. --force deletes it anyway.`,
			);
		else if (!response.ok) throw new Error(`This machine's paude answered ${response.status}.`);
		else {
			const released = response.status === 204 ? null : await response.json();
			const worktree =
				released &&
				(released.removed
					? ` Its worktree ${released.worktree} went with it.`
					: ` Its worktree ${released.worktree} stays: ${released.why}`);

			console.log(`${id} is deleted.${worktree || ''}`);
		}
	}
};

const serve = async args => {
	const entry = path.join(import.meta.dir, '..', 'server', 'index.js');
	const child = Bun.spawn(['bun', entry, ...args], {
		cwd: path.join(import.meta.dir, '..'),
		env: { NODE_ENV: 'production', ...process.env },
		stdio: ['inherit', 'inherit', 'inherit'],
	});

	process.exitCode = await child.exited;
};

const web = async target => {
	const server = target ? await resolveServer(target) : await ensureLocalServer();

	if (!server.url || !server.token) return console.log(`Not logged in to ${target}. Run: paude login ${target}`);

	const { code } = await api(server, '/api/handoff', { method: 'POST' });
	const link = `${server.url}/#/handoff/${code}`;

	// Where no browser opens, the link below still works on any machine that can reach the server
	openLocally(link);
	console.log(`Opening ${server.url}. If no browser comes up, open this within a minute (it works once):\n${link}`);
};

const [command, target] = process.argv.slice(2);
const flag = name => {
	const at = process.argv.indexOf(name);

	return at === -1 ? undefined : process.argv[at + 1];
};

try {
	if (command === 'login') await login(target, flag('--name'));
	else if (command === 'name' && process.argv.length <= 4 && !/^https?:\/\//.test(target ?? '')) {
		if (target !== undefined) await setServerName(target);

		const name = await serverName();

		console.log(
			name
				? `This machine's paude goes by "${name}".`
				: "This machine's paude has no name; paude name <name> gives it one.",
		);
	} else if (command === 'name') {
		const name = process.argv[4];

		if (!target || !name) console.log('paude name <url> <name>');
		else if (await nameServer(normalizeUrl(target), name)) console.log(`${normalizeUrl(target)} shows as "${name}".`);
		else console.log(`Not logged in to ${normalizeUrl(target)}.`);
	} else if (command === 'stop') {
		console.log((await stopLocalServer()) ? "Stopped this machine's paude." : "This machine's paude isn't running.");
	} else if (command === 'update') await update(process.argv.slice(3));
	else if (command === 'doctor') await doctor();
	else if (command === 'tailscale') await tailscale(process.argv.slice(3));
	else if (command === 'add') await add(process.argv.slice(3));
	else if (command === 'remove') await remove(process.argv.slice(3));
	else if (command === 'delete') await deleteSessions(process.argv.slice(3));
	else if (command === 'serve') await serve(process.argv.slice(3));
	else if (command === 'web') await web(target);
	else if (command === 'start') await startFromSession(process.argv.slice(3));
	else if (command === 'ask') await askFromSession(process.argv.slice(3));
	else if (command === 'answer') await answerFromSession(process.argv.slice(3));
	else if (command === 'lineage') await lineage();
	else if (command === 'screen') await showScreen(process.argv.slice(3));
	else if (command === 'to-go') await toGo();
	else if (command === 'signals') await showSignals(process.argv.slice(3));
	else if (command === 'watch') await showWatch(process.argv.slice(3));
	else if (command === 'logout') await logout(target);
	else if (command === 'help' || command === '--help') console.log(USAGE);
	else await run();
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
} finally {
	process.exit();
}
