import { readFileSync } from 'fs';
import path from 'path';
import { beforeAll, expect, test } from 'bun:test';

import { initActivity, statusOf } from '../activity';
import PtySession from './PtySession';
import { mayChoose, readResumeQuestion } from './resumeQuestion';

const FIXTURES = path.join(import.meta.dir, 'fixtures');
const LINES = readFileSync(path.join(FIXTURES, 'resume-question.txt'), 'utf8').split('\n');
const RULE = '─'.repeat(100);

const screen = lines => ({
	length: lines.length,
	getLine: y => (y < lines.length ? { translateToString: () => lines[y] } : undefined),
});

const until = async (check, ms = 5000) => {
	for (const deadline = Date.now() + ms; Date.now() < deadline; await Bun.sleep(20)) if (check()) return true;

	return false;
};

beforeAll(async () => {
	await initActivity(process.env.TMPDIR ?? '/tmp');
});

test("Claude Code's question on resuming: how old and how large, what it costs, and each option", () => {
	expect(readResumeQuestion(screen([...LINES, '', '']))).toEqual({
		resume: true,
		title: 'Resuming this session',
		details: ['This session is 10h 26m old and 366k tokens.'],
		question: 'Resuming the full session uses a lot of your usage limits. Resuming from a summary uses less.',
		options: [
			{ key: '1', label: 'Resume from summary (instant, recommended)', detail: '' },
			{ key: '2', label: 'Resume full session as-is', detail: '' },
			{ key: '3', label: "Don't ask again", detail: '' },
		],
		on: '1',
	});
});

test("on a phone's width its wrapped lines are read whole", () => {
	const asked = readResumeQuestion(
		screen([
			' This session is 10h 26m old and',
			' 366k tokens.',
			' Resuming the full session uses a lot of',
			' your usage limits. Resuming from a',
			' summary uses less.',
			'   1. Resume from summary (instant,',
			'      recommended)',
			' ❯ 2. Resume full session as-is',
			"   3. Don't ask again",
			' enter to confirm · esc to cancel',
		]),
	);

	expect(asked.details).toEqual(['This session is 10h 26m old and 366k tokens.']);
	expect(asked.question).toEndWith('Resuming from a summary uses less.');
	expect(asked.options[0].label).toBe('Resume from summary (instant, recommended)');
	expect(asked.on).toBe('2');
});

test('quoted in a conversation, with the prompt box under it, it is nothing asked; nor is another dialog', () => {
	expect(readResumeQuestion(screen([...LINES, RULE, '❯ ', RULE, '  ⏵⏵ auto mode on']))).toBeNull();
	expect(
		readResumeQuestion(
			screen([
				RULE,
				' Trust this folder?',
				' ❯ No, exit',
				'   Yes, I trust this folder',
				' enter to confirm · esc to cancel',
			]),
		),
	).toBeNull();
	expect(readResumeQuestion(screen(['']))).toBeNull();
});

test('another session may choose the summary or the whole, not the setting that lasts, nor anything it does not know', () => {
	expect(readResumeQuestion(screen(LINES)).options.map(mayChoose)).toEqual([true, true, false]);
	expect(mayChoose({ label: 'Yes, and always allow' })).toBe(false);
});

const resuming = () =>
	new PtySession({
		id: crypto.randomUUID(),
		cwd: import.meta.dir,
		resume: true,
		claudePath: path.join(FIXTURES, 'resuming-claude.js'),
		onExit: () => {},
	});

test('at the question a session is waiting, whatever is typed at it, and ready once it is answered', async () => {
	const session = resuming();
	const client = session.attach(
		{ send: () => {}, close: () => {} },
		{ kind: 'web', label: 'laptop', role: 'owner', cols: 100, rows: 30 },
	);

	// Its prompt box, up for a moment before the question, is not yet one to type into
	expect(await until(() => session.promptDraft() === '')).toBe(true);
	expect(session.stillOpening()).toBe(true);
	expect(await until(() => statusOf(session.id) === 'waiting')).toBe(true);
	expect(session.stillOpening()).toBe(true);
	expect(session.asking().on).toBeUndefined();

	session.input(client, '\x1b[B');
	expect(await until(() => session.resumeQuestion()?.on === '2')).toBe(true);
	expect(await until(() => statusOf(session.id) === 'waiting')).toBe(true);
	session.input(client, '\r');
	expect(await until(() => statusOf(session.id) === 'ready')).toBe(true);
	expect(session.asking()).toBeNull();
	expect(await until(() => !session.stillOpening())).toBe(true);
	session.process.kill();
});

test("answered from the page it closes; a choice it doesn't offer takes nothing", async () => {
	const session = resuming();

	expect(await until(() => session.asking())).toBe(true);
	expect(await session.chooseResume('Resume sideways')).toBe(false);
	expect(session.answer('Do you want to proceed?', '1')).toBe(false);
	expect(session.answer(session.asking().question, '3')).toBe(true);
	// One choice at a time
	expect(await session.chooseResume('Resume full session as-is')).toBe(false);
	expect(await until(() => !session.asking())).toBe(true);
	session.process.kill();
	expect(await until(() => session.ended)).toBe(true);
	expect(session.resumeQuestion()).toBeNull();
});
