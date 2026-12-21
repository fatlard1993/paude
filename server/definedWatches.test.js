import { mkdtemp, mkdir, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { expect, test } from 'bun:test';

import {
	checkPrompt,
	compareItems,
	dueChecks,
	fill,
	itemsOf,
	readDefinition,
	runCheck,
	sessionSettings,
	setValue,
	unfilled,
} from './definedWatches';
import { parseCron } from './cron';

let named = 0;
const fresh = () => `watch-${++named}`;

const definitionOf = (name, prompt = 'Look in {{CHANNEL}}.') => ({
	name,
	folder: '/nowhere',
	title: name,
	rules: '',
	brief: '',
	allow: ['mcp__claude_ai_Slack', 'Bash(git -C {{CHANNEL}} log *)'],
	deny: [],
	settingSources: '',
	notify: '/nowhere/notify.sh',
	checks: { sweep: { cron: '*/30 * * * *', schedule: parseCron('*/30 * * * *'), prompt, model: 'sonnet' } },
});

const answering = (...answers) => {
	const prompts = [];
	const run = async command => {
		prompts.push(command.at(-1));

		return { exitCode: 0, out: JSON.stringify({ result: answers.shift(), total_cost_usd: 0.01, num_turns: 2 }) };
	};

	return { run, prompts };
};

test('values fill a definition, and what has none is found', () => {
	expect(fill('{{ME}} in {{WATCH_DIR}}', { ME: 'Sam', WATCH_DIR: '/w' })).toBe('Sam in /w');
	expect(fill('{{ME}} and {{THEM}}', { ME: 'Sam' })).toBe('Sam and {{THEM}}');
	expect(unfilled('{{A}} {{B}} {{A}}')).toEqual(['A', 'B']);
});

test("a check's answer is read from its JSON, keyed, even with words around it", () => {
	expect(
		itemsOf('Here:\n{"items": [{"key": " page-12 ", "line": "Sev 2 page", "urgent": true}, {"line": "no key"}]}'),
	).toEqual([{ key: 'page-12', line: 'Sev 2 page', detail: '', look: false, urgent: true }]);
	expect(itemsOf('{"items": [{"key": "a", "urgent": true, "push": "Sev page"}, {"key": "b", "push": "x"}]}')).toEqual([
		{ key: 'a', line: 'a', detail: '', look: false, urgent: true, push: 'Sev page' },
		{ key: 'b', line: 'b', detail: '', look: false, urgent: false },
	]);
	expect(itemsOf('{"items": []}')).toEqual([]);
	expect(() => itemsOf('All quiet.')).toThrow('without the JSON');
	expect(() => itemsOf('{"error": "slack_search refused"}')).toThrow('could not look: slack_search refused');
});

test('only what is new or changed is told; urgent reaches the person once an item; gone is settled', () => {
	const first = compareItems({}, [{ key: 'a', line: 'alarm', urgent: true }], 't1');

	expect(first.events.map(({ kind }) => kind)).toEqual(['new', 'urgent']);

	const same = compareItems(first.items, [{ key: 'a', line: 'alarm', urgent: true }], 't2');

	expect(same.events).toEqual([]);
	expect(same.items.a).toMatchObject({ firstSeen: 't1', notified: 't1' });

	const changed = compareItems(same.items, [{ key: 'a', line: 'alarm, acknowledged', urgent: false }], 't3');

	expect(changed.events.map(({ kind }) => kind)).toEqual(['changed']);
	expect(compareItems(changed.items, [], 't4').events.map(({ kind }) => kind)).toEqual(['settled']);
});

test('a check is told since when to look and what it left open, with how long each has been', () => {
	const prompt = checkPrompt(definitionOf('x'), 'sweep', {
		since: '2026-12-18T10:00:00.000Z',
		open: [{ key: 'page-12', line: 'Sev 2 page', firstSeen: '2026-12-18T09:30:00.000Z' }],
		vars: { CHANNEL: '#releases' },
		now: new Date('2026-12-18T10:30:00Z'),
	});

	expect(prompt).toStartWith('Look in #releases.');
	expect(prompt).toContain('since 2026-12-18T10:00:00.000Z');
	expect(prompt).toContain('- page-12 (since 2026-12-18T09:30:00.000Z): Sev 2 page');
});

test("a run moves the check's window on only when it worked, and a missing value fails it with word", async () => {
	const name = fresh();
	const definition = definitionOf(name);
	const notified = [];
	const notify = async (command, line) => notified.push(line) && null;
	const { run, prompts } = answering(
		'{"items": [{"key": "a", "line": "alarm", "urgent": true}]}',
		'{"items": [{"key": "a", "line": "alarm", "urgent": true}]}',
		'not json',
	);
	const at = minute => new Date(`2026-12-18T10:${minute}:00Z`);
	const runAt = minute =>
		runCheck(name, 'sweep', { run, notify, definitionOf: async () => definition, now: at(minute) });

	expect((await runAt('00')).error).toContain("its values aren't set: CHANNEL");
	expect(prompts).toEqual([]);

	await setValue(name, 'CHANNEL', '#releases');
	expect((await runAt('01')).found).toBe(1);
	// The first run looks back 35 minutes
	expect(prompts[0]).toContain('since 2026-12-18T09:26:00.000Z');
	await runAt('31');
	expect(prompts[1]).toContain('since 2026-12-18T10:01:00.000Z');
	// The item's own line never leaves for the phone: only what was written for it, or the watch and check
	expect(notified).toEqual([`${name}: the sweep check needs you`]);

	expect((await runAt('59')).error).toContain('without the JSON');
	const { run: again, prompts: after } = answering('{"items": []}');

	await runCheck(name, 'sweep', { run: again, notify, definitionOf: async () => definition, now: at('59') });
	// The failed run did not move the window
	expect(after[0]).toContain('since 2026-12-18T10:31:00.000Z');
});

test('a run that failed in Claude Code says why', async () => {
	const name = fresh();

	await setValue(name, 'CHANNEL', '#x');

	const run = async () => ({ exitCode: 1, out: '', err: 'Error: not logged in\nmore' });
	const result = await runCheck(name, 'sweep', { run, definitionOf: async () => definitionOf(name) });

	expect(result.error).toBe(`paude's sweep check of the ${name} watch failed: Error: not logged in`);
});

test("the watch's session may read and hand work on but never edit, and a prompt it would need is turned back", () => {
	const settings = sessionSettings(
		{ ...definitionOf('x'), allow: ['mcp__claude_ai_Slack', 'Bash(git -C {{REPO}} log *)'] },
		{
			REPO: '/r',
		},
	);

	expect(settings.permissions.allow).toContain('Bash(git -C /r log *)');
	expect(settings.permissions.allow).toEqual(
		expect.arrayContaining(['mcp__claude_ai_Slack', 'Bash(paude watch set *)', 'Bash(paude ask *)']),
	);
	expect(settings.permissions.deny).toEqual(expect.arrayContaining(['Edit', 'Write']));
	expect(settings.hooks.PermissionRequest[0].hooks[0].command).toContain('"behavior":"deny"');
});

test('a definition is read from its folder, and one that is not right says what', async () => {
	const folder = await mkdtemp(path.join(os.tmpdir(), 'paude-watch-'));
	const watch = path.join(folder, 'oncall');

	await mkdir(watch);
	await writeFile(path.join(watch, 'sweep.md'), 'Sweep {{ME}}.');
	await writeFile(
		path.join(watch, 'watch.json'),
		JSON.stringify({
			title: 'On call',
			notify: 'text.sh',
			checks: { sweep: { cron: '4,34 6-17 * * 1-5', prompt: 'sweep.md' } },
		}),
	);

	const definition = await readDefinition('oncall', watch);

	expect(definition).toMatchObject({ title: 'On call', notify: path.join(watch, 'text.sh'), settingSources: '' });
	expect(definition.checks.sweep).toMatchObject({
		prompt: 'Sweep {{ME}}.',
		model: 'sonnet',
		cron: '4,34 6-17 * * 1-5',
	});

	await writeFile(
		path.join(watch, 'watch.json'),
		JSON.stringify({ checks: { sweep: { cron: '* *', prompt: 'sweep.md' } } }),
	);
	expect((await readDefinition('oncall', watch)).error).toContain('five fields');
	expect((await readDefinition('Bad Name', watch)).error).toContain('lower case');
});

test('only the checks of a watch that is on, due this minute, run', () => {
	const on = definitionOf('on');
	const off = definitionOf('off');
	const isOn = name => name === 'on';

	expect(dueChecks([on, off], new Date('2026-12-18T10:30:00'), isOn)).toEqual([{ name: 'on', check: 'sweep' }]);
	expect(dueChecks([on, off], new Date('2026-12-18T10:31:00'), isOn)).toEqual([]);
	expect(dueChecks([{ name: 'on', error: 'broken' }], new Date('2026-12-18T10:30:00'), isOn)).toEqual([]);
});

test("a folder named as one of paude's own watches is refused, saying so", async () => {
	expect((await readDefinition('reviews', '/nowhere')).error).toContain('paude has a watch of its own by that name');
	expect((await readDefinition('new', '/nowhere')).error).toContain('"paude watch new" is a command');
});
