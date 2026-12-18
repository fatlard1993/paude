import { describe, expect, test } from 'bun:test';

import { NOT_FOUND, PLAIN_PAGE, llmsText, pageFor, pageOrder, renderPage, siteHref, slugOf } from './pages';

const SOURCES = ['README.md', 'docs/servers.md', 'docs/sharing.md'];
const SITE = 'https://example.github.io/paude/';

describe('siteHref', () => {
	test('a doc is its page, from the README or from another doc', () => {
		expect(siteHref('README.md', 'docs/servers.md', SOURCES)).toBe('servers');
		expect(siteHref('docs/servers.md', 'sharing.md', SOURCES)).toBe('sharing');
		expect(siteHref('docs/servers.md', 'sharing.md#services', SOURCES)).toBe('sharing#services');
		expect(siteHref('docs/servers.md', '../README.md', SOURCES)).toBe('./');
	});

	test('a picture in docs/ sits beside the pages', () => {
		expect(siteHref('README.md', 'docs/web-session.png', SOURCES)).toBe('web-session.png');
		expect(siteHref('docs/servers.md', 'web-home.png', SOURCES)).toBe('web-home.png');
	});

	test('any other file of the repository is on GitHub', () => {
		expect(siteHref('README.md', 'LICENSE', SOURCES)).toBe('https://github.com/fatlard1993/paude/blob/main/LICENSE');
		expect(siteHref('docs/servers.md', '../scripts/install.sh', SOURCES)).toBe(
			'https://github.com/fatlard1993/paude/blob/main/scripts/install.sh',
		);
	});

	test('an address or an anchor stays as written', () => {
		expect(siteHref('README.md', 'https://bun.sh', SOURCES)).toBe('https://bun.sh');
		expect(siteHref('README.md', '#why', SOURCES)).toBe('#why');
		expect(siteHref('README.md', 'mailto:a@b.c', SOURCES)).toBe('mailto:a@b.c');
	});
});

test("a heading's anchor is GitHub's", () => {
	expect(slugOf('Keeping a session warm')).toBe('keeping-a-session-warm');
	expect(slugOf('Who can do what?')).toBe('who-can-do-what');
	expect(slugOf('A <code>paude</code> start')).toBe('a-paude-start');
});

describe('renderPage', () => {
	const page = renderPage(
		'docs/servers.md',
		'# On a server\n\n![The picker](terminal-picker.png)\n\nThe same server, see [Sharing](sharing.md).\n\n## Keeping it **up**\n',
		SOURCES,
	);

	test('its route, title and first words', () => {
		expect(page.route).toBe('servers');
		expect(page.title).toBe('On a server');
		expect(page.description).toBe('The same server, see Sharing.');
	});

	test('its links and pictures go where the site has them, and its headings can be linked to', () => {
		expect(page.html).toContain('href="sharing"');
		expect(page.html).toContain('src="terminal-picker.png"');
		expect(page.html).toContain('<h2 id="keeping-it-up">');
	});

	test("the README's button to the site is not on the site itself", () => {
		const home = renderPage(
			'README.md',
			'# paude\n\nShared.\n\n<p align="center"><a href="https://fatlard1993.github.io/paude/"><img src="docs/read-the-docs.svg"></a></p>\n\nMore.\n',
			SOURCES,
		);

		expect(home.html).not.toContain('read-the-docs');
		expect(home.html).toContain('More.');
	});

	test('a long first paragraph is cut at a sentence', () => {
		const long = renderPage('docs/sharing.md', `# Sharing\n\n${'A sentence of words. '.repeat(30)}`, SOURCES);

		expect(long.description.length).toBeLessThanOrEqual(300);
		expect(long.description.endsWith('words.')).toBe(true);
	});
});

test("the pages follow the README's Learn more, then any it leaves out", () => {
	const readme =
		'# paude\n\nSee [On a server](docs/servers.md).\n\n## Learn more\n\n- [Sharing](docs/sharing.md)\n- [On a server](docs/servers.md)\n';

	expect(pageOrder(readme, [...SOURCES, 'docs/arcade.md'])).toEqual([
		'README.md',
		'docs/sharing.md',
		'docs/servers.md',
		'docs/arcade.md',
	]);
});

describe('pageFor', () => {
	const shell =
		'<html><head><title>paude</title><base href="/" /><meta name="description" content="x" /></head><body></body></html>';
	const pages = [
		renderPage('README.md', '# paude\n\nShared sessions & more.\n', SOURCES),
		renderPage('docs/servers.md', '# On a server\n\nRunning it.\n', SOURCES),
	];

	test('a page carries its title, description, address and body, under the base the site is served at', () => {
		const html = pageFor(shell, SITE, pages[1], pages);

		expect(html).toContain('<base href="/paude/" />');
		expect(html).toContain('<title>On a server - paude</title>');
		expect(html).toContain('content="Running it."');
		expect(html).toContain(`<link rel="canonical" href="${SITE}servers" />`);
		expect(html).toContain(`<main id="${PLAIN_PAGE}">`);
		expect(html).toContain('[{"route":"","title":"paude"},{"route":"servers","title":"On a server"}]');
	});

	test('the not found page names no address of its own', () => {
		const html = pageFor(shell, SITE, NOT_FOUND, pages, { canonical: false });

		expect(html).not.toContain('rel="canonical"');
		expect(html).toContain('<title>Not found - paude</title>');
	});

	test("a description's quotes and ampersands are escaped", () => {
		expect(pageFor(shell, SITE, pages[0], pages)).toContain('content="Shared sessions &amp; more."');
	});
});

test('llms.txt says what paude is and links each doc with what it covers', () => {
	const pages = [
		renderPage('README.md', '# paude\n\nShared sessions.\n', SOURCES),
		renderPage('docs/servers.md', '# On a server\n\nRunning it.\n', SOURCES),
	];

	expect(llmsText(SITE, pages)).toContain('> Shared sessions.');
	expect(llmsText(SITE, pages)).toContain(`- [On a server](${SITE}servers): Running it.`);
});
