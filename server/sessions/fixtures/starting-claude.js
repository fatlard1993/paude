#!/usr/bin/env bun
// Stands in for a Claude Code started in a folder nobody has trusted: it asks whether to (start-questions/trust.txt),
// then, in a folder with a .mcp.json, about its server (mcp.txt), as Claude Code 2.1.358 draws them. The cursor goes
// round from the last option to the first, a number does nothing, "No, exit" exits, and only once it's through does it
// take the prompt it was started with. What it hears goes to the file PAUDE_FAKE_HEARD names.
import { appendFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';

const RULE = '─'.repeat(100);
const heard = text => process.env.PAUDE_FAKE_HEARD && appendFileSync(process.env.PAUDE_FAKE_HEARD, `${text}\n`);
const draw = text => process.stdout.write(`\x1b[2J\x1b[H${text.trimEnd().replaceAll('\n', '\r\n')}`);
const drawBox = said => draw(`${said ? `❯ ${said}\n\n● On it\n` : ''}${RULE}\n❯ \n${RULE}\n  ⏵⏵ auto mode on`);

const read = name => {
	const lines = readFileSync(join(import.meta.dir, 'start-questions', `${name}.txt`), 'utf8').split('\n');
	const at = lines.findIndex(line => /^\s*❯/.test(line));
	const first = lines.findLastIndex((line, y) => y < at && !line.trim()) + 1;
	const end = lines.findIndex((line, y) => y > at && !line.trim());

	return { lines, first, options: lines.slice(first, end).map(line => line.replace('❯', ' ')), on: at - first };
};

const questions = ['trust', ...(existsSync('.mcp.json') ? ['mcp'] : [])].map(read);
const separator = process.argv.indexOf('--');
const prompt = separator === -1 ? '' : process.argv.slice(separator + 1).join(' ');

const drawQuestion = () => {
	const { lines, first, options, on } = questions[0];
	const shown = options.map((option, at) => (at === on ? option.replace(/^(\s*)\s\s(?=\S)/, '$1❯ ') : option));

	draw([...lines.slice(0, first), ...shown, ...lines.slice(first + options.length)].join('\n'));
};

const next = () => {
	if (questions.length) return drawQuestion();
	if (prompt) heard(`prompt ${JSON.stringify(prompt)}`);
	drawBox(prompt);
};

Bun.spawnSync(['stty', 'raw', '-echo'], { stdin: 'inherit' });
next();

process.stdin.on('data', chunk => {
	const [asked] = questions;

	if (!asked) return;

	const { options } = asked;
	const key = chunk.toString();

	if (key === '\x1b[B') asked.on = (asked.on + 1) % options.length;
	if (key === '\x1b[A') asked.on = (asked.on + options.length - 1) % options.length;
	if (key === '\r') {
		const chosen = options[asked.on].trim();

		heard(`chose ${chosen}`);
		if (chosen === 'No, exit') process.exit(1);
		questions.shift();
	}
	next();
});
