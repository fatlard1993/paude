import { mkdtempSync } from 'fs';
import os from 'os';
import path from 'path';
import { expect, test } from 'bun:test';

import { answerTo, answersGo, askClaude, cancelAsk, initClaudeInbox, turnEnded } from './claudeInbox';

const prompt = text => ({ type: 'user', message: { role: 'user', content: text } });
const said = text => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const tool = () => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: {} }] } });
const result = () => ({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } });

const ASKED = '[paude chat · ana] what does this do?';

test("Claude's last words after the message are its answer", () => {
	const lines = [
		prompt('earlier'),
		said('done'),
		prompt(ASKED),
		said('Let me look.'),
		tool(),
		result(),
		said('It parses.'),
	];

	expect(answerTo(lines, ASKED)).toBe('It parses.');
});

test('a multi-line message is found inside the tags Claude Code records a paste in', () => {
	const asked = '[paude comment · ana] On this output:\n> pong\n\nIs this right?';
	const recorded = `\n\n<pasted_content id="021f">\n${asked}\n</pasted_content id="021f">\n`;

	expect(answerTo([prompt(recorded), said('yes')], asked)).toBe('yes');
});

test('the answer stops at the next prompt', () => {
	expect(answerTo([prompt(ASKED), said('It parses.'), prompt('next'), said('other')], ASKED)).toBe('It parses.');
});

test('not answered yet: not in the transcript, or nothing after it', () => {
	expect(answerTo([prompt('earlier'), said('done')], ASKED)).toBeUndefined();
	expect(answerTo([prompt('earlier'), said('done'), prompt(ASKED)], ASKED)).toBeUndefined();
});

test('a turn of tools and no words answers empty', () => {
	expect(answerTo([prompt(ASKED), tool(), result()], ASKED)).toBe('');
});

const inboxFile = dir => Bun.file(path.join(dir, 'claude-inbox.json')).json();

test("a message sent while Claude asks a question that takes words answers it through that option; one that doesn't waits", async () => {
	const { initActivity, setStatus } = await import('./activity');
	const dir = mkdtempSync(path.join(os.tmpdir(), 'inbox-'));

	await initActivity(dir);
	const answers = [];
	const asking = { question: 'What next?', typing: '3' };
	const session = {
		promptDraft: () => null,
		typeIn: () => {},
		asking: () => asking,
		answer: (question, key, text) => {
			answers.push({ question, key, text });

			return true;
		},
	};

	await setStatus('asked', 'waiting');
	await initClaudeInbox(dir, id => (id === 'asked' ? session : undefined));
	await askClaude('asked', { prompt: 'make the frog blue' });
	expect(answers).toEqual([{ question: 'What next?', key: '3', text: 'make the frog blue' }]);
	expect((await inboxFile(dir)).asked.queue).toEqual([]);

	// A permission prompt takes no words: the message waits
	delete asking.typing;
	await askClaude('asked', { prompt: 'and bigger' });
	expect(answers).toHaveLength(1);
	expect((await inboxFile(dir)).asked.queue.map(({ prompt }) => prompt)).toEqual(['and bigger']);
	await initClaudeInbox(dir, () => undefined);
});

test('a message held while Claude works waits its turn, and can be taken back until it is typed in', async () => {
	const { initActivity, setStatus } = await import('./activity');
	const dir = mkdtempSync(path.join(os.tmpdir(), 'inbox-'));

	await initActivity(dir);
	const typed = [];
	// The paste; the Enter that follows it a moment later is left out
	const session = {
		promptDraft: () => '',
		typeIn: data => data !== '\r' && typed.push(data),
		asking: () => null,
		answer: () => false,
	};

	await setStatus('busy', 'working');
	await initClaudeInbox(dir, id => (id === 'busy' ? session : undefined));

	const held = await askClaude('busy', { prompt: 'make it faster', hold: true });

	expect(held).toEqual(expect.any(String));
	expect(typed).toEqual([]);
	expect(await cancelAsk('busy', held)).toBe(true);
	expect(await cancelAsk('busy', held)).toBe(false);
	expect((await inboxFile(dir)).busy.queue).toEqual([]);

	// Not held: typed in as it always was, straight away, so there is nothing to take back
	expect(await askClaude('busy', { prompt: 'and louder' })).toBeNull();
	expect(typed.join('')).toContain('and louder');

	// Held again, then Claude is ready: typed in on its own, and no longer takeable
	const again = await askClaude('busy', { prompt: 'and brighter', hold: true });

	expect(typed).toHaveLength(1);
	await setStatus('busy', 'ready');
	await new Promise(resolve => setTimeout(resolve, 1100));
	expect(typed.join('')).toContain('and brighter');
	expect(await cancelAsk('busy', again)).toBe(false);
	await initClaudeInbox(dir, () => undefined);
});

test("a message waiting for Claude's prompt box is handed on to the next server, which types it in and waits for its answer", async () => {
	const dir = mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
	const typed = [];
	// Claude's box isn't on the screen yet, so the message waits; then the server restarts
	const noBox = { promptDraft: () => null, typeIn: () => {} };
	const box = { promptDraft: () => '', typeIn: data => typed.push(data) };

	await initClaudeInbox(dir, id => (id === 'held' ? noBox : undefined));
	await askClaude('held', { prompt: 'carry on', to: { commentId: 'c1' } });
	expect(await inboxFile(dir)).toEqual({
		held: { queue: [{ id: expect.any(String), prompt: 'carry on', to: { commentId: 'c1' } }], asked: [] },
	});

	await initClaudeInbox(dir, id => (id === 'held' ? box : undefined));
	expect(typed[0]).toContain('carry on');

	const { held } = await inboxFile(dir);

	expect(held.queue).toEqual([]);
	expect(held.asked.map(({ prompt, to }) => ({ prompt, to }))).toEqual([
		{ prompt: 'carry on', to: { commentId: 'c1' } },
	]);
	// One for a session the next server doesn't have is let go
	await initClaudeInbox(dir, () => undefined);
	expect(await inboxFile(dir)).toEqual({});
});

test('nothing is typed into a session still opening, though its prompt box shows', async () => {
	const { initActivity } = await import('./activity');
	const dir = mkdtempSync(path.join(os.tmpdir(), 'inbox-'));

	await initActivity(dir);
	const typed = [];
	let opening = true;
	const session = { promptDraft: () => '', typeIn: data => typed.push(data), stillOpening: () => opening };

	await initClaudeInbox(dir, id => (id === 'opened' ? session : undefined));
	expect(await askClaude('opened', { prompt: 'go on' })).toEqual(expect.any(String));
	expect(typed).toEqual([]);
	opening = false;
	await Bun.sleep(1500);
	expect(typed.filter(data => data !== '\r')).toEqual(['\x1b[200~go on\x1b[201~']);
	await initClaudeInbox(dir, () => undefined);
});

test('only a message whose answer goes somewhere is waited on, and its answer is sent there once the turn ends', async () => {
	const home = mkdtempSync(path.join(os.tmpdir(), 'inbox-home-'));
	const dir = mkdtempSync(path.join(os.tmpdir(), 'inbox-'));
	const before = process.env.CLAUDE_CONFIG_DIR;
	const id = 'f0000000-0000-4000-8000-000000000000';
	const session = { cwd: '/work', promptDraft: () => '', typeIn: () => {} };
	const sent = [];
	const old = { asked: [{ id: 'm', prompt: 'from an older paude', at: Date.now() }], queue: [] };

	process.env.CLAUDE_CONFIG_DIR = home;
	try {
		await Bun.write(path.join(dir, 'claude-inbox.json'), JSON.stringify({ [id]: old }));
		await initClaudeInbox(dir, asked => (asked === id ? session : undefined));
		expect((await inboxFile(dir))[id].asked).toEqual([]);

		await askClaude(id, { prompt: 'nobody reads this back' });
		expect((await inboxFile(dir))[id].asked).toEqual([]);

		await askClaude(id, { prompt: ASKED, to: { chat: true } });
		await Bun.sleep(1100);
		const now = new Date().toISOString();

		await Bun.write(
			path.join(home, 'projects', '-work', `${id}.jsonl`),
			[prompt(ASKED), said('It parses.')].map(line => `${JSON.stringify({ ...line, timestamp: now })}\n`).join(''),
		);
		answersGo(async (...answer) => sent.push(answer));
		await turnEnded(id);
		expect(sent).toEqual([[id, { chat: true }, 'It parses.']]);
		expect((await inboxFile(dir))[id].asked).toEqual([]);
	} finally {
		answersGo(async () => {});
		if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR;
		else process.env.CLAUDE_CONFIG_DIR = before;
		await initClaudeInbox(dir, () => undefined);
	}
});
