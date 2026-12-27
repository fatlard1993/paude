// Ask Claude against the real Claude Code (bun run test:claude): it costs a few tokens, so it isn't in the usual run
import { afterAll, beforeAll, expect, test } from 'bun:test';

import { centerOf, openBrowser, startServer } from './harness';

const wait = ms => Bun.sleep(ms);
const ANSWER_WAIT_MS = 90_000;

let server;

beforeAll(async () => {
	server = await startServer({ claude: Bun.which('claude') ?? 'claude' });
});
afterAll(() => server.stop());

const screenText = page =>
	page.evaluate(() => [...document.querySelectorAll('.xterm-rows > div')].map(row => row.textContent).join('\n'));

test("a message waits out a half-typed prompt, then Claude's answer comes back to the chat", async () => {
	const { browser, page } = await openBrowser('dom');

	try {
		await page.goto(await server.loginLink(`/sessions/${await server.newSession()}`));
		await page.waitForSelector('.xterm-rows');
		await wait(8000);
		// A new folder asks whether to trust it
		if ((await screenText(page)).includes('trust')) {
			await page.click('.xterm-screen');
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('Enter');
			await wait(6000);
		}

		await page.click('.xterm-screen');
		await page.keyboard.type('my draft');

		const chat = await centerOf(page, '[title^="Chat"]');

		await page.mouse.click(chat.x, chat.y);
		await wait(500);
		await (await page.$('.notes > .composer textarea')).type('Reply with just the word pong, nothing else.');
		await page.$eval('.notes > .composer .ask', ask => ask.click());
		await wait(4000);
		expect(await screenText(page)).not.toContain('[paude chat');

		await page.click('.xterm-screen');
		await page.keyboard.down('Control');
		await page.keyboard.press('u');
		await page.keyboard.up('Control');

		for (let waited = 0; waited < ANSWER_WAIT_MS && !(await page.$('.notes .from-claude')); waited += 1000)
			await wait(1000);

		expect(await page.$eval('.notes .from-claude .text', answer => answer.textContent.trim().toLowerCase())).toContain(
			'pong',
		);
	} finally {
		await browser.close();
	}
}, 180_000);

test('two sessions changing one file are split, one moving to its worktree with its change and asking nothing', async () => {
	const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project }).stdout.toString();
	const file = `${server.project}/shared.txt`;

	await Bun.write(file, 'top\n\n\n\n\n\n\n\nbottom\n');
	await Bun.write(
		`${server.project}/.claude/settings.json`,
		JSON.stringify({ permissions: { defaultMode: 'acceptEdits', allow: ['Bash', 'Edit', 'Read', 'Skill', 'Write'] } }),
	);
	git('add', '-A');
	git('commit', '-qm', 'start');

	const start = async () =>
		(
			await (
				await server.api('/api/projects/demo/sessions', { method: 'POST', body: JSON.stringify({ model: 'sonnet' }) })
			).json()
		).id;
	const ids = [await start(), await start()];
	const { browser, page } = await openBrowser('dom');

	try {
		for (const id of ids) {
			// Afresh: a link that differs only in its hash wouldn't load
			await page.goto('about:blank');
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-rows');
			await wait(6000);
			if ((await screenText(page)).includes('trust')) {
				await page.click('.xterm-screen');
				await page.keyboard.press('ArrowDown');
				await page.keyboard.press('Enter');
				await wait(3000);
			}
		}

		const ask = (id, text) =>
			server.api(`/api/sessions/${id}/prompt`, { method: 'POST', body: JSON.stringify({ text }) });
		const until = async (what, met) => {
			for (const end = Date.now() + ANSWER_WAIT_MS; !(await met());) {
				if (Date.now() > end) throw new Error(`${what} never came:\n${await screenText(page)}`);
				await wait(1000);
			}
		};
		const text = path =>
			Bun.file(path)
				.text()
				.catch(() => '');

		await ask(
			ids[0],
			'With the Edit tool, change the line "top" in shared.txt to "TOP", and nothing else. Commit nothing, whatever a hook says: leave it uncommitted.',
		);
		await until('The first edit', async () => (await text(file)).includes('TOP'));
		await ask(
			ids[1],
			'With the Edit tool, change the line "bottom" in shared.txt to "BOTTOM", and nothing else. Commit nothing, whatever a hook says: leave it uncommitted.',
		);
		await until('The second edit', async () => (await text(file)).includes('BOTTOM'));

		let answer = '';

		await until('The split', async () => {
			const response = await server.api(`/api/sessions/${ids[1]}/clash`, {
				method: 'POST',
				body: JSON.stringify({ with: ids[0], how: 'split' }),
			});

			answer = await response.text();

			return response.status !== 409;
		});

		const { worktree } = JSON.parse(answer.trim().split('\n').at(-1));

		await until('The move', async () => {
			const { checkouts } = await (await server.api('/api/projects/demo/checkouts')).json();

			return checkouts.find(({ path }) => path === worktree)?.active === 1;
		});

		expect(await text(`${worktree}/shared.txt`)).toBe('top\n\n\n\n\n\n\n\nBOTTOM\n');
		expect(await text(file)).toBe('TOP\n\n\n\n\n\n\n\nbottom\n');
	} finally {
		await browser.close();
	}
}, 300_000);
