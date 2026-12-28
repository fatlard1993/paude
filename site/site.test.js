import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildSite } from '@vanilla-bean/components/app/docsSite';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { pageOrder, site } from './site';

const root = join(import.meta.dir, '..');

test("the pages follow the README's Learn more, then any it leaves out", () => {
	const readme =
		'# paude\n\nSee [On a server](docs/servers.md).\n\n## Learn more\n\n- [Sharing](docs/sharing.md)\n- [On a server](docs/servers.md)\n';

	expect(pageOrder(readme, ['docs/arcade.md', 'docs/servers.md', 'docs/sharing.md'])).toEqual([
		'docs/sharing.md',
		'docs/servers.md',
		'docs/arcade.md',
	]);
});

describe('the docs themselves', () => {
	let outdir;
	let pages;

	// The build throws on a link to no page or section, and on a picture that isn't there
	beforeAll(async () => {
		outdir = mkdtempSync(join(tmpdir(), 'docs-site-'));
		pages = await buildSite(site, { root, shell: join(root, 'site/index.html'), outdir });
	});

	afterAll(() => rmSync(outdir, { recursive: true, force: true }));

	test('every page is built, and a link to a section stays on its page', () => {
		for (const { route } of pages) {
			const html = readFileSync(join(outdir, route, 'index.html'), 'utf8');

			expect(html).toContain('<main id="plain-page">');
			expect(html).not.toMatch(/href="#/);
		}
	});

	test('a link to a file on GitHub names one the repository has', () => {
		const files = pages.flatMap(({ html }) =>
			[...html.matchAll(new RegExp(`href="${site.repository}/blob/main/([^"#]+)`, 'g'))].map(([, file]) => file),
		);

		expect(files.filter(file => !existsSync(join(root, file)))).toEqual([]);
	});
});
