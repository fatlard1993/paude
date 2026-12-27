// The web client against a fake Claude that draws as the real one does (bun run test:e2e). Each runs in every
// browser variant: these bugs showed only on a GPU renderer, a Mac, or a session that's printing.
import { mkdtemp, rm, stat, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { sessionHue, tintsOf } from '../shared/hues';
import { VARIANTS, cellCenter, centerOf, eventually, openBrowser, startServer, typeInDialog } from './harness';

const TIMEOUT_MS = 60_000;
const wait = ms => Bun.sleep(ms);

const servers = {};

beforeAll(async () => {
	[servers.turns, servers.busy] = await Promise.all([startServer(), startServer({ fake: 'busy' })]);
});
afterAll(() => Promise.all(Object.values(servers).map(server => server.stop())));

const openSession = async (variant, server) => {
	const { browser, page } = await openBrowser(variant);
	const id = await server.newSession();

	await browser
		.defaultBrowserContext()
		.overridePermissions(server.url, ['clipboard-read', 'clipboard-sanitized-write']);
	await page.goto(await server.loginLink(`/sessions/${id}`));
	await page.waitForSelector('.xterm-screen');
	await wait(2000);
	// Opened fresh, nothing asked for a panel: a panel built calling an option back (the Git panel's openDiff did) opens one
	expect(await page.$$eval('.open', panels => panels.map(panel => panel.className))).toEqual([]);

	return { browser, page };
};

const drag = async (page, from, to) => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 6 });
	await page.mouse.up();
	await wait(300);
};

describe.each(VARIANTS)('%s', variant => {
	test(
		'every done line gets a new-session button, on the alternate screen too, and it asks first',
		async () => {
			const { browser, page } = await openSession(variant, servers.turns);

			try {
				await eventually(async () => expect(await page.$$eval('.fork-here', buttons => buttons.length)).toBe(2));

				// Clear of all the line, not only its done time: Claude goes on after it
				const lineEnd = await cellCenter(
					page,
					10,
					'✻ Cogitated for 1m 3s · done 10:25 AM · 1 shell still running'.length - 1,
				);
				const lastFork = await page.$$eval('.fork-here', buttons => buttons.at(-1).getBoundingClientRect().left);

				expect(lastFork).toBeGreaterThan(lineEnd.x);

				const fork = await centerOf(page, '.fork-here');

				await page.mouse.click(fork.x, fork.y);
				await wait(800);
				await eventually(async () =>
					expect(await page.evaluate(() => document.body.innerText)).toMatch(/New session from here\?|Could not/),
				);
			} finally {
				await browser.close();
			}
		},
		TIMEOUT_MS,
	);

	test(
		"the side shell copies a selection with Ctrl+C or its Copy button, as Claude's screen does",
		async () => {
			const { browser, page } = await openSession(variant, servers.turns);

			try {
				await page.click('button[title^="Shell:"]');
				await page.waitForFunction(() => document.querySelectorAll('.xterm-screen').length === 2, { timeout: 20_000 });
				await wait(1500);
				await page.keyboard.type('clear; echo side-shell-copy\n');
				await wait(800);

				const shell = await page.$$eval('.xterm-screen', screens => {
					const { x, y, width, height } = screens[1].getBoundingClientRect();

					return { x, y, width, height };
				});
				// Each from its own corner: two presses on one spot in quick succession are a double click
				const selectAll = inset =>
					drag(
						page,
						{ x: shell.x + inset, y: shell.y + inset },
						{ x: shell.x + shell.width - inset, y: shell.y + shell.height - inset },
					);

				await page.evaluate(() => navigator.clipboard.writeText('before'));
				await selectAll(2);
				await page.keyboard.down('Control');
				await page.keyboard.press('c');
				await page.keyboard.up('Control');
				await wait(500);
				await eventually(async () =>
					expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('side-shell-copy'),
				);

				await page.evaluate(() => navigator.clipboard.writeText('before'));
				await selectAll(6);
				await page.click('.bar button[title^="Copy the selected"]');
				await wait(500);
				await eventually(async () =>
					expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('side-shell-copy'),
				);
			} finally {
				await browser.close();
			}
		},
		TIMEOUT_MS,
	);

	test(
		"the selection's Copy takes the click while Claude prints, and copies",
		async () => {
			const { browser, page } = await openSession(variant, servers.busy);

			try {
				await drag(page, await cellCenter(page, 2, 2), await cellCenter(page, 2, 14));

				const copy = await centerOf(page, 'button', 'Copy');

				expect(copy).toBeTruthy();
				await page.mouse.click(copy.x, copy.y);
				await wait(500);
				await eventually(async () =>
					expect((await page.evaluate(() => navigator.clipboard.readText())).length).toBeGreaterThan(5),
				);
			} finally {
				await browser.close();
			}
		},
		TIMEOUT_MS,
	);

	test(
		'a file path opens the files panel at its line, and Esc closes it',
		async () => {
			const { browser, page } = await openSession(variant, servers.turns);

			try {
				const where = await cellCenter(page, 2, 30);

				await page.mouse.move(where.x, where.y);
				await wait(300);
				await page.mouse.click(where.x, where.y);
				await wait(1000);
				await eventually(async () =>
					expect(await page.$eval('.files', panel => panel.classList.contains('open'))).toBe(true),
				);
				await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('40px'));

				await page.keyboard.press('Escape');
				await wait(300);
				await eventually(async () =>
					expect(await page.$eval('.files', panel => panel.classList.contains('open'))).toBe(false),
				);
			} finally {
				await browser.close();
			}
		},
		TIMEOUT_MS,
	);
});

// Each session wears its own color, with kitty-bg's tints: the screen and the bar's edge
test(
	'a session is tinted with its own color',
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);
		const id = page.url().split('/sessions/')[1];
		const { background, accent } = tintsOf(sessionHue(id));

		try {
			const painted = await page.$eval('.tinted', view => ({
				background: view.style.getPropertyValue('--session-background'),
				accent: view.style.getPropertyValue('--session-accent'),
			}));

			expect(painted).toEqual({ background, accent });
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

// Plain page elements, so one browser does: the Git panel commits, shows the history and a commit's diff, branches,
// and discards an edit after asking
test(
	'git: commit, history, a commit in the diff view, a branch, and a discard',
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);
		const git = selector => page.$eval(`.git ${selector}`, node => node.textContent);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await press('[title^="Git"]');
			await eventually(async () =>
				expect(await page.$eval('.git', panel => panel.classList.contains('open'))).toBe(true),
			);
			await eventually(async () => expect(await git('.bar .repository')).toBe('demo'));
			await eventually(async () => expect(await git('.body')).toContain('server/app.js'));

			await page.type('.git .commit-box textarea', 'first from the panel');
			await press('.git .commit-box button', 'Commit');
			await eventually(async () => expect(await git('.body')).toContain('Nothing changed since the last commit'));
			await eventually(async () => expect(await page.$eval('.git .commit-box textarea', box => box.value)).toBe(''));

			await press('.git .tabs button', 'History');
			await eventually(async () => expect(await git('.body')).toContain('first from the panel'));

			// A big project's file list loads after the commit's diff, and leaves the diff showing
			const slowList = request =>
				new URL(request.url()).pathname.endsWith('/files')
					? setTimeout(() => request.continue(), 1500)
					: request.continue();

			await page.setRequestInterception(true);
			page.on('request', slowList);
			await press('.git .history-item');
			await eventually(async () =>
				expect(await page.$eval('.files', panel => panel.classList.contains('open'))).toBe(true),
			);
			await wait(1500);
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.textContent)).toContain('first from the panel'),
			);
			page.off('request', slowList);
			await page.setRequestInterception(false);

			await press('.git .tabs button', 'Branches');
			await page.type('.git .new-branch input', 'idea');
			await press('.git .new-branch button', 'Create');
			await eventually(async () => expect(await git('.bar .branch')).toBe('idea'));

			await Bun.write(`${servers.turns.project}/server/app.js`, 'edited\n');
			await press('.git .tabs button', 'Changes');
			await press('.git .file [title="Discard"]');
			await press('button', 'Discard');
			await eventually(async () =>
				expect(await Bun.file(`${servers.turns.project}/server/app.js`).text()).toStartWith('line 1'),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

// The commits not pushed are concerns: a change is filed into one with the whole message it will have, and settling
// folds it in, ready to push
test(
	'git: a change filed into a concern not pushed, then settled',
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();

		git('commit', '-q', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');
		await Bun.write(path.join(server.project, 'lock.js'), 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock per user', '-m', 'Chose per user over per session.');

		const concern = git('rev-parse', 'HEAD');
		const { browser, page } = await openSession('dom', server);
		const body = () => page.$eval('.git .body', node => node.textContent);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await press('[title^="Git"]');
			await eventually(async () => expect(await body()).toContain('Not pushed 1'));
			await eventually(async () => expect(await body()).toContain('Chose per user over per session.'));

			await Bun.write(path.join(server.project, 'lock.js'), 'per user, five tries\n');
			await press('.git .tabs button', 'Changes');
			await press('.git .section-head button', 'Stage all');
			await page.select('.git .commit-box select', concern);
			await eventually(async () =>
				expect(await page.$eval('.git .commit-box textarea', box => box.value)).toBe(
					'lock per user\n\nChose per user over per session.',
				),
			);
			await page.type('.git .commit-box textarea', ' Five tries, then locked.');
			await press('.git .commit-box button', 'Commit');
			await eventually(async () => expect(await body()).toContain('1 change to fold in'));
			await eventually(async () => expect(await page.$eval('.git .commit-box textarea', box => box.value)).toBe(''));

			await press('.git .section-head button', 'Settle');
			await eventually(async () => expect(await body()).not.toContain('to fold in'));
			expect(git('log', '--format=%s%n%b', 'origin/main..HEAD')).toBe(
				'lock per user\nChose per user over per session. Five tries, then locked.',
			);
			expect(git('show', 'HEAD:lock.js')).toBe('per user, five tries');
		} finally {
			await browser.close();
			await server.stop();
			await rm(origin, { recursive: true, force: true });
		}
	},
	TIMEOUT_MS,
);

// The session's terminal echoes the Escape before the Enter as ^[; a bare Enter shows nothing after the text
test(
	'Shift+Enter types a new line rather than sending the prompt',
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);
		const screenText = () =>
			page.evaluate(() => [...document.querySelectorAll('.xterm-rows > div')].map(row => row.textContent).join('\n'));

		try {
			await page.click('.xterm-screen');
			await page.keyboard.type('one');
			await page.keyboard.down('Shift');
			await page.keyboard.press('Enter');
			await page.keyboard.up('Shift');
			await eventually(async () => expect(await screenText()).toContain('one^['));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

// A screenshot dropped on the terminal is saved on the server and its path typed into the prompt
test(
	'a file dropped on the terminal goes to Claude by its path',
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);
		const screenText = () =>
			page.evaluate(() => [...document.querySelectorAll('.xterm-rows > div')].map(row => row.textContent).join('\n'));

		try {
			await page.evaluate(() => {
				const files = new DataTransfer();

				files.items.add(new File(['png bytes'], 'Screen Shot.png', { type: 'image/png' }));
				document
					.querySelector('.xterm')
					.parentElement.dispatchEvent(new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }));
			});
			await wait(1000);

			const saved = /\/\S+\/attachments\/\S+-Screen-Shot\.png/.exec(await screenText())?.[0];

			expect(saved).toBeTruthy();
			await eventually(async () => expect(await Bun.file(saved).text()).toBe('png bytes'));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

// A dev server as the session would start one (marked with its PAUDE_SESSION), resolving to its port once it listens
const startDevServer = async (server, sessionId) => {
	const dev = Bun.spawn(['bun', `${import.meta.dir}/fixtures/devServer.js`], {
		env: { ...process.env, PAUDE_SESSION: sessionId },
		stdout: 'pipe',
	});
	const port = Number(new TextDecoder().decode((await dev.stdout.getReader().read()).value).trim());

	return { dev, port };
};

const sharesOf = async (server, id, until) => {
	for (let tries = 0; tries < 30; tries++) {
		const { shares } = await (await server.api(`/api/sessions/${id}/shares`)).json();

		if (until(shares)) return shares;
		await wait(500);
	}

	throw new Error('The shares never showed up');
};

test(
	"shares: a session's dev server is found and served, its absolute paths and WebSocket too, out of paude's reach and only to a login",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { dev, port } = await startDevServer(server, id);
		const { browser, page } = await openBrowser('dom');
		const stranger = await openBrowser('dom');

		try {
			const [share] = await sharesOf(server, id, shares => shares.some(found => found.port === port));
			const link = share.url.replace(/^https?:\/\/[^/]+/, server.previewUrl);

			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await page.goto(link);
			await wait(1500);
			await eventually(async () => expect(await page.title()).toBe('app loaded'));
			await eventually(async () => expect(await page.evaluate(() => document.body.dataset.echo)).toBe('echo ping'));

			const reachedPaude = await page.evaluate(async origin => {
				try {
					await fetch(`${origin}/api/auth`, { credentials: 'include' });

					return true;
				} catch {
					return false;
				}
			}, server.url);

			expect(reachedPaude).toBe(false);

			await stranger.page.goto(link);
			await eventually(async () => expect(await stranger.page.title()).toBe('Log in to paude first'));
		} finally {
			dev.kill();
			await Promise.all([browser.close(), stranger.browser.close()]);
		}
	},
	TIMEOUT_MS,
);

test(
	'shares panel: a file to download and a folder as a site, listed with their links',
	async () => {
		const server = servers.turns;

		await Bun.write(`${server.project}/site/index.html`, '<title>the site</title><p>hello');

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			// Shared is a section of Tasks
			await press('[title^="Tasks"]');
			await press('.open .section-switch button', 'Shared');
			await page.type('.shares form:last-of-type input', 'server/app.js');
			await press('.shares form:last-of-type button', 'Download');
			await page.type('.shares form:last-of-type input', 'site');
			await press('.shares form:last-of-type button', 'Site');

			const links = await page.$$eval('.shares .share a', anchors =>
				anchors.map(anchor => [anchor.textContent, anchor.href]),
			);

			expect(links.map(([label]) => label)).toEqual(['server/app.js', 'site, as a site']);

			const sitePage = await browser.newPage();

			await sitePage.goto(links[1][1].replace(/^https?:\/\/[^/]+/, server.previewUrl));
			await eventually(async () => expect(await sitePage.title()).toBe('the site'));

			const download = await sitePage.evaluate(
				async url => (await fetch(url)).headers.get('content-disposition'),
				links[0][1].replace(/^https?:\/\/[^/]+/, server.previewUrl),
			);

			expect(download).toContain("attachment; filename*=UTF-8''app.js");
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"the tab names the session and its project, then the project, then nothing past paude's own name",
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);

		try {
			await page.waitForFunction(() => document.querySelector('.breadcrumbs a.trail')?.offsetParent, {
				timeout: 20_000,
			});

			const [name, project] = await page.evaluate(() => [
				document.querySelector('.title .name').textContent,
				document.querySelector('.breadcrumbs a.trail').textContent,
			]);

			await eventually(async () =>
				expect(await page.title()).toStartWith(name === project ? `${name} · ` : `${name} · ${project} · `),
			);
			await eventually(async () => expect(await page.title()).toEndWith('paude'));

			await page.evaluate(target => (window.location.hash = `#/projects/${encodeURIComponent(target)}`), project);
			await wait(800);
			await eventually(async () => expect(await page.title()).toStartWith(`${project} · `));

			await page.evaluate(() => (window.location.hash = '#/'));
			await wait(800);
			await eventually(async () => expect(await page.title()).not.toContain(project));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);
test(
	"the breadcrumb counts the sessions waiting for you on their project's crumb, and opens one",
	async () => {
		const server = servers.turns;
		const waiting = await server.newSession();

		await server.api(`/api/sessions/${waiting}/watch`, { method: 'PUT', body: JSON.stringify({ watching: true }) });
		await server.hook(waiting, { hook_event_name: 'Notification', notification_type: 'permission_prompt' });

		const { browser, page } = await openSession('dom', server);

		try {
			// The waiting session is in this one's project: counted on the project's crumb, not beside paude
			await page.waitForFunction(() => document.querySelector('.breadcrumbs a.trail + .waiting')?.offsetParent, {
				timeout: 20_000,
			});
			await eventually(async () =>
				expect(await page.$eval('.breadcrumbs a.trail + .waiting', badge => badge.textContent)).toBe('1'),
			);
			await eventually(async () =>
				expect(await page.$eval('.breadcrumbs .server-switch + .waiting', badge => badge.offsetParent)).toBeNull(),
			);

			const badge = await centerOf(page, '.breadcrumbs a.trail + .waiting');

			await page.mouse.click(badge.x, badge.y);
			await wait(400);

			const rows = await page.$$eval('[role=menu] li', items =>
				items.filter(row => row.querySelector('.detail')).map(row => row.textContent),
			);

			expect(rows.length).toBe(1);
			const row = await centerOf(page, '[role=menu] li:has(.detail)');

			await page.mouse.click(row.x, row.y);
			await wait(800);
			await eventually(async () =>
				expect(await page.evaluate(() => window.location.hash)).toBe(`#/sessions/${waiting}`),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'the breadcrumb counts a watched session with news since you looked, beside the ones asking',
	async () => {
		const server = servers.turns;
		const answered = await server.newSession();

		await server.api(`/api/sessions/${answered}/watch`, { method: 'PUT', body: JSON.stringify({ watching: true }) });
		await server.hook(answered, { hook_event_name: 'Stop' });

		const { browser, page } = await openSession('dom', server);

		try {
			await page.waitForFunction(() => document.querySelector('.breadcrumbs a.trail + .waiting')?.offsetParent, {
				timeout: 20_000,
			});

			const badge = await centerOf(page, '.breadcrumbs a.trail + .waiting');

			await page.mouse.click(badge.x, badge.y);
			await wait(400);

			const details = await page.$$eval('[role=menu] li .detail', rows => rows.map(row => row.textContent));

			expect(details.some(detail => detail.startsWith('1 new · demo'))).toBe(true);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a right click on the breadcrumb lists the project's other sessions, with nothing waiting, and opens one",
	async () => {
		const server = servers.turns;
		const sibling = await server.newSession();
		const { browser, page } = await openSession('dom', server);

		try {
			await page.waitForFunction(() => document.querySelector('.breadcrumbs a.trail')?.offsetParent, {
				timeout: 20_000,
			});

			const crumb = await centerOf(page, '.breadcrumbs a.trail');

			await page.mouse.click(crumb.x, crumb.y, { button: 'right' });
			await page.waitForSelector('[role=menu] li:has(.detail)', { timeout: 5000 });

			const headings = await page.$$eval('[role=menu] li.heading', rows => rows.map(row => row.textContent));

			expect(headings[0]).toBe('In demo');
			const row = await centerOf(page, '[role=menu] li:has(.detail)');

			await page.mouse.click(row.x, row.y);
			await wait(800);
			await eventually(async () =>
				expect(await page.evaluate(() => window.location.hash)).toBe(`#/sessions/${sibling}`),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'finding where a prompt goes, with only a new session for it, offers that one place with its model to pick, and starts it there when pressed',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');

		try {
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.type('textarea', 'write a fresh readme');
			await page.click('button.primary');
			await page.waitForSelector('dialog[open] button.place', { timeout: 20_000 });
			expect(await page.$$eval('dialog[open] button.place', places => places.length)).toBe(1);
			expect(await page.$eval('dialog[open]', dialog => dialog.innerText)).toContain('Default model');
			await page.click('dialog[open] button.place');
			await page.waitForFunction(() => window.location.hash.startsWith('#/sessions/'), { timeout: 20_000 });
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'finding where a prompt goes offers the session it carries on and a new one, and goes straight into the one pressed',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');

		await server.newSession();

		try {
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.type('textarea', 'carry on with the widget');
			// Watched for from before the press: the fake places it at once, and a wait begun after can miss the spinner
			await page.evaluate(() => {
				window.sawSpinner = false;
				new MutationObserver((_, observer) => {
					if (!document.querySelector('dialog .spinner')) return;
					window.sawSpinner = true;
					observer.disconnect();
				}).observe(document.body, { childList: true, subtree: true });
			});
			await page.click('button.primary');
			await page.waitForSelector('dialog button.place', { timeout: 20_000 });
			expect(await page.evaluate(() => window.sawSpinner)).toBe(true);

			const headings = await page.$$eval('dialog .heading', rows => rows.map(row => row.textContent));

			expect(headings).toEqual(['Carries on', 'A new session']);
			await page.click('dialog button.place');
			await page.waitForFunction(() => window.location.hash.startsWith('#/sessions/'), { timeout: 20_000 });
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a prompt typed on home or a project page is still there after leaving, until it's sent",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');
		const box = () => page.$eval('textarea', area => area.value);

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('textarea');
			await page.type('textarea', 'rename the widget');
			await page.evaluate(() => (window.location.hash = '#/'));
			await page.waitForSelector('textarea');
			await eventually(async () => expect(await box()).toBe(''));
			await page.type('textarea', 'where does this go?');
			await page.evaluate(() => (window.location.hash = '#/projects/demo'));
			await wait(500);
			await eventually(async () => expect(await box()).toBe('rename the widget'));
			await page.reload();
			await page.waitForSelector('textarea');
			await eventually(async () => expect(await box()).toBe('rename the widget'));
			await page.evaluate(() => (window.location.hash = '#/'));
			await wait(500);
			await eventually(async () => expect(await box()).toBe('where does this go?'));

			await page.evaluate(() => (window.location.hash = '#/projects/demo'));
			await wait(500);
			await page.click('button.primary');
			await page.waitForFunction(() => window.location.hash.startsWith('#/sessions/'), { timeout: 20_000 });
			await page.evaluate(() => (window.location.hash = '#/projects/demo'));
			await wait(500);
			await eventually(async () => expect(await box()).toBe(''));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'the universe draws frame after frame without a page error',
	async () => {
		const { browser, page } = await openBrowser('dom');
		const errors = [];

		page.on('pageerror', error => errors.push(error.message));
		try {
			await page.goto(await servers.turns.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.focus-card', { timeout: 20_000 });
			await wait(2000);
			expect(errors).toEqual([]);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"the universe's panel stays closed while the ship comes in, and opens once they're aboard",
	async () => {
		const { browser, page } = await openBrowser('dom');
		const panelShown = () =>
			page.$eval('.focus-card', card => card.style.display !== 'none' && Boolean(card.offsetParent));

		try {
			await page.goto(await servers.turns.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.focus-card');
			await wait(1500);
			expect(await panelShown()).toBe(false);
			await page.waitForFunction(
				() => {
					const card = document.querySelector('.focus-card');

					return card.style.display !== 'none' && card.offsetParent;
				},
				{ timeout: 20_000 },
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"in a short window the universe's new prompt card keeps its send button on the screen",
	async () => {
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 800, height: 400 });
			await page.goto(await servers.turns.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			// Its commands, the new prompt's hotkey among them, come with the bridge's panel, put away or not, once the ship
			// has come
			await eventually(async () => {
				await page.keyboard.press('n');
				await page.waitForSelector('.reply-card .answer', { timeout: 1000 });
			}, 20_000);
			await wait(500);

			const { card, send } = await page.$eval('.reply-card', card => ({
				card: card.getBoundingClientRect().bottom,
				send: card.querySelector('.answer .actions').getBoundingClientRect().bottom,
			}));

			expect(send).toBeLessThanOrEqual(card);
			expect(card).toBeLessThanOrEqual(400);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone the universe's drawer closes all the way by its x, and pressing the bridge opens it again",
	async () => {
		// Its own server: the bridge is in the middle of the screen, where an earlier test's session would be drawn
		const server = await startServer();
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.drawer .focus-card .fold', { visible: true, timeout: 20_000 });
			// Come aboard and walked to the bridge, the view settled on it
			await wait(8000);

			const shown = () => page.$eval('.drawer', drawer => drawer.style.display !== 'none');

			await page.tap('.drawer .focus-card .fold');
			await eventually(async () => expect(await shown()).toBe(false));
			// The bridge, in the middle of the screen once the drawer's gone and the view has come down after it
			await wait(2500);
			await page.touchscreen.tap(195, 400);
			await eventually(async () => expect(await shown()).toBe(true));
			expect(await page.$eval('.drawer .focus-card', card => card.innerText)).toContain('Bridge');
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"Ctrl+V in a session's terminal pastes this device's clipboard: an image attached to Claude's prompt, text typed in",
	async () => {
		const { browser, page } = await openSession('dom', servers.turns);
		const attached = [];
		// A key pressed for real carries the browser's paste with it, which runs only if the key isn't taken
		const ctrlV = async () => {
			await page.keyboard.down('Control');
			await page.keyboard.down('KeyV', { commands: ['Paste'] });
			await page.keyboard.up('KeyV');
			await page.keyboard.up('Control');
		};
		const screenText = () => page.$eval('.xterm-rows', rows => rows.textContent.replace(/\s+/g, ''));

		page.on('request', request => request.url().includes('/attachments') && attached.push(request.method()));
		try {
			await page.click('.xterm-screen');
			await page.evaluate(async () => {
				const canvas = Object.assign(document.createElement('canvas'), { width: 8, height: 8 });
				const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

				await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
			});
			await ctrlV();
			await eventually(async () => {
				expect(attached).toEqual(['POST']);
				expect(await screenText()).toContain('image.png');
			});
			await page.evaluate(() => navigator.clipboard.writeText('pastedtext'));
			await ctrlV();
			await eventually(async () => expect(await screenText()).toContain('pastedtext'));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone the universe's drawer drags up over the bar, as far as where the bar's buttons start",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.drawer .focus-card', { visible: true, timeout: 20_000 });
			await page.keyboard.press('n');
			await page.waitForSelector('.drawer .reply-card textarea', { visible: true });
			await page.evaluate(() => document.activeElement?.blur());

			const grip = await page.$eval('.drawer > .grip', each => {
				const { left, width, top, height } = each.getBoundingClientRect();

				return { x: left + width / 2, y: top + height / 2 };
			});

			await page.mouse.move(grip.x, grip.y);
			await page.mouse.down();
			await page.mouse.move(grip.x, 0, { steps: 8 });
			await page.mouse.up();
			await eventually(async () => {
				const reach = await page.evaluate(() => {
					const bar = document.querySelector('.variant-bar');

					return {
						drawer: document.querySelector('.drawer').getBoundingClientRect().top,
						buttons: bar.getBoundingClientRect().top + parseFloat(getComputedStyle(bar).paddingTop),
					};
				});

				expect(Math.abs(reach.drawer - reach.buttons)).toBeLessThanOrEqual(1);
			});
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone a session's terminal in the universe's drawer fills its width at a readable font, nothing cut off at the right",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');

		try {
			await server.newSession();
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.drawer .focus-card .verbs', { visible: true, timeout: 20_000 });
			await wait(8000);
			await page.evaluate(() =>
				[...document.querySelectorAll('.drawer .verbs button')].find(b => b.innerText.includes('All sessions')).click(),
			);
			await wait(1500);
			await page.evaluate(() =>
				[...document.querySelectorAll('.drawer *')]
					.find(each => each.childElementCount <= 1 && each.textContent.trim().startsWith('New session'))
					.click(),
			);
			await page.waitForSelector('.docked-terminal .xterm-screen', { visible: true });
			await eventually(async () => {
				const fit = await page.evaluate(() => ({
					screen: document.querySelector('.docked-terminal .screen').getBoundingClientRect().right,
					drawn: document.querySelector('.docked-terminal .xterm-screen').getBoundingClientRect().right,
					font: parseFloat(getComputedStyle(document.querySelector('.docked-terminal .xterm-rows')).fontSize),
					// xterm's own scrollbar, shown while scrolling, laid over the rows' right edge
					scrollbar: getComputedStyle(document.querySelector('.docked-terminal .xterm-scrollable-element > .scrollbar'))
						.display,
				}));

				expect(fit.drawn).toBeLessThanOrEqual(fit.screen);
				// Filling it but for its padding and less than a character: a wide screen's margin read as too short
				expect(fit.screen - fit.drawn).toBeLessThan(16);
				expect(fit.scrollbar).toBe('none');
				expect(fit.font).toBeGreaterThanOrEqual(10);
			});
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'two sessions changing one file are settled from the card of the spark between them, the file going to the one picked',
	async () => {
		const server = await startServer();
		const { browser, page } = await openBrowser('dom');
		const file = `${server.project}/shared.txt`;
		const at = new Date(Date.now() + 1000).toISOString();

		try {
			await Bun.write(file, 'both');

			const ids = [await server.newSession(), await server.newSession()];

			for (const id of ids) {
				await server.writeTranscript(id, [
					{ type: 'user', uuid: `u-${id}`, timestamp: at, message: { role: 'user', content: 'go' } },
					{
						type: 'assistant',
						timestamp: at,
						message: { content: [{ type: 'tool_use', id: 'edit', name: 'Edit', input: { file_path: file } }] },
					},
					{
						type: 'user',
						timestamp: at,
						message: { content: [{ type: 'tool_result', tool_use_id: 'edit', content: 'ok' }] },
					},
				]);
				await server.hook(id, { hook_event_name: 'UserPromptSubmit', prompt: 'go' });
			}
			await page.setViewport({ width: 1600, height: 1000 });
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.focus-card', { timeout: 20_000 });

			// The spark is drawn, not an element: the pointer swept, in the page, over where the crew of a
			// ship with one project sits in a window this size, until its card says so
			let spark = null;

			await eventually(async () => {
				spark = await page.evaluate(() => {
					const canvas = document.querySelector('canvas');
					const tip = document.querySelector('.tip');

					for (let y = 240; y < 360; y += 6)
						for (let x = 380; x < 660; x += 6) {
							canvas.dispatchEvent(
								new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', bubbles: true }),
							);
							if (tip.style.display !== 'none' && /settle/i.test(tip.innerText)) return { x, y };
						}

					return null;
				});
				expect(spark).not.toBeNull();
			}, 30_000);
			await page.mouse.click(spark.x, spark.y);
			await page.waitForFunction(() => document.querySelector('.focus-card')?.innerText.includes('Let one have it'));
			if (process.env.CLASH_SHOTS) await page.screenshot({ path: `${process.env.CLASH_SHOTS}/clash.png` });

			const clashes = async () =>
				(await (await server.api('/api/universe')).json()).sessions.flatMap(session => session.clashes ?? []);

			expect((await clashes()).length).toBeGreaterThan(0);
			await page.keyboard.press('l');
			await page.waitForSelector('[role=menu] li');
			if (process.env.CLASH_SHOTS) await page.screenshot({ path: `${process.env.CLASH_SHOTS}/clash-menu.png` });

			const choice = await centerOf(page, '[role=menu] li button, [role=menu] [role=menuitem]');

			await page.mouse.click(choice.x, choice.y);
			await page.waitForFunction(() => document.body.innerText.includes("is told when it's free"));
			await eventually(async () => expect(await clashes()).toEqual([]));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"a phone turned on its side has the universe's panel framed beside the ship, and turned back has it in the drawer again",
	async () => {
		const server = await startServer();
		const { browser, page } = await openBrowser('dom');
		const upright = { width: 390, height: 760, isMobile: true, hasTouch: true };
		const panel = () =>
			page.evaluate(() => {
				const card = document.querySelector('.focus-card');
				const { left, right, top, bottom } = card.getBoundingClientRect();

				return {
					drawer: getComputedStyle(document.querySelector('.drawer')).display,
					framed: Boolean(card.dataset.augmentedUi),
					inside: left >= 0 && right <= window.innerWidth && top >= 0 && bottom <= window.innerHeight,
				};
			});

		try {
			await page.setViewport(upright);
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('.drawer .focus-card', { visible: true, timeout: 20_000 });
			await wait(6000);
			expect(await panel()).toEqual({ drawer: 'flex', framed: false, inside: true });

			// Turned without the page loading again: a framed card on the stage, the drawer no box of its own
			await page.setViewport({ ...upright, width: 844, height: 390, isLandscape: true });
			await eventually(async () => expect(await panel()).toEqual({ drawer: 'contents', framed: true, inside: true }));

			await page.setViewport(upright);
			await eventually(async () => expect(await panel()).toEqual({ drawer: 'flex', framed: false, inside: true }));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"a prompt typed in the universe's card is still there after the card closes or the page reloads, and on home",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');
		// Pressed until it opens: the new prompt's hotkey comes with the bridge's panel, once the ship has come
		const openCard = async () => {
			await eventually(async () => {
				await page.keyboard.press('n');
				await page.waitForSelector('.reply-card textarea', { timeout: 1000 });
			}, 20_000);

			return page.$eval('.reply-card textarea', area => area.value);
		};

		try {
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			expect(await openCard()).toBe('');
			await page.type('.reply-card textarea', 'look over the tests');
			await page.keyboard.press('Escape');
			await page.waitForSelector('.reply-card', { hidden: true });
			expect(await openCard()).toBe('look over the tests');
			await page.reload();
			expect(await openCard()).toBe('look over the tests');
			await page.evaluate(() => (window.location.hash = '#/'));
			await page.waitForSelector('textarea');
			expect(await page.$eval('textarea', area => area.value)).toBe('look over the tests');
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"the files viewer shows a file's history and blame; Claude drafts the commit message",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await Bun.write(`${server.project}/notes.txt`, 'one\ntwo\n');
			Bun.spawnSync(['git', 'add', 'notes.txt'], { cwd: server.project });
			await press('[title^="Git"]');
			await press('.git button', 'Claude, write it');
			await eventually(async () =>
				expect(await page.$eval('.git .commit-box textarea', box => box.value)).toBe('describe the staged change'),
			);
			await press('.git .commit-box button', 'Commit');

			await press('[title^="Files"]');
			await page.type('.files .bar input', 'notes.txt');
			await wait(500);
			await press('.files .entry', 'notes.txt');
			await press('.files .head button', 'Blame');
			await eventually(async () =>
				expect(await page.$eval('.files .blame', column => column.textContent)).toContain('Tester'),
			);
			await press('.files .head button', 'History');
			await eventually(async () =>
				expect(await page.$eval('.files .file-history', list => list.textContent)).toContain(
					'describe the staged change',
				),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a comment on a file's lines says where it is, marks them, follows them, and opens them again",
	async () => {
		const server = servers.turns;
		const original = await Bun.file(`${server.project}/server/app.js`).text();

		// A comment follows its lines from the commit it was written at
		Bun.spawnSync(['git', 'commit', '-q', '--allow-empty', '-m', 'before the comment'], { cwd: server.project });
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await press('[title^="Files"]');
			await page.type('.files .bar input', 'app.js');
			await wait(500);
			await press('.files .entry', 'app.js');
			await press('.files .gutter div', '1');
			await press('.files .head button', 'Comment');
			await page.type('.notes .draft textarea', 'why here?');
			await page.keyboard.press('Enter');
			await wait(800);

			await eventually(async () =>
				expect(await page.$eval('.notes .comment .place', place => place.textContent)).toContain(
					'server/app.js line 1',
				),
			);
			await eventually(async () => expect(await page.$$eval('.files .comment-mark', marks => marks.length)).toBe(1));

			// The bar is over the line numbers: pressing it opens the comment rather than picking the line
			await press('.files .source .comment-mark');
			await eventually(async () =>
				expect(await page.$$eval('.notes .comment.flash', comments => comments.length)).toBe(1),
			);

			await press('.notes .comment .place .where');
			await eventually(async () =>
				expect(await page.$eval('.files .viewer .path', path => path.textContent)).toBe('server/app.js'),
			);
			await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('0px'));

			// A line added above it: the comment moves down with its line
			await Bun.write(`${server.project}/server/app.js`, `line 0\n${original}`);
			await press('.notes .comment .place .where');
			await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('20px'));
			await eventually(async () =>
				expect(await page.$eval('.files .comment-mark', mark => mark.style.top)).toBe('20px'),
			);

			// Its own line changed: it no longer marks it
			await Bun.write(
				`${server.project}/server/app.js`,
				`line 0\nline one\n${original.split('\n').slice(1).join('\n')}`,
			);
			await press('.notes .comment .place .where');
			await eventually(async () => expect(await page.$$eval('.files .comment-mark', marks => marks.length)).toBe(0));
		} finally {
			await Bun.write(`${server.project}/server/app.js`, original);
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'a comment on a change in a diff takes both sides, marks them, and opens in that diff again',
	async () => {
		const server = servers.turns;
		const original = await Bun.file(`${server.project}/server/app.js`).text();
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			Bun.spawnSync(['git', 'commit', '-q', '--allow-empty', '-m', 'before the change'], { cwd: server.project });
			await Bun.write(`${server.project}/server/app.js`, original.replace('line 3', 'line three'));
			await press('[title^="Files"]');
			await page.type('.files .bar input', 'app.js');
			await wait(500);
			await press('.files .entry', 'app.js');
			await press('.files .head button', 'Changes');

			// From the removed line to the one that replaced it, side by side or unified as the panel's width has it
			await press('.files .diff .side.removed .number, .files .diff .line.removed .numbers');
			await page.keyboard.down('Shift');
			await press('.files .diff .side.added .number, .files .diff .line.added .numbers');
			await page.keyboard.up('Shift');
			await press('.files .head button', 'Comment');
			await page.type('.notes .draft textarea', 'why rename it?');
			await page.keyboard.press('Enter');
			await wait(1000);

			await eventually(async () =>
				expect(await page.$eval('.notes .comment .place', place => place.textContent)).toContain(
					'server/app.js line 3, and line 3 before the change',
				),
			);
			// A bar on each side of the change
			await eventually(async () =>
				expect(await page.$$eval('.files .diff .comment-mark', marks => marks.length)).toBe(2),
			);

			await press('.files .diff .added .comment-mark');
			await eventually(async () =>
				expect(await page.$$eval('.notes .comment.flash', comments => comments.length)).toBe(1),
			);

			// Opened from the comments, it's back in the diff with its lines picked, both sides of the change
			// Away from the diff, then back to it from the comment
			await press('.files .head button', 'Open file');
			await eventually(async () => expect(await page.$$eval('.files .diff', diffs => diffs.length)).toBe(0));
			await press('.notes .comment .place .where');
			await eventually(async () => expect(await page.$$eval('.files .diff', diffs => diffs.length)).toBe(1));
			await eventually(async () => expect(await page.$$eval('.files .diff .picked', rows => rows.length)).toBe(2));
		} finally {
			await Bun.write(`${server.project}/server/app.js`, original);
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'walking through a file: an overview with what it leaves out, then each stop on its lines',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await press('[title^="Files"]');
			await page.type('.files .bar input', 'app.js');
			await wait(500);
			await press('.files .entry', 'app.js');

			// The space between the button's icon and its label
			const iconGap = await page.$$eval('.files .head button', buttons => {
				const walk = buttons.find(button => button.textContent === 'Walk me through');
				const label = document.createRange();

				label.selectNodeContents(walk.lastChild);

				return label.getBoundingClientRect().left - walk.firstChild.getBoundingClientRect().right;
			});

			expect(iconGap).toBeGreaterThan(0);

			await press('.files .head button', 'Walk me through');
			await press('[role=menu] li', 'This file');
			await wait(1500);

			const strip = () => page.$eval('.files .tour-strip', card => card.innerText);

			await eventually(async () => expect(await strip()).toContain('It sets lines up, one after another.'));
			await eventually(async () => expect(await strip()).toContain('Not in it: No stop is on lines 6-20.'));

			await press('.files .tour-strip button', 'Start the tour');
			await eventually(async () => expect(await strip()).toContain('The first two lines.'));
			await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('0px'));

			await press('.files .tour-strip button', 'Next');
			await eventually(async () => expect(await strip()).toContain('Two more, a little further on.'));
			await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('60px'));

			await press('.files .tour-strip button', 'Done');
			await eventually(async () => expect(await page.$$eval('.files .tour-strip', strips => strips.length)).toBe(0));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'asking what to open, from the terminal: the first place found opens, and a bar goes between them',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const strip = () => page.$eval('.files .tour-strip', card => card.innerText);

		try {
			Bun.spawnSync(['git', 'commit', '-q', '--allow-empty', '-m', 'mark the start'], { cwd: server.project });
			await page.click('.xterm');
			await page.keyboard.down('Control');
			await page.keyboard.down('Shift');
			await page.keyboard.press('L');
			await page.keyboard.up('Shift');
			await page.keyboard.up('Control');
			await page.waitForSelector('dialog[open] input', { timeout: 5000 });
			await page.type('dialog[open] input', 'the app and the last commit');
			await page.keyboard.press('Enter');

			await eventually(async () => expect(await strip()).toContain('Opened for "the app and the last commit"'));
			expect(await strip()).toContain('The app, and the latest commit.');
			await eventually(async () =>
				expect(await page.$eval('.files .viewer .head', head => head.innerText)).toContain('app.js'),
			);

			await press('.files .tour-strip button', 'mark the start');
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.textContent)).toContain('mark the start'),
			);
			expect(await strip()).toContain('Opened for');

			await press('.files .tour-strip button', 'Close');
			await eventually(async () => expect(await page.$$eval('.files .tour-strip', strips => strips.length)).toBe(0));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"walking through a change picks each stop's lines in the diff",
	async () => {
		const server = servers.turns;
		const original = await Bun.file(`${server.project}/server/app.js`).text();
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			Bun.spawnSync(['git', 'commit', '-q', '--allow-empty', '-m', 'before the change'], { cwd: server.project });
			await Bun.write(`${server.project}/server/app.js`, original.replace('line 3', 'line three'));
			await press('[title^="Files"]');
			await page.type('.files .bar input', 'app.js');
			await wait(500);
			await press('.files .entry', 'app.js');
			await press('.files .head button', 'Changes');
			await press('.files .head button', 'Walk me through');
			await wait(1500);
			await press('.files .tour-strip button', 'Start the tour');

			await eventually(async () =>
				expect(await page.$eval('.files .tour-strip', card => card.innerText)).toContain('server/app.js'),
			);
			await eventually(async () =>
				expect(await page.$$eval('.files .body .picked', rows => rows.length)).toBeGreaterThan(0),
			);
		} finally {
			await Bun.write(`${server.project}/server/app.js`, original);
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a commit's files read in reading order, each saying what it is, the lock file folded until asked",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project });

		try {
			git('commit', '-q', '--allow-empty', '-m', 'before the web app');
			await Bun.write(`${server.project}/web/app.js`, "import { twice } from './lib.js';\ntwice(2);\n");
			await Bun.write(`${server.project}/web/lib.js`, 'export const twice = n => n * 2;\n');
			await Bun.write(`${server.project}/web/lib.test.js`, "import { twice } from './lib.js';\n");
			await Bun.write(`${server.project}/bun.lock`, 'one\ntwo\nthree\n');
			git('add', 'web', 'bun.lock');
			git('commit', '-q', '-m', 'add the web app');

			await press('[title^="Git"]');
			await press('.git .tabs button', 'History');
			await press('.git .history-item', 'add the web app');

			const heads = () =>
				page.$$eval('.files .diff .file-head', rows =>
					rows.map(row => [
						row.querySelector('.file-path').textContent,
						row.querySelector('.file-label')?.textContent ?? '',
					]),
				);

			await eventually(async () =>
				expect(await heads()).toEqual([
					['web/lib.js', ''],
					['web/lib.test.js', 'tests lib.js'],
					['web/app.js', ''],
					['bun.lock', 'generated'],
				]),
			);
			await eventually(async () =>
				expect(await page.$eval('.files .diff', diff => diff.textContent)).not.toContain('three'),
			);

			await press('.files .diff .file-head button', 'Show 3 changed lines');
			await eventually(async () =>
				expect(await page.$eval('.files .diff', diff => diff.textContent)).toContain('three'),
			);

			await press('.files .head button', 'Reading order');
			await press('[role=menu] li', 'Alphabetical');
			await eventually(async () =>
				expect((await heads()).map(([path]) => path)).toEqual([
					'bun.lock',
					'web/app.js',
					'web/lib.js',
					'web/lib.test.js',
				]),
			);
		} finally {
			await page.evaluate(() => localStorage.removeItem('paude.diffOrder'));
			await browser.close();
			// The project is shared with the tests after this one
			git('rm', '-rq', 'web', 'bun.lock');
			git('commit', '-q', '-m', 'without the web app');
		}
	},
	TIMEOUT_MS,
);

test(
	'a rename swept across files is told once, and a change reads function by function',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project });
		const write = (file, text) => Bun.write(`${server.project}/kit/${file}`, text);
		const groups = () => page.$$eval('.files .diff .group-head', heads => heads.map(head => head.textContent));

		try {
			await write('lib.js', 'export const scale = (n, by) => n * by;\n');
			await write('app.js', "import { scale } from './lib.js';\nscale(2, 3);\n");
			await write('one.js', 'const total = sumUp(1);\n');
			await write('two.js', 'const total = sumUp(2);\n');
			git('add', 'kit');
			git('commit', '-q', '-m', 'the kit');
			await write('lib.js', 'export const scale = (n, by = 2) => n * by;\n');
			await write('app.js', "import { scale } from './lib.js';\nscale(2);\n");
			await write('one.js', 'const total = addUp(1);\n');
			await write('two.js', 'const total = addUp(2);\n');
			git('add', 'kit');
			git('commit', '-q', '-m', 'scale by two, and addUp');

			await press('[title^="Git"]');
			await press('.git .tabs button', 'History');
			await press('.git .history-item', 'scale by two, and addUp');

			await eventually(async () => expect(await groups()).toEqual(['Renamed sumUp → addUp in 2 files']));
			await eventually(async () =>
				expect(await page.$eval('.files .diff', diff => diff.textContent)).not.toContain('addUp(1)'),
			);

			await press('.files .head button', 'Reading order');
			await press('[role=menu] li', 'By function');
			await eventually(async () =>
				expect(await groups()).toEqual([
					'scale in kit/lib.js: its signature changed',
					'Renamed sumUp → addUp in 2 files',
				]),
			);
			await eventually(async () =>
				expect(await page.$eval('.files .diff', diff => diff.textContent)).toContain('uses scale'),
			);
		} finally {
			await page.evaluate(() => localStorage.removeItem('paude.diffOrder'));
			await browser.close();
			git('rm', '-rq', 'kit');
			git('commit', '-q', '-m', 'without the kit');
		}
	},
	TIMEOUT_MS,
);

test(
	'a found service is named for its project and port, and can be renamed',
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { dev, port } = await startDevServer(server, id);

		try {
			const [share] = await sharesOf(server, id, shares => shares.some(found => found.port === port));

			expect(share.name).toBe(`demo-${port}`);

			const renamed = await (
				await server.api(`/api/sessions/${id}/shares/${share.id}`, {
					method: 'PATCH',
					body: JSON.stringify({ name: 'My Shop' }),
				})
			).json();

			expect(renamed.url).toEndWith('/s/my-shop/');
			expect((await (await server.api(`/api/sessions/${id}/shares`)).json()).shares[0].name).toBe('my-shop');
		} finally {
			dev.kill();
		}
	},
	TIMEOUT_MS,
);

test(
	"activity: the turns, their steps, a command's output and the context in use",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const at = second => `2026-10-07T12:00:${String(second).padStart(2, '0')}.000Z`;

		await server.writeTranscript(id, [
			{ type: 'user', uuid: 'p1', timestamp: at(0), message: { content: 'run the tests' } },
			{
				type: 'assistant',
				timestamp: at(2),
				message: {
					model: 'claude-opus-5-5',
					usage: { input_tokens: 10, cache_read_input_tokens: 41_990, output_tokens: 5 },
					content: [
						{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'bun test', description: 'Run the tests' } },
					],
				},
			},
			{
				type: 'user',
				timestamp: at(7),
				message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: '3 pass\n1 fail', is_error: true }] },
			},
		]);

		const { browser, page } = await openBrowser('dom');

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');

			// Turns, the first section of Record
			const open = await centerOf(page, '[title^="Record"]');

			await page.mouse.click(open.x, open.y);
			await wait(800);
			await eventually(async () =>
				expect(await page.$eval('.activity .bar', bar => bar.textContent)).toContain('context 42k tokens'),
			);
			await eventually(async () =>
				expect(await page.$eval('.activity .turn-head', head => head.textContent)).toContain('1 failed'),
			);

			const step = await centerOf(page, '.activity .step-line');

			await page.mouse.click(step.x, step.y);
			await wait(300);
			await eventually(async () =>
				expect(await page.$eval('.activity .step-output', output => output.textContent)).toBe('3 pass\n1 fail'),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"tasks: the project's scripts run from the panel, their problems open the file, and the output streams",
	async () => {
		const server = servers.turns;

		await Bun.write(
			`${server.project}/package.json`,
			JSON.stringify({
				scripts: { check: 'echo "server/app.js:4:2: error: something is off" && exit 1', hello: 'echo hi there' },
			}),
		);

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(1000);
		};

		try {
			await press('[title^="Tasks"]');
			await eventually(async () =>
				expect(
					await page.$$eval('.tasks.open .task-name .label', names => names.map(name => name.textContent.trim())),
				).toEqual(['check', 'hello']),
			);

			await press('.tasks.open .task [title^="Run "][title$="run check"]');
			// The script takes as long as it takes to start and fail: waited for, not given a second
			await page.waitForFunction(() => document.querySelector('.tasks .run-head')?.textContent.includes('failed'), {
				timeout: 20_000,
			});
			await eventually(async () =>
				expect(await page.$eval('.tasks .run-output', output => output.textContent)).toContain('something is off'),
			);

			await press('.tasks .run-head [title="Back to the tasks"]');
			await eventually(async () =>
				expect(await page.$eval('.tasks .problem', problem => problem.textContent)).toContain('server/app.js:4'),
			);

			await press('.tasks .problem');
			await eventually(async () => expect(await page.$eval('.files .band', band => band.style.top)).toBe('60px'));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'code navigation: symbols search, an outline, Ctrl+click to a definition, and its uses',
	async () => {
		const server = servers.turns;

		await Bun.write(
			`${server.project}/lib/math.js`,
			'export const add = (a, b) => a + b;\n\nexport class Totals {\n\tsum(list) {\n\t\treturn list.reduce(add, 0);\n\t}\n}\n',
		);
		await Bun.write(`${server.project}/lib/use.js`, "import { add } from './math';\n\nconsole.log(add(1, 2));\n");
		Bun.spawnSync(['git', 'add', 'lib'], { cwd: server.project });

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await press('[title^="Files"]');
			await press('.files .bar button', 'Symbols');
			await page.type('.files .bar input', 'Tot');
			await wait(1000);
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.textContent)).toContain('lib/math.js:3'),
			);

			await page.$eval('.files .bar input', input => (input.value = ''));
			await press('.files .bar button', 'Names');
			await page.type('.files .bar input', 'use.js');
			await wait(500);
			await press('.files .entry', 'use.js');

			// Ctrl+click on "add" in the last line
			const where = await page.evaluate(() => {
				const code = document.querySelector('.files .source code');
				const text = code.firstChild;
				const at = text.textContent.lastIndexOf('add(');
				const range = document.createRange();

				range.setStart(text, at + 1);
				range.setEnd(text, at + 2);

				const box = range.getBoundingClientRect();

				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			});

			await page.keyboard.down('Control');
			await page.mouse.click(where.x, where.y);
			await page.keyboard.up('Control');
			await wait(1000);
			await eventually(async () =>
				expect(await page.$eval('.files .viewer .path', path => path.textContent)).toBe('lib/math.js'),
			);

			await press('.files .head button', 'Outline');
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.textContent)).toContain('Totals'),
			);

			// Selecting a name (a double-click here, a long press on a phone) offers where it's used
			const name = await page.evaluate(() => {
				const text = document.querySelector('.files .source code').firstChild;
				const at = text.textContent.indexOf('add');
				const range = document.createRange();

				range.setStart(text, at + 1);
				range.setEnd(text, at + 2);

				const box = range.getBoundingClientRect();

				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			});

			await page.mouse.click(name.x, name.y, { count: 2, clickCount: 2 });
			await wait(300);
			await press('.files .name-actions button', 'Uses');
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.textContent)).toContain('uses of add'),
			);
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.textContent)).toContain('lib/use.js:3'),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'git review: what a branch adds, with its diff; a conflict settled with one side and the merge carried on',
	async () => {
		const server = await startServer();
		const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project });

		git('commit', '-qm', 'first');
		git('switch', '-q', '-c', 'theirs');
		await Bun.write(`${server.project}/server/app.js`, 'theirs\n');
		git('commit', '-qam', 'their change');
		git('switch', '-q', 'main');
		git('switch', '-q', '-c', 'feature');
		await Bun.write(`${server.project}/server/app.js`, 'mine\n');
		git('commit', '-qam', 'my change');

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(1000);
		};

		try {
			await press('[title^="Git"]');
			await press('.git .tabs button', 'Review');
			await eventually(async () =>
				expect(await page.$eval('.git .body', body => body.textContent)).toContain('1 commit beyond main'),
			);
			await eventually(async () =>
				expect(await page.$eval('.git .body', body => body.textContent)).toContain('my change'),
			);
			await press('.git .body button', 'Show the changes');
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.textContent)).toContain('1 commit beyond main'),
			);

			git('merge', 'theirs');
			await press('.git .tabs button', 'Changes');
			await eventually(async () =>
				expect(await page.$eval('.git .output', output => output.textContent)).toContain('A merge is half done'),
			);
			await press('.git .file button', 'Theirs');
			await press('.git .output button', 'Continue');
			await eventually(async () => expect(await Bun.file(`${server.project}/server/app.js`).text()).toBe('theirs\n'));
			expect(git('log', '-1', '--format=%s').stdout.toString()).toContain('Merge');
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"before opening a pull request: the work not committed (in the branch's diff, left out of the pull request), open comments, and tests",
	async () => {
		const server = await startServer({ noPullRequest: true });
		const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project });

		git('commit', '-qm', 'first');
		git('switch', '-q', '-c', 'feature');
		await Bun.write(`${server.project}/server/app.js`, 'mine\n');
		git('commit', '-qam', 'my change');
		await Bun.write(`${server.project}/server/extra.js`, 'not committed\n');

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(1000);
		};
		const body = () => page.$eval('.git .body', node => node.textContent);

		try {
			await press('[title^="Git"]');
			await press('.git .tabs button', 'Review');
			await eventually(async () => expect(await body()).toContain('1 commit beyond main, and 1 file not committed'));
			await eventually(async () =>
				expect(await body()).toContain('1 file changed and not committed, which it leaves out: server/extra.js'),
			);
			await eventually(async () => expect(await body()).toContain('No comments open.'));
			await eventually(async () =>
				expect(await page.$$eval('.git .ready-item.todo', items => items.length)).toBeGreaterThan(0),
			);

			// The branch's diff reads with the work not committed
			await press('.git .body button', 'Show the changes');
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.textContent)).toContain(
					'1 commit beyond main, and 1 file changed and not committed',
				),
			);
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.textContent)).toContain('server/extra.js'),
			);

			// Committed, it's ready on that count
			git('add', '-A');
			git('commit', '-qm', 'extra');
			await press('.git .tabs button', 'Changes');
			await press('.git .tabs button', 'Review');
			await eventually(async () => expect(await body()).toContain('Everything is committed.'));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'replace across the project after asking, the to-dos, and the environment with its secrets masked',
	async () => {
		const server = await startServer();

		await Bun.write(`${server.project}/lib/a.js`, '// TODO: rename\nconst oldName = 1;\nexport default oldName;\n');
		await Bun.write(`${server.project}/.env`, 'API_TOKEN=supersecret\n');
		Bun.spawnSync(['git', 'add', '-A'], { cwd: server.project });

		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(900);
		};

		try {
			await press('[title^="Files"]');
			await press('.files .bar button', 'Contents');
			await press('.files .list button', 'list the to-dos');
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.textContent)).toContain('lib/a.js:1'),
			);

			await page.type('.files .bar input', 'oldName');
			await wait(800);
			await page.type('.files .replace input', 'newName');
			await press('.files .replace button', 'Replace all');

			// The confirmation's button, the last on the page
			const confirm = await page.evaluate(() => {
				const box = [...document.querySelectorAll('button')]
					.filter(found => found.textContent.trim() === 'Replace all')
					.at(-1)
					.getBoundingClientRect();

				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			});

			await page.mouse.click(confirm.x, confirm.y);
			await wait(1000);
			await eventually(async () =>
				expect(await Bun.file(`${server.project}/lib/a.js`).text()).toBe(
					'// TODO: rename\nconst newName = 1;\nexport default newName;\n',
				),
			);

			// The environment is in Running, a section of Tasks
			await press('[title^="Tasks"]');
			// The replace's toast stacks in the corner the Show button sits in; a tap clears it, as a person would
			await press('[popover]', 'Replaced');
			await press('.open .section-switch button', 'Running');
			await press('.tasks.open .section-head button', 'Show');

			const shown = await page.$eval('.tasks.open .body', body => body.textContent);

			expect(shown).toContain('API_TOKEN');
			expect(shown).not.toContain('supersecret');
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'on a phone a word the keyboard corrects reaches Claude as the word erased and retyped, not the whole text again',
	async () => {
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });

			const cdp = await page.createCDPSession();
			const sent = [];

			await cdp.send('Network.enable');
			cdp.on('Network.webSocketFrameSent', ({ response }) => {
				try {
					const message = JSON.parse(response.payloadData);

					if (message.type === 'input') sent.push(message.data);
				} catch {
					// Not one of paude's messages
				}
			});
			await page.goto(await servers.turns.loginLink(`/sessions/${await servers.turns.newSession()}`));
			await page.waitForSelector('.xterm-helper-textarea');
			await wait(1500);
			// As a phone keyboard types: each change a key it doesn't name (229), then the text as it left it, and at
			// the end a word it had typed swapped for its correction
			await page.evaluate(() => {
				const box = document.querySelector('.xterm-helper-textarea');
				const change = (value, inputType, data) => {
					box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Unidentified', keyCode: 229, bubbles: true }));
					box.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true }));
					box.value = value;
					box.dispatchEvent(new InputEvent('input', { inputType, data, bubbles: true }));
				};
				let value = '';

				box.focus();
				for (const letter of 'fix teh ') change((value += letter), 'insertText', letter);
				change('fix the ', 'insertReplacementText', 'the');
			});
			await eventually(() => {
				const line = [];

				for (const key of sent.join('')) {
					if (key === '\x7f') line.pop();
					else line.push(key);
				}
				expect(line.join('')).toBe('fix the ');
			});
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'on an iPhone a word the keyboard corrects reaches Claude as the word erased and retyped, the letters it names as keys typed once',
	async () => {
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });

			const cdp = await page.createCDPSession();
			const sent = [];

			await cdp.send('Network.enable');
			cdp.on('Network.webSocketFrameSent', ({ response }) => {
				try {
					const message = JSON.parse(response.payloadData);

					if (message.type === 'input') sent.push(message.data);
				} catch {
					// Not one of paude's messages
				}
			});
			await page.goto(await servers.turns.loginLink(`/sessions/${await servers.turns.newSession()}`));
			await page.waitForSelector('.xterm-helper-textarea');
			await wait(1500);
			// As an iPhone's keyboard types: a letter or a backspace is a key it names, and what nobody stopped it doing
			// lands in the text; then a word it had typed swapped for its correction, in the text alone
			await page.evaluate(() => {
				const box = document.querySelector('.xterm-helper-textarea');
				const dispatch = (type, init, codes = {}) => {
					const event = type.startsWith('key')
						? new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init })
						: new InputEvent(type, { bubbles: true, cancelable: true, ...init });

					for (const [name, value] of Object.entries(codes)) Object.defineProperty(event, name, { get: () => value });

					return box.dispatchEvent(event);
				};
				const press = (key, keyCode, change) => {
					const code = { keyCode, which: keyCode };

					if (!dispatch('keydown', { key }, code)) return;
					if (key.length === 1 && !dispatch('keypress', { key }, { ...code, charCode: key.charCodeAt(0) })) return;
					const inputType = key === 'Backspace' ? 'deleteContentBackward' : 'insertText';
					const data = key === 'Backspace' ? null : key;

					if (!dispatch('beforeinput', { inputType, data })) return;
					box.value = change(box.value);
					dispatch('input', { inputType, data });
				};

				box.focus();
				for (const letter of 'fix tehh')
					press(letter, letter === ' ' ? 32 : letter.toUpperCase().charCodeAt(0), value => value + letter);
				press('Backspace', 8, value => value.slice(0, -1));
				press(' ', 32, value => `${value} `);
				dispatch('beforeinput', { inputType: 'insertReplacementText', data: 'the' });
				box.value = 'fix the ';
				dispatch('input', { inputType: 'insertReplacementText', data: 'the' });
			});
			await eventually(() => {
				const line = [];

				for (const key of sent.join('')) {
					if (key === '\x7f') line.pop();
					else line.push(key);
				}
				expect(line.join('')).toBe('fix the ');
			});
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone the bar is the breadcrumb (paude, the project, the session's name) and a menu holding the rest",
	async () => {
		const { browser, page } = await openBrowser('dom');

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await servers.turns.loginLink(`/sessions/${await servers.turns.newSession()}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);

			const visible = await page.$$eval('.ghost', buttons =>
				buttons.filter(button => button.offsetParent).map(button => button.title.split(':')[0]),
			);

			expect(visible).toEqual(['Menu']);
			await eventually(async () =>
				expect(await page.$eval('.breadcrumbs', crumbs => crumbs.innerText.replace(/\s+/g, ' ').trim())).toMatch(
					/\/ demo (\d+ )?\/ New session$/,
				),
			);

			const menu = await centerOf(page, '.ghost.tools');

			await page.touchscreen.tap(menu.x, menu.y);
			await wait(400);

			const chat = await centerOf(page, '[role=menu] li', 'Chat');

			await page.touchscreen.tap(chat.x, chat.y);
			await wait(600);
			await eventually(async () =>
				expect(await page.$eval('.notes', notes => notes.classList.contains('open'))).toBe(true),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"links: what came up, by kind, with commands' own on asking; pinned to the top",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();

		await server.writeTranscript(id, [
			{
				type: 'user',
				timestamp: '2026-10-07T12:00:00.000Z',
				message: { content: 'fix https://github.com/acme/shop/issues/12 please' },
			},
			{
				type: 'assistant',
				timestamp: '2026-10-07T12:00:05.000Z',
				message: { content: [{ type: 'text', text: 'Per https://docs.acme.dev/api the call changed.' }] },
			},
			{
				type: 'user',
				timestamp: '2026-10-07T12:00:09.000Z',
				message: {
					content: [{ type: 'tool_result', tool_use_id: 'b', content: 'fetched https://registry.acme.dev/x' }],
				},
			},
		]);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(700);
		};
		const shown = () => page.$$eval('.links .link a', anchors => anchors.map(anchor => anchor.textContent));

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			// Links is a section of Made
			await press('[title^="Made"]');
			await press('.open .section-switch button', 'Links');
			await eventually(async () =>
				expect(await shown()).toEqual(['docs.acme.dev/api', 'github.com/acme/shop/issues/12']),
			);

			// Haiku describes each in the background; the panel looks again until it has
			const described = () => page.$$eval('.links .link-context', lines => lines.map(line => line.textContent));

			for (let tries = 0; tries < 20 && !(await described()).includes('described docs.acme.dev'); tries++)
				await wait(500);
			await eventually(async () =>
				expect(await described()).toEqual(['described docs.acme.dev', 'described github.com']),
			);

			await press('.links .body button', 'Include what only commands printed');
			await eventually(async () => expect((await shown()).length).toBe(3));

			await press('.links .tabs button', 'Tickets');
			await eventually(async () => expect(await shown()).toEqual(['github.com/acme/shop/issues/12']));

			// Newest first, until the oldest is pinned
			await press('.links .tabs button', 'All');
			await eventually(async () => expect((await shown()).at(-1)).toBe('github.com/acme/shop/issues/12'));
			await press('.links .link:last-of-type [title="Pin it to the top"]');
			await eventually(async () => expect((await shown())[0]).toBe('github.com/acme/shop/issues/12'));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'an open links panel takes in the links Claude brings up while it works',
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const said = (text, at) => ({
			type: 'assistant',
			timestamp: `2026-10-07T12:00:0${at}.000Z`,
			message: { content: [{ type: 'text', text }] },
		});
		const first = said('Per https://docs.acme.dev/api the call changed.', 1);

		await server.writeTranscript(id, [first]);

		const { browser, page } = await openBrowser('dom');
		const shown = () => page.$$eval('.links .link a', anchors => anchors.map(anchor => anchor.textContent));

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1000);

			const made = await centerOf(page, '[title^="Made"]');

			await page.mouse.click(made.x, made.y);
			await wait(800);

			const links = await centerOf(page, '.open .section-switch button', 'Links');

			await page.mouse.click(links.x, links.y);
			await page.waitForSelector('.links .link a');
			await eventually(async () => expect(await shown()).toEqual(['docs.acme.dev/api']));

			await page.click('.xterm-screen');
			await page.keyboard.type('work\n');
			await page.waitForSelector('.state.busy', { timeout: 10_000 });
			await server.writeTranscript(id, [first, said('Opened https://github.com/acme/shop/issues/12 for it.', 2)]);
			await page.waitForFunction(() => document.querySelectorAll('.links .link a').length === 2, { timeout: 10_000 });
			await eventually(async () =>
				expect(await shown()).toEqual(['github.com/acme/shop/issues/12', 'docs.acme.dev/api']),
			);
			await page.keyboard.type('rest\n');
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'the decisions panel leads with what was settled and unrecorded, until a commit says it',
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const asked = (text, at) => ({
			type: 'user',
			uuid: `prompt-${at}`,
			timestamp: `2026-10-07T12:00:0${at}.000Z`,
			message: { role: 'user', content: text },
		});
		const said = (text, at) => ({
			type: 'assistant',
			timestamp: `2026-10-07T12:00:0${at}.500Z`,
			message: { content: [{ type: 'text', text }] },
		});

		await server.writeTranscript(id, [
			asked('lock accounts after failed logins', 1),
			said('Counting per user, so a new session does not reset it.', 1),
			asked('thanks', 2),
			said('You are welcome.', 2),
		]);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const panel = () => page.$eval('.decisions-panel', node => node.innerText);

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1000);
			// Decisions is a section of Record
			await press('[title^="Record"]');
			await press('.open .section-switch button', 'Decisions');
			await page.waitForFunction(
				() => document.querySelector('.decisions-panel')?.innerText.includes('Lock accounts per user'),
				{ timeout: 20_000 },
			);
			await eventually(async () => expect(await panel()).toContain('Unrecorded 1'));
			await eventually(async () => expect(await panel()).toContain('Rejected: Per session'));
			await eventually(async () => expect(await panel()).toContain('❯ lock accounts after failed logins'));

			Bun.spawnSync(
				['git', 'commit', '-q', '--allow-empty', '-m', 'lock per user', '-m', 'Chose per user over per session.'],
				{ cwd: server.project },
			);
			await press('.decisions-panel .bar .close');
			// Decisions is a section of Record
			await press('[title^="Record"]');
			await press('.open .section-switch button', 'Decisions');
			await page.waitForFunction(() => document.querySelector('.decisions-panel')?.innerText.includes('Recorded 1'), {
				timeout: 20_000,
			});
			await press('.decisions-panel .tabs button', 'Recorded');
			await eventually(async () => expect(await panel()).toMatch(/recorded in [0-9a-f]{7}/));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"decisions: a turn's end files what it settled, with nobody opening the panel, its why from a message sent mid-turn",
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();
		const lock = path.join(server.project, 'lock.js');

		git('commit', '-q', '--allow-empty', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');
		await Bun.write(lock, 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock accounts');

		const id = await server.newSession();

		await server.writeTranscript(id, [
			{
				type: 'user',
				uuid: 'prompt-1',
				timestamp: '2026-10-07T12:00:01.000Z',
				message: { role: 'user', content: 'lock accounts after failed logins' },
			},
			{
				type: 'attachment',
				timestamp: '2026-10-07T12:00:01.200Z',
				attachment: {
					type: 'queued_command',
					prompt: 'a new session would reset the count',
					origin: { kind: 'human' },
				},
			},
			{
				type: 'assistant',
				timestamp: '2026-10-07T12:00:01.500Z',
				message: { content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: lock } }] },
			},
			{
				type: 'user',
				uuid: 'prompt-2',
				timestamp: '2026-10-07T12:00:02.000Z',
				message: { role: 'user', content: 'thanks' },
			},
		]);
		await server.hook(id, { hook_event_name: 'Stop' });

		const deadline = Date.now() + 40_000;

		while (git('log', '-1', '--format=%s') !== 'amend! lock accounts' && Date.now() < deadline) await wait(1000);
		expect(git('log', '-1', '--format=%s')).toBe('amend! lock accounts');
		expect(git('log', '-1', '--format=%b')).toBe(
			'lock accounts\n\nLocks per user, not per session: a new session would reset the count',
		);
	},
	TIMEOUT_MS,
);

test(
	"decisions: a turn's commit is noted at its end, and what it settled about it once pushed waits for the next open commit changing its files",
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();
		const lock = path.join(server.project, 'lock.js');
		const prompt = (text, at) => ({
			type: 'user',
			uuid: `prompt-${at}`,
			timestamp: `2026-10-07T12:00:0${at}.000Z`,
			message: { role: 'user', content: text },
		});
		const wrote = {
			type: 'assistant',
			timestamp: '2026-10-07T12:00:01.500Z',
			message: { content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: lock } }] },
		};

		git('commit', '-q', '--allow-empty', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');

		const id = await server.newSession();

		// The turn: its prompt, the commit it makes (pushed straight away), its end
		await server.writeTranscript(id, [prompt('lock accounts after failed logins', 1), wrote]);
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });
		await Bun.write(lock, 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock accounts');
		git('push', '-q');

		const made = git('rev-parse', 'HEAD');

		await server.hook(id, { hook_event_name: 'Stop' });
		await wait(1500);
		expect(git('notes', '--ref', 'refs/notes/paude', 'show', made)).toBe(`turn ${id} prompt-1`);

		// The next prompt settles it, and that turn's end files it
		await server.writeTranscript(id, [prompt('lock accounts after failed logins', 1), wrote, prompt('thanks', 2)]);
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });
		await server.hook(id, { hook_event_name: 'Stop' });

		// Nothing open changes lock.js, so nothing is filed: a commit changing no code is never made
		await wait(8000);
		expect(git('rev-parse', 'HEAD')).toBe(made);

		// The next commit to change it, not pushed yet, takes it
		await Bun.write(lock, 'per user, after five tries\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'count tries');
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });
		await server.hook(id, { hook_event_name: 'Stop' });

		const deadline = Date.now() + 40_000;

		// Turns go on ending, as they do: a new commit has its decisions looked for again first, and filed at a turn after
		while (git('log', '-1', '--format=%s') !== 'amend! count tries' && Date.now() < deadline) {
			await wait(2000);
			await server.hook(id, { hook_event_name: 'Stop' });
		}
		expect(git('log', '--format=%s', `${made}..HEAD`).split('\n')).toEqual(['amend! count tries', 'count tries']);
		expect(git('log', '-1', '--format=%B')).toContain(
			'Locks per user, not per session: a new session would reset the count',
		);
	},
	TIMEOUT_MS,
);

test(
	"decisions: when a turn ends, the project's earlier sessions are looked back on, and what explains a pushed commit waits for an open one changing its files",
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();
		const lock = path.join(server.project, 'lock.js');
		const earlier = crypto.randomUUID();

		git('commit', '-q', '--allow-empty', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');

		// A session from before paude followed sessions: what it settled, and the commit it made, pushed long since
		await server.writeTranscript(earlier, [
			{
				type: 'user',
				uuid: 'old-1',
				timestamp: '2026-10-01T12:00:01.000Z',
				message: { role: 'user', content: 'lock accounts after failed logins' },
			},
			{
				type: 'assistant',
				timestamp: '2026-10-01T12:00:02.000Z',
				message: { content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: lock } }] },
			},
			{
				type: 'user',
				uuid: 'old-2',
				timestamp: '2026-10-01T12:01:00.000Z',
				message: { role: 'user', content: 'thanks' },
			},
		]);
		await Bun.write(lock, 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock accounts', '--date', '2026-10-01T12:00:30Z');
		git('push', '-q');

		const pushed = git('rev-parse', 'HEAD');
		const id = await server.newSession();

		await server.writeTranscript(id, [
			{
				type: 'user',
				uuid: 'now-1',
				timestamp: '2026-10-20T12:00:01.000Z',
				message: { role: 'user', content: 'tidy the readme' },
			},
		]);
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });
		await server.hook(id, { hook_event_name: 'Stop' });

		await wait(8000);
		expect(git('rev-parse', 'HEAD')).toBe(pushed);

		await Bun.write(lock, 'per user, after five tries\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'count tries');
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });
		await server.hook(id, { hook_event_name: 'Stop' });

		const deadline = Date.now() + 100_000;

		// Turns go on ending, as they do: a new commit has its decisions looked for again first, and filed at a turn after
		while (git('log', '-1', '--format=%s') !== 'amend! count tries' && Date.now() < deadline) {
			await wait(2000);
			await server.hook(id, { hook_event_name: 'Stop' });
		}
		expect(git('log', '--format=%s', `${pushed}..HEAD`).split('\n')).toEqual(['amend! count tries', 'count tries']);
	},
	2 * TIMEOUT_MS,
);

test(
	'decisions: a push waits mid-turn while what the session settled is filed, then is turned back to settle first',
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();
		const lock = path.join(server.project, 'lock.js');

		git('commit', '-q', '--allow-empty', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');
		await Bun.write(lock, 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock accounts');

		const id = await server.newSession();

		await server.writeTranscript(id, [
			{
				type: 'user',
				uuid: 'prompt-1',
				timestamp: '2026-10-07T12:00:01.000Z',
				message: { role: 'user', content: 'lock accounts after failed logins' },
			},
			{
				type: 'attachment',
				timestamp: '2026-10-07T12:00:01.200Z',
				attachment: {
					type: 'queued_command',
					prompt: 'a new session would reset the count',
					origin: { kind: 'human' },
				},
			},
			{
				type: 'assistant',
				timestamp: '2026-10-07T12:00:01.500Z',
				message: { content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: lock } }] },
			},
			{
				type: 'user',
				uuid: 'prompt-2',
				timestamp: '2026-10-07T12:00:02.000Z',
				message: { role: 'user', content: 'push it' },
			},
		]);
		// Mid-turn, where filing otherwise waits for the turn to end
		await server.hook(id, { hook_event_name: 'UserPromptSubmit' });

		const push = { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push' } };
		const held = await server.hook(id, push);

		await eventually(async () => expect((await held.json()).hookSpecificOutput.permissionDecision).toBe('deny'));
		expect(git('log', '-1', '--format=%s')).toBe('amend! lock accounts');

		// Nothing new to file the next time, so it goes
		const again = await server.hook(id, push);

		expect(again.status).toBe(204);
		expect((await server.hook(id, { ...push, tool_input: { command: 'git status' } })).status).toBe(204);
	},
	TIMEOUT_MS,
);

test(
	'decisions: one recorded nowhere is filed into the commit it shaped, once the person answers what it asks',
	async () => {
		const server = await startServer();
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) =>
			Bun.spawnSync(['git', ...args], { cwd: server.project })
				.stdout.toString()
				.trim();
		const lock = path.join(server.project, 'lock.js');

		git('commit', '-q', '--allow-empty', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', '-u', 'origin', 'main');
		await Bun.write(lock, 'per user\n');
		git('add', 'lock.js');
		git('commit', '-q', '-m', 'lock accounts');

		const concern = git('rev-parse', '--short', 'HEAD');
		const id = await server.newSession();

		await server.writeTranscript(id, [
			{
				type: 'user',
				uuid: 'prompt-1',
				timestamp: '2026-10-07T12:00:01.000Z',
				message: { role: 'user', content: 'lock accounts after failed logins' },
			},
			{
				type: 'assistant',
				timestamp: '2026-10-07T12:00:01.500Z',
				message: { content: [{ type: 'tool_use', id: 'w', name: 'Write', input: { file_path: lock } }] },
			},
			{
				type: 'user',
				uuid: 'prompt-2',
				timestamp: '2026-10-07T12:00:02.000Z',
				message: { role: 'user', content: 'thanks' },
			},
		]);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const showing = text =>
			page.waitForFunction(
				found => document.querySelector('.decisions-panel')?.innerText.includes(found),
				{
					timeout: 30_000,
				},
				text,
			);

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1000);
			// Decisions is a section of Record
			await press('[title^="Record"]');
			await press('.open .section-switch button', 'Decisions');
			// Found nowhere, then offered to the commit that changed lock.js, which asks rather than guesses
			await showing('Why per user and not per session?');
			expect(git('log', '-1', '--format=%s')).toBe('lock accounts');

			await page.type('.decision-answer input', 'a new session would reset the count');
			await press('.decision-answer button', 'Answer');
			await showing('Recorded 1');
			expect(git('log', '-1', '--format=%s')).toBe('amend! lock accounts');
			expect(git('log', '-1', '--format=%b')).toBe(
				'lock accounts\n\nLocks per user, not per session: a new session would reset the count',
			);
			await press('.decisions-panel .tabs button', 'Recorded');
			await eventually(async () =>
				expect(await page.$eval('.decisions-panel', node => node.innerText)).toContain(`filed into ${concern}`),
			);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a project's page lists the links all its sessions brought up, each naming where",
	async () => {
		const server = await startServer();
		const [first, second] = [await server.newSession(), await server.newSession()];
		const said = (text, second) => ({
			type: 'user',
			timestamp: `2026-10-07T12:00:0${second}.000Z`,
			message: { content: text },
		});

		await server.writeTranscript(first, [said('see https://github.com/acme/shop/issues/12', 1)]);
		await server.writeTranscript(second, [
			said('also https://github.com/acme/shop/issues/12 and https://docs.acme.dev/api', 2),
		]);

		const { browser, page } = await openBrowser('dom');

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('.project-links .link');

			const links = Object.fromEntries(
				await page.$$eval('.project-links .link', rows =>
					rows.map(row => [row.querySelector('a').textContent, row.querySelectorAll('.link-sessions a').length]),
				),
			);

			// The ticket came up in both sessions, the docs in one; each session named by what began it
			expect(links).toEqual({ 'github.com/acme/shop/issues/12': 2, 'docs.acme.dev/api': 1 });
			await eventually(async () =>
				expect(await page.$eval('.project-links .link-sessions', line => line.textContent)).toContain('see https://'),
			);
			// Shown, not only there: the panel's body is sized for a session's side and could collapse to nothing here
			await eventually(async () =>
				expect(await page.$eval('.project-links .body', body => body.clientHeight >= body.scrollHeight - 1)).toBe(true),
			);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'an image a session made opens over the page, a step from the others, and closes back to the list',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const folder = await mkdtemp(path.join(os.tmpdir(), 'paude-images-'));
		const pixel = Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
			'base64',
		);
		const wrote = (file, second) => ({
			type: 'assistant',
			timestamp: new Date(Date.now() - (10 - second) * 1000).toISOString(),
			message: { content: [{ type: 'tool_use', id: file, name: 'Write', input: { file_path: file } }] },
		});
		const [first, second] = [path.join(folder, 'first.png'), path.join(folder, 'second.png')];

		// The last line counts once another follows it, as one still being written might not be whole
		await server.writeTranscript(id, [
			wrote(first, 1),
			wrote(second, 2),
			{ type: 'user', message: { content: 'thanks' } },
		]);
		await Promise.all([Bun.write(first, pixel), Bun.write(second, pixel)]);

		const { browser, page } = await openBrowser('dom');
		const shown = () => page.$eval('.viewer-name', name => name.textContent).catch(() => null);

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('[data-tab=artifacts]');
			await page.click('[data-tab=artifacts]');
			// Shown, not only there: a preview has no size until its image loads
			await page.waitForSelector('.artifact-preview', { visible: true });
			await page.click('.artifact-preview');
			await page.waitForSelector('.stage img');
			expect(page.url()).toContain('/projects/demo');

			const opened = await shown();

			await page.keyboard.press('ArrowRight');
			await eventually(async () => expect(await shown()).not.toBe(opened));
			await eventually(async () =>
				expect(await page.$eval('.viewer-count', count => count.textContent)).toMatch(/ of 2$/),
			);

			await page.keyboard.press('Escape');
			await eventually(async () => expect(await shown()).toBeNull());
		} finally {
			await browser.close();
			await server.stop();
			await rm(folder, { recursive: true, force: true });
		}
	},
	TIMEOUT_MS,
);

test(
	'the paude crumb names this server and switches to the others, landing on their home page logged in',
	async () => {
		const [here, there] = await Promise.all([startServer(), startServer()]);

		await here.logInto(there, 'workshop');

		const { browser, page } = await openBrowser('dom');

		try {
			await page.goto(await here.loginLink('/projects/demo'));
			await page.waitForSelector('.server-switch:not([style*="none"])');
			await page.click('.server-switch');
			await page.waitForSelector('[role=menu] li .label');
			// The menu unfolds as it opens; a row is clickable once it's drawn at its full height
			await page.waitForFunction(() => {
				const row = [...document.querySelectorAll('[role=menu] li')].at(-1);

				return row && row.getBoundingClientRect().height === row.offsetHeight;
			});

			const items = await page.$$eval('[role=menu] li .label', labels => labels.map(label => label.textContent));

			expect(items.at(-1)).toBe('workshop');
			await (await page.$$('[role=menu] li .label')).at(-1).click();
			await page.waitForFunction(origin => window.location.origin === origin, {}, there.url);
			await page.waitForSelector('.breadcrumbs span.root');
			expect(new URL(page.url()).hash).toBe('#/');
		} finally {
			await browser.close();
			await Promise.all([here.stop(), there.stop()]);
		}
	},
	TIMEOUT_MS,
);

test(
	'the catch-up tour says what it is and starts only once asked',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(500);
		};
		const touring = () => page.$eval('.limit-overlay.tour', card => card.classList.contains('shown'));

		try {
			await press('[title^="Catch me up"]');
			await eventually(async () =>
				expect(await page.$eval('body', body => body.innerText)).toContain('Catch up on this session?'),
			);
			await press('button', 'Not now');
			await eventually(async () => expect(await touring()).toBe(false));

			await press('[title^="Catch me up"]');
			await press('button', 'Take the tour');
			await eventually(async () => expect(await touring()).toBe(true));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a file a session made reads and edits in the files panel wherever it landed, or says why it can't be edited",
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const folder = await mkdtemp(path.join(os.tmpdir(), 'paude-made-'));
		const [outside, locked, inside] = [
			path.join(folder, 'notes.txt'),
			path.join(folder, 'locked.txt'),
			path.join(server.project, 'report.txt'),
		];
		const wrote = (file, second) => ({
			type: 'assistant',
			timestamp: new Date(Date.now() - (10 - second) * 1000).toISOString(),
			message: { content: [{ type: 'tool_use', id: file, name: 'Write', input: { file_path: file } }] },
		});

		// The last line counts once another follows it, as one still being written might not be whole
		await server.writeTranscript(id, [
			wrote(outside, 1),
			wrote(locked, 2),
			wrote(inside, 3),
			{ type: 'user', message: { content: 'ok' } },
		]);
		await Promise.all([
			writeFile(outside, 'made outside\n', { mode: 0o600 }),
			writeFile(locked, 'not to touch\n', { mode: 0o400 }),
			Bun.write(inside, 'made inside\n'),
		]);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const reading = () => page.$eval('.files', panel => panel.innerText);

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Made"]');

			// Outside every project: read, edited and saved where it is, keeping its mode
			await press('.links .artifact .name', 'notes.txt');
			expect(page.url()).toContain(`/sessions/${id}`);
			await eventually(async () =>
				expect(await page.$eval('.files', panel => panel.classList.contains('open'))).toBe(true),
			);
			await eventually(async () => expect(await reading()).toContain('made outside'));
			await press('.files .head button', 'Edit');
			await page.keyboard.down('Control');
			await page.keyboard.press('End');
			await page.keyboard.up('Control');
			await page.keyboard.type('and edited\n');
			await press('.files .head button', 'Save');
			await eventually(async () => expect(await Bun.file(outside).text()).toBe('made outside\nand edited\n'));
			expect((await stat(outside)).mode & 0o777).toBe(0o600);

			// One paude's user may not write: read, and saying why it can't be edited rather than offering to
			await press('.links .artifact .name', 'locked.txt');
			await eventually(async () => expect(await reading()).toContain('not to touch'));
			await eventually(async () => expect(await reading()).toContain("Can't be edited here"));
			expect(await reading()).toContain('may not write');
			expect(await page.$$eval('.files .head button', found => found.map(one => one.innerText))).not.toContain('Edit');

			// The list stays open beside the files on a wide screen
			await press('.links .artifact .name', 'report.txt');
			await eventually(async () => expect(await reading()).toContain('made inside'));
			await eventually(async () => expect(await reading()).toContain('Edit'));
		} finally {
			await browser.close();
			await server.stop();
			await rm(folder, { recursive: true, force: true });
		}
	},
	TIMEOUT_MS,
);

test(
	'a new file opens to write in at once, from the + menu or an empty viewer, and is made with its text when saved',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const made = path.join(server.project, 'drafts', 'idea.txt');
		const left = path.join(server.project, 'left.md');

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');

			// Left unsaved, nothing is made
			await press('.files .viewer button', 'write a new one');
			await typeInDialog(page, 'left.md');
			await page.keyboard.press('Enter');
			await eventually(async () => expect(await page.$$eval('.files .cm-editor', found => found.length)).toBe(1));
			expect(await Bun.file(left).exists()).toBe(false);
			await press('.files .head button', 'Cancel');
			expect(await Bun.file(left).exists()).toBe(false);

			await press('.files [title="New file or folder"]');
			await press('[role=menu] li', 'New file');
			await typeInDialog(page, 'drafts/idea.txt');
			await page.keyboard.press('Enter');
			await eventually(async () =>
				expect(await page.$eval('.files .head', head => head.innerText)).toContain('New, made when saved'),
			);
			expect(await Bun.file(made).exists()).toBe(false);
			await page.waitForFunction(() => document.activeElement?.matches('.files .cm-content'));
			await page.keyboard.type('# an idea\n');
			await press('.files .head button', 'Save');
			await eventually(async () => expect(await Bun.file(made).text()).toBe('# an idea\n'));
			await eventually(async () =>
				expect(await page.$eval('.files .list', list => list.innerText)).toContain('idea.txt'),
			);

			// Saved again, it's an edit of the file now there
			await press('.files .head button', 'Edit');
			await page.keyboard.down('Control');
			await page.keyboard.press('End');
			await page.keyboard.up('Control');
			await page.keyboard.type('more\n');
			await press('.files .head button', 'Save');
			await eventually(async () => expect(await Bun.file(made).text()).toBe('# an idea\nmore\n'));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"a pull request that brings Claude Code's own files asks before starting Claude, and Don't start leaves the worktree",
	async () => {
		const server = await startServer({ noGh: true });
		const origin = await mkdtemp(path.join(os.tmpdir(), 'paude-origin-'));
		const git = (...args) => Bun.spawnSync(['git', ...args], { cwd: server.project });

		git('commit', '-q', '-m', 'start');
		Bun.spawnSync(['git', 'init', '-q', '--bare', origin]);
		git('remote', 'add', 'origin', origin);
		git('push', '-q', 'origin', 'main');
		git('switch', '-q', '-c', 'theirs');
		await Bun.write(path.join(server.project, '.claude', 'settings.json'), '{"hooks":{}}');
		git('add', '-A');
		git('commit', '-q', '-m', 'a hook');
		git('push', '-q', 'origin', 'theirs:refs/pull/5/head');
		git('switch', '-q', 'main');
		git('branch', '-q', '-D', 'theirs');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const sessions = async () => (await (await server.api('/api/projects/demo/sessions')).json()).length;
		const worktree = path.join(server.project, '.paude', 'worktrees', 'pr-5');

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('button.chip:has(.fa-code-branch)', { visible: true });
			await press('button.chip:has(.fa-code-branch)');
			await press('[role=menu] li', 'A new worktree from a branch or PR');
			await page.type('input[placeholder^="branch, tag"]', '#5');
			await press('button', 'Start session');
			await page.waitForFunction(() => document.body.innerText.includes('Start Claude in this pull request?'), {
				timeout: 20_000,
			});
			await eventually(async () =>
				expect(await page.evaluate(() => document.body.innerText)).toContain(
					'This pull request adds or changes files Claude Code reads and can run on start: .claude/settings.json.',
				),
			);
			await eventually(async () => expect(await sessions()).toBe(0));

			await press('button', "Don't start");
			await eventually(async () =>
				expect(await page.evaluate(() => document.body.innerText)).toContain(
					`Claude wasn't started. The worktree is at ${worktree}`,
				),
			);
			await eventually(async () =>
				expect(await Bun.file(path.join(worktree, '.claude', 'settings.json')).exists()).toBe(true),
			);
			await eventually(async () => expect(await sessions()).toBe(0));

			// The worktree is picked, so starting is one press away once it's been looked over
			await press('button', 'Start session');
			await page.waitForFunction(() => window.location.hash.startsWith('#/sessions/'), { timeout: 10_000 });
			await eventually(async () => expect(await sessions()).toBe(1));
		} finally {
			await browser.close();
			await server.stop();
			await rm(origin, { recursive: true, force: true });
		}
	},
	TIMEOUT_MS,
);

test(
	'a new file opens to write where the list was looked into, made only once saved; a new folder shows while empty',
	async () => {
		const server = servers.turns;
		const { browser, page } = await openSession('dom', server);
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const labels = () => page.$$eval('.files .list .entry .label', found => found.map(label => label.textContent));

		try {
			await press('[title^="Files"]');
			await press('.files .entry.folder', 'server');
			await press('.files [title="New file or folder"]');
			await press('[role=menu] li', 'New file');
			await eventually(async () =>
				expect(await page.$eval('dialog[open] input', input => input.value)).toBe('server/'),
			);
			await typeInDialog(page, 'util.js');
			await page.keyboard.press('Enter');
			await wait(1500);

			await eventually(async () =>
				expect(await page.$eval('.files .viewer .path', path => path.textContent)).toBe('server/util.js'),
			);
			await eventually(async () => expect(await page.$$eval('.files .cm-editor', editors => editors.length)).toBe(1));
			expect(await Bun.file(`${server.project}/server/util.js`).exists()).toBe(false);

			await press('.files .head button', 'Cancel');
			expect(await Bun.file(`${server.project}/server/util.js`).exists()).toBe(false);
			await press('.files [title="New file or folder"]');
			await press('[role=menu] li', 'New folder');
			await typeInDialog(page, 'empty');
			await page.keyboard.press('Enter');
			await wait(1500);

			await eventually(async () => expect(await labels()).toEqual(expect.arrayContaining(['server', 'empty'])));
		} finally {
			await rm(`${server.project}/server/util.js`, { force: true });
			await rm(`${server.project}/server/empty`, { recursive: true, force: true });
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"file management from a row's menu: rename, duplicate, cut into a folder, delete and undo it, F2, and upload",
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const upload = path.join(await mkdtemp(path.join(os.tmpdir(), 'paude-upload-')), 'logo.svg');
		const there = file => Bun.file(path.join(server.project, file)).exists();

		await Bun.write(path.join(server.project, 'notes.md'), 'notes\n');
		await Bun.write(upload, '<svg/>\n');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text, options) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y, options);
			await wait(800);
		};
		const menu = async (row, item) => {
			await press('.files .list .entry', row, { button: 'right' });
			await press('[role=menu] li', item);
		};
		const answer = async text => {
			await typeInDialog(page, text);
			await page.keyboard.press('Enter');
			await wait(1500);
		};

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');

			// A rename picks the name short of its extension to type over
			await menu('notes.md', 'Rename...');
			await answer('readme');
			await eventually(async () => expect([await there('readme.md'), await there('notes.md')]).toEqual([true, false]));

			await menu('readme.md', 'Duplicate');
			await eventually(async () => expect(await there('readme copy.md')).toBe(true));

			await menu('readme copy.md', 'Cut');
			await menu('server', 'Paste');
			await eventually(async () =>
				expect([await there('server/readme copy.md'), await there('readme copy.md')]).toEqual([true, false]),
			);

			await menu('readme.md', 'Delete');
			await eventually(async () => expect(await there('readme.md')).toBe(false));
			// The newest toast's Undo, as the move's may still be showing
			await page.$$eval('button', found =>
				found
					.filter(button => button.textContent === 'Undo')
					.at(-1)
					.click(),
			);
			await wait(1500);
			await eventually(async () => expect(await there('readme.md')).toBe(true));
			await eventually(async () => expect(await there('server/readme copy.md')).toBe(true));

			await press('.files .list .entry', 'readme.md');
			await page.focus('.files .list');
			await page.keyboard.press('F2');
			await wait(500);
			await answer('guide');
			await eventually(async () => expect(await there('guide.md')).toBe(true));

			const [chooser] = await Promise.all([page.waitForFileChooser(), menu('server', 'Upload files...')]);

			await chooser.accept([upload]);
			await wait(1500);
			await eventually(async () =>
				expect(await Bun.file(path.join(server.project, 'server/logo.svg')).text()).toBe('<svg/>\n'),
			);
		} finally {
			await browser.close();
			await server.stop();
			await rm(path.dirname(upload), { recursive: true, force: true });
		}
	},
	TIMEOUT_MS,
);

test(
	'file management by hand: Ctrl+click picks several, a drag moves them into a folder, a held press opens the menu',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const there = file => Bun.file(path.join(server.project, file)).exists();

		await Bun.write(path.join(server.project, 'one.md'), '1\n');
		await Bun.write(path.join(server.project, 'two.md'), '2\n');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text, options) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y, options);
			await wait(800);
		};
		const selected = () =>
			page.$$eval('.files .list .entry.selected .label', found => found.map(label => label.textContent));

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');

			await press('.files .list .entry', 'one.md');
			await page.keyboard.down('Control');
			await press('.files .list .entry', 'two.md');
			await page.keyboard.up('Control');
			await eventually(async () => expect(await selected()).toEqual(['one.md', 'two.md']));

			// What a browser does when a row is dragged onto a folder
			await page.evaluate(() => {
				const row = label =>
					[...document.querySelectorAll('.files .list .entry')].find(
						entry => entry.querySelector('.label').textContent === label,
					);
				const carried = new DataTransfer();
				const fire = (target, type) =>
					target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: carried }));

				fire(row('two.md'), 'dragstart');
				fire(row('server'), 'dragover');
				fire(row('server'), 'drop');
			});
			await wait(1500);
			await eventually(async () =>
				expect([await there('server/one.md'), await there('server/two.md'), await there('one.md')]).toEqual([
					true,
					true,
					false,
				]),
			);

			// A finger held on a row opens its menu, for the selection the row is part of
			await page.evaluate(() => {
				const row = [...document.querySelectorAll('.files .list .entry')].find(
					entry => entry.querySelector('.label').textContent === 'one.md',
				);
				const box = row.getBoundingClientRect();

				row.dispatchEvent(
					new PointerEvent('pointerdown', {
						bubbles: true,
						pointerType: 'touch',
						clientX: box.x + 5,
						clientY: box.y + 5,
					}),
				);
			});
			await wait(800);
			expect(await page.$$eval('[role=menu] li', items => items.map(item => item.textContent))).toContain(
				'Delete 2 items',
			);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'a session asking to start another shows the question on its page, and the yes starts the new session',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);

			// As `paude start` asks, from inside the session
			const asked = await fetch(await server.startAddress(id), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ prompt: 'write the release notes' }),
			});
			const card = () =>
				page.$eval('.asking-overlay', shown => (shown.classList.contains('shown') ? shown.innerText : ''));

			await eventually(async () =>
				expect(await card()).toContain('Start a new session in demo, as this session asks?'),
			);
			expect(await card()).toContain('write the release notes');
			await press('.asking-overlay button', 'Yes, start it');

			const answers = (await asked.text())
				.trim()
				.split('\n')
				.map(line => JSON.parse(line));
			const { started } = answers.at(-1);

			expect(started.project).toBe('demo');
			await eventually(async () => expect(await card()).toBe(''));
			await page.goto(started.page.replace(/^http:\/\/[^/]+/, server.url));
			await page.waitForSelector('.xterm-screen');
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone the cards over a session's terminal keep clear of its key bar, and the catch-up tour's stays a card",
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const boxOf = selector =>
			page.$eval(selector, shown => {
				const { top, bottom, height } = shown.getBoundingClientRect();

				return { top, bottom, height };
			});

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);

			// The asking card sits over the bottom of the terminal, all of it above the keys
			fetch(await server.startAddress(id), {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ prompt: 'write the release notes' }),
			}).catch(() => {});
			await page.waitForSelector('.asking-overlay.shown');
			await wait(500);

			const keys = await boxOf('.terminal-column > :last-child');
			const asking = await boxOf('.asking-overlay');

			expect(keys.height).toBeGreaterThan(30);
			expect(asking.bottom).toBeLessThanOrEqual(keys.top);

			// The tour's card, a card at the top: not stretched down over the whole terminal
			await page.tap('button.tools');
			await page.waitForSelector('[role=menu] li');
			await page.evaluate(() =>
				[...document.querySelectorAll('[role=menu] li')].find(item => item.innerText.startsWith('Catch me up')).click(),
			);
			await eventually(async () =>
				expect(await page.$eval('body', body => body.innerText)).toContain('Catch up on this session?'),
			);
			await page.evaluate(() =>
				[...document.querySelectorAll('button')].find(button => button.innerText.trim() === 'Take the tour').click(),
			);
			await page.waitForSelector('.limit-overlay.tour.shown');
			await wait(500);

			const column = await boxOf('.terminal-column');
			const tour = await boxOf('.limit-overlay.tour.shown');

			expect(tour.height).toBeLessThan(column.height / 2);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'the editor: Ctrl+D picks each occurrence to type over at once, Ctrl+H replaces, Ctrl+Z undoes, Ctrl+S saves',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const file = path.join(server.project, 'notes.txt');

		await Bun.write(file, 'alpha beta alpha\nbeta\n');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const chord = async (...keys) => {
			for (const key of keys) await page.keyboard.down(key);
			for (const key of keys.reverse()) await page.keyboard.up(key);
			await wait(200);
		};
		const text = () =>
			page.$$eval('.files .cm-content .cm-line', lines => lines.map(line => line.textContent).join('\n'));

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');
			await press('.files .list .entry', 'notes.txt');
			await press('.files .head button', 'Edit');

			await chord('Control', 'd');
			await chord('Control', 'd');
			await page.keyboard.type('gamma');
			await eventually(async () => expect(await text()).toBe('gamma beta gamma\nbeta\n'));

			await chord('Control', 'h');
			await page.type('.files .cm-search [name=search]', 'beta');
			await page.type('.files .cm-search [name=replace]', 'delta');
			await press('.files .cm-search button[name=replaceAll]');

			await eventually(async () => expect(await text()).toBe('gamma delta gamma\ndelta\n'));

			await page.focus('.files .cm-content');
			await chord('Control', 'z');
			await eventually(async () => expect(await text()).toBe('gamma beta gamma\nbeta\n'));

			await chord('Control', 'g');
			expect(await page.$$eval('.files .cm-goto-line', panels => panels.length)).toBe(1);
			await page.keyboard.press('Escape');
			await page.focus('.files .cm-content');
			await chord('Alt', 'z');
			await eventually(async () =>
				expect(await page.$eval('.files .cm-content', content => content.classList.contains('cm-lineWrapping'))).toBe(
					true,
				),
			);
			await chord('Alt', 'z');

			await chord('Control', 's');
			await wait(1000);
			await eventually(async () => expect(await Bun.file(file).text()).toBe('gamma beta gamma\nbeta\n'));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

// The ground and the text of a strip of the page, as a screenshot shows them: its commonest color, and the one
// farthest from it, with the contrast between the two
const inkOn = async (page, clip) => {
	const shot = await page.screenshot({ clip, encoding: 'base64' });

	return page.evaluate(async png => {
		const image = new Image();

		image.src = `data:image/png;base64,${png}`;
		await image.decode();

		const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
		const context = canvas.getContext('2d');

		context.drawImage(image, 0, 0);

		const { data } = context.getImageData(0, 0, image.width, image.height);
		const counts = new Map();

		for (let at = 0; at < data.length; at += 4) {
			const key = `${data[at]},${data[at + 1]},${data[at + 2]}`;

			counts.set(key, (counts.get(key) ?? 0) + 1);
		}

		const ground = [...counts]
			.sort((a, b) => b[1] - a[1])[0][0]
			.split(',')
			.map(Number);
		const distance = color => color.reduce((sum, channel, n) => sum + (channel - ground[n]) ** 2, 0);
		const ink = [...counts.keys()]
			.map(key => key.split(',').map(Number))
			.reduce((far, color) => (distance(color) > distance(far) ? color : far), ground);
		const luminance = color =>
			color
				.map(channel => channel / 255)
				.map(channel => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
				.reduce((sum, channel, n) => sum + channel * [0.2126, 0.7152, 0.0722][n], 0);
		const [light, dark] = [luminance(ground), luminance(ink)].sort((a, b) => b - a);

		return { ground, ink, contrast: (light + 0.05) / (dark + 0.05) };
	}, shot);
};

test(
	'what a drag or a Shift+click selects in the editor shows, its text as readable as the rest, in every syntax palette',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const files = {
			'notes.txt': 'alpha beta alpha\nbeta gamma delta\nthird line here\n',
			'notes.md': 'alpha beta alpha\nbeta gamma delta\nthird line here\n',
			'notes.js': 'alphaBetaAlpha();\nbetaGammaDelta();\nthirdLineHere();\n',
			'notes.css': '.alpha { beta: 1 }\n.gamma { delta: 2 }\n.third { line: 3 }\n',
			'notes.json': '{\n"alpha": "beta gamma",\n"delta": "third line"\n}\n',
			'notes.html': '<p>alpha beta alpha</p>\n<p>beta gamma delta</p>\n<p>third line here</p>\n',
		};

		for (const [name, text] of Object.entries(files)) await Bun.write(path.join(server.project, name), text);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const lines = () =>
			page.$$eval('.files .cm-line', found =>
				found.map(line => {
					const { left, top, height } = line.getBoundingClientRect();
					const range = document.createRange();

					range.selectNodeContents(line);

					return { x: left, y: top, height, width: range.getBoundingClientRect().width };
				}),
			);
		const selected = () =>
			page.$$eval('.files .cm-selectionBackground', found => found.filter(shown => shown.offsetWidth).length);

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');

			for (const name of Object.keys(files)) {
				await press('.files .list .entry', name);
				// Markdown opens rendered, and is edited from its source
				if (name.endsWith('.md')) await press('.files .head button', 'Source');
				await press('.files .head button', 'Edit');

				const [first, second, third] = await lines();
				const strip = line => ({ x: line.x, y: line.y + 2, width: line.width, height: line.height - 4 });
				const before = await inkOn(page, strip(second));

				// A drag from the first line to the end of the third: the second is measured, all of it selected, and
				// neither the cursor nor the active line's highlight on it
				await page.mouse.move(first.x + 1, first.y + first.height / 2);
				await page.mouse.down();
				await page.mouse.move(third.x + third.width - 1, third.y + third.height / 2, { steps: 8 });
				await page.mouse.up();
				await wait(300);
				expect(await selected()).toBeGreaterThan(0);

				const dragged = await inkOn(page, strip(second));

				expect({ name, distinct: dragged.ground.join() !== before.ground.join() }).toEqual({ name, distinct: true });
				expect({ name, contrast: dragged.contrast > 4.5 }).toEqual({ name, contrast: true });

				// A click, then a Shift+click two lines down
				await page.mouse.click(first.x + 1, first.y + first.height / 2);
				await page.keyboard.down('Shift');
				await page.mouse.click(third.x + third.width - 1, third.y + third.height / 2);
				await page.keyboard.up('Shift');
				await wait(300);

				const extended = await inkOn(page, strip(second));

				expect({ name, distinct: extended.ground.join() !== before.ground.join() }).toEqual({ name, distinct: true });
				expect({ name, contrast: extended.contrast > 4.5 }).toEqual({ name, contrast: true });

				await press('.files .head button', 'Cancel');
			}
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	// Six files' selections, each opened, dragged, Shift+clicked and photographed: most of a minute alone
	TIMEOUT_MS * 2,
);

test(
	'an edit not saved survives a reload as a draft to restore; Ctrl+/ comments a line out and a bracket closes itself',
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const file = path.join(server.project, 'notes.js');

		await Bun.write(file, 'const a = 1;\n');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const chord = async (...keys) => {
			for (const key of keys) await page.keyboard.down(key);
			for (const key of keys.reverse()) await page.keyboard.up(key);
			await wait(200);
		};
		const text = () =>
			page.$$eval('.files .cm-content .cm-line', lines => lines.map(line => line.textContent).join('\n'));
		// A login link is spent once used; after it, the page is only loaded again
		const openNotes = async ({ first = false } = {}) => {
			if (first) await page.goto(await server.loginLink(`/sessions/${id}`));
			else await page.reload();
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Files"]');
			await press('.files .list .entry', 'notes.js');
		};

		try {
			await openNotes({ first: true });
			await press('.files .head button', 'Edit');
			await chord('Control', '/');
			await page.keyboard.press('End');
			await page.keyboard.type('(');
			await eventually(async () => expect(await text()).toBe('// const a = 1;()\n'));
			await wait(800);

			await openNotes();
			await eventually(async () =>
				expect(await page.$eval('.files .viewer', viewer => viewer.innerText)).toContain(
					"An edit of this file you didn't save",
				),
			);
			await press('.files .conflict button', 'Restore it');
			await eventually(async () => expect(await text()).toBe('// const a = 1;()\n'));
			await chord('Control', 's');
			await wait(1000);
			await eventually(async () => expect(await Bun.file(file).text()).toBe('// const a = 1;()\n'));

			await openNotes();
			await eventually(async () => expect(await page.$$eval('.files .conflict', notices => notices.length)).toBe(0));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	'Ctrl+P finds a file from anywhere on the page, # there a symbol; Alt+Left and Alt+Right step back and forth',
	async () => {
		const server = await startServer();
		const id = await server.newSession();

		await Bun.write(path.join(server.project, 'server/use.js'), "import { helper } from './help';\n\nhelper();\n");
		await Bun.write(path.join(server.project, 'server/help.js'), 'export const helper = () => 1;\n');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const chord = async (...keys) => {
			for (const key of keys) await page.keyboard.down(key);
			for (const key of keys.reverse()) await page.keyboard.up(key);
			await wait(800);
		};
		const reading = () => page.$eval('.files .viewer .path', found => found.textContent);

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await page.evaluate(() => document.activeElement?.blur());

			await chord('Control', 'p');
			await eventually(async () =>
				expect(await page.$eval('.files', panel => panel.classList.contains('open'))).toBe(true),
			);
			await eventually(async () =>
				expect(await page.evaluate(() => document.activeElement.matches('.files .bar input'))).toBe(true),
			);

			await page.keyboard.type('#helper');
			await wait(1500);
			await eventually(async () =>
				expect(await page.$eval('.files .bar button.active', active => active.textContent)).toBe('Symbols'),
			);

			await page.$eval('.files .bar input', input => (input.value = ''));
			await press('.files .bar button', 'Names');
			await page.type('.files .bar input', 'use.js');
			await wait(500);
			await press('.files .list .entry', 'use.js');

			// Ctrl+click the call on the last line: to its definition
			const call = await page.evaluate(() => {
				const walker = document.createTreeWalker(document.querySelector('.files .source code'), NodeFilter.SHOW_TEXT);
				let last = null;

				for (let node = walker.nextNode(); node; node = walker.nextNode())
					if (node.textContent.includes('helper')) last = node;

				const range = document.createRange();
				const start = last.textContent.lastIndexOf('helper');

				range.setStart(last, start);
				range.setEnd(last, start + 6);

				const box = range.getBoundingClientRect();

				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			});

			await page.keyboard.down('Control');
			await page.mouse.click(call.x, call.y);
			await page.keyboard.up('Control');
			await wait(1500);
			await eventually(async () => expect(await reading()).toBe('server/help.js'));

			await page.focus('.files');
			await chord('Alt', 'ArrowLeft');
			await eventually(async () => expect(await reading()).toBe('server/use.js'));
			await chord('Alt', 'ArrowRight');
			await eventually(async () => expect(await reading()).toBe('server/help.js'));
			await press('.files .head [title^="Back"]');
			await eventually(async () => expect(await reading()).toBe('server/use.js'));
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"sessions on home: a card's menu archives one and the Archived chip finds it, a search too; renamed; several deleted",
	async () => {
		const server = await startServer();
		const ids = ['attic', 'garden', 'shed', 'porch'].map((name, n) => `00000000-0000-4000-8000-00000000000${n + 1}`);
		const titles = ['Tidy the attic', 'Weed the garden', 'Fix the shed', 'Paint the porch'];

		for (const [n, id] of ids.entries())
			await server.writeTranscript(id, [
				{ type: 'user', timestamp: new Date().toISOString(), message: { role: 'user', content: titles[n] } },
				{ type: 'summary', summary: titles[n] },
				{ type: 'user', message: { role: 'user', content: 'ok' } },
			]);

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text, options) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y, options);
			await wait(900);
		};
		const titlesShown = () => page.$$eval('.cards a .title', found => found.map(title => title.textContent.trim()));
		const listed = async query =>
			(await (await server.api(`/api/sessions?limit=50${query}`)).json()).map(({ id }) => id);

		try {
			await page.goto(await server.loginLink(''));
			await wait(2500);
			await eventually(async () =>
				expect(await page.$$eval('.group', groups => groups.map(group => group.firstChild.textContent))).toContain(
					'Today',
				),
			);
			await eventually(async () => expect(await titlesShown()).toEqual(expect.arrayContaining(titles)));

			await press('.cards a', 'Tidy the attic', { button: 'right' });
			await press('[role=menu] li', 'Archive');
			await eventually(async () => expect(await titlesShown()).not.toContain('Tidy the attic'));
			await eventually(async () => expect(await listed('&filter=archived')).toEqual([ids[0]]));

			await press('.toolbar button', 'Archived');
			await eventually(async () => expect(await titlesShown()).toEqual(['Tidy the attic']));
			await press('.toolbar button', 'Archived');

			await page.type('input.search', 'attic');
			await wait(1200);
			await eventually(async () => expect(await titlesShown()).toEqual(['Tidy the attic']));
			await eventually(async () =>
				expect(await page.$eval('.cards a', card => card.textContent)).toContain('archived'),
			);
			await page.$eval('input.search', input => {
				input.value = '';
				input.dispatchEvent(new Event('input'));
			});
			await wait(1200);

			await press('.cards a', 'Weed the garden', { button: 'right' });
			await press('[role=menu] li', 'Rename...');
			await typeInDialog(page, 'Weed the beds');
			await page.keyboard.press('Enter');
			await wait(1500);
			await eventually(async () => expect(await titlesShown()).toContain('Weed the beds'));

			await press('.toolbar button', 'Select');
			await press('.cards a', 'Fix the shed');
			await press('.cards a', 'Paint the porch');
			await eventually(async () =>
				expect(await page.$eval('.bulk .picked', picked => picked.textContent)).toBe('2 picked'),
			);
			await press('.bulk button', 'Delete 2');
			await press('dialog[open] button', 'Delete');
			await wait(1500);
			await eventually(async () => expect(await listed('&q=the')).toEqual(expect.arrayContaining([ids[0], ids[1]])));
			await eventually(async () => expect(await listed('&q=the')).not.toEqual(expect.arrayContaining([ids[2]])));
			await eventually(async () => expect(await listed('&q=the')).not.toEqual(expect.arrayContaining([ids[3]])));

			await press('.toolbar button', 'Done');
			await press('.toolbar button', 'By project');
			await eventually(async () =>
				expect(await page.$$eval('.project-head .name', names => names.map(name => name.textContent))).toEqual([
					'demo',
				]),
			);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"a project's page has a session's files, Git and terminal, on the worktree picked to start in",
	async () => {
		const server = await startServer();
		const side = path.join(server.project, '.paude', 'worktrees', 'side');
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const entries = () => page.$$eval('.files .entry', found => found.map(entry => entry.textContent));

		Bun.spawnSync(['git', 'commit', '-qm', 'first'], { cwd: server.project });
		Bun.spawnSync(['git', 'worktree', 'add', '-q', '-b', 'side', side], { cwd: server.project });
		await Bun.write(path.join(side, 'only-here.txt'), 'on the side\n');
		await Bun.write(path.join(server.project, 'server', 'app.js'), 'changed\n');

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await wait(2500);

			await press('[title^="Files"]');
			await eventually(async () => expect(await entries()).toContain('server•'));
			await press('[title^="Git"]');
			await eventually(async () => expect(await page.$eval('.git', panel => panel.textContent)).toContain('app.js'));

			// Picked to start in, the worktree is where they open next, and a terminal opens in it
			await press('[title^="Files"]');
			await press('[title^="Git"]');
			await press('.variant-chip', 'main');
			await press('[role=menu] li', 'Worktree side');
			await press('[title^="Files"]');
			await press('[title^="Git"]');
			await eventually(async () => expect(await entries()).toContain('only-here.txtU'));
			await eventually(async () =>
				expect(await page.$eval('.git', panel => panel.textContent)).not.toContain('app.js'),
			);
			await press('[title^="Shell"]');
			await page.waitForSelector('.shell.open .xterm-screen');
			await wait(1500);
			await page.keyboard.type('pwd\n');
			await eventually(async () =>
				expect(await page.$eval('.shell .xterm-rows', rows => rows.textContent)).toContain('worktrees/side'),
			);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone a prompt box's fields keep out from under its buttons, on the home page and a project's",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');
		// Each field of the row beside the buttons, against each button: how far they cross, both ways
		const crossings = () =>
			page.evaluate(() => {
				const boxes = selector =>
					[...document.querySelectorAll(selector)]
						.map(node => node.getBoundingClientRect())
						.filter(({ width }) => width);
				const buttons = boxes('.footer .actions > *');

				return boxes('.footer .options > *').flatMap(field =>
					buttons
						.map(button => [
							Math.min(field.right, button.right) - Math.max(field.left, button.left),
							Math.min(field.bottom, button.bottom) - Math.max(field.top, button.top),
						])
						.filter(([across, down]) => across > 0 && down > 0),
				);
			});

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('.footer .actions button');
			for (const width of [360, 390]) {
				await page.setViewport({ width, height: 760, isMobile: true, hasTouch: true });
				for (const route of ['#/', '#/projects/demo']) {
					await page.evaluate(to => (window.location.hash = to), route);
					await page.waitForSelector('.footer .options > *');
					await wait(500);
					expect({ width, route, crossings: await crossings() }).toEqual({ width, route, crossings: [] });
				}
			}
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone, upright or on its side, every page's top bar fits: nothing over anything, nothing past the edge, the bucket showing",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const bar = () =>
			page.evaluate(() => {
				const [trail, ...tools] = [...document.querySelector('.variant-bar').children]
					.map(child => child.getBoundingClientRect())
					.filter(({ width }) => width);
				const bucket = document.querySelector('.variant-bar .root img').getBoundingClientRect();

				return {
					over: tools.filter((tool, index) => tool.left < (tools[index - 1] ?? trail).right - 1).length,
					past: tools.filter(tool => tool.right > window.innerWidth).length,
					bucket: bucket.width > 0 && bucket.right <= trail.right,
				};
			});

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			for (const [width, height] of [
				[360, 740],
				[390, 760],
				[844, 390],
			]) {
				await page.setViewport({ width, height, isMobile: true, hasTouch: true, isLandscape: width > height });
				for (const route of ['#/', '#/projects/demo', `#/sessions/${id}`]) {
					await page.evaluate(to => (window.location.hash = to), route);
					await page.waitForSelector('.variant-bar .root img');
					await wait(800);
					expect({ width, route, ...(await bar()) }).toEqual({ width, route, over: 0, past: 0, bucket: true });
				}
			}
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a touch screen no field is smaller than a phone zooms in on, a file's editor among them",
	async () => {
		const server = await startServer();
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		// Every field on the page, shown or not, under 16px
		const small = () =>
			page.$$eval('input:not([type=checkbox]):not([type=radio]), textarea, select, .cm-editor', fields =>
				fields
					.filter(field => parseFloat(getComputedStyle(field).fontSize) < 16)
					.map(field => `${field.className} ${getComputedStyle(field).fontSize}`),
			);

		try {
			// On its side, the files panel has room for the list and the file both
			await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('.chip-name');
			expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true);
			expect(await small()).toEqual([]);

			await page.evaluate(to => (window.location.hash = to), `#/sessions/${id}`);
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Git"]');
			await page.waitForSelector('.git .commit-box textarea');
			await press('.git .tabs button', 'Branches');
			await page.waitForSelector('.git .new-branch input');
			await press('[title^="Files"]');
			await press('.files .viewer button', 'write a new one');
			await typeInDialog(page, 'notes.md');
			await page.keyboard.press('Enter');
			await page.waitForSelector('.files .cm-editor');
			expect(await small()).toEqual([]);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS,
);

test(
	"a phone's keyboard leaves a path, a branch or a file's name as typed: no capital, no correction",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
			await wait(800);
		};
		const typedAsIs = selector =>
			page.$$eval(selector, fields =>
				fields.map(field => [
					field.getAttribute('aria-label') ?? field.placeholder,
					field.getAttribute('autocapitalize'),
					field.getAttribute('autocorrect'),
					field.spellcheck,
				]),
			);

		try {
			await page.goto(await server.loginLink('/projects/demo'));
			await page.waitForSelector('.chip-name');
			expect(await typedAsIs('.chip-name')).toEqual([
				['Worktree name', 'off', 'off', false],
				['Start from', 'off', 'off', false],
			]);

			await page.evaluate(to => (window.location.hash = to), `#/sessions/${id}`);
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await press('[title^="Git"]');
			await press('.git .tabs button', 'Branches');
			await page.waitForSelector('.git .new-branch input');
			expect(await typedAsIs('.git .new-branch input')).toEqual([['New branch name', 'off', 'off', false]]);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on an iPhone, a session's panels stand clear of its home bar, and on its side the pages stand clear of its notch",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const cdp = await page.createCDPSession();
		const inset = insets => cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
		// Where each thing named stands: its sides and its foot
		const boxes = selectors =>
			page.evaluate(
				names =>
					names.map(name => {
						const box = document.querySelector(name).getBoundingClientRect();

						return { name, left: box.left, right: box.right, bottom: box.bottom };
					}),
				selectors,
			);

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await inset({ top: 47, bottom: 34, left: 0, right: 0 });
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			await page.tap('button.tools');
			await page.waitForSelector('[role=menu] li');
			await page.evaluate(() =>
				[...document.querySelectorAll('[role=menu] li')].find(item => item.innerText.trim() === 'Chat').click(),
			);
			await page.waitForSelector('.notes.open');
			await wait(500);

			const [composer] = await boxes(['.notes.open .composer']);

			expect(composer.bottom).toBeLessThanOrEqual(760 - 34);

			await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
			await inset({ top: 0, bottom: 21, left: 47, right: 47 });
			await wait(800);

			const clear = async selectors => {
				for (const { name, left, right } of await boxes(selectors))
					expect({ name, clear: left >= 47 && right <= 844 - 47 }).toEqual({ name, clear: true });
			};

			await clear(['.xterm-screen', '.terminal-column > :last-child', '.notes.open']);
			await page.evaluate(() => (window.location.hash = '#/'));
			await page.waitForSelector('textarea');
			await wait(800);
			await clear(['textarea', '.footer .actions']);
			await page.evaluate(to => (window.location.hash = to), `#/arcade/${id}`);
			await page.waitForSelector('.stage > .arcade-game');
			await wait(1500);
			await clear(['.stage > .arcade-game']);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on a phone, upright or on its side, the arcade's talk keeps its controls inside it, wrapped under its words when they don't fit beside them",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const row = () =>
			page.evaluate(() => {
				const lamp = document.querySelector('.lamp');
				const { right } = lamp.getBoundingClientRect();

				return {
					past: [...lamp.children].filter(child => child.getBoundingClientRect().right > right + 1).length,
					words: document.querySelector('.lamp .words').getBoundingClientRect().width > 60,
				};
			});

		try {
			await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(`/arcade/${id}`));
			await page.waitForSelector('.lamp .words');
			await wait(1500);
			for (const [width, height] of [
				[360, 740],
				[390, 760],
				[844, 390],
			]) {
				await page.setViewport({ width, height, isMobile: true, hasTouch: true, isLandscape: width > height });
				await wait(800);
				expect({ width, ...(await row()) }).toEqual({ width, past: 0, words: true });
			}
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"the universe's canvas follows the screen's density when it changes at the same size, as a window moved to another screen does",
	async () => {
		const server = servers.turns;
		const { browser, page } = await openBrowser('dom');
		// The canvas's width in device pixels, against the stage's in CSS pixels
		const density = () =>
			page.$eval('canvas', canvas => Math.round(canvas.width / canvas.getBoundingClientRect().width));

		// Chrome's emulated density changes the density but tells no one: the change a real screen's would announce, told
		// to every density query the page made
		const moved = async deviceScaleFactor => {
			await page.setViewport({ width: 1000, height: 700, deviceScaleFactor });
			await page.evaluate(() => {
				// Those made so far: one made on hearing it waits for the next change
				for (const query of [...window.densityQueries]) query.dispatchEvent(new Event('change'));
			});
		};

		try {
			await page.evaluateOnNewDocument(() => {
				const matchMedia = window.matchMedia.bind(window);

				window.densityQueries = [];
				window.matchMedia = query => {
					const list = matchMedia(query);

					if (query.includes('resolution')) window.densityQueries.push(list);

					return list;
				};
			});
			await page.setViewport({ width: 1000, height: 700, deviceScaleFactor: 1 });
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			await page.waitForSelector('canvas');
			await eventually(async () => expect(await density()).toBe(1));

			await moved(2);
			await eventually(async () => expect(await density()).toBe(2));
			await moved(3);
			await eventually(async () => expect(await density()).toBe(3));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"a session's side panels end 8px over the page's foot, rather than past it, and on a phone on its side over its home bar",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const cdp = await page.createCDPSession();
		const gap = () =>
			page.$eval('.notes.open', panel => Math.round(window.innerHeight - panel.getBoundingClientRect().bottom));
		const openChat = async () => {
			await page.waitForSelector('.xterm-screen');
			await wait(1500);
			// Left open, it opens with the page again
			await page.evaluate(() => {
				if (!document.querySelector('.notes.open'))
					[...document.querySelectorAll('.variant-bar button.tool')]
						.find(tool => tool.title.startsWith('Chat'))
						.click();
			});
			await page.waitForSelector('.notes.open');
			await wait(500);
		};

		try {
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await openChat();
			expect(await gap()).toBe(8);

			await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true });
			await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 21, left: 47, right: 47 } });
			await page.reload();
			await openChat();
			expect(await gap()).toBe(21);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	'on a touch screen Enter puts a new line in the chat and its Send button sends; with a mouse Enter sends',
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const box = '.notes .composer textarea';
		const openChat = async () => {
			await page.waitForSelector('.xterm-screen');
			await wait(1000);
			await page.evaluate(() => {
				if (document.querySelector('.notes.open')) return;
				const tool = [...document.querySelectorAll('.variant-bar button.tool')].find(b => b.title.startsWith('Chat'));

				if (tool?.offsetWidth) return tool.click();
				document.querySelector('button.tools').click();
			});
			if (!(await page.$('.notes.open'))) {
				await page.waitForSelector('[role=menu] li');
				await page.evaluate(() =>
					[...document.querySelectorAll('[role=menu] li')]
						.find(item => item.innerText.trim().startsWith('Chat'))
						.click(),
				);
			}
			await page.waitForSelector(box);
		};

		try {
			await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await openChat();
			await page.type(box, 'one');
			await page.keyboard.press('Enter');
			await page.type(box, 'two');
			expect(await page.$eval(box, field => field.value)).toBe('one\ntwo');
			await page.evaluate(() =>
				[...document.querySelectorAll('.notes .composer button')].find(b => b.textContent.trim() === 'Send').click(),
			);
			await eventually(async () => expect(await page.$eval(box, field => field.value)).toBe(''));

			await page.setViewport({ width: 1300, height: 800, isMobile: false, hasTouch: false });
			await page.reload();
			await openChat();
			await page.type(box, 'three');
			await page.keyboard.press('Enter');
			await eventually(async () => expect(await page.$eval(box, field => field.value)).toBe(''));
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

test(
	"on an upright phone a page's top-bar buttons are a finger's size, and a project's, its tools all on the bar, a finger tall",
	async () => {
		const server = servers.turns;
		const id = await server.newSession();
		const { browser, page } = await openBrowser('dom');
		const sizes = () =>
			page.$$eval('.variant-bar button', buttons =>
				buttons
					.filter(button => button.offsetWidth)
					.map(button => {
						const { width, height } = button.getBoundingClientRect();

						return { width: Math.round(width), height: Math.round(height) };
					}),
			);

		try {
			await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
			await page.goto(await server.loginLink(`/sessions/${id}`));
			await page.waitForSelector('.xterm-screen');
			for (const hash of [`#/sessions/${id}`, '#/']) {
				await page.evaluate(to => (window.location.hash = to), hash);
				await wait(1500);
				const shown = await sizes();

				expect(shown.length).toBeGreaterThan(0);
				for (const { width, height } of shown) {
					expect(width).toBeGreaterThanOrEqual(44);
					expect(height).toBeGreaterThanOrEqual(44);
				}
			}

			await page.evaluate(() => (window.location.hash = '#/projects/demo'));
			await wait(1500);
			for (const { height } of await sizes()) expect(height).toBeGreaterThanOrEqual(44);
		} finally {
			await browser.close();
		}
	},
	TIMEOUT_MS,
);

// A watch of one's own beside the built-in ones, its value not set yet, and pull requests that need looking at
const watchServer = async () => {
	const server = await startServer({ pullRequests: true });

	await server.defineWatch('oncall', {
		'watch.json': JSON.stringify({ title: 'On call', checks: { sweep: { cron: '0 0 1 1 *', prompt: 'sweep.md' } } }),
		'sweep.md': 'Look at {{CHANNEL}}',
	});

	return server;
};

test(
	"home's watches button lists every watch and turns none on; each is turned on, set and turned off there, or with `paude watch off`",
	async () => {
		const server = await watchServer();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
		};
		const pulls = async () => (await server.api('/api/watch')).json();
		const oncall = async () => (await (await server.api('/api/watches')).json()).at(-1);
		const row = (nth, text) =>
			eventually(async () =>
				expect(await page.$eval(`.watch:nth-of-type(${nth})`, node => node.innerText)).toContain(text),
			);

		try {
			await page.goto(await server.loginLink(''));
			await press('button[title^="Watches"]');
			await row(
				1,
				'Off. Turned on, it reads GitHub every 5 minutes for your pull requests and starts a Claude session.',
			);
			await row(2, 'for reviews waiting on you and starts a Claude session.');
			await row(3, 'Off. Turned on, it runs sweep on schedule and starts a Claude session.');
			await row(3, 'Needs a value for CHANNEL.');
			await wait(1000);
			expect(await pulls()).toMatchObject({ on: false, session: null, readAt: null });
			expect(await oncall()).toMatchObject({ on: false, session: null });

			await press('.watch:nth-of-type(1) .opener');
			await press('input[aria-label="GitHub login to ignore"]');
			await page.keyboard.type('@build-bot, deploys');
			await press('.watch button', 'Ignore');
			await eventually(async () => expect((await pulls()).ignore).toEqual(['build-bot', 'deploys']));
			await press('button[title="Stop ignoring build-bot"]');
			await eventually(async () => expect((await pulls()).ignore).toEqual(['deploys']));

			await press('.watch:nth-of-type(3) .opener');
			await press('input[aria-label="CHANNEL"]');
			await page.keyboard.type('#alerts');
			await press('.watch button', 'Set');
			await eventually(async () => expect((await oncall()).vars.CHANNEL).toBe('#alerts'));

			await press('.watch:nth-of-type(3) .turn');
			await row(3, '1 check · 0 open');
			expect((await pulls()).on).toBe(false);
			await press('.watch:nth-of-type(1) .turn');
			await row(1, '1 open · 1 needs you');
			await row(1, 'app#7 Lock per user');
			expect(await page.$eval('.watch:nth-of-type(1)', node => node.innerText)).not.toContain('app#9');
			await press('.watch:nth-of-type(2) .turn');
			await row(2, '1 waiting on you');
			await press('.watch:nth-of-type(2) .opener');
			await row(2, 'app#9 Read the config once');
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/list.png` });

			const { session } = await pulls();

			await press('.watch:nth-of-type(1) .turn');
			await row(1, 'Off.');
			expect(await pulls()).toMatchObject({ on: false, session, ignore: ['deploys'] });

			await press('.watch:nth-of-type(1) .turn');
			await row(1, '1 open');

			const off = await server.paude('watch', 'off');

			expect({ code: off.code, out: off.out }).toEqual({
				code: 0,
				out: expect.stringContaining('Pull requests watch is off'),
			});
			expect((await pulls()).on).toBe(false);
			expect((await oncall()).on).toBe(true);

			const reviews = await server.paude('watch', 'reviews', 'off');

			expect({ code: reviews.code, out: reviews.out }).toEqual({
				code: 0,
				out: expect.stringContaining('Reviews watch is off'),
			});
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS * 2,
);

test(
	'a watch follows a session chosen in its row, and a turn ending there brings what its check found to the watch',
	async () => {
		const server = await startServer({});

		await server.defineWatch('helper', {
			'watch.json': JSON.stringify({
				title: 'Helper',
				checks: { stuck: { sessions: { on: ['turn'] }, prompt: 'stuck.md' } },
			}),
			'stuck.md': 'Is it stuck?',
		});

		const { browser, page } = await openBrowser('dom');
		const helper = async () => (await (await server.api('/api/watches')).json()).find(({ name }) => name === 'helper');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
		};

		try {
			const id = await server.newSession();
			const other = await server.newSession();

			await page.goto(await server.loginLink(''));
			await press('button[title^="Watches"]');
			await page.waitForSelector('.watch');
			await press('.watch .opener', 'Helper');
			await page.waitForSelector(`select[aria-label="Session to follow"] option[value="${id}"]`);
			await page.select('select[aria-label="Session to follow"]', id);
			await eventually(async () => expect((await helper()).follows.map(each => each.id)).toEqual([id]));
			await page.waitForSelector('button[title^="Stop following"]');

			expect((await server.paude('watch', 'helper', 'on')).code).toBe(0);

			const own = (await helper()).session;
			const refused = await server.paude('watch', 'helper', 'follow', own);

			expect(refused.code).not.toBe(0);
			expect(refused.err).toContain("a watch's own session");

			await server.hook(other, { hook_event_name: 'Stop' });
			await server.hook(id, { hook_event_name: 'Stop' });
			await eventually(async () =>
				expect((await helper()).checks.stuck.open).toMatchObject([{ line: 'going in circles', session: { id } }]),
			);
			// The list reads itself again only every half minute
			await page.reload();
			await page.waitForSelector('.watch');
			await press('.watch .opener', 'Helper');
			await eventually(async () =>
				expect(await page.$$eval('.watch', rows => rows.map(row => row.innerText).join())).toContain(
					'going in circles',
				),
			);
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/follow.png` });

			await press('button[title^="Stop following"]');
			await eventually(async () =>
				expect(await helper()).toMatchObject({ follows: [], checks: { stuck: { open: [] } } }),
			);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS * 2,
);

test(
	'a watch described in the list, or with `paude watch new`, starts a session told how to write it, and turns nothing on',
	async () => {
		const server = await watchServer();
		const { browser, page } = await openBrowser('dom');
		const watches = async () => (await server.api('/api/watches')).json();

		try {
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/watches'));

			const box = await centerOf(page, 'textarea[aria-label="Describe a new watch"]');

			await page.mouse.click(box.x, box.y);
			await page.keyboard.type('The status page, hourly');
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/describe.png` });

			const create = await centerOf(page, '.describer button', 'Create');

			await page.mouse.click(create.x, create.y);
			await eventually(async () => expect(page.url()).toMatch(/#\/sessions\/[\w-]+$/));

			const made = await server.paude('watch', 'new', 'New releases', '--json');

			expect({ code: made.code, id: JSON.parse(made.out).id }).toEqual({ code: 0, id: expect.any(String) });
			expect((await server.paude('watch', 'new')).code).toBe(1);
			expect((await server.api('/api/watches', { method: 'POST', body: '{"describe":" "}' })).status).toBe(400);
			expect((await watches()).map(({ name, on }) => [name, on])).toEqual([
				['pull-requests', false],
				['reviews', false],
				['oncall', false],
			]);
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS * 2,
);

test(
	"another machine's watches are under its name, turned on, set and described there and not here",
	async () => {
		const [here, there] = await Promise.all([watchServer(), watchServer()]);

		await here.logInto(there, 'workshop');

		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
		};
		const on = async server =>
			(await (await server.api('/api/watches')).json()).filter(watch => watch.on).map(({ name }) => name);
		const workshop = '.machine:nth-of-type(2)';

		try {
			await page.goto(await here.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/watches'));
			await eventually(async () =>
				expect(await page.$eval(workshop, node => node.innerText)).toMatch(/^workshop[^]*Reviews[^]*On call/),
			);
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/machines.png` });
			await press(`${workshop} .watch:nth-of-type(2) .turn`);
			await eventually(async () => expect(await on(there)).toEqual(['reviews']));
			expect(await on(here)).toEqual([]);

			await press(`${workshop} .watch:nth-of-type(1) .opener`);
			await press(`${workshop} input[aria-label="GitHub login to ignore"]`);
			await page.keyboard.type('deploys\n');
			await eventually(async () => expect((await (await there.api('/api/watch')).json()).ignore).toEqual(['deploys']));
			expect((await (await here.api('/api/watch')).json()).ignore).toEqual([]);

			await page.select('select[aria-label="Machine to watch from"]', there.url);
			await press('textarea[aria-label="Describe a new watch"]');
			await page.keyboard.type('The status page, hourly');
			await press('.describer button', 'Create');
			await page.waitForFunction(origin => window.location.origin === origin, {}, there.url);
			await eventually(async () => expect(page.url()).toMatch(/#\/sessions\/[\w-]+$/));
			expect(await (await here.api('/api/sessions')).json()).toEqual([]);
		} finally {
			await browser.close();
			await Promise.all([here.stop(), there.stop()]);
		}
	},
	TIMEOUT_MS * 2,
);

test(
	"the universe has the watches at its side, to turn on and off without leaving the ship; a watch's session shows its own",
	async () => {
		const server = await watchServer();
		const { browser, page } = await openBrowser('dom');
		const press = async (selector, text) => {
			const where = await centerOf(page, selector, text);

			await page.mouse.click(where.x, where.y);
		};
		const pulls = async () => (await server.api('/api/watch')).json();
		const shows = (selector, text) =>
			eventually(async () => expect(await page.$eval(selector, node => node.innerText)).toContain(text));

		try {
			await page.goto(await server.loginLink(''));
			await page.waitForSelector('textarea');
			await page.evaluate(() => (window.location.hash = '#/universe'));
			// The bridge's hotkeys come with its panel, once the ship has come in
			await eventually(async () => {
				await page.keyboard.press('w');
				await wait(500);
				expect(await page.$('.dock')).not.toBeNull();
			}, 30_000);
			await shows('.dock', 'On call');
			await shows('.dock', 'Off. Turned on, it reads GitHub');
			expect(await pulls()).toMatchObject({ on: false, session: null });

			await press('.dock .watch:nth-of-type(1) .turn');
			await shows('.dock', '1 open · 1 needs you');
			await press('.dock .watch:nth-of-type(1) .opener');
			await shows('.dock', 'checks failing: test');
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/dock.png` });
			expect(page.url()).toEndWith('#/universe');

			const { session } = await pulls();

			await press('.dock button[title="Open its session"]');
			await eventually(async () => {
				const docked = await page.$$eval('.dock .docked.terminal', panels => panels.length);

				expect(docked || page.url().endsWith(`#/sessions/${session}`)).toBeTruthy();
			});
			await page.evaluate(id => (window.location.hash = `#/sessions/${id}`), session);
			await press('button[title="Turn the watch off"]');
			await eventually(async () => expect((await pulls()).on).toBe(false));
			if (process.env.WATCH_SHOTS) await page.screenshot({ path: `${process.env.WATCH_SHOTS}/panel.png` });
		} finally {
			await browser.close();
			await server.stop();
		}
	},
	TIMEOUT_MS * 2,
);
