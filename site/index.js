import { Component, Content, Elem, Page, styled } from '@vanilla-bean/components';

import favicon from '../client/favicon.svg';
import { PLAIN_PAGE, REPOSITORY, SITE_PAGES } from './pages';

const Layout = styled(
	Component,
	({ colors, media, space }) => `
		display: flex;
		flex-direction: column;
		height: 100%;

		.bar {
			display: flex;
			align-items: center;
			gap: ${space.md};
			padding: ${space.sm} ${space.md};
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.1)};
		}

		.bar a {
			color: ${colors.white};
			text-decoration: none;
		}

		.home {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			font-weight: bold;
			font-size: 1.2em;
		}

		.home img {
			width: 22px;
			height: 22px;
		}

		.source {
			margin-left: auto;
			color: ${colors.muted};
		}

		.body {
			display: flex;
			flex: 1;
			min-height: 0;
		}

		nav {
			display: flex;
			flex-direction: column;
			gap: ${space.xs};
			flex-shrink: 0;
			width: 220px;
			padding: ${space.md};
			overflow: auto;
			border-right: 1px solid ${colors.alpha(colors.white, 0.1)};
		}

		nav a {
			padding: ${space.xs} ${space.sm};
			border-radius: 4px;
			color: ${colors.muted};
			text-decoration: none;
		}

		nav a:hover {
			color: ${colors.white};
		}

		nav a.current {
			color: ${colors.white};
			background: ${colors.raised};
		}

		nav a.section {
			padding-left: ${space.lg};
			font-size: 0.9em;
		}

		@media ${media.phone} {
			.body {
				flex-direction: column;
			}

			nav {
				flex-direction: row;
				width: auto;
				white-space: nowrap;
				overflow-x: auto;
				border-right: none;
				border-bottom: 1px solid ${colors.alpha(colors.white, 0.1)};
			}

			nav a.section {
				display: none;
			}
		}
	`,
);

const Prose = styled(
	Component,
	({ colors, radius, space }) => `
		line-height: 1.6;
		padding-block: ${space.md} ${space.xl};
		overflow-wrap: anywhere;

		img {
			max-width: 100%;
			height: auto;
			border-radius: ${radius.md};
		}

		h1, h2, h3 {
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.1)};
			padding-bottom: ${space.xs};
		}

		a {
			color: ${colors.link};
		}

		pre {
			padding: ${space.md};
			border-radius: ${radius.sm};
			background: ${colors.overlay};
			overflow-x: auto;
		}

		code {
			padding: 0 ${space.xs};
			border-radius: ${radius.sm};
			background: ${colors.overlay};
		}

		pre code {
			padding: 0;
			background: none;
		}

		table {
			border-collapse: collapse;
			display: block;
			overflow-x: auto;
		}

		th, td {
			border: 1px solid ${colors.alpha(colors.white, 0.15)};
			padding: ${space.xs} ${space.sm};
			vertical-align: top;
		}
	`,
);

const plain = document.getElementById(PLAIN_PAGE);
const pages = JSON.parse(document.getElementById(SITE_PAGES)?.textContent ?? '[]');
const here = new URL(document.baseURI).pathname;
const route = decodeURIComponent(
	location.pathname
		.slice(here.length)
		.replace(/\.html$/, '')
		.replace(/^index$/, ''),
);

const link = ({ route: to, title }) =>
	new Elem({
		tag: 'a',
		attributes: { href: to || './' },
		textContent: to ? title : 'Overview',
		addClass: to === route ? 'current' : undefined,
	});

const prose = new Prose();

// The current page's sections, under its own entry, for a long page's reader to jump to
const sections = () =>
	[...prose.elem.querySelectorAll('h2[id]')].map(
		heading =>
			new Elem({
				tag: 'a',
				addClass: 'section',
				attributes: { href: `${route || './'}#${heading.id}` },
				textContent: heading.textContent,
			}),
	);

if (plain) {
	prose.elem.append(...plain.childNodes);
	plain.remove();
}

new Page({
	appendTo: document.body,
	append: new Layout({
		append: [
			new Elem({
				addClass: 'bar',
				append: [
					new Elem({
						tag: 'a',
						addClass: 'home',
						attributes: { href: './' },
						append: [new Elem({ tag: 'img', attributes: { src: favicon, alt: '' } }), 'paude'],
					}),
					new Elem({ tag: 'a', addClass: 'source', attributes: { href: REPOSITORY }, textContent: 'Source on GitHub' }),
				],
			}),
			new Elem({
				addClass: 'body',
				append: [
					new Elem({
						tag: 'nav',
						append: pages.flatMap(page => (page.route === route ? [link(page), ...sections()] : [link(page)])),
					}),
					new Content({ column: 900, append: [prose] }),
				],
			}),
		],
	}),
});

// The page renders once the window has loaded, so a heading a link names is there to scroll to only after that
window.addEventListener(
	'load',
	() =>
		requestAnimationFrame(() => {
			if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
			document.querySelector('nav a.current')?.scrollIntoView({ inline: 'center', block: 'nearest' });
		}),
	{ once: true },
);
