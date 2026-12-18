import { expect, test } from 'bun:test';

import { parseAsk, parseStart, readAnswers, shown } from './sessionStart';

test("paude start's words are the prompt, its options where and how, and -- ends the options", () => {
	expect(parseStart(['write', 'the', 'notes'])).toEqual({ prompt: 'write the notes' });
	expect(parseStart(['--project', 'shop', '--worktree', 'notes', '--model', 'sonnet', 'go'])).toEqual({
		project: 'shop',
		worktree: 'notes',
		model: 'sonnet',
		prompt: 'go',
	});
	expect(parseStart(['--worktree', 'review-12', '--from', '#12', 'review it'])).toEqual({
		worktree: 'review-12',
		worktreeFrom: '#12',
		prompt: 'review it',
	});
	expect(parseStart(['--', '--project', 'is', 'words'])).toEqual({ prompt: '--project is words' });
	// None: read from stdin
	expect(parseStart(['--project', 'shop'])).toEqual({ project: 'shop', prompt: null });
	expect(parseStart(['--project'])).toEqual({ error: '--project needs a value' });
	expect(parseStart(['--fast', 'go'])).toEqual({ error: 'Not understood: --fast' });
});

test('the answers stream back as lines of JSON, however the chunks fall', async () => {
	const encoder = new TextEncoder();
	const chunks = ['{"asked":true}\n{"wai', 'ting":true}\n', '{"started":{"id":"a"},"by":"chase"}'];
	const body = (async function* () {
		for (const chunk of chunks) yield encoder.encode(chunk);
	})();
	const read = [];

	for await (const answer of readAnswers(body)) read.push(answer);
	expect(read).toEqual([{ asked: true }, { waiting: true }, { started: { id: 'a' }, by: 'chase' }]);
});

test('paude ask names the session first, then the words, or none for stdin', () => {
	expect(parseAsk(['abc', 'push', 'it'])).toEqual({ to: 'abc', prompt: 'push it' });
	expect(parseAsk(['abc', '--', '--force', 'it'])).toEqual({ to: 'abc', prompt: '--force it' });
	expect(parseAsk(['abc'])).toEqual({ to: 'abc', prompt: null });
	expect(parseAsk([]).error).toBeDefined();
});

test('a session on another paude shows as <paude>:<id>, as paude ask takes it, and one not reached says why', () => {
	const there = { id: 'abc', title: 'Area mod', project: 'minecraft', status: 'working', server: 'vps' };

	expect(shown({ ...there, page: 'https://vps.example/#/sessions/abc', transcript: '/home/x/abc.jsonl' })).toBe(
		[
			'Area mod (vps:abc) in minecraft on vps, working',
			'  page:       https://vps.example/#/sessions/abc',
			'  transcript: /home/x/abc.jsonl on vps',
		].join('\n'),
	);
	expect(shown({ ...there, unreachable: 'not answering' })).toBe(
		'Area mod (vps:abc) in minecraft on vps, not known now: not answering',
	);
	expect(shown({ id: 'abc', server: 'vps', gone: true })).toBe('vps:abc, deleted since');
	expect(shown({ id: 'def', title: 'Notes', project: 'shop', status: 'ready', page: 'p', transcript: null })).toBe(
		['Notes (def) in shop, ready', '  page:       p', '  transcript: none yet'].join('\n'),
	);
});
