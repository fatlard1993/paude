#!/usr/bin/env bun
// Stands in for a Claude Code that asks how to resume: its prompt box shows for a moment, then the question
// (resume-question.txt), its cursor moved by the arrows and taken by Enter, then the prompt box for good. What it hears
// goes to the file PAUDE_FAKE_HEARD names: the option chosen, then each prompt entered.
import { appendFileSync, readFileSync } from 'fs';
import { join } from 'path';

const QUESTION = readFileSync(join(import.meta.dir, 'resume-question.txt'), 'utf8');
const OPTIONS = [...QUESTION.matchAll(/^ {2}[❯ ] \d\. (.+)$/gm)].map(([, label]) => label);
const RULE = '─'.repeat(100);
const heard = text => process.env.PAUDE_FAKE_HEARD && appendFileSync(process.env.PAUDE_FAKE_HEARD, `${text}\n`);
const draw = text => process.stdout.write(`\x1b[2J\x1b[H${text.trimEnd().replaceAll('\n', '\r\n')}`);

let on = 0;
let asking = false;
let typed = '';

const drawBox = () => draw(`● Ready\n${RULE}\n❯ ${typed.split('\n')[0]}\n${RULE}\n  ⏵⏵ auto mode on`);
const drawQuestion = () => draw(QUESTION.replace('❯', ' ').replace(`  ${on + 1}. `, `❯ ${on + 1}. `));

Bun.spawnSync(['stty', 'raw', '-echo'], { stdin: 'inherit' });
drawBox();
setTimeout(() => {
	asking = true;
	drawQuestion();
}, 400);

process.stdin.on('data', chunk => {
	const text = chunk.toString();

	if (asking) {
		if (text === '\x1b[B') on = Math.min(on + 1, OPTIONS.length - 1);
		if (text === '\x1b[A') on = Math.max(on - 1, 0);
		if (text === '\r') {
			asking = false;
			heard(`chose ${OPTIONS[on]}`);
			drawBox();
		} else drawQuestion();

		return;
	}
	if (text === '\r') {
		heard(`prompt ${JSON.stringify(typed)}`);
		typed = '';
	} else typed += text.replaceAll('\x1b[200~', '').replaceAll('\x1b[201~', '');
	drawBox();
});
