import { mkdir, mkdtemp, rm, stat, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { initActivity, setStatus, statusOf } from '../activity';
import { cancelAsk, initClaudeInbox, waitingMessages, waitingToAsk } from '../claudeInbox';
import { initAttachments } from '../attachments';
import { initTrash } from '../fileOperations';
import { initArchive, isArchived } from '../archive';
import { createInvite, createToken, initAuth, initServerId } from '../auth';
import { hookSecret, setHookAddress } from '../hookSettings';
import { initNames } from '../names';
import { initNotes } from '../notes';
import { initProjects, setProjectsRoot } from '../projects';
import { allRunning, setClaudePath, startSession, stopSession } from '../sessions/running';
import { forgetStoredSessions } from '../sessions/stored';
import { setPublicUrl, setServerName } from '../serverSettings';
import { initShares, shareNamed } from '../shares';
import { modelOf, setModel } from '../sessionModels';
import { arcadeModeOf, setArcadeMode } from '../arcadeMode';
import { TO_GO_HOURS, keepWarm, keptOf, toGoOf } from '../keepWarm';
import { MODEL_NAMES } from '../../shared/models';
import { initSessionStarts, originPrompt, recordStart, recordStartElsewhere, startToken } from '../sessionStarts';
import { setLandingWaits } from '../promptLanding';
import { readAnswers } from '../../cli/sessionStart';
import { forget, saveToken } from '../../shared/credentials';
import { readProgress } from '../../shared/progress';
import app from '../server';

const FAKE_CLAUDE = path.join(import.meta.dir, '..', 'sessions', 'fixtures', 'fake-claude.js');
let server;
const tokens = {};
let session;
let other;

const call = (route, { token, method = 'GET', body, headers = {} } = {}) =>
	fetch(`${server.url}${route.slice(1)}`, {
		method,
		headers: {
			...(token && { authorization: `Bearer ${token}` }),
			...(body && { 'content-type': 'application/json' }),
			...headers,
		},
		...(body && { body: JSON.stringify(body) }),
	});

let base;

beforeAll(async () => {
	base = await mkdtemp(path.join(os.tmpdir(), 'paude-router-'));
	const data = path.join(base, 'data');

	await mkdir(path.join(base, 'projects', 'app'), { recursive: true });
	await writeFile(
		path.join(base, 'projects', 'app', 'favicon.svg'),
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#b23434"/></svg>',
	);
	process.env.XDG_CONFIG_HOME = path.join(base, 'config');
	process.env.CLAUDE_CONFIG_DIR = path.join(base, 'claude');
	setProjectsRoot(path.join(base, 'projects'));
	await Promise.all([initAuth(data), initNotes(data), initNames(data), initActivity(data), initProjects(data)]);
	initAttachments(data);
	initTrash(data);
	await initArchive(data);
	await initShares(data);
	await initSessionStarts(data);
	await initServerId(data);
	setHookAddress({ host: '127.0.0.1', port: 1 });
	setClaudePath(FAKE_CLAUDE);
	// The stand-in Claude draws no prompt box, so a prompt sent to it is held as one still opening is
	setLandingWaits({ openingMs: 300 });

	session = startSession(path.join(base, 'projects', 'app'));
	other = startSession(path.join(base, 'projects', 'app'));
	tokens.owner = await createToken('remote owner');
	tokens.local = await createToken('this machine', { local: true });

	for (const role of ['comment', 'watch']) {
		const { invite } = await createInvite({ sessionId: session.id, name: role, role, hours: 1 });

		tokens[role] = await createToken(role, { invite });
	}

	// serve builds and watches the client in development
	const nodeEnv = process.env.NODE_ENV;

	process.env.NODE_ENV = 'test';
	server = await app.init({ host: '127.0.0.1', port: 0 });
	process.env.NODE_ENV = nodeEnv;
});

afterAll(() => {
	server.stop(true);
	for (const running of allRunning()) running.process.kill();
});

test('the api needs a login; the owner gets in', async () => {
	expect((await call('/api/projects')).status).toBe(401);

	const projects = await (await call('/api/projects', { token: tokens.owner })).json();

	expect(projects.map(({ name }) => name)).toEqual(['app']);
	// Its brand: the hue its icon is painted in, and where the icon is served
	expect(projects[0]).toMatchObject({ hue: 0, branded: true, icon: '/api/projects/app/icon' });

	const icon = await call('/api/projects/app/icon', { token: tokens.owner });

	expect(icon.status).toBe(200);
	expect(icon.headers.get('content-type')).toBe('image/svg+xml');
	expect((await call('/api/projects/nowhere/icon', { token: tokens.owner })).status).toBe(404);
});

test("a guest's universe is their session and its project alone, none of the ship's figures, and a checkout's changes only with the files role", async () => {
	const seen = await (await call('/api/universe', { token: tokens.comment })).json();

	expect(seen.sessions.map(({ id }) => id)).toEqual([session.id]);
	expect(seen.projects.map(({ name }) => name)).toEqual(['app']);
	expect(seen.people.every(person => person.sessions.every(id => id === session.id))).toBe(true);
	expect(seen.tools).toEqual([]);
	expect(seen.fuel).toBeNull();
	for (const figure of ['usage', 'log', 'crew']) expect(seen[figure]).toBeUndefined();
	expect((await (await call('/api/universe', { token: tokens.watch })).json()).checkouts).toEqual([]);
	// The owner's has every session
	const whole = await (await call('/api/universe', { token: tokens.owner })).json();

	expect(whole.sessions.map(({ id }) => id).sort()).toEqual([session.id, other.id].sort());
	expect(whole.fuel).not.toBeNull();
	// Their project's icon is theirs to see, no other's
	expect((await call('/api/projects/app/icon', { token: tokens.comment })).status).toBe(200);
	expect((await call('/api/projects/nowhere/icon', { token: tokens.comment })).status).toBe(403);
});

test('watching a project watches its sessions, the ones it gains too, and leads the projects', async () => {
	const watch = watching => ({ token: tokens.owner, method: 'PUT', body: { watching } });
	const watchedIds = async () =>
		(await (await call('/api/watching', { token: tokens.owner })).json()).map(({ id }) => id);

	expect((await call('/api/projects/app/watch', { ...watch(true), token: tokens.comment })).status).toBe(403);
	expect((await call('/api/projects/nowhere/watch', watch(true))).status).toBe(404);
	expect((await call('/api/projects/app/watch', watch(true))).status).toBe(204);

	const [app] = await (await call('/api/projects', { token: tokens.owner })).json();
	const later = startSession(session.cwd);

	expect(app.watching).toBe(true);
	expect(await watchedIds()).toEqual(expect.arrayContaining([session.id, other.id, later.id]));

	expect((await call('/api/projects/app/watch', watch(false))).status).toBe(204);
	expect(await watchedIds()).toEqual([]);
	later.process.kill();
});

test('starting a session watches its project the first time; one turned off by hand, as app was above, stays off', async () => {
	await mkdir(path.join(base, 'projects', 'fresh'), { recursive: true });
	const start = async project =>
		(await call(`/api/projects/${project}/sessions`, { token: tokens.owner, method: 'POST', body: {} })).json();
	const watching = async name =>
		(await (await call('/api/projects', { token: tokens.owner })).json()).find(project => project.name === name)
			.watching;

	const fresh = await start('fresh');
	const again = await start('app');

	expect(await watching('fresh')).toBe(true);
	expect(await watching('app')).toBe(false);
	await Promise.all([stopSession(fresh.id), stopSession(again.id)]);
});

test('a tidy-up of the whole machine takes the owner, and starts one session that goes over every project there', async () => {
	expect((await call('/api/tidy', { token: tokens.comment, method: 'POST' })).status).toBe(403);

	const started = await call('/api/tidy', { token: tokens.owner, method: 'POST' });
	const { id } = await started.json();
	const session = [...allRunning()].find(running => running.id === id);

	expect(started.status).toBe(200);
	await stopSession(id);
	expect(session).toBeDefined();

	const remote = (token, project) => call('/api/remotes/tidy', { token, method: 'POST', body: { url: 'x', project } });

	expect((await remote(tokens.owner, 'shop')).status).toBe(403);
	expect((await remote(tokens.local, 'a/b')).status).toBe(400);
	expect((await remote(tokens.local, 'shop')).status).toBe(404);
});

test("git: reading takes the files role, changing takes the typing role, and a guest's own session only", async () => {
	const status = `/api/sessions/${session.id}/git/status`;
	const stage = { method: 'POST', body: { all: true } };

	// The project isn't a repository, so getting past the roles ends at 404
	expect((await call(status, { token: tokens.comment })).status).toBe(404);
	expect((await call(status, { token: tokens.watch })).status).toBe(403);
	expect((await call(`/api/sessions/${other.id}/git/status`, { token: tokens.comment })).status).toBe(403);
	expect((await call(`/api/sessions/${session.id}/git/stage`, { token: tokens.comment, ...stage })).status).toBe(403);
	expect((await call(`/api/sessions/${session.id}/git/stage`, { token: tokens.owner, ...stage })).status).toBe(404);

	// Which repositories it worked in is told all the same, and none is opened that it didn't
	const repos = await call(`/api/sessions/${session.id}/git/repos`, { token: tokens.comment });

	expect(repos.status).toBe(200);
	expect(await repos.json()).toEqual([]);

	const elsewhere = await call(`${status}?repo=${encodeURIComponent(base)}`, { token: tokens.owner });

	expect(elsewhere.status).toBe(404);
	expect(await elsewhere.text()).toBe('Not a repository this session worked in');
	const diff = await call(`/api/sessions/${session.id}/diffs?source=commit&ref=HEAD&repo=${encodeURIComponent(base)}`, {
		token: tokens.owner,
	});

	expect(await diff.text()).toBe('Not a repository this session worked in');
});

test("a repository nested in the session's folder has its files named from the folder, in the Git panel and its diffs", async () => {
	const app = path.join(base, 'projects', 'app');
	const mod = path.join(app, 'mods', 'a');
	const transcripts = path.join(base, 'claude', 'projects', app.replace(/[^a-zA-Z0-9]/g, '-'));
	const transcript = path.join(transcripts, `${session.id}.jsonl`);
	const git = (...args) =>
		Bun.spawnSync(['git', '-c', 'user.name=T', '-c', 'user.email=t@e.x', ...args], {
			cwd: mod,
			env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' },
		});
	const read = async route => (await call(`/api/sessions/${session.id}${route}`, { token: tokens.owner })).json();

	try {
		await mkdir(path.join(mod, 'src'), { recursive: true });
		git('init', '-q', '-b', 'main');
		await writeFile(path.join(mod, 'src', 'A.java'), 'class A {}\n');
		git('add', '.');
		git('commit', '-q', '-m', 'first');
		await writeFile(path.join(mod, 'src', 'A.java'), 'class A { int b; }\n');
		await mkdir(transcripts, { recursive: true });
		await writeFile(
			transcript,
			[
				{ type: 'user', uuid: 'p0', timestamp: '2026-11-29T12:00:00.000Z', message: { content: 'add b' } },
				{
					type: 'assistant',
					timestamp: '2026-11-29T12:00:01.000Z',
					message: {
						content: [
							{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: path.join(mod, 'src', 'A.java') } },
						],
					},
				},
				{
					type: 'user',
					timestamp: '2026-11-29T12:00:02.000Z',
					message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok' }] },
				},
			]
				.map(line => `${JSON.stringify(line)}\n`)
				.join(''),
		);

		const [found] = await read('/git/repos');

		expect(found).toMatchObject({ name: path.join('mods', 'a'), own: false, inside: true });

		const repo = `repo=${encodeURIComponent(found.root)}`;
		const named = path.join('mods', 'a', 'src', 'A.java');

		expect((await read(`/git/status?${repo}`)).unstaged).toMatchObject([{ path: 'src/A.java', here: named }]);
		expect((await read(`/diffs?source=changes&path=${encodeURIComponent(named)}&${repo}`)).files).toMatchObject([
			{ path: named, status: 'modified' },
		]);
		expect((await read(`/diffs?source=commit&ref=HEAD&${repo}`)).files.map(file => file.path)).toEqual([named]);
		// A file of it opened from the folder has its history read there, no repository named
		expect(await read(`/git/log?path=${encodeURIComponent(named)}`)).toMatchObject([{ subject: 'first' }]);
	} finally {
		await rm(path.join(app, 'mods'), { recursive: true, force: true });
		await rm(transcript, { force: true });
	}
});

test('a dropped file is saved outside the project for Claude to read, by whoever may type', async () => {
	const route = `/api/sessions/${session.id}/attachments?name=${encodeURIComponent('../Screen Shot.png')}`;
	const drop = token =>
		fetch(`${server.url}${route.slice(1)}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${token}` },
			body: 'png bytes',
		});

	expect((await drop(tokens.comment)).status).toBe(403);

	const { path: saved } = await (await drop(tokens.owner)).json();

	expect(path.basename(saved)).toMatch(/^\w+-Screen-Shot\.png$/);
	expect(saved).not.toContain(path.join('projects', 'app'));
	expect(await Bun.file(saved).text()).toBe('png bytes');

	// As the terminal sends a file dropped onto it: read from disk, as bytes
	const local = path.join(process.env.CLAUDE_CONFIG_DIR, 'dropped.png');

	await Bun.write(local, 'local png');

	const fromTerminal = await fetch(`${server.url}${route.slice(1)}`, {
		method: 'POST',
		headers: { authorization: `Bearer ${tokens.owner}`, 'content-type': 'application/octet-stream' },
		body: Bun.file(local),
	});

	expect(await Bun.file((await fromTerminal.json()).path).text()).toBe('local png');
});

test("a session that won't start says why, rather than leaving its client to retry", async () => {
	const id = '58a732eb-0000-4000-8000-00000000c1a0';
	const app = path.join(process.env.CLAUDE_CONFIG_DIR, '..', 'projects', 'app');

	await Bun.write(
		path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', app.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`),
		`${JSON.stringify({ type: 'user', cwd: app, sessionId: id, message: { content: 'hi' } })}\n`,
	);
	setClaudePath('/nowhere/claude');
	try {
		expect((await call(`/api/sessions/${id}/attach`, { token: tokens.owner })).status).toBe(404);

		const { startFailure } = await (await call(`/api/sessions/${id}`, { token: tokens.owner })).json();

		expect(startFailure).toStartWith(`Claude Code couldn't be started in ${app}`);
	} finally {
		setClaudePath(FAKE_CLAUDE);
	}
});

test("the manifest's icons are served without a login, and nothing else beside them is", async () => {
	const icon = await call('/icon-192.png');

	expect(icon.status).toBe(200);
	expect(icon.headers.get('content-type')).toBe('image/png');
	expect((await call('/build.js')).status).toBe(404);
});

test("adding a folder that isn't there is a 404, so its making can be offered, and with create it's made and added", async () => {
	const fresh = path.join(await mkdtemp(path.join(os.tmpdir(), 'paude-new-')), 'begun-here');
	const add = body => call('/api/projects', { token: tokens.owner, method: 'POST', body });

	// The owner's alone: a guest, whatever their role, adds no folder and makes none
	for (const token of [tokens.comment, tokens.watch]) {
		const refused = await call('/api/projects', { token, method: 'POST', body: { path: fresh, create: true } });

		expect(refused.status).toBe(403);
	}
	expect((await call('/api/projects', { method: 'POST', body: { path: fresh, create: true } })).status).toBe(401);
	expect(await stat(fresh).catch(() => null)).toBeNull();
	expect((await add({ path: fresh })).status).toBe(404);
	// The folders to pick one from, or a place to make one, are the owner's to read too
	const listed = await call(`/api/folders?path=${encodeURIComponent(path.dirname(fresh))}`, { token: tokens.owner });

	expect(listed.status).toBe(200);
	expect(await listed.json()).toMatchObject({ path: path.dirname(fresh), folders: [] });
	expect((await call('/api/folders', { token: tokens.comment })).status).toBe(403);
	expect((await call('/api/folders')).status).toBe(401);
	expect((await call(`/api/folders?path=${encodeURIComponent(fresh)}`, { token: tokens.owner })).status).toBe(404);
	expect((await add({ path: 'not/a/full/path' })).status).toBe(400);

	const made = await add({ path: fresh, create: true });

	expect(made.status).toBe(200);
	expect(await made.json()).toEqual({ name: 'begun-here', names: ['begun-here'] });
	expect((await stat(fresh)).isDirectory()).toBe(true);
});

test('a write from another site is refused', async () => {
	const response = await call('/api/projects', {
		token: tokens.owner,
		method: 'POST',
		body: { path: '/tmp' },
		headers: { origin: 'https://evil.example' },
	});

	expect(response.status).toBe(403);

	// A sandboxed frame or a file: page sends "null"; that was a server error, and is refused like any other site
	const sandboxed = await call('/api/projects', {
		token: tokens.owner,
		method: 'POST',
		body: { path: '/tmp' },
		headers: { origin: 'null' },
	});

	expect(sandboxed.status).toBe(403);
});

test('guests reach their own session only, and what their role allows', async () => {
	expect((await call('/api/projects', { token: tokens.comment })).status).toBe(403);
	expect((await call(`/api/sessions/${session.id}/files`, { token: tokens.comment })).status).toBe(200);
	expect((await call(`/api/sessions/${session.id}/files`, { token: tokens.watch })).status).toBe(403);
	expect((await call(`/api/sessions/${other.id}/files`, { token: tokens.comment })).status).toBe(403);
	expect(
		(await call(`/api/sessions/${other.id}/watch`, { token: tokens.comment, method: 'PUT', body: { watching: true } }))
			.status,
	).toBe(403);
	expect(
		(
			await call(`/api/sessions/${session.id}/watch`, {
				token: tokens.comment,
				method: 'PUT',
				body: { watching: true },
			})
		).status,
	).toBe(204);
});

test('making a file or folder takes the typing role, and is refused over what is there', async () => {
	const make = (body, token = tokens.owner) =>
		call(`/api/sessions/${session.id}/files`, { token, method: 'POST', body });

	expect((await make({ path: 'drafts/idea.md' }, tokens.comment)).status).toBe(403);
	expect(await (await make({ path: 'drafts/idea.md' })).json()).toEqual({
		path: 'drafts/idea.md',
		listed: true,
		hash: new Bun.CryptoHasher('sha256').update('').digest('hex'),
	});
	// An edit begun before the file was there is saved by making it with its text, answering the hash to save over
	const made = await (await make({ path: 'drafts/begun.md', text: 'first words\n' })).json();

	expect(made.hash).toBe(new Bun.CryptoHasher('sha256').update('first words\n').digest('hex'));
	expect(await Bun.file(path.join(base, 'projects', 'app', 'drafts', 'begun.md')).text()).toBe('first words\n');
	expect((await make({ path: 'drafts/begun.md', text: 'again\n' })).status).toBe(409);
	expect((await make({ path: 'drafts/idea.md' })).status).toBe(409);
	expect((await make({ path: 'drafts/later', folder: true })).status).toBe(200);
	expect((await make({ path: '../escape.md' })).status).toBe(400);
});

test("what a session made is edited wherever it landed, within what the owner may touch, or says why it can't be", async () => {
	const app = path.join(base, 'projects', 'app');
	const id = '00000000-0000-4000-8000-0000000000e1';
	const transcript = path.join(base, 'claude', 'projects', app.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
	const home = path.join(base, 'home');
	const pages = path.join(home, 'pages.md');
	const locked = path.join(home, 'locked.md');
	const plan = path.join(app, 'notes', 'plan.md');
	const at = new Date().toISOString();
	const wrote = (file, n) => ({
		type: 'assistant',
		sessionId: id,
		cwd: app,
		timestamp: at,
		message: {
			role: 'assistant',
			content: [{ type: 'tool_use', id: `w${n}`, name: 'Write', input: { file_path: file } }],
		},
	});
	const hashOf = text => new Bun.CryptoHasher('sha256').update(text).digest('hex');
	const { invite: reviewing } = await createInvite({ sessionId: id, name: 'reviewer', role: 'comment', hours: 1 });
	const { invite: pairing } = await createInvite({ sessionId: id, name: 'pair', role: 'drive', hours: 1 });
	const reviewer = await createToken('reviewer', { invite: reviewing });
	const pair = await createToken('pair', { invite: pairing });
	const read = (file, token = tokens.owner) =>
		call(`/api/sessions/${id}/artifact?path=${encodeURIComponent(file)}&text=1`, { token });
	const save = (body, token = tokens.owner) => call(`/api/sessions/${id}/artifact`, { token, method: 'PUT', body });

	await mkdir(home, { recursive: true });
	await mkdir(path.dirname(plan), { recursive: true });
	await writeFile(pages, '# pages\n', { mode: 0o600 });
	await writeFile(locked, 'look, not touch\n', { mode: 0o400 });
	await writeFile(plan, 'the plan\n');
	await Bun.write(
		transcript,
		[
			{ type: 'user', sessionId: id, cwd: app, timestamp: at, message: { role: 'user', content: 'write the pages' } },
			wrote(pages, 1),
			wrote(locked, 2),
			wrote(plan, 3),
		]
			.map(line => JSON.stringify(line))
			.join('\n') + '\n',
	);
	forgetStoredSessions();

	// Outside every project, for the owner: listed by its path, read with the hash to save over, and saved in place
	const listed = await (await call(`/api/sessions/${id}/artifacts`, { token: tokens.owner })).json();

	expect(Object.fromEntries(listed.map(made => [made.name, made.inFiles]))).toEqual({
		'pages.md': null,
		'locked.md': null,
		'plan.md': 'notes/plan.md',
	});

	const opened = await read(pages);

	expect(opened.status).toBe(200);
	expect(await opened.text()).toBe('# pages\n');
	expect(opened.headers.get('x-content-hash')).toBe(hashOf('# pages\n'));
	expect(opened.headers.get('x-read-only')).toBeNull();

	const saved = await save({ path: pages, text: '# pages\nmore\n', hash: hashOf('# pages\n') });

	expect(await saved.json()).toEqual({ hash: hashOf('# pages\nmore\n') });
	expect(await Bun.file(pages).text()).toBe('# pages\nmore\n');
	expect((await stat(pages)).mode & 0o777).toBe(0o600);

	// Over a version since changed, the newer one comes back rather than being lost
	const stale = await save({ path: pages, text: 'mine\n', hash: hashOf('# pages\n') });

	expect(stale.status).toBe(409);
	expect(await stale.json()).toEqual({ text: '# pages\nmore\n', hash: hashOf('# pages\nmore\n') });

	// One paude's user may not write is read, and says why it won't save
	expect(decodeURIComponent((await read(locked)).headers.get('x-read-only'))).toContain('may not write');
	expect((await save({ path: locked, text: 'touched\n', hash: hashOf('look, not touch\n') })).status).toBe(403);
	expect(await Bun.file(locked).text()).toBe('look, not touch\n');

	// Nothing the session didn't make, whoever asks
	expect((await save({ path: path.join(app, 'favicon.svg'), text: '', hash: 'x' })).status).toBe(404);

	// A guest sees only what was made in the project: outside it is nothing to them; Review reads but doesn't save
	expect((await save({ path: pages, text: 'x\n', hash: hashOf('# pages\nmore\n') }, pair)).status).toBe(404);
	expect(decodeURIComponent((await read(plan, reviewer)).headers.get('x-read-only'))).toBe(
		'Your invite does not include editing',
	);
	expect((await save({ path: plan, text: 'x\n', hash: hashOf('the plan\n') }, reviewer)).status).toBe(403);
	expect((await save({ path: plan, text: 'the plan, paired\n', hash: hashOf('the plan\n') }, pair)).status).toBe(200);
	expect(await Bun.file(plan).text()).toBe('the plan, paired\n');
});

test('a session keeps itself warm to go at its own address, asking no one, and leaves a longer keeping as it is', async () => {
	const at = id => `${server.url}api/session-starts/${session.id}/${startToken(hookSecret, id)}/to-go`;
	const before = Date.now();

	expect((await fetch(at(other.id), { method: 'POST' })).status).toBe(404);

	const kept = await (await fetch(at(session.id), { method: 'POST' })).json();

	expect(kept).toMatchObject({ kept: 'to-go', already: false });
	expect(kept.warmUntil).toBeGreaterThanOrEqual(before + TO_GO_HOURS * 60 * 60 * 1000);
	expect(toGoOf(session.id)).toBe(true);
	expect(await (await fetch(at(session.id), { method: 'POST' })).json()).toMatchObject({ already: true });

	await keepWarm(session.id, 12, Date.now(), { going: true });
	expect(await (await fetch(at(session.id), { method: 'POST' })).json()).toMatchObject({
		kept: 'going',
		already: true,
	});
	expect(keptOf(session.id)).toBe('going');
	await keepWarm(session.id, 0);
});

test('a session asks to start another at its own address, its people are asked, and a yes from one who types starts it', async () => {
	const at = `/api/session-starts/${session.id}/${startToken(hookSecret, session.id)}`;
	const ask = (body, { signal } = {}) =>
		fetch(`${server.url}${at.slice(1)}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal,
		});
	const asking = async () =>
		(await (await call(`/api/sessions/${session.id}/asking`, { token: tokens.owner })).json()).asking;
	const answer = (key, token = tokens.owner) =>
		call(`/api/sessions/${session.id}/answer`, {
			token,
			method: 'POST',
			body: { question: 'Start a new session in app, as this session asks?', key },
		});
	const { invite: pairing } = await createInvite({ sessionId: session.id, name: 'pal', role: 'drive', hours: 1 });
	const pal = await createToken('pal', { invite: pairing });
	const { invite: playing } = await createInvite({ sessionId: session.id, name: 'kid', role: 'play', hours: 1 });
	const kid = await createToken('kid', { invite: playing });

	// Another session's token, or none, is nothing; a request needs words, and a project that's here
	expect(
		(await fetch(`${server.url}api/session-starts/${session.id}/${startToken(hookSecret, other.id)}`)).status,
	).toBe(404);
	expect((await ask({ prompt: '' })).status).toBe(400);
	expect((await ask({ prompt: 'go', project: 'nowhere' })).status).toBe(400);

	const answers = readAnswers((await ask({ prompt: 'write the release notes' })).body);

	expect((await answers.next()).value).toEqual({ asked: true });
	await Bun.sleep(50);
	expect(await asking()).toMatchObject({
		paude: 'start',
		question: 'Start a new session in app, as this session asks?',
		details: ['In app:', 'write the release notes'],
	});
	expect(statusOf(session.id)).toBe('waiting');
	// Asked from a command left running in the background, Claude's turns go on; the question still shows
	await setStatus(session.id, 'ready');
	expect(statusOf(session.id)).toBe('waiting');
	// Answering it takes what typing into the session takes: not a player's tap, nor a reviewer's
	expect((await answer('1', kid)).status).toBe(403);
	expect((await answer('1', tokens.comment)).status).toBe(403);
	expect((await answer('2', pal)).status).toBe(204);

	let last;

	for await (const line of answers) last = line;
	expect(last).toEqual({ declined: true, by: 'pal' });
	expect((await asking())?.paude).toBeUndefined();
	expect(statusOf(session.id)).toBe('ready');

	// A yes starts it as the owner's, and the two find each other
	const again = readAnswers((await ask({ prompt: 'write the release notes' })).body);

	await again.next();
	await Bun.sleep(50);
	expect((await answer('1')).status).toBe(204);
	for await (const line of again) last = line;

	const started = last.started;

	expect(started).toMatchObject({ project: 'app', status: expect.any(String) });
	expect(started.transcript === null || typeof started.transcript === 'string').toBe(true);
	expect(started.page).toEndWith(`/#/sessions/${started.id}`);
	expect(originPrompt(started.id)).toContain(session.id);

	const found = await (await fetch(`${server.url}${at.slice(1)}`)).json();

	expect(found.started.map(({ id }) => id)).toEqual([started.id]);

	const back = await (
		await fetch(`${server.url}api/session-starts/${started.id}/${startToken(hookSecret, started.id)}`)
	).json();

	expect(back.from).toMatchObject({ id: session.id });

	// The asker going away withdraws the question
	const leaving = new AbortController();
	const withdrawn = readAnswers((await ask({ prompt: 'never mind' }, { signal: leaving.signal })).body);

	await withdrawn.next();
	await Bun.sleep(50);
	expect((await asking())?.paude).toBe('start');
	leaving.abort();
	await Bun.sleep(200);
	expect((await asking())?.paude).toBeUndefined();
	await stopSession(started.id);
});

test('a session asks to send another a prompt, its people are asked, and a yes types it in there, saying who sent it', async () => {
	const at = `/api/session-starts/${session.id}/${startToken(hookSecret, session.id)}`;
	const ask = body =>
		fetch(`${server.url}${at.slice(1)}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});
	// The inbox as the server has it, whatever another test file left it with
	await initClaudeInbox(path.join(base, 'data'));
	// It names a session paude has, not itself, and says something
	expect((await ask({ ask: other.id, prompt: '' })).status).toBe(400);
	expect((await ask({ ask: session.id, prompt: 'push it' })).status).toBe(400);
	expect((await ask({ ask: 'nowhere', prompt: 'push it' })).status).toBe(400);

	const answers = readAnswers((await ask({ ask: other.id, prompt: 'push what you left unpushed' })).body);

	expect((await answers.next()).value).toEqual({ asked: true });
	await Bun.sleep(50);

	const { asking } = await (await call(`/api/sessions/${session.id}/asking`, { token: tokens.owner })).json();

	expect(asking).toMatchObject({ paude: 'ask', details: expect.arrayContaining(['push what you left unpushed']) });
	expect(
		(
			await call(`/api/sessions/${session.id}/answer`, {
				token: tokens.owner,
				method: 'POST',
				body: { question: asking.question, key: '1' },
			})
		).status,
	).toBe(204);

	let last;

	for await (const line of answers) last = line;
	expect(last).toMatchObject({ held: { why: 'opening' }, session: { id: other.id } });

	// Waiting in its inbox to be typed in once its prompt box is free (the stand-in Claude draws none)
	expect(waitingToAsk(other.id)).toBe(true);
	const [sent] = waitingMessages(other.id);

	expect(sent.prompt).toStartWith(`From the paude session "`);
	expect(sent.prompt).toContain(`(${session.id}), sent on`);
	expect(sent.prompt).toEndWith('\n\npush what you left unpushed');
	await cancelAsk(other.id, waitingMessages(other.id)[0].id);
});

test('a prompt to a session this one started, or the one it was started from, goes without asking anyone', async () => {
	const ask = (from, body) =>
		fetch(`${server.url}api/session-starts/${from.id}/${startToken(hookSecret, from.id)}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});

	await initClaudeInbox(path.join(base, 'data'));
	await recordStart(other.id, { from: session.id, fromTitle: 'parent', fromProject: 'p', by: 'Owner' });

	for (const [from, to] of [
		[session, other],
		[other, session],
	]) {
		const lines = [];

		for await (const line of readAnswers((await ask(from, { ask: to.id, prompt: 'carry on' })).body)) lines.push(line);
		expect(lines).not.toContainEqual({ asked: true });
		expect(lines.at(-1).session).toMatchObject({ id: to.id });

		const sent = waitingMessages(to.id).at(-1);

		expect(sent.prompt).toContain(`(${from.id}), which started this one or was started from it:`);
		await cancelAsk(to.id, sent.id);
	}
});

test("a session reads another's screen as it is now, asking no one and leaving its size alone", async () => {
	const look = (of, token = startToken(hookSecret, session.id)) =>
		fetch(`${server.url}api/session-starts/${session.id}/${token}/screen?of=${of}`);
	const size = [other.cols, other.rows];

	other.typeIn('look at this\r');

	let screen;

	for (let tries = 0; tries < 50 && !screen?.lines.includes('echo: look at this'); tries++) {
		await Bun.sleep(40);
		screen = await (await look(other.id)).json();
	}
	expect(screen).toMatchObject({ session: { id: other.id }, cols: size[0], rows: size[1] });
	expect(screen.lines).toContain('echo: look at this');
	expect(screen.lines.length).toBeLessThanOrEqual(other.rows);
	expect(screen.lines.at(-1)).not.toBe('');
	expect([other.cols, other.rows]).toEqual(size);

	expect((await look(other.id, startToken(hookSecret, other.id))).status).toBe(404);
	expect((await look('')).status).toBe(400);
	expect((await look('nobody')).status).toBe(404);
});

// `paude` as a session's Claude runs it, with that session's own address
const paude = async (from, ...args) => {
	const run = Bun.spawn(['bun', path.join(import.meta.dir, '..', '..', 'bin', 'paude.js'), ...args], {
		env: {
			...process.env,
			PAUDE_START: `${server.url}api/session-starts/${from.id}/${startToken(hookSecret, from.id)}`,
		},
		stdin: 'ignore',
		stdout: 'pipe',
		stderr: 'pipe',
		timeout: 12_000,
	});
	const [out, err, code] = await Promise.all([
		new Response(run.stdout).text(),
		new Response(run.stderr).text(),
		run.exited,
	]);

	return { out, err, code };
};

// What paude asks the people in a session, once it does, answered by its owner
const answered = async (id, key) => {
	for (let look = 0; look < 100; look += 1) {
		const { asking } = await (await call(`/api/sessions/${id}/asking`, { token: tokens.owner })).json();

		if (asking?.paude) {
			const body = { question: asking.question, key };

			expect((await call(`/api/sessions/${id}/answer`, { token: tokens.owner, method: 'POST', body })).status).toBe(
				204,
			);

			return asking;
		}
		await Bun.sleep(50);
	}
	throw new Error('Nothing was asked');
};

// A stopped session that asks how to resume when it's opened: its id, what its stand-in Claude hears, and how to end it
const stoppedLongAgo = async id => {
	const app = path.join(base, 'projects', 'app');
	const heard = path.join(base, `${id}.txt`);

	await Bun.write(
		path.join(base, 'claude', 'projects', app.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`),
		`${JSON.stringify({ type: 'user', sessionId: id, cwd: app, message: { role: 'user', content: 'build the site' } })}\n`,
	);
	await initClaudeInbox(path.join(base, 'data'));
	process.env.PAUDE_FAKE_HEARD = heard;
	setClaudePath(path.join(import.meta.dir, '..', 'sessions', 'fixtures', 'resuming-claude.js'));
	setLandingWaits({ openingMs: 10_000 });

	return {
		heard: async () => ((await Bun.file(heard).exists()) ? Bun.file(heard).text() : ''),
		done: async () => {
			delete process.env.PAUDE_FAKE_HEARD;
			setClaudePath(FAKE_CLAUDE);
			setLandingWaits({ openingMs: 300 });
			await stopSession(id);
			forgetStoredSessions();
		},
	};
};

test('a session reopened at the question on resuming holds the prompt, its asker chooses, and the prompt goes in once', async () => {
	const child = '00000000-0000-4000-8000-0000000000b2';
	const { heard, done } = await stoppedLongAgo(child);

	await recordStart(child, { from: session.id, fromTitle: 'parent', fromProject: 'app', by: 'Owner' });
	// `other` is left with no lineage to the child, or to anything

	try {
		const first = await paude(session, 'ask', child, '--', 'rerun the suite');

		expect(first.code).toBe(2);
		expect(first.err).toContain('opening it');
		expect(first.out).not.toContain('Sent');
		expect(first.out).toContain('This session is 10h 26m old and 366k tokens.');
		expect(first.out).toContain("3. Don't ask again (the person's to choose)");
		expect(first.out).toContain(`\`paude answer ${child} 1\` or \`paude answer ${child} 2\``);
		expect(first.out).toContain("don't send it again");

		// Waiting, to the page and to lineage; and the page can answer it as any question
		expect(statusOf(child)).toBe('waiting');
		expect((await (await call(`/api/sessions/${child}/asking`, { token: tokens.owner })).json()).asking).toMatchObject({
			details: ['This session is 10h 26m old and 366k tokens.'],
			options: [{ key: '1' }, { key: '2' }, { key: '3' }],
		});
		expect((await paude(session, 'lineage')).out).toContain(`in app, waiting`);

		// Sent again all the same, it's the one prompt still
		expect((await paude(session, 'ask', child, '--', 'rerun the suite')).code).toBe(2);
		expect(waitingMessages(child)).toHaveLength(1);

		const lasting = await paude(session, 'answer', child, '3');

		expect(lasting.code).toBe(1);
		expect(lasting.err).toContain("is the person's to choose");
		expect((await paude(session, 'answer', child)).out).toContain('2. Resume full session as-is');

		// A session with no lineage to it is put to its own people first
		const stranger = paude(other, 'answer', child, '1');

		const asking = await answered(other.id, '2');

		expect(asking.question).toStartWith('Choose "Resume from summary (instant, recommended)" for "');
		expect(asking.details).toContain('This session is 10h 26m old and 366k tokens.');

		const turnedDown = await stranger;

		expect(turnedDown.code).toBe(1);
		expect(turnedDown.out).toContain('nothing was chosen');
		expect(await heard()).toBe('');

		const chosen = await paude(session, 'answer', child, '2');

		expect(chosen.code).toBe(0);
		expect(chosen.out).toStartWith('Chose "Resume full session as-is".\nSent:');
		await Bun.sleep(1500);

		const all = await heard();

		expect(all).toStartWith('chose Resume full session as-is\n');
		expect(all.match(/^prompt /gm)).toHaveLength(1);
		expect(all).toContain('rerun the suite');
		expect(statusOf(child)).toBe('ready');
		// Nothing left to choose, and a prompt to it now goes straight in
		expect((await paude(session, 'answer', child, '1')).err).toContain('nothing to choose');
		const next = await paude(session, 'ask', child, 'and push');

		expect(next.code).toBe(0);
		expect(next.out).toStartWith('Sent:');
	} finally {
		await done();
	}
}, 30_000);

test('across two paudes a prompt held at the question on resuming says so, and the choice goes there on a yes here', async () => {
	const there = '00000000-0000-4000-8000-0000000000b3';
	const { heard, done } = await stoppedLongAgo(there);
	const here = server.url.href.replace(/\/$/, '');

	await saveToken(here, tokens.owner, 'far', { makeDefault: false });

	try {
		const sending = paude(session, 'ask', `far:${there}`, 'rerun the suite');

		await answered(session.id, '1');

		const held = await sending;

		expect(held.code).toBe(2);
		expect(held.out).toContain(`\`paude answer far:${there} 2\``);
		expect((await paude(session, 'answer', `far:${there}`)).out).toContain(
			'This session is 10h 26m old and 366k tokens.',
		);
		expect((await paude(session, 'answer', `far:${there}`, '3')).err).toContain("is the person's to choose");

		const choosing = paude(session, 'answer', `far:${there}`, '1');

		expect((await answered(session.id, '1')).question).toContain(' on far, as this session asks?');

		const chosen = await choosing;

		expect(chosen.code).toBe(0);
		expect(chosen.out).toContain('\nSent');
		expect(await heard()).toStartWith('chose Resume from summary (instant, recommended)\nprompt ');
	} finally {
		await done();
		await forget(here);
	}
}, 30_000);

test('a session started in a folder nobody has trusted says it waits on a person, keeps its prompt, and is only theirs to answer', async () => {
	const heard = path.join(base, 'untrusted-heard.txt');
	const here = server.url.href.replace(/\/$/, '');

	await initClaudeInbox(path.join(base, 'data'));
	await saveToken(here, tokens.owner, 'far', { makeDefault: false });
	process.env.PAUDE_FAKE_HEARD = heard;
	setClaudePath(path.join(import.meta.dir, '..', 'sessions', 'fixtures', 'starting-claude.js'));
	setLandingWaits({ openingMs: 10_000 });

	const idIn = out => out.match(/\(((?:far:)?[\w-]{36})\)/)[1];
	const ids = [];

	try {
		const starting = paude(session, 'start', '--', 'write the notes');

		await answered(session.id, '1');

		const run = await starting;
		const id = idIn(run.out);

		ids.push(id);
		expect(run.code).toBe(2);
		expect(run.err).toContain('Starting it');
		expect(run.out).toMatch(/^Started, on .+'s yes, but it hasn't taken its prompt yet:/);
		expect(run.out).toContain('in app, waiting');
		expect(run.out).toContain('Trust this folder?');
		expect(run.out).toContain(`/#/sessions/${id}`);
		expect(run.out).toContain("don't start it again");

		expect((await paude(session, 'lineage')).out).toContain('asks:       Trust this folder?');

		// Not another session's to answer, though this one started it
		for (const args of [[id], [id, '2']]) {
			const refused = await paude(session, 'answer', ...args);

			expect(refused.code).toBe(1);
			expect(refused.err).toContain('only the person can answer');
		}

		// A prompt sent meanwhile waits behind it, typed at nothing
		const sent = await paude(session, 'ask', id, 'and push');

		expect(sent.code).toBe(2);
		expect(await Bun.file(heard).exists()).toBe(false);

		// Someone who may talk to Claude but not type can't trust a folder; the owner can
		const { invite } = await createInvite({ sessionId: id, name: 'player', role: 'play', hours: 1 });
		const player = await createToken('player', { invite });
		const body = { question: 'Trust this folder?', key: '2' };

		expect((await call(`/api/sessions/${id}/answer`, { token: player, method: 'POST', body })).status).toBe(403);
		expect(await Bun.file(heard).exists()).toBe(false);
		expect((await call(`/api/sessions/${id}/answer`, { token: tokens.owner, method: 'POST', body })).status).toBe(204);
		for (
			let look = 0;
			look < 100 &&
			!(
				await Bun.file(heard)
					.text()
					.catch(() => '')
			).includes('prompt ');
			look += 1
		)
			await Bun.sleep(50);
		expect(await Bun.file(heard).text()).toBe('chose Yes, I trust this folder\nprompt "write the notes"\n');

		// Started through another paude it says the same
		const farther = paude(session, 'start', '--project', 'far:app', '--', 'write them there');

		await answered(session.id, '1');

		const far = await farther;

		ids.push(idIn(far.out).replace('far:', ''));
		expect(far.code).toBe(2);
		expect(far.out).toContain('Trust this folder?');
	} finally {
		delete process.env.PAUDE_FAKE_HEARD;
		setClaudePath(FAKE_CLAUDE);
		setLandingWaits({ openingMs: 300 });
		for (const id of ids) await stopSession(id);
		await forget(here);
	}
}, 40_000);

test("a session starts one in a project on another paude, and sends it a prompt, on this paude's login there", async () => {
	const at = `/api/session-starts/${session.id}/${startToken(hookSecret, session.id)}`;
	const ask = body =>
		fetch(`${server.url}${at.slice(1)}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
		});
	const sayYes = async () => {
		await Bun.sleep(50);

		const { asking } = await (await call(`/api/sessions/${session.id}/asking`, { token: tokens.owner })).json();

		expect(
			(
				await call(`/api/sessions/${session.id}/answer`, {
					token: tokens.owner,
					method: 'POST',
					body: { question: asking.question, key: '1' },
				})
			).status,
		).toBe(204);

		return asking;
	};
	const lastOf = async answers => {
		let last;

		for await (const line of answers) last = line;

		return last;
	};
	// The other paude is this one, reached on a login of its own by the name far: both ends of it at once
	const here = server.url.href.replace(/\/$/, '');
	// One too old to know the route answers with its page, as an old paude does
	const old = Bun.serve({
		port: 0,
		hostname: '127.0.0.1',
		fetch: () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
	});
	const oldUrl = `http://127.0.0.1:${old.port}`;
	const goneUrl = 'http://127.0.0.1:1';

	await initClaudeInbox(path.join(base, 'data'));
	await saveToken(here, tokens.owner, 'far', { makeDefault: false });
	await saveToken(oldUrl, 'old-token', 'old', { makeDefault: false });
	await saveToken(goneUrl, 'gone-token', 'gone', { makeDefault: false });

	try {
		// The route there is its owner's alone
		expect((await call('/api/session-starts/forwarded', { method: 'POST', body: { check: true } })).status).toBe(401);
		expect(
			(await call('/api/session-starts/forwarded', { token: tokens.comment, method: 'POST', body: { check: true } }))
				.status,
		).toBe(403);

		// Refused before anyone here is asked: no login by that name, one that can't be reached, one too old, no such
		// project there
		const refused = async project => {
			const response = await ask({ prompt: 'go', project });

			expect(response.status).toBe(400);

			return response.text();
		};

		expect(await refused('nowhere:app')).toContain("isn't logged into a paude called nowhere");
		expect(await refused('gone:app')).toContain("gone (http://127.0.0.1:1) can't be reached");
		expect(await refused('old:app')).toContain("old's paude is too old");
		expect(await refused('far:attic')).toBe('On far: No project here is called attic');
		// Named by its address too, case aside
		expect(await refused(`${here.toUpperCase()}:attic`)).toBe('On far: No project here is called attic');

		// Asked here as any start is, and started there as its owner's
		const answers = readAnswers((await ask({ prompt: 'build the area mod', project: 'far:app' })).body);

		expect((await answers.next()).value).toEqual({ asked: true });

		const asking = await sayYes();

		expect(asking.question).toBe('Start a new session in app on far, as this session asks?');
		expect(asking.details[0]).toBe('In app on far:');

		const { started, by } = await lastOf(answers);

		expect(by).toEqual(expect.any(String));
		expect(started).toMatchObject({ server: 'far', project: 'app', page: `${here}/#/sessions/${started.id}` });
		expect(originPrompt(started.id)).toContain(`(${session.id}, in app on the paude `);

		// Each side finds the other, across the two
		const lineage = async id =>
			(await fetch(`${server.url}api/session-starts/${id}/${startToken(hookSecret, id)}`)).json();

		expect((await lineage(session.id)).started).toContainEqual(
			expect.objectContaining({ id: started.id, server: 'far', project: 'app' }),
		);
		expect((await lineage(started.id)).from).toMatchObject({
			id: session.id,
			server: 'far',
			by,
			status: expect.any(String),
		});

		// Its screen there is this one's to look at; another session's there, or one there by no such name, isn't
		const look = async of => fetch(`${server.url}${at.slice(1)}/screen?of=${encodeURIComponent(of)}`);
		const seen = await look(`far:${started.id}`);

		expect(seen.status).toBe(200);
		expect((await seen.json()).session).toMatchObject({ id: started.id, server: 'far' });
		const unrelated = await look(`far:${other.id}`);

		expect(unrelated.status).toBe(404);
		expect(await unrelated.text()).toContain("isn't a session this one started");
		expect(await (await look('nowhere:abc')).text()).toContain("isn't logged into a paude called nowhere");
		await recordStartElsewhere(session.id, { id: 'aged', server: oldUrl, name: 'old' });
		expect(await (await look('aged')).text()).toContain("old's paude is too old to show");
		expect((await call(`/api/session-starts/forwarded/${started.id}/screen`)).status).toBe(401);
		expect((await call(`/api/session-starts/forwarded/${started.id}/screen`, { token: tokens.comment })).status).toBe(
			403,
		);

		// A prompt sent to it there, named <paude>:<id>, says where it came from
		const sending = readAnswers((await ask({ ask: `far:${started.id}`, prompt: 'and test it' })).body);

		await sending.next();
		expect((await sayYes()).question).toContain('on far, as this session asks?');
		expect((await lastOf(sending)).session).toMatchObject({ id: started.id, server: 'far' });

		const [sent] = waitingMessages(started.id);

		expect(sent.prompt).toContain(`(${session.id}, on the paude `);
		expect(sent.prompt).toEndWith('\n\nand test it');
		expect((await ask({ ask: 'far:nobody', prompt: 'hello' })).status).toBe(400);
		await cancelAsk(started.id, sent.id);
		await stopSession(started.id);
	} finally {
		old.stop(true);
		for (const url of [here, oldUrl, goneUrl]) await forget(url);
	}
});

test('moving, deleting, restoring and uploading take the typing role; a download is the file to save', async () => {
	const files = (action, body, { token = tokens.owner, method = 'POST' } = {}) =>
		call(`/api/sessions/${session.id}/files/${action}`, { token, method, body });
	const upload = (query, token = tokens.owner) =>
		fetch(`${server.url}api/sessions/${session.id}/files/upload?${query}`, {
			method: 'PUT',
			headers: { authorization: `Bearer ${token}` },
			body: 'uploaded\n',
		});

	expect((await upload('path=up.txt', tokens.comment)).status).toBe(403);
	expect(await (await upload('path=up.txt')).json()).toEqual({ path: 'up.txt', listed: true });
	expect((await upload('path=up.txt')).status).toBe(409);
	expect((await upload('path=up.txt&replace=1')).status).toBe(200);

	const download = await call(`/api/sessions/${session.id}/raw?path=up.txt&download=1`, { token: tokens.comment });

	expect(download.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''up.txt");

	expect((await files('move', { moves: [{ from: 'up.txt', to: 'down.txt' }] }, { token: tokens.comment })).status).toBe(
		403,
	);
	expect((await files('move', { moves: [{ from: 'up.txt', to: 'down.txt' }] })).status).toBe(200);
	expect((await files('copy', { copies: [{ from: 'down.txt', to: 'again.txt' }] })).status).toBe(200);

	const { trash } = await (await files('delete', { paths: ['down.txt', 'again.txt'] })).json();

	expect((await files('restore', { trash }, { token: tokens.comment })).status).toBe(403);
	expect(await (await files('restore', { trash })).json()).toEqual({ restored: ['down.txt', 'again.txt'] });
	expect((await files('delete', {})).status).toBe(400);
});

test('archiving takes the owner; an archived session leaves the list but not a search, and a filter finds it', async () => {
	const app = path.join(base, 'projects', 'app');
	const id = '00000000-0000-4000-8000-0000000000a1';
	const transcript = path.join(base, 'claude', 'projects', app.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`);
	const listed = async query =>
		(await (await call(`/api/sessions?limit=50${query}`, { token: tokens.owner })).json()).map(found => found.id);
	const archive = (archived, token = tokens.owner) =>
		call('/api/sessions/archive', { token, method: 'POST', body: { ids: [id], archived } });

	await Bun.write(
		transcript,
		`${JSON.stringify({ type: 'user', sessionId: id, cwd: app, message: { role: 'user', content: 'tidy the attic' } })}\n`,
	);
	// Written behind paude's back, as Claude run outside it would: listed afresh rather than in a while
	forgetStoredSessions();

	expect(await listed('')).toContain(id);
	expect((await archive(true, tokens.comment)).status).toBe(403);
	expect((await archive(true)).status).toBe(204);
	expect(await listed('')).not.toContain(id);
	expect(await listed('&q=attic')).toEqual([id]);
	expect(await listed('&filter=archived')).toEqual([id]);
	expect((await archive(false)).status).toBe(204);
	expect(await listed('')).toContain(id);

	// Taken back up, it's in use: no longer archived
	await archive(true);
	await call(`/api/sessions/${id}/prompt`, { token: tokens.owner, method: 'POST', body: { text: 'and the cellar' } });
	expect(isArchived(id)).toBe(false);
	await stopSession(id);
});

test("other servers are listed only for this machine's own logins", async () => {
	expect((await call('/api/remotes', { token: tokens.owner })).status).toBe(403);
	expect((await call('/api/remotes', { token: tokens.local })).status).toBe(200);
});

test("another paude's sessions and projects are relayed only for this machine's own logins, and never past their routes", async () => {
	const there = encodeURIComponent('https://example.invalid');

	// Not this machine's login: refused before anything is relayed
	expect((await call(`/api/remotes/at/${there}/api/sessions/a/links`, { token: tokens.owner })).status).toBe(403);
	// A lounge cabinet's routes there are relayed (to a server this machine isn't logged into, here), and nothing past them
	for (const route of ['play', 'frame', 'watch', 'restart', 'icon'])
		expect(
			await (await call(`/api/remotes/at/${there}/api/cabinets/doodle-duel/${route}`, { token: tokens.local })).text(),
		).toBe('Not one of your servers');
	expect(
		await (await call(`/api/remotes/at/${there}/api/cabinets/doodle-duel/frame/more`, { token: tokens.local })).text(),
	).not.toBe('Not one of your servers');
	expect((await call(`/api/remotes/at/${there}/api/projects`, { token: tokens.comment })).status).toBe(403);
	// Dot segments, escaped or not, are resolved away before routing, leaving no relayed route; an escaped separator is
	// refused outright
	for (const route of ['/api/sessions/a/%2e%2e/%2e%2e/auth', '/api/sessions/a/%2E%2e/%2e%2E/x'])
		expect((await call(`/api/remotes/at/${there}${route}`, { token: tokens.local })).status).toBe(404);
	for (const route of ['/api/sessions/a/x%2fy', '/api/sessions/a/x%5cy'])
		expect((await call(`/api/remotes/at/${there}${route}`, { token: tokens.local })).status).toBe(400);
	// Nor its sockets: a session's attach there, or a side shell in its folder there, is relayed for this machine's login
	// alone, to one of its servers
	for (const socket of ['attach', 'shell']) {
		expect((await call(`/api/remotes/at/${there}/api/sessions/a/${socket}`, { token: tokens.owner })).status).toBe(403);
		expect((await call(`/api/remotes/at/${there}/api/sessions/a/${socket}`, { token: tokens.local })).status).toBe(404);
	}
	// Not one of its servers, or no address at all
	expect((await call(`/api/remotes/at/${there}/api/sessions/a/links`, { token: tokens.local })).status).toBe(404);
	expect((await call('/api/remotes/at/%E0%A4%A/api/sessions/a', { token: tokens.local })).status).toBe(404);
});

test("restarting a session's Claude is the owner's, on a session that exists", async () => {
	expect((await call('/api/sessions/a/restart', { method: 'POST', token: tokens.comment })).status).toBe(403);
	expect((await call('/api/sessions/nope/restart', { method: 'POST', token: tokens.owner })).status).toBe(404);
});

test("a new arcade game on another paude is made only for this machine's own logins, and only on one of its servers", async () => {
	const game = { name: 'Moon Rocks', player: 'Ada', reading: 'learning' };

	// Not this machine's login: refused before anything is relayed
	expect(
		(
			await call('/api/remotes/arcade', {
				method: 'POST',
				token: tokens.owner,
				body: { url: 'https://example.invalid', ...game },
			})
		).status,
	).toBe(403);
	// Not one of its servers
	const refused = await call('/api/remotes/arcade', {
		method: 'POST',
		token: tokens.local,
		body: { url: 'https://example.invalid', ...game },
	});

	expect(refused.status).toBe(404);
	expect(await refused.text()).toBe('Not one of your servers');
	// A link there may open a session's arcade, and nothing but a session's id names one
	expect(
		(
			await call('/api/remotes/open', {
				method: 'POST',
				token: tokens.local,
				body: { url: 'https://example.invalid', arcade: 'a' },
			})
		).status,
	).toBe(404);
});

test('a file a session made on another paude comes through the relay as it is, with the headers that keep it so', async () => {
	const far = Bun.serve({
		port: 0,
		fetch: request =>
			new Response(new Uint8Array([137, 80, 78, 71]), {
				headers: {
					'content-type': 'image/png',
					'content-disposition': `inline; filename*=UTF-8''shot.png`,
					'content-security-policy': 'sandbox allow-scripts',
					'x-content-type-options': 'nosniff',
					'x-far-path': new URL(request.url).pathname + new URL(request.url).search,
					'set-cookie': 'theirs=1',
				},
			}),
	});

	try {
		const url = `http://127.0.0.1:${far.port}`;

		await saveToken(url, 'far-token', undefined, { makeDefault: false });

		const response = await call(
			`/api/remotes/at/${encodeURIComponent(url)}/api/sessions/a/artifact?path=%2Ftmp%2Fshot.png`,
			{
				token: tokens.local,
			},
		);

		expect(response.status).toBe(200);
		expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([137, 80, 78, 71]);
		expect(response.headers.get('content-type')).toBe('image/png');
		expect(response.headers.get('content-disposition')).toBe(`inline; filename*=UTF-8''shot.png`);
		expect(response.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		// Only those: nothing else of the far end's reaches the browser
		expect(response.headers.get('x-far-path')).toBeNull();
		expect(response.headers.get('set-cookie')).toBeNull();
	} finally {
		far.stop(true);
	}
});

test('a machine that shares its servers lists them for the owner password too, never for an invite', async () => {
	await Bun.write(path.join(process.env.XDG_CONFIG_HOME, 'paude', 'server.json'), '{ "shareRemotes": true }');

	try {
		expect((await call('/api/remotes', { token: tokens.owner })).status).toBe(200);
		expect((await call('/api/remotes', { token: tokens.comment })).status).toBe(403);
		expect((await (await call('/api/auth', { token: tokens.owner })).json()).identity.remotes).toBe(true);
		expect((await (await call('/api/auth', { token: tokens.comment })).json()).identity.remotes).toBeUndefined();
	} finally {
		await rm(path.join(process.env.XDG_CONFIG_HOME, 'paude', 'server.json'));
	}
});

test('an invite link carries the public address when the server has one, else where the request came in', async () => {
	const settings = path.join(process.env.XDG_CONFIG_HOME, 'paude', 'server.json');
	const invite = { method: 'POST', token: tokens.owner, body: { name: 'Ryan', role: 'watch', hours: 1 } };
	const headers = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'workbook.local', 'x-forwarded-for': '10.0.0.2' };

	const local = await (await call(`/api/sessions/${session.id}/invites`, invite)).json();

	expect(local.link).toBe(`${server.url}#/join/${local.token}`);

	const proxied = await (await call(`/api/sessions/${session.id}/invites`, { ...invite, headers })).json();

	expect(proxied.link).toBe(`https://workbook.local/#/join/${proxied.token}`);

	await setPublicUrl('https://workbook.tail1234.ts.net/');

	try {
		const published = await (await call(`/api/sessions/${session.id}/invites`, { ...invite, headers })).json();

		expect(published.link).toBe(`https://workbook.tail1234.ts.net/#/join/${published.token}`);
		await setPublicUrl(null);
		expect(await Bun.file(settings).json()).toEqual({});
	} finally {
		await rm(settings, { force: true });
	}
});

test('a server tells anyone asking the name it goes by', async () => {
	const settings = path.join(process.env.XDG_CONFIG_HOME, 'paude', 'server.json');

	expect((await (await call('/api/auth')).json()).name).toBeNull();

	await setServerName('  laptop  ');

	try {
		expect((await (await call('/api/auth')).json()).name).toBe('laptop');
		await setServerName('');
		expect(await Bun.file(settings).json()).toEqual({});
	} finally {
		await rm(settings, { force: true });
	}
});

test('hooks need the secret, and report on the session in their address', async () => {
	const post = (secret, payload) => call(`/api/hooks/${secret}/${session.id}`, { method: 'POST', body: payload });

	expect((await post('guess', { hook_event_name: 'Stop' })).status).toBe(404);
	expect(
		(await post(hookSecret, { hook_event_name: 'Notification', notification_type: 'permission_prompt' })).status,
	).toBe(204);
	expect(statusOf(session.id)).toBe('waiting');
});

test('reading the feed from somewhere named is being here; a guest is here under their invite name', async () => {
	const feed = query => call(`/api/sessions/${session.id}/feed${query}`, { token: tokens.owner });
	const readers = () =>
		[...session.readers.values()].map(({ kind, label, name, role }) => ({ kind, label, name, role }));

	expect((await feed('')).status).toBe(200);
	expect(readers()).toEqual([]);

	expect((await feed('?label=Minecraft&name=Steve')).status).toBe(200);
	const asGuest = token => call(`/api/sessions/${session.id}/feed?label=Minecraft&name=Steve`, { token });

	expect((await asGuest(tokens.comment)).status).toBe(200);
	expect((await asGuest(tokens.watch)).status).toBe(403);
	expect(readers()).toEqual([
		{ kind: 'feed', label: 'Minecraft', name: 'Steve', role: 'owner' },
		{ kind: 'feed', label: 'Minecraft', name: 'comment', role: 'comment' },
	]);

	for (const key of [...session.readers.keys()]) session.unread(key);
});

test('package files are served from the allowed packages only', async () => {
	const escaped = await call('/@fortawesome/fontawesome-free/..%2f..%2fmarked/package.json');

	// Refused: a path naming a file that isn't served is a 404, not the page under its name
	expect(escaped.status).toBe(404);
});

test('a session that never got a prompt still deletes cleanly', async () => {
	const fresh = startSession(session.cwd);

	expect((await call(`/api/sessions/${fresh.id}`, { token: tokens.owner, method: 'DELETE' })).status).toBe(204);
});

test('a session in use is only deleted when forced', async () => {
	const busy = startSession(session.cwd);

	await setStatus(busy.id, 'working');
	expect((await call(`/api/sessions/${busy.id}`, { token: tokens.owner, method: 'DELETE' })).status).toBe(409);
	expect(allRunning().some(running => running.id === busy.id)).toBe(true);
	expect((await call(`/api/sessions/${busy.id}?force=1`, { token: tokens.owner, method: 'DELETE' })).status).toBe(204);
});

test('a deleted session leaves nothing keyed by it behind', async () => {
	const fresh = startSession(session.cwd);

	await setModel(fresh.id, MODEL_NAMES[0]);
	await setArcadeMode(fresh.id, { on: true });
	expect((await call(`/api/sessions/${fresh.id}`, { token: tokens.owner, method: 'DELETE' })).status).toBe(204);
	expect(modelOf(fresh.id)).toBeUndefined();
	expect(arcadeModeOf(fresh.id)).toBeNull();
});

test("a deleted session's shares go with it", async () => {
	const fresh = startSession(session.cwd);
	const shared = await (
		await call(`/api/sessions/${fresh.id}/shares`, {
			token: tokens.owner,
			method: 'POST',
			body: { kind: 'port', port: 5999 },
		})
	).json();

	expect(shareNamed(shared.name)?.sessionId).toBe(fresh.id);
	expect((await call(`/api/sessions/${fresh.id}`, { token: tokens.owner, method: 'DELETE' })).status).toBe(204);
	expect(shareNamed(shared.name)).toBeNull();
});

test('a side terminal is for those who may type: the owner and drivers, never a commenter or viewer', async () => {
	const shell = id => `/api/sessions/${id}/shell`;

	// A plain request can't become a socket, so reaching it answers 400
	expect((await call(shell(session.id), { token: tokens.owner })).status).toBe(400);
	expect((await call(shell(session.id), { token: tokens.comment })).status).toBe(403);
	expect((await call(shell(session.id), { token: tokens.watch })).status).toBe(403);
	expect((await call(shell(other.id), { token: tokens.comment })).status).toBe(403);
});

test("a session in a worktree needs a usable name, or one that's there to join", async () => {
	const start = checkout =>
		call('/api/projects/app/sessions', { token: tokens.owner, method: 'POST', body: { checkout } });

	expect((await start({ create: '../escape' })).status).toBe(400);
	expect((await start({ join: '/nowhere' })).status).toBe(404);

	// Making one streams its progress, and a project that isn't a repository ends in an error, not a session
	const made = await start({ create: 'fine-name' });

	expect(made.headers.get('content-type')).toBe('application/x-ndjson');
	expect(await readProgress(made, () => {})).toEqual({ error: "This project isn't the top of a git repository." });
	expect((await call('/api/projects/app/checkouts', { token: tokens.owner })).status).toBe(200);
	expect((await call('/api/projects/app/checkouts', { token: tokens.comment })).status).toBe(403);
});

test('a running session nobody has prompted yet is listed with its project, and counted', async () => {
	const ids = async route => (await (await call(route, { token: tokens.owner })).json()).map(({ id }) => id);

	expect(await ids('/api/projects/app/sessions')).toEqual(expect.arrayContaining([session.id, other.id]));
	expect(await ids('/api/sessions?limit=8')).toEqual(expect.arrayContaining([session.id, other.id]));

	const app = (await (await call('/api/projects', { token: tokens.owner })).json()).find(({ name }) => name === 'app');

	expect(app.liveCount).toBe(2);

	const listed = (await (await call('/api/projects/app/sessions', { token: tokens.owner })).json()).find(
		({ id }) => id === session.id,
	);

	expect(listed).toMatchObject({ title: 'Fake session', live: true });
});

test('changes are for those who may browse files, and saving is for those who may type', async () => {
	const own = `/api/sessions/${session.id}`;

	expect((await call(`${own}/changes`, { token: tokens.watch })).status).toBe(403);
	expect((await call(`${own}/changes`, { token: tokens.comment })).status).toBe(200);
	expect(
		(await call(`${own}/file`, { token: tokens.comment, method: 'PUT', body: { path: 'a', text: '', hash: '' } }))
			.status,
	).toBe(403);
	expect(
		(
			await call(`${own}/file`, {
				token: tokens.owner,
				method: 'PUT',
				body: { path: 'nowhere.js', text: '', hash: '' },
			})
		).status,
	).toBe(404);
});

test("a project's page reads and writes its own folder, for the owner alone; a session's turns stay the session's", async () => {
	const project = '/api/projects/app';
	const make = { method: 'POST', body: { path: 'from-the-page.txt' } };

	expect((await call(`${project}/files`, { token: tokens.comment })).status).toBe(403);
	expect((await call(`${project}/files`, { token: tokens.comment, ...make })).status).toBe(403);
	expect((await call(`${project}/files`, { token: tokens.owner, ...make })).status).toBe(200);
	expect((await call(`${project}/file?path=from-the-page.txt`, { token: tokens.owner })).status).toBe(200);
	expect((await call(`${project}/files`, { token: tokens.owner })).status).toBe(200);
	expect((await call(`${project}/tasks`, { token: tokens.owner })).status).toBe(200);
	expect((await call(`${project}/timeline`, { token: tokens.owner })).status).toBe(404);
	expect((await call(`${project}/diffs?source=turn&turn=1`, { token: tokens.owner })).status).toBe(404);
	// Not a repository, nor a worktree of one
	expect((await call(`${project}/git/status`, { token: tokens.owner })).status).toBe(404);
	expect((await call(`${project}/files?checkout=/tmp`, { token: tokens.owner })).status).toBe(404);
	expect((await call('/api/projects/nowhere/files', { token: tokens.owner })).status).toBe(404);
});

test("the machine's home folder reads like a project's, for the owner alone; a query can't make it a session", async () => {
	const home = path.join(base, 'home');
	const was = process.env.HOME;

	await mkdir(home, { recursive: true });
	await writeFile(path.join(home, 'notes.txt'), 'kept at home');
	process.env.HOME = home;

	try {
		expect((await call('/api/machine/files', { token: tokens.comment })).status).toBe(403);
		expect(await (await call('/api/machine/files', { token: tokens.owner })).json()).toContain('notes.txt');
		expect(await (await call('/api/machine/file?path=notes.txt', { token: tokens.owner })).text()).toContain(
			'kept at home',
		);
		expect(await (await call('/api/machine/files?id=nowhere', { token: tokens.owner })).json()).toContain('notes.txt');
	} finally {
		process.env.HOME = was;
	}
});

test('sessions page and search: every word has to match, and the header says how many do in all', async () => {
	const page = async query => {
		const response = await call(`/api/sessions?${query}`, { token: tokens.owner });

		return { ids: (await response.json()).map(({ id }) => id), total: Number(response.headers.get('x-total-count')) };
	};

	expect(await page('q=fake+session')).toMatchObject({ total: 2 });
	expect((await page('q=fake&limit=1')).ids).toHaveLength(1);
	expect((await page('q=fake&limit=1&offset=1')).ids).toHaveLength(1);
	expect(await page('q=fake+minecraft')).toEqual({ ids: [], total: 0 });
	expect((await call('/api/projects/app/sessions?q=fake', { token: tokens.owner })).headers.get('x-total-count')).toBe(
		'2',
	);
});

test("the owner changes a session's invite in place, renews its link and sees who's here, through the session", async () => {
	const owner = { token: tokens.owner };
	const made = await (
		await call(`/api/sessions/${session.id}/invites`, {
			...owner,
			method: 'POST',
			body: { name: 'Ana', role: 'watch', hours: 1 },
		})
	).json();

	const changed = await call(`/api/sessions/${session.id}/invites/${made.id}`, {
		...owner,
		method: 'PATCH',
		body: { role: 'play' },
	});

	expect(changed.status).toBe(200);
	expect(await changed.json()).toMatchObject({ role: 'play', view: 'arcade' });

	const renewed = await (
		await call(`/api/sessions/${session.id}/invites/${made.id}/link`, { ...owner, method: 'POST' })
	).json();

	expect(renewed.link).not.toContain(made.token);
	// One session's path never reaches another's invite
	expect((await call(`/api/sessions/${other.id}/invites/${made.id}`, { ...owner, method: 'DELETE' })).status).toBe(404);
	expect((await call(`/api/sessions/${session.id}/people`, owner)).status).toBe(200);
	expect((await call(`/api/sessions/${session.id}/people`, { token: tokens.comment })).status).toBe(403);
	expect((await call(`/api/sessions/${session.id}/invites/${made.id}`, { ...owner, method: 'DELETE' })).status).toBe(
		204,
	);
});

test("a frame the owner's universe view couldn't draw goes to the log; no one else may write there", async () => {
	const logged = [];
	const error = console.error;

	console.error = (...args) => logged.push(args.join(' '));
	try {
		const body = { message: 'rows[y] is undefined', stack: 'at commTip' };

		expect((await call('/api/universe/failed', { token: tokens.owner, method: 'POST', body })).status).toBe(204);
		expect((await call('/api/universe/failed', { token: tokens.comment, method: 'POST', body })).status).toBe(403);
	} finally {
		console.error = error;
	}
	expect(logged).toEqual([expect.stringContaining('rows[y] is undefined')]);
	expect(logged[0]).toContain('at commTip');
});
