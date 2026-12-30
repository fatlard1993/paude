import { expect, test } from 'bun:test';

import { outcome, parseAsk, parseStart, readAnswers, shown, startOutcome } from './sessionStart';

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

test('a start held at a question says what is asked, whose it is to answer, and not to start it again', () => {
	const started = {
		id: 'abc',
		title: 'New session',
		project: 'shop',
		status: 'waiting',
		page: 'http://paude/#/sessions/abc',
		transcript: null,
		starting: { question: 'Trust this folder?', details: ['/home/sam/shop'] },
	};
	const held = startOutcome({ started, held: { why: 'starting' }, by: 'Sam' });

	expect(held).toStartWith("Started, on Sam's yes, but it hasn't taken its prompt yet:");
	expect(held).toContain('in shop, waiting\n  page:       http://paude/#/sessions/abc');
	expect(held).toContain('asks:       Trust this folder? Only a person can answer, on its page.');
	expect(held).toContain('/home/sam/shop');
	expect(held).toContain("don't start it again");

	expect(startOutcome({ started, held: { why: 'opening' }, by: 'Sam' })).toContain('has shown no prompt box yet');
	expect(startOutcome({ started: { ...started, starting: undefined, status: 'working' }, by: 'Sam' })).toStartWith(
		"Started, on Sam's yes:\n",
	);
});

test('what came of a prompt: in, or held with what by, and never "Sent" while it is held', () => {
	const session = { id: 'abc', title: 'Site', project: 'shop', status: 'waiting', page: 'p', transcript: null };
	const asking = {
		details: ['This session is 10h 26m old and 366k tokens.'],
		question: 'Resuming the full session uses a lot.',
		options: [
			{ key: '1', label: 'Resume from summary', yours: true },
			{ key: '3', label: "Don't ask again", yours: false },
		],
	};
	const held = outcome({ session: { ...session, server: 'vps', asking }, held: { why: 'resume', asking } });

	expect(outcome({ sent: session, by: 'Chase' })).toStartWith("Sent, on Chase's yes:\nSite (abc)");
	expect(held).toStartWith('Not delivered yet:');
	expect(held).toContain("Resuming the full session uses a lot.\n  1. Resume from summary\n  3. Don't ask again (the");
	expect(held).toContain('Choose with `paude answer vps:abc 1`, or');
	for (const why of ['question', 'draft', 'opening']) {
		const said = outcome({ session, held: { why } });

		expect(said).not.toContain('Sent');
		expect(said).not.toContain('undefined');
		expect(said).toContain("don't send it again");
	}
	expect(outcome({ session, chose: 'Resume from summary' })).toStartWith('Chose "Resume from summary".\nSite');
	// In lineage, a session at the question says so
	expect(shown({ ...session, asking })).toContain('366k tokens. `paude answer abc` shows the choices.');
});
