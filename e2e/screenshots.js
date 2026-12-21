// The docs' screenshots, taken from a throwaway paude with a fake Claude: the made-up projects and sessions of
// screenshotScene.js, some at work, some asking, a guest in, a game in the arcade. Nothing of this machine's own shows.
//
//   bun e2e/screenshots.js            every shot, into docs/
//   bun e2e/screenshots.js universe   only the shots named
import { mkdir, mkdtemp, utimes, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { startRun } from '../scripts/runFolder';
import { openBrowser, startServer } from './harness';
import {
	FORMAT_TOUR,
	FROG_HOP,
	LINKS,
	CHART,
	CHART_SCRIPT,
	GUEST,
	HOME_PROMPT,
	ROUTE,
	KILOMETRES_SCREEN,
	OWNER,
	PREVIEW,
	PROJECTS,
	RACE_QUESTION,
	RACE_SCREEN,
	kilometresNotes,
	kilometresTranscript,
} from './screenshotScene';

const DOCS = path.join(import.meta.dir, '..', 'docs');
const wanted = process.argv.slice(2);
const CHANGED_AT = new Date(Date.now() - 15 * 60_000);

const git = (cwd, ...args) => {
	const result = Bun.spawnSync(['git', '-c', `user.name=${OWNER}`, '-c', 'user.email=alex@example.com', ...args], {
		cwd,
		stdout: 'pipe',
		stderr: 'pipe',
	});

	if (!result.success) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
};

// Presses the last element under `scope` whose text is `text`, or matches it
const press = (page, scope, text) =>
	page.evaluate(
		(scope, source, flags) => {
			const wanted = new RegExp(source, flags);
			const node = [...document.querySelectorAll(`${scope}, ${scope} *`)].findLast(each =>
				wanted.test(each.textContent.trim()),
			);

			if (!node) throw new Error(`Nothing under ${scope} reads ${wanted}`);
			node.click();
		},
		scope,
		text instanceof RegExp ? text.source : `^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
		text instanceof RegExp ? text.flags : '',
	);

const writeFiles = async (folder, files) => {
	for (const [file, text] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
		await writeFile(path.join(folder, file), text);
	}
};

// A project as the scene has it: its commits, all but the last `unpushed` on an origin of its own, then its changes
const project = async (projects, name, { commits, unpushed = 0, changes = {} }) => {
	const folder = path.join(projects, name);
	const origin = path.join(projects, '..', 'origins', `${name}.git`);

	await mkdir(folder, { recursive: true });
	git(folder, 'init', '-q', '-b', 'main');
	await mkdir(origin, { recursive: true });
	git(origin, 'init', '-q', '--bare');
	git(folder, 'remote', 'add', 'origin', origin);
	for (const [index, { message, files }] of commits.entries()) {
		await writeFiles(folder, files);
		git(folder, 'add', '-A');
		git(folder, 'commit', '-q', '-m', message);
		if (index === commits.length - 1 - unpushed) git(folder, 'push', '-q', '-u', 'origin', 'main');
	}
	await writeFiles(folder, changes);
	// Changed a quarter hour ago, before the transcripts' turns that tested them
	for (const file of Object.keys(changes)) await utimes(path.join(folder, file), CHANGED_AT, CHANGED_AT);

	return folder;
};

const run = startRun();
// What the fake Claude draws, by session: written once the session's id is known, then drawn on Ctrl+L
const screens = await mkdtemp(path.join(os.tmpdir(), 'paude-screens-'));

process.env.PAUDE_E2E_FAKE_SCREENS = screens;

const server = await startServer();
let browser;
let gameServer;

try {
	const root = path.dirname(path.dirname(server.project));
	const projects = path.dirname(server.project);

	await mkdir(path.join(root, 'config', 'paude'), { recursive: true });
	await writeFile(
		path.join(root, 'config', 'paude', 'server.json'),
		JSON.stringify({ ownerName: OWNER, name: 'workbench' }),
	);

	for (const [name, made] of Object.entries(PROJECTS)) await project(projects, name, made);

	const frogHop = await project(projects, 'frog-hop', {
		commits: [
			{
				message: 'frog-hop: a pond to start from',
				files: {
					'.paude-arcade.json': JSON.stringify({ title: 'Frog Hop', player: OWNER, reading: 'learning' }),
					'Game.js': 'export default "frog hop";\n',
					'index.html': FROG_HOP,
				},
			},
		],
	});

	gameServer = Bun.serve({
		port: 0,
		fetch: () => new Response(FROG_HOP, { headers: { 'content-type': 'text/html' } }),
	});

	const start = async name =>
		(await (await server.api(`/api/projects/${name}/sessions`, { method: 'POST', body: '{}' })).json()).id;

	const hook = (id, payload) => server.hook(id, payload);

	// A transcript as Claude Code keeps one, under its folder's name, each line naming its session and folder
	const transcript = (sessionId, name, lines) => {
		const cwd = path.join(projects, name);
		const started = Date.now() - lines.length * 60_000;

		return Bun.write(
			path.join(root, 'claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`),
			`${lines
				.map((line, index) =>
					JSON.stringify({ sessionId, cwd, timestamp: new Date(started + index * 60_000).toISOString(), ...line }),
				)
				.join('\n')}\n`,
		);
	};

	const sessions = {
		formatting: await start('trail-notes'),
		race: await start('trail-notes'),
		checkout: await start('shop'),
		cart: await start('shop'),
		birds: await start('field-guide'),
		demo: await start('demo'),
		game: await start('frog-hop'),
	};

	await Bun.sleep(2000);

	const NAMES = {
		formatting: 'Kilometres behind a --metric flag',
		race: 'saveHike race when two saves overlap',
		checkout: 'Cart total with tax',
		cart: 'Tidy the cart module',
		birds: 'Spring sightings',
		demo: 'How the server fits together',
		game: 'Frog Hop',
	};
	const nameAll = () =>
		Promise.all(
			Object.entries(NAMES).map(([key, name]) =>
				server.api(`/api/sessions/${sessions[key]}/name`, { method: 'PUT', body: JSON.stringify({ name }) }),
			),
		);

	await nameAll();

	// The kilometres session: its conversation, drawn on Ctrl+L, and what Sam and Alex said about it
	await writeFile(path.join(screens, `${sessions.formatting}.txt`), KILOMETRES_SCREEN);
	await writeFile(path.join(screens, `${sessions.race}.txt`), RACE_SCREEN);
	await writeFile(path.join(screens, 'tour.json'), JSON.stringify(FORMAT_TOUR));
	await writeFile(path.join(screens, 'links.json'), JSON.stringify(LINKS));
	await writeFile(path.join(screens, 'route.json'), JSON.stringify(ROUTE));
	// What it made outside the repository, in a scratch folder of its own
	const scratch = path.join(root, 'scratch', 'trail-notes');

	await writeFiles(scratch, { 'gen.js': CHART_SCRIPT, 'chart.svg': CHART, 'preview.html': PREVIEW });
	await transcript(sessions.formatting, 'trail-notes', kilometresTranscript(scratch));

	// Tested after its last change, as its hooks tell it
	await hook(sessions.formatting, {
		hook_event_name: 'PostToolUse',
		tool_name: 'Edit',
		tool_input: { file_path: 'bin/trail.js' },
	});
	await hook(sessions.formatting, {
		hook_event_name: 'PostToolUse',
		tool_name: 'Bash',
		tool_input: { command: 'bun test src/format.test.js' },
		tool_response: { stdout: '4 pass\n0 fail', exitCode: 0 },
	});
	// Its last turn, Sam's question and the answer on its screen, for its terminal's glance
	await hook(sessions.formatting, {
		hook_event_name: 'UserPromptSubmit',
		prompt: "Sam's asking: should the summary line drop the .0 on whole numbers?",
	});
	await hook(sessions.formatting, {
		hook_event_name: 'Stop',
		last_assistant_message:
			"It would read better: 5 mi rather than 5.0 mi. That's **formatDistance**'s `toFixed(1)`; I'd trim a trailing .0 there so the table and the summary agree.\n\nWant me to?",
	});
	await mkdir(path.join(root, 'data', 'sessions'), { recursive: true });
	await writeFile(
		path.join(root, 'data', 'sessions', `${sessions.formatting}.json`),
		JSON.stringify(kilometresNotes(Date.now())),
	);

	// At work: a turn running, todos, tools used, a subagent out
	for (const id of [sessions.checkout, sessions.birds]) {
		await hook(id, { hook_event_name: 'UserPromptSubmit', prompt: 'Take the next step' });
		for (const [tool, input] of [
			['Read', { file_path: 'src/format.js' }],
			['Grep', { pattern: 'formatDistance' }],
			['Edit', { file_path: 'src/format.js' }],
			['Bash', { command: 'bun test' }],
		])
			await hook(id, { hook_event_name: 'PostToolUse', tool_name: tool, tool_input: input });
	}
	await hook(sessions.checkout, {
		hook_event_name: 'PostToolUse',
		tool_name: 'TodoWrite',
		tool_input: {
			todos: [
				{ content: 'Read how the cart totals', status: 'completed', activeForm: 'Reading how the cart totals' },
				{ content: 'Add tax to the total', status: 'in_progress', activeForm: 'Adding tax to the total' },
				{ content: 'Test it', status: 'pending', activeForm: 'Testing it' },
			],
		},
	});
	await hook(sessions.checkout, {
		hook_event_name: 'PreToolUse',
		tool_name: 'Task',
		tool_use_id: 'toolu_explore',
		tool_input: { description: 'Find every caller of total()' },
	});
	await hook(sessions.checkout, {
		hook_event_name: 'PostToolUseFailure',
		tool_name: 'Bash',
		tool_input: { command: 'bun test server/cart.test.js' },
	});

	// Asking which way to fix the race
	await transcript(sessions.race, 'trail-notes', [
		{ type: 'user', message: { role: 'user', content: 'Fix the race when two saves of one hike overlap' } },
		{
			type: 'assistant',
			message: {
				role: 'assistant',
				content: [
					{
						type: 'text',
						text: 'saveHike reads hikes.json, adds one and writes it back, so two saves at once lose one. Two ways to fix it:',
					},
					{ type: 'tool_use', id: 'ask-race', name: 'AskUserQuestion', input: { questions: [RACE_QUESTION] } },
				],
			},
		},
	]);
	await hook(sessions.race, { hook_event_name: 'UserPromptSubmit', prompt: 'Fix the saveHike race' });

	// Done and ready for the next prompt
	for (const id of [sessions.cart, sessions.demo]) {
		await hook(id, { hook_event_name: 'UserPromptSubmit', prompt: 'Take the next step' });
		await hook(id, { hook_event_name: 'Stop' });
	}

	const shots = {
		// Git: what's changed, and a change's diff in reading order beside it
		'web-git': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Git"]');
			await Bun.sleep(1500);
			await press(page, '.open', /^Hist/);
			await Bun.sleep(1500);
			await press(page, '.open', 'trail-notes: log hikes and print them');
			await Bun.sleep(3000);
		},

		// The reader, full screen: a file open, and a walk-through's stop in it
		'web-files': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Files"]');
			await Bun.sleep(1500);
			await press(page, '.files', 'src');
			await Bun.sleep(800);
			await press(page, '.files', 'format.js');
			await Bun.sleep(1500);
			await page.click('.files button[title="Full screen"]');
			await Bun.sleep(800);
			await press(page, '.files button', 'Walk me through');
			await Bun.sleep(800);
			await press(page, 'body', 'This file');
			await Bun.sleep(3000);
			await press(page, '.files button', 'Start the tour');
			await Bun.sleep(1000);
			await press(page, '.files button', 'Next');
			await Bun.sleep(1500);
		},

		// Activity: whether what changed was tested since, then Claude's turns
		'web-activity': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Record"]');
			await Bun.sleep(2500);
		},

		// Links: each described, with who brought it up
		'web-links': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Made"]');
			await Bun.sleep(1000);
			await press(page, '.open', 'Links');
			await Bun.sleep(4000);
		},

		// Artifacts: what was made along the way, each described
		'web-artifacts': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Made"]');
			await Bun.sleep(1000);
			await press(page, '.open', 'Artifacts');
			await Bun.sleep(4000);
		},

		// Home's prompt box: the session a prompt carries on, or a new one
		'web-prompt-home': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit('#/');
			await page.waitForSelector('textarea');
			await page.type('textarea', HOME_PROMPT);
			await press(page, 'button', /^Find where it goes/);
			await Bun.sleep(5000);
		},

		// A project's page: its prompt box, and its sessions, links and artifacts
		'web-project': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit('#/projects/trail-notes');
			await page.waitForSelector('textarea');
			await Bun.sleep(2500);
		},

		// Home: what needs you, what's going on, then every session
		'web-home': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit('#/');
			await page.waitForSelector('textarea');
			// Empty, though an earlier shot left a draft in it
			await page.$eval('textarea', box => {
				box.value = '';
				box.dispatchEvent(new Event('input', { bubbles: true }));
			});
			await Bun.sleep(2000);
		},

		// The front page's picture: a session's conversation, and what people said about its code beside it
		'web-session': async ({ page, visit }) => {
			await page.setViewport({ width: 1280, height: 800 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');
			await page.click('button.tool[title^="Chat"]');
			await Bun.sleep(1000);
			await page.evaluate(() =>
				[...document.querySelectorAll('.open .tabs *')].findLast(tab => tab.textContent.trim() === 'Comments').click(),
			);
			await Bun.sleep(1500);
			await page.evaluate(() => document.querySelectorAll('.open .list').forEach(list => (list.scrollTop = 0)));
			await Bun.sleep(300);
		},

		// A session's People panel: a guest in now, another invited
		people: async ({ page, visit }) => {
			await page.setViewport({ width: 1400, height: 900 });
			await visit(`#/sessions/${sessions.formatting}`);
			await page.waitForSelector('.xterm-screen');

			await page.click('button.tool[title^="People"]');
			await page.waitForSelector('.people.open');
			await Bun.sleep(2500);
		},

		// The arcade asking what happens next, the game beside it
		arcade: async ({ page, visit }) => {
			await page.setViewport({ width: 1400, height: 860 });
			await server.api(`/api/sessions/${sessions.game}/shares`, {
				method: 'POST',
				body: JSON.stringify({ kind: 'port', port: gameServer.port }),
			});
			await page.evaluate(() => localStorage.setItem('paude.arcade.speak.learning', 'no'));
			await visit(`#/arcade/${sessions.game}`);
			await page.waitForSelector('.arcade-talk .lamp.ready', { timeout: 30_000 });
			await writeFile(path.join(frogHop, '.ask'), '');
			await page.waitForSelector('.choices button.choice', { timeout: 30_000 });
			await Bun.sleep(3000);
		},

		// The ship from a little way out: engineering, the project machines and the bridge
		universe: async ({ page, visit }) => {
			await page.setViewport({ width: 1600, height: 1000 });
			await visit('#/universe');
			await page.waitForSelector('.focus-card', { timeout: 30_000 });
			await Bun.sleep(9000);
			await page.keyboard.press('Escape');
			for (let step = 0; step < 5; step++) {
				await page.keyboard.press('-');
				await Bun.sleep(900);
			}
			await page.mouse.move(500, 500);
			await page.mouse.down();
			await page.mouse.move(650, 500, { steps: 20 });
			await page.mouse.up();
			await Bun.sleep(2500);

			// Cropped to the ship and its card
			return { x: 40, y: 290, width: 1480, height: 640 };
		},

		// A session's grey on the bridge, pressed: its card beside the room
		// A session's terminal, pointed at: the prompt it last answered as a band across its glass, the reply under it
		'universe-terminal': async ({ page, visit }) => {
			await page.setViewport({ width: 1600, height: 1000 });
			await visit('#/universe');
			await page.waitForSelector('.focus-card', { timeout: 30_000 });
			await Bun.sleep(9000);

			let found = null;

			// A strip at a time, in the page, as a sweep of thousands of the browser's own moves would take minutes
			for (let top = 120; top < 900 && !found; top += 60)
				found = await page.evaluate(top => {
					const canvas = document.querySelector('canvas');
					const tip = document.querySelector('.tip');

					for (let y = top; y < top + 60; y += 4)
						for (let x = 300; x < 1400; x += 4) {
							canvas.dispatchEvent(
								new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', bubbles: true }),
							);
							if (tip.style.display !== 'none' && tip.querySelector('.crt .prompt')) return { x, y };
						}

					return null;
				}, top);
			if (!found) throw new Error('No terminal on the ship with a prompt on its glass');

			const tip = await page.$eval('.tip', tip => tip.getBoundingClientRect().toJSON());

			return { x: tip.x - 60, y: tip.y - 60, width: tip.width + 120, height: tip.height + 120 };
		},

		'universe-card': async ({ page, visit }) => {
			await page.setViewport({ width: 1600, height: 1000 });
			await visit('#/universe');
			await page.waitForSelector('.focus-card', { timeout: 30_000 });
			await Bun.sleep(9000);

			// The pointer swept over the ship until it's over a grey whose context is known, so its glance has gauges: in
			// the page, a move at a time, as thousands of the browser's own would take minutes
			const grey = await page.evaluate(() => {
				const canvas = document.querySelector('canvas');
				const tip = document.querySelector('.tip');
				const seen = new Set();

				for (let y = 120; y < 900; y += 6)
					for (let x = 300; x < 1400; x += 6) {
						canvas.dispatchEvent(
							new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', bubbles: true }),
						);
						if (tip.style.display !== 'none' && tip.querySelector('.gauge')) return { x, y };
						if (tip.style.display !== 'none') seen.add(tip.querySelector('strong')?.textContent);
					}

				return { seen: [...seen] };
			});

			if (grey.seen)
				throw new Error(`No grey with its context known on the ship; under the pointer: ${grey.seen.join(', ')}`);

			const glance = await page.$eval('.tip', tip => tip.innerText);

			if (!glance.includes('CONTEXT')) throw new Error(`The grey's glance has no context gauge: ${glance}`);
			if (process.env.GLANCE) {
				const tip = await page.$eval('.tip', tip => tip.getBoundingClientRect().toJSON());

				await page.screenshot({
					path: process.env.GLANCE,
					clip: { x: tip.x - 60, y: tip.y - 60, width: tip.width + 80, height: tip.height + 80 },
				});
			}

			// Pressed, its card beside the room, alone: the pointer's glance put away
			await page.mouse.click(grey.x, grey.y);
			await page.evaluate(() => (document.querySelector('.tip').style.display = 'none'));
			await Bun.sleep(800);

			const card = await page.$eval('.focus-card', card => card.getBoundingClientRect().toJSON());

			return {
				x: Math.max(0, card.x - 260),
				y: Math.max(0, card.y - 20),
				width: card.width + 280,
				height: card.height + 40,
			};
		},
	};

	const opened = await openBrowser('dom');
	const { page } = opened;

	browser = opened.browser;

	// Logged in once: a handoff code is good for one use
	await page.goto(await server.loginLink(''));
	await page.waitForSelector('textarea');

	// A page fresh at `route`: no dialog, panel or toast left from the shot before
	const visit = async route => {
		await page.evaluate(to => (window.location.hash = to), route);
		await page.reload({ waitUntil: 'load' });
		await Bun.sleep(1500);
	};

	// The fake Claude works once `work` is typed into its terminal, as on a session's page
	for (const id of [sessions.checkout, sessions.birds]) {
		await visit(`#/sessions/${id}`);
		await page.waitForSelector('.xterm-screen', { timeout: 15_000 });
		await Bun.sleep(800);
		await page.click('.xterm-screen');
		await page.keyboard.type('work\n');
		await page.waitForSelector('.state.busy', { timeout: 10_000 });
	}

	// The scripted screens drawn, as Claude Code draws its screen again on Ctrl+L
	for (const id of [sessions.formatting, sessions.race]) {
		await visit(`#/sessions/${id}`);
		await page.waitForSelector('.xterm-screen', { timeout: 15_000 });
		await Bun.sleep(800);
		await page.click('.xterm-screen');
		await page.keyboard.down('Control');
		await page.keyboard.press('l');
		await page.keyboard.up('Control');
		await Bun.sleep(500);
	}

	// Asked after the redraw, which a key in the terminal answers
	await hook(sessions.race, {
		hook_event_name: 'PreToolUse',
		tool_name: 'AskUserQuestion',
		tool_input: { questions: [RACE_QUESTION] },
	});
	await hook(sessions.race, { hook_event_name: 'Notification', notification_type: 'elicitation_dialog' });
	await visit('#/');

	// Invited to the kilometres session: Sam on Review, Priya to look in
	const invite = async (name, role, hours) =>
		(
			await (
				await server.api(`/api/sessions/${sessions.formatting}/invites`, {
					method: 'POST',
					body: JSON.stringify({ name, role, hours }),
				})
			).json()
		).link;
	const guestLink = await invite(GUEST, 'comment', 24 * 7);

	await invite('Priya', 'watch', 24);

	// The guest in now, from a browser of their own, and Priya invited
	const guest = await (await page.browser().createBrowserContext()).newPage();

	await guest.goto(guestLink.replace(/^https?:\/\/[^/]+/, new URL(page.url()).origin));
	await guest.waitForSelector('.xterm-screen', { timeout: 20_000 });

	for (const [name, take] of Object.entries(shots)) {
		if (wanted.length && !wanted.includes(name)) continue;

		const clip = await take({ page, visit });

		// A toast is a passing moment, not the screen
		await page.evaluate(() => document.querySelectorAll('.stacked, .notify-more').forEach(toast => toast.remove()));

		await page.screenshot({ path: path.join(DOCS, `${name}.png`), clip });
		console.log(`docs/${name}.png`);
	}
} finally {
	gameServer?.stop();
	await browser?.close();
	await server.stop();
	run.end();
}
