// The docs site: README.md and docs/*.md, each a page of plain HTML, for GitHub Pages, which serves files and nothing else
import { join } from 'node:path';

import { buildSite } from '@vanilla-bean/components/app/docsSite';

import { site } from '../site/site';

const ROOT = join(import.meta.dir, '..');

const args = process.argv.slice(2);
const servedAt = args.includes('--pages') ? args[args.indexOf('--pages') + 1] : site.address;

if (!servedAt?.endsWith('/')) {
	console.error('bun scripts/buildSite.js [--pages <the address the site is served at, ending in />]');
	process.exit(2);
}

try {
	const pages = await buildSite(site, {
		root: ROOT,
		shell: join(ROOT, 'site/index.html'),
		outdir: join(ROOT, 'site/build'),
		servedAt,
	});

	console.log(`Wrote ${pages.length} pages for ${servedAt} into site/build`);
} catch (error) {
	console.error(error.message);
	process.exit(1);
}
