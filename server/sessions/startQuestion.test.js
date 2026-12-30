import { readFileSync } from 'fs';
import { mkdtemp, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { beforeAll, expect, test } from 'bun:test';

import { initActivity, statusOf } from '../activity';
import PtySession from './PtySession';
import { readStartQuestion } from './startQuestion';
import { acceptTrust } from './trust';

const FIXTURES = path.join(import.meta.dir, 'fixtures');
const linesOf = name => readFileSync(path.join(FIXTURES, 'start-questions', `${name}.txt`), 'utf8').split('\n');

const screen = lines => ({
	length: lines.length,
	getLine: y => (y < lines.length ? { translateToString: () => lines[y] } : undefined),
});
const read = (name, cols = 100) => readStartQuestion(screen([...linesOf(name), '', '']), cols);
const labels = asked => asked.options.map(({ label }) => label);

const until = async (check, ms = 5000) => {
	for (const deadline = Date.now() + ms; Date.now() < deadline; await Bun.sleep(20)) if (await check()) return true;

	return false;
};

let cwd;

beforeAll(async () => {
	cwd = await mkdtemp(path.join(os.tmpdir(), 'paude-untrusted-'));
	await initActivity(cwd);
});

test('the trust question: the folder whole, what a yes allows, and each choice with where its cursor is', () => {
	expect(read('trust')).toEqual({
		starting: true,
		title: 'Before it starts',
		question: 'Trust this folder?',
		details: [
			'/home/sam/Projects/clients/northwind/storefront/packages/checkout-northwind/storefront/packages/che',
			'Files here can run code without asking. Learn more: https://code.claude.com/docs/en/permissions',
		],
		options: [
			{ key: '1', label: 'No, exit', detail: '' },
			{ key: '2', label: 'Yes, I trust this folder', detail: '' },
		],
		on: '1',
	});
	expect(read('trust').details[0]).toStartWith(read('trust-phone', 44).details[0]);
	expect(labels(read('trust-phone', 44))).toEqual(['No, exit', 'Yes, I trust this folder']);
});

test("the other questions drawn the same way: a project's MCP server, bypassed permissions, an API key", () => {
	expect(read('mcp')).toMatchObject({ question: 'New MCP server found in this project: demo', on: '3' });
	expect(labels(read('mcp'))).toEqual([
		'Use this MCP server',
		'Use this and all future MCP servers in this project',
		'Continue without using this MCP server',
	]);
	expect(read('bypass')).toMatchObject({
		question: 'WARNING: Claude Code running in Bypass Permissions mode',
		on: '1',
	});
	expect(labels(read('bypass'))).toEqual(['No, exit', 'Yes, I accept']);
	expect(read('api-key').details).toContain('Do you want to use this API key?');
	expect(labels(read('api-key'))).toEqual(['Yes', 'No (recommended)']);
});

test('an option wrapped on a narrow screen is one option, not two', () => {
	expect(read('mcp-phone', 40)).toMatchObject({ question: 'New MCP server found in this project: demo', on: '3' });
	expect(labels(read('mcp-phone', 40))).toEqual(labels(read('mcp')));
	// Where the last option's first word would not have fitted after the one before, it is still an option of its own
	expect(labels(read('mcp', 60))).toEqual(labels(read('mcp')));
});

test('several MCP servers are ticked, not chosen between: asked, with nothing to press', () => {
	expect(read('mcp-several')).toMatchObject({
		question: '2 new MCP servers found in this project',
		options: [],
	});
});

test('nothing is asked by a prompt box, or by the same words with one under them', () => {
	const rule = '─'.repeat(100);

	expect(readStartQuestion(screen(['']), 100)).toBeNull();
	expect(readStartQuestion(screen([rule, '❯ ', rule, '  ⏵⏵ auto mode on']), 100)).toBeNull();
	expect(readStartQuestion(screen([...linesOf('trust'), rule, '❯ ', rule, '  ⏵⏵ auto mode on']), 100)).toBeNull();
});

const started = async ({ prompt = 'write the notes', mcp = false } = {}) => {
	const folder = await mkdtemp(path.join(cwd, 'folder-'));
	const heard = path.join(folder, 'heard.txt');

	if (mcp) await writeFile(path.join(folder, '.mcp.json'), '{}');
	process.env.PAUDE_FAKE_HEARD = heard;

	const session = new PtySession({
		id: crypto.randomUUID(),
		cwd: folder,
		prompt,
		claudePath: path.join(FIXTURES, 'starting-claude.js'),
		onExit: () => {},
	});

	delete process.env.PAUDE_FAKE_HEARD;

	return {
		session,
		heard: async () => ((await Bun.file(heard).exists()) ? Bun.file(heard).text() : ''),
	};
};

test('at the trust question a session is waiting, says what for, and is not ended for being idle', async () => {
	const { session, heard } = await started();

	expect(await until(() => statusOf(session.id) === 'waiting')).toBe(true);
	expect(session.asking()).toMatchObject({ question: 'Trust this folder?', starting: true });
	expect(session.asking().on).toBeUndefined();

	session.resetIdle(20);
	expect(await until(() => session.ended, 500)).toBe(false);
	expect(await heard()).toBe('');
	session.process.kill();
});

test('trusted from the page, it goes on to its prompt, and is no longer waiting', async () => {
	const { session, heard } = await started();

	expect(await until(() => session.asking())).toBe(true);
	expect(session.answer('Do you want to proceed?', '2')).toBe(false);
	expect(session.answer('Trust this folder?', '3')).toBe(false);
	expect(session.answer('Trust this folder?', '2')).toBe(true);
	expect(await until(async () => (await heard()).includes('prompt '))).toBe(true);
	expect(await heard()).toBe('chose Yes, I trust this folder\nprompt "write the notes"\n');
	expect(await until(() => statusOf(session.id) === 'working')).toBe(true);
	expect(session.asking()).toBeNull();
	session.process.kill();
});

test('a question that follows the first is asked in its turn, and its answer is its own', async () => {
	const { session, heard } = await started({ mcp: true });

	expect(await until(() => session.asking())).toBe(true);
	session.answer('Trust this folder?', '2');
	expect(await until(() => session.asking()?.question.startsWith('New MCP server'))).toBe(true);
	expect(await until(() => statusOf(session.id) === 'waiting')).toBe(true);
	// The first choice is through once its question is gone, so it doesn't hold up the second
	await Bun.sleep(300);
	expect(session.answer(session.asking().question, '1')).toBe(true);
	expect(await until(async () => (await heard()).includes('prompt '))).toBe(true);
	expect(await heard()).toContain('chose Use this MCP server\n');
	session.process.kill();
});

test('one paude answers itself never shows as waiting on anyone', async () => {
	const { session, heard } = await started();
	const seen = new Set();
	const answered = acceptTrust(session, { pollMs: 300 });

	expect(
		await until(async () => {
			seen.add(statusOf(session.id));

			return (await heard()).includes('prompt ');
		}),
	).toBe(true);
	expect(await answered).toBe(true);
	expect(seen.has('waiting')).toBe(false);
	session.process.kill();
});
