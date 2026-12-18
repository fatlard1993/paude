// The docs site: README.md and docs/*.md, each a page of plain HTML in the shell site/index.html builds to, for GitHub
// Pages, which serves files and nothing else
import { mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

import { LIBRARY_STYLESHEETS, buildClient } from '@vanilla-bean/components/app';

import { NOT_FOUND, fileOf, llmsText, pageFor, pageOrder, renderPage, sitemap } from '../site/pages';

const ROOT = join(import.meta.dir, '..');
const OUT = join(ROOT, 'site', 'build');

// Page links the library's stylesheets, and its theme the code font, by package path, which an app server would answer
// from node_modules
const LIBRARY_FILES = ['@vanilla-bean/components/FontWithASyntaxHighlighter-Regular.woff2'];

const copyLibraryAssets = async () => {
	for (const stylesheet of LIBRARY_STYLESHEETS) {
		const source = Bun.resolveSync(stylesheet, ROOT);
		const css = await Bun.file(source).text();
		const fonts = [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(([, url]) => url.split(/[?#]/)[0]);

		for (const file of new Set(['', ...fonts].map(url => (url ? join(dirname(stylesheet), url) : stylesheet)))) {
			await mkdir(dirname(join(OUT, file)), { recursive: true });
			await Bun.write(join(OUT, file), Bun.file(join(dirname(source), relative(dirname(stylesheet), file))));
		}
	}

	for (const file of LIBRARY_FILES) await Bun.write(join(OUT, file), Bun.file(Bun.resolveSync(file, ROOT)));
};

const site = process.argv.includes('--pages') ? process.argv[process.argv.indexOf('--pages') + 1] : 'http://localhost/';

if (!site?.endsWith('/')) {
	console.error('bun scripts/buildSite.js [--pages <the address the site is served at, ending in />]');
	process.exit(2);
}

await rm(OUT, { recursive: true, force: true });

const { success, logs } = await buildClient({
	entrypoints: [join(ROOT, 'site', 'index.html')],
	outdir: OUT,
	publicPath: '',
});

if (!success) {
	for (const log of logs) console.error(log);

	process.exit(1);
}

await copyLibraryAssets();

const docs = await readdir(join(ROOT, 'docs'));
const readme = await Bun.file(join(ROOT, 'README.md')).text();
const sources = pageOrder(readme, [
	'README.md',
	...docs.filter(name => name.endsWith('.md')).map(name => `docs/${name}`),
]);
const pages = await Promise.all(
	sources.map(async source => renderPage(source, await Bun.file(join(ROOT, source)).text(), sources)),
);
const shell = await Bun.file(join(OUT, 'index.html')).text();

for (const page of pages) await Bun.write(join(OUT, fileOf(page.route)), pageFor(shell, site, page, pages));

await Bun.write(join(OUT, '404.html'), pageFor(shell, site, NOT_FOUND, pages, { canonical: false }));

for (const name of docs.filter(name => /\.(png|jpe?g|gif|svg|webp)$/i.test(name)))
	await Bun.write(join(OUT, name), Bun.file(join(ROOT, 'docs', name)));

await Bun.write(join(OUT, 'sitemap.xml'), sitemap(site, pages));
await Bun.write(join(OUT, 'llms.txt'), llmsText(site, pages));

console.log(`Wrote ${pages.length} pages for ${site} into ${relative(ROOT, OUT)}`);
