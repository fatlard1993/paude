import { Marked } from 'marked';

export const REPOSITORY = 'https://github.com/fatlard1993/paude';

/** Where the site is served; the README's button to it is left off the site's own home page. */
export const DOCS_SITE = 'https://fatlard1993.github.io/paude/';

/** The id the prerendered page goes in, shown as it is when no script runs and taken up by the site's own when one does. */
export const PLAIN_PAGE = 'plain-page';

/** The id of the site's list of pages, which the page's script reads for its navigation. */
export const SITE_PAGES = 'site-pages';

const DESCRIBED = 300;

/** README.md is the home page; each docs/<name>.md is the page <name>. */
export const routeOf = source => (source === 'README.md' ? '' : source.replace(/^docs\//, '').replace(/\.md$/, ''));

export const fileOf = route => `${route || 'index'}.html`;

const folderOf = path => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/** A link as written in `source`, resolved to a path from the repository's root: `x.md` in docs/ is docs/x.md. */
const repositoryPath = (source, href) => {
	const parts = folderOf(source) ? folderOf(source).split('/') : [];

	for (const part of href.split('/')) {
		if (part === '..') parts.pop();
		else if (part && part !== '.') parts.push(part);
	}

	return parts.join('/');
};

/**
 * Where a link in `source` goes on the site: a page of the site by its route, a picture in docs/ by its name beside the
 * pages, and any other file of the repository on GitHub. An address or an anchor stays as it is.
 */
export const siteHref = (source, href, sources) => {
	if (!href || /^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(href)) return href;

	const [path, anchor] = href.split('#');
	const target = repositoryPath(source, path);
	const hash = anchor === undefined ? '' : `#${anchor}`;

	if (sources.includes(target)) return `${routeOf(target) || './'}${hash}`;
	if (/^docs\/[^/]+\.(png|jpe?g|gif|svg|webp)$/i.test(target)) return target.replace(/^docs\//, '');

	return `${REPOSITORY}/blob/main/${target}${hash}`;
};

/** A heading's anchor as GitHub writes it, so a link to one works on both. */
export const slugOf = text =>
	text
		.toLowerCase()
		.replace(/<[^>]*>/g, '')
		.replace(/[^\p{L}\p{N}\s_-]/gu, '')
		.trim()
		.replace(/\s/g, '-');

const plainText = html =>
	html
		.replace(/<[^>]*>/g, '')
		.replaceAll('&quot;', '"')
		.replaceAll('&#39;', "'")
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&amp;', '&');

/** The first paragraph's text, cut at the last sentence that fits in DESCRIBED characters. */
const describe = text => {
	if (text.length <= DESCRIBED) return text;

	const cut = text.slice(0, DESCRIBED);
	const end = cut.lastIndexOf('. ');

	return end > 0 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}...`;
};

/** One markdown file as a page of the site: its route, title, description and HTML. */
export const renderPage = (source, markdown, sources) => {
	const marked = new Marked({
		gfm: true,
		renderer: {
			heading({ tokens, depth }) {
				const inner = this.parser.parseInline(tokens);

				return `<h${depth} id="${slugOf(plainText(inner))}">${inner}</h${depth}>\n`;
			},
		},
	});
	const read = marked.lexer(markdown);
	const tokens = Object.assign(
		read.filter(token => !(token.type === 'html' && token.text.includes(`href="${DOCS_SITE}"`))),
		{ links: read.links },
	);

	marked.walkTokens(tokens, token => {
		if (token.type === 'link' || token.type === 'image') token.href = siteHref(source, token.href, sources);
	});

	const heading = tokens.find(token => token.type === 'heading' && token.depth === 1);
	const paragraph = tokens
		.filter(token => token.type === 'paragraph')
		.map(token => plainText(marked.parseInline(token.text)).trim())
		.find(Boolean);

	return {
		source,
		route: routeOf(source),
		title: heading ? plainText(marked.parseInline(heading.text)) : routeOf(source),
		description: paragraph ? describe(paragraph) : '',
		html: marked.parser(tokens),
	};
};

/** The docs in the order the README's Learn more names them, then any it does not name, A to Z. */
export const pageOrder = (readme, sources) => {
	const learnMore = readme.split(/^## Learn more$/m)[1]?.split(/^## /m)[0] ?? readme;
	const named = [...learnMore.matchAll(/\]\((docs\/[^)#\s]+\.md)/g)].map(([, path]) => path);
	const docs = sources.filter(source => source !== 'README.md');

	return [
		'README.md',
		...new Set([...named.filter(path => docs.includes(path)), ...docs.filter(path => !named.includes(path)).sort()]),
	];
};

const attribute = value =>
	String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const pageTitle = page =>
	page.route || page === NOT_FOUND ? `${page.title} - paude` : 'paude: Claude Code sessions from anywhere, together';

/** 404.html, which Pages answers every address that has no page with. */
export const NOT_FOUND = {
	route: '',
	title: 'Not found',
	description: 'There is no page of the paude docs at this address.',
	html: '<h1>Not found</h1>\n<p>There is no page of the paude docs at this address. <a href="./">The overview</a> links to every page.</p>\n',
};

export const PREVIEW_IMAGE = 'web-session.png';

/**
 * The built shell as one page's own: its title and description in the head where a search engine or a chat's link
 * preview reads them, its address as canonical, the list of pages for the script, and the page itself in the body.
 * `canonical: false` is for 404.html, which stands in for every address that has no page.
 */
export const pageFor = (shell, site, page, pages, { canonical = true } = {}) => {
	const { pathname } = new URL(site);
	const address = new URL(page.route, site).href;
	const tags = [
		['og:site_name', 'paude'],
		['og:type', 'website'],
		['og:url', address],
		['og:title', pageTitle(page)],
		['og:description', page.description],
		['og:image', new URL(PREVIEW_IMAGE, site).href],
	];
	const list = pages.map(({ route, title }) => ({ route, title }));
	const head = [
		...(canonical ? [`<link rel="canonical" href="${attribute(address)}" />`] : []),
		...tags.map(([property, content]) => `<meta property="${property}" content="${attribute(content)}" />`),
		'<meta name="twitter:card" content="summary_large_image" />',
		`<script type="application/json" id="${SITE_PAGES}">${JSON.stringify(list).replaceAll('<', '\\u003c')}</script>`,
	];

	return shell
		.replace(/<base href="[^"]*" \/>/, () => `<base href="${attribute(pathname)}" />`)
		.replace(/<title>[^<]*<\/title>/, () => `<title>${attribute(pageTitle(page))}</title>`)
		.replace(
			/(<meta\s+name="description"\s+content=")[^"]*"/,
			(match, start) => `${start}${attribute(page.description)}"`,
		)
		.replace('</head>', () => `${head.map(line => `\t${line}\n`).join('')}</head>`)
		.replace(/<body>\s*<\/body>/, () => `<body>\n<main id="${PLAIN_PAGE}">\n${page.html}</main>\n</body>`);
};

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';

export const sitemap = (site, pages) =>
	`${XML}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(page => `\t<url><loc>${attribute(new URL(page.route, site).href)}</loc></url>`).join('\n')}\n</urlset>\n`;

/** llms.txt: what paude is, and each page of its docs with what it covers, for a language model's tools. */
export const llmsText = (site, pages) => {
	const [home, ...docs] = pages;

	return `# paude

> ${home.description}

## Docs

${docs.map(page => `- [${page.title}](${new URL(page.route, site).href}): ${page.description}`).join('\n')}

## Optional

- [The source](${REPOSITORY})
`;
};
