import { List, Notify, styled } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import { getWatch, getWatches, setDefinedWatch, setWatch } from '../api';
import { button, closeButton, element } from '../dom';
import Panel from './GitPanel.styles';

// A watch, beside its session: most of what it does never reaches Claude, so this is where it shows. The pull request
// watch: what it reads and when, any trouble, the latest changes with who answered each, and every pull request as
// paude last read it. A watch of your own: each check's schedule, last run and what it left open. The same state
// `paude watch --json` prints. `watch` names which; `close` gives it a close button.

const PULL_REQUESTS = 'pull-requests';
const REFRESH_MS = 30 * 1000;

const Sheet = styled(
	Panel,
	({ colors, radius, space }) => `
		.body {
			gap: ${space.md};
		}

		.lead, .trouble {
			margin: 0;
		}

		.trouble {
			color: ${colors.orange};
		}

		.heading {
			margin: 0;
			font-size: 0.85em;
			text-transform: uppercase;
			letter-spacing: 0.05em;
			color: ${colors.alpha(colors.white, 0.65)};
		}

		.figures {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
			gap: ${space.xs};
		}

		.figure {
			padding: ${space.xs} ${space.sm};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.figure .value {
			display: block;
			font-size: 1.3em;
			font-variant-numeric: tabular-nums;
		}

		.figure .label {
			color: ${colors.alpha(colors.white, 0.65)};
			font-size: 0.8em;
		}

		.figure.warn .value {
			color: ${colors.orange};
		}

		.rows {
			margin: 0;
		}

		.rows li {
			display: flex;
			flex-wrap: wrap;
			gap: 0 ${space.sm};
			padding: ${space.xs} 0;
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.06)};
		}

		.rows .name {
			flex: 1 1 100%;
			overflow-wrap: anywhere;
		}

		.rows .quiet {
			color: ${colors.alpha(colors.white, 0.65)};
			font-size: 0.9em;
			font-variant-numeric: tabular-nums;
		}

		.rows .warn {
			color: ${colors.orange};
			font-size: 0.9em;
		}

		.rows a {
			color: inherit;
		}
	`,
);

const clock = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const inMinutes = at => {
	const minutes = Math.max(0, Math.round((Date.parse(at) - Date.now()) / 60_000));

	return minutes ? `in ${minutes}m` : 'any moment';
};

const figure = (value, label, { warn = false } = {}) => {
	const node = element('div', `figure${warn && value ? ' warn' : ''}`);

	node.append(element('span', 'value', String(value)), element('span', 'label', label));

	return node;
};

const linkTo = (url, text) =>
	Object.assign(element('a', 'name', text), { href: url, target: '_blank', rel: 'noopener' });

const rows = items => new List({ noStyle: true, addClass: 'rows', items }).elem;
const heading = text => element('h3', 'heading', text);

// Who answered a change: paude, in the chat; the session, once it was typed in; or no one yet
const answered = change => {
	if (change.layer === 'say') return element('span', 'quiet', 'said in the chat');
	if (change.typedAt) return element('span', 'quiet', `typed in at ${clock(change.typedAt)}`);

	return element('span', 'warn', 'waiting for the session to be idle');
};

const stateOf = item =>
	[
		item.draft && ['draft', 'quiet'],
		item.ci === 'failing' && [`checks failing: ${item.failing.join(', ')}`, 'warn'],
		item.ci === 'pending' && ['checks running', 'quiet'],
		item.merge === 'conflict' && ['conflicts', 'warn'],
		item.merge === 'unknown' && ['mergeability unknown', 'quiet'],
		item.review === 'changes' && ['changes requested', 'warn'],
		item.review === 'approved' && ['approved', 'quiet'],
		item.unresolved && [`${item.unresolved} unresolved`, 'quiet'],
		item.heard && [`last from ${item.heard.from} ${relativeTime(item.heard.at)}`, 'quiet'],
	]
		.filter(Boolean)
		.map(([text, kind]) => element('span', kind, text));

const standsOut = item => item.ci === 'failing' || item.merge === 'conflict' || item.review === 'changes';

const pullRequestParts = watch => {
	const mine = watch.items.filter(item => item.role === 'mine');
	const asked = watch.items.filter(item => item.role === 'asked');
	const figures = element('div', 'figures');

	figures.append(
		figure(watch.mine, 'your pull requests'),
		figure(watch.asked, 'waiting on your review'),
		figure(mine.filter(item => item.ci === 'failing').length, 'checks failing', { warn: true }),
		figure(mine.filter(item => item.merge === 'conflict').length, 'conflicting', { warn: true }),
		figure(watch.waiting, 'waiting for the session', { warn: true }),
	);

	return [
		element(
			'p',
			'lead',
			watch.on
				? `paude reads GitHub every five minutes and tells the session only what changed. Last read ${watch.readAt ? relativeTime(watch.readAt) : 'never'}; next ${watch.nextReadAt ? inMinutes(watch.nextReadAt) : 'soon'}.`
				: 'Off: paude reads nothing until it is turned on again.',
		),
		...(watch.error ? [element('p', 'trouble', watch.error)] : []),
		figures,
		heading('Lately'),
		watch.recent.length
			? rows(
					[...watch.recent]
						.reverse()
						.map(change => [
							linkTo(change.url, change.line),
							element('span', 'quiet', clock(change.at)),
							answered(change),
						]),
				)
			: element('p', 'lead', 'Nothing has changed since the watch began.'),
		heading('Your pull requests'),
		mine.length
			? rows(
					[...mine.filter(standsOut), ...mine.filter(item => !standsOut(item))].map(item => [
						linkTo(item.url, `${item.repo}#${item.number} ${item.title}`),
						...stateOf(item),
					]),
				)
			: element('p', 'lead', 'None open.'),
		heading('Waiting on your review'),
		asked.length
			? rows(
					asked.map(item => [
						linkTo(item.url, `${item.repo}#${item.number} ${item.title}`),
						element('span', 'quiet', `by ${item.author}`),
					]),
				)
			: element('p', 'lead', 'None.'),
		...(watch.ignore.length
			? [element('p', 'lead', `Not counted as feedback: ${watch.ignore.join(', ')} (paude watch ignore).`)]
			: []),
	];
};

const definedParts = watch => [
	element(
		'p',
		'lead',
		watch.on
			? "Its checks run on their schedules, each by a Claude of its own, and only what's new reaches this session."
			: 'Off: its checks wait until it is turned on again.',
	),
	...(watch.error ? [element('p', 'trouble', watch.error)] : []),
	...(watch.missing?.length
		? [
				element(
					'p',
					'trouble',
					`Values not set: ${watch.missing.join(', ')} (paude watch ${watch.name} set <NAME> <value>).`,
				),
			]
		: []),
	...Object.entries(watch.checks ?? {}).flatMap(([check, { cron, run, open }]) => [
		heading(check),
		rows([
			[
				element('span', 'quiet', cron),
				run?.error
					? element('span', 'warn', `${relativeTime(run.at)}: ${run.error}`)
					: element('span', 'quiet', run ? `ran ${relativeTime(run.at)}, ${run.found} open` : 'not run yet'),
			],
			...open.map(item => [
				element('span', 'name', item.line),
				...(item.urgent ? [element('span', 'warn', 'urgent')] : []),
			]),
		]),
	]),
];

export default class WatchPanel extends Sheet {
	build() {
		this.title = element('span', 'branch', 'Watch');
		this.switch = button('', () => this.toggle(), { className: 'icon-only', icon: 'power-off' });
		this.body = element('div', 'body');
		this.bar = element('div', 'bar');
		this.bar.append(
			this.title,
			element('span', 'spacer'),
			button('', () => this.refresh(), { className: 'icon-only', icon: 'rotate-right', title: 'Read it again' }),
			this.switch,
			...(this.options.close ? [closeButton(() => this.options.close())] : []),
		);
		this.elem.tabIndex = -1;
		this.elem.append(this.bar, this.body);
		this.elem.addEventListener('keydown', event => {
			if (event.key !== 'Escape' || !this.options.close) return;

			event.stopPropagation();
			this.options.close();
		});
	}

	get pullRequests() {
		return this.options.watch === PULL_REQUESTS;
	}

	async read() {
		if (this.pullRequests) return getWatch();

		const { body, response } = await getWatches();

		return { response, body: response?.ok ? body.find(({ name }) => name === this.options.watch) : null };
	}

	async refresh() {
		const { body, response } = await this.read();

		clearTimeout(this.again);
		if (!response?.ok || !body) {
			this.body.replaceChildren(
				element('div', 'empty', `Could not read the watch: ${response?.status ?? 'no answer'}.`),
			);

			return;
		}
		this.watch = body;
		this.title.textContent = this.pullRequests ? 'Pull request watch' : `${body.title} watch`;
		this.switch.title = body.on ? 'Turn the watch off' : 'Turn the watch on';
		this.switch.classList.toggle('on', body.on);
		this.body.replaceChildren(...(this.pullRequests ? pullRequestParts(body) : definedParts(body)));
		// Read again every half minute while it shows
		this.again = setTimeout(() => this.showing() && this.refresh(), REFRESH_MS);
	}

	showing() {
		return this.elem.isConnected && !this.elem.hidden && (!this.options.close || this.elem.classList.contains('open'));
	}

	async toggle() {
		if (this.switching) return;
		this.switching = true;

		const on = !this.watch?.on;

		if (on && this.pullRequests)
			new Notify({
				intent: 'info',
				content: 'Reading your pull requests from GitHub before the watch starts: several seconds.',
			});

		const { body, response } = await (
			this.pullRequests ? setWatch(on) : setDefinedWatch(this.options.watch, { on })
		).finally(() => (this.switching = false));

		if (!response?.ok)
			new Notify({
				intent: 'danger',
				content: `The watch could not be switched: ${(typeof body === 'string' && body) || `the server answered ${response?.status}`}.`,
			});
		await this.refresh();
	}
}
