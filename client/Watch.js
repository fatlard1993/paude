import { List, Notify, SectionLabel, View, styled } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import { getWatch, getWatches, setWatch } from './api';
import { Bar, ghostButton } from './Bar';
import { breadcrumbs } from './Breadcrumbs';
import { element } from './dom';
import { Empty, Scroll } from './Layout';
import { updateTabTitle } from './tabTitle';

// The pull request watch as paude runs it, outside its session: most of what it does never reaches Claude, so this is
// where it shows. What it reads and when, any trouble, the latest changes with who answered each (said in the chat by
// paude, or typed in for the session to look into, or still waiting for it to be idle), and every pull request it
// follows as paude last read it. The same state `paude watch --json` prints.

const REFRESH_MS = 30 * 1000;

const Sheet = styled(
	Scroll,
	({ colors, radius, space }) => `
		.lead {
			margin: 0;
			color: ${colors.alpha(colors.white, 0.85)};
		}

		.trouble {
			margin: 0;
			color: ${colors.orange};
		}

		.figures {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
			gap: ${space.sm};
		}

		.figure {
			padding: ${space.sm} ${space.md};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.white, 0.05)};
		}

		.figure .value {
			display: block;
			font-size: 1.4em;
			font-variant-numeric: tabular-nums;
		}

		.figure .label {
			color: ${colors.alpha(colors.white, 0.65)};
			font-size: 0.85em;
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
			gap: ${space.xs} ${space.md};
			padding: ${space.xs} 0;
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.06)};
		}

		.rows .name {
			flex: 1;
			min-width: 12em;
			overflow-wrap: anywhere;
		}

		.rows .quiet {
			color: ${colors.alpha(colors.white, 0.65)};
			font-variant-numeric: tabular-nums;
		}

		.rows .warn {
			color: ${colors.orange};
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

// Who answered a change: paude, in the chat; the session, once it was typed in; or no one yet
const answered = change => {
	if (change.layer === 'say') return element('span', 'quiet', 'said in the chat');
	if (change.typedAt) return element('span', 'quiet', `typed in for the session at ${clock(change.typedAt)}`);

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

export default class Watch extends View {
	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({ appendTo: bar, current: 'Watch', addCleanup: (name, stop) => this.addCleanup(name, stop) });
		ghostButton(bar, { icon: 'rotate-right', title: 'Read it again', onPress: () => this.load() });
		this.sessionButton = ghostButton(bar, {
			icon: 'display',
			title: "Open the watch's session",
			onPress: () => this.watch?.session && (window.location.hash = `#/sessions/${this.watch.session}`),
		});
		this.switchButton = ghostButton(bar, { icon: 'eye', title: 'Turn the watch on', onPress: () => this.toggle() });
		this.sheet = new Sheet({ appendTo: this });
		updateTabTitle({ page: 'Watch' });
		this.addCleanup('tabTitle', () => updateTabTitle({ page: '' }));
		this.refresher = setInterval(() => this.load(), REFRESH_MS);
		this.addCleanup('refresher', () => clearInterval(this.refresher));
		this.load();
	}

	async load() {
		const [{ body, response }, defined] = await Promise.all([getWatch(), getWatches()]);
		const into = this.sheet.elem;

		into.replaceChildren();
		if (!response?.ok) {
			new Empty({
				appendTo: this.sheet,
				message: `Could not read the watch: the server answered ${response?.status}.`,
			});

			return;
		}
		this.watch = body;
		this.sessionButton.style.display = body.session ? '' : 'none';
		this.switchButton.title = body.on ? 'Turn the watch off' : 'Turn the watch on';
		this.switchButton.classList.toggle('active', body.on);
		this.overview(into, body);
		this.changes(into, body);
		this.pullRequests(into, body);
		if (defined.response?.ok) defined.body.forEach(watch => this.defined(into, watch));
	}

	async toggle() {
		if (this.switching) return;
		this.switching = true;
		if (!this.watch?.on)
			new Notify({
				intent: 'info',
				content: 'Reading your pull requests from GitHub before the watch starts: several seconds.',
			});

		const { body, response } = await setWatch(!this.watch?.on).finally(() => (this.switching = false));

		if (!response?.ok)
			new Notify({
				intent: 'danger',
				content:
					typeof body === 'string' && body
						? `The watch could not be switched: ${body}`
						: `The watch could not be switched: the server answered ${response?.status}.`,
			});
		await this.load();
	}

	section(title) {
		new SectionLabel({ appendTo: this.sheet, textContent: title });
	}

	overview(into, watch) {
		const items = watch.items.filter(item => item.role === 'mine');

		into.append(
			element(
				'p',
				'lead',
				watch.on
					? `paude reads GitHub every five minutes and tells the session only what changed. Last read ${watch.readAt ? relativeTime(watch.readAt) : 'never'}; next read ${watch.nextReadAt ? inMinutes(watch.nextReadAt) : 'soon'}.`
					: 'Not watching. Turned on, paude reads your open pull requests and the reviews asked of you every five minutes, says what needs no looking into in a session of its own, and has that session look into the rest.',
			),
		);
		if (watch.error) into.append(element('p', 'trouble', watch.error));

		const figures = element('div', 'figures');

		figures.append(
			figure(watch.mine, 'your pull requests'),
			figure(watch.asked, 'waiting on your review'),
			figure(items.filter(item => item.ci === 'failing').length, 'with checks failing', { warn: true }),
			figure(items.filter(item => item.merge === 'conflict').length, 'conflicting', { warn: true }),
			figure(watch.waiting, 'waiting for the session', { warn: true }),
		);
		into.append(figures);
	}

	changes(into, watch) {
		this.section('Lately');
		if (!watch.recent.length) {
			into.append(element('p', 'lead', 'Nothing has changed since the watch began.'));

			return;
		}
		into.append(
			rows(
				[...watch.recent]
					.reverse()
					.map(change => [
						element('span', 'quiet', clock(change.at)),
						linkTo(change.url, change.line),
						answered(change),
					]),
			),
		);
	}

	// A watch defined in ~/.config/paude/watches: whether it's on, what it still needs, each check's last run and what it
	// left open
	defined(into, watch) {
		this.section(`${watch.title} watch`);
		if (watch.error) {
			into.append(element('p', 'trouble', watch.error));

			return;
		}
		into.append(
			element(
				'p',
				'lead',
				watch.on
					? `On. Its checks run on their schedules, each by a Claude of its own, and only what's new reaches its session.`
					: `Off. paude watch ${watch.name} on starts it.`,
			),
		);
		if (watch.missing.length)
			into.append(
				element(
					'p',
					'trouble',
					`Values not set: ${watch.missing.join(', ')} (paude watch ${watch.name} set <NAME> <value>).`,
				),
			);
		into.append(
			rows(
				Object.entries(watch.checks).flatMap(([check, { cron, run, open }]) => [
					[
						element('span', 'name', check),
						element('span', 'quiet', cron),
						run?.error
							? element('span', 'trouble', `${relativeTime(run.at)}: ${run.error}`)
							: element('span', 'quiet', run ? `ran ${relativeTime(run.at)}, ${run.found} open` : 'not run yet'),
					],
					...open.map(item => [
						element('span', 'quiet', item.urgent ? 'urgent' : 'open'),
						element('span', '', item.line),
					]),
				]),
			),
		);
	}

	pullRequests(into, watch) {
		const mine = watch.items.filter(item => item.role === 'mine');
		const asked = watch.items.filter(item => item.role === 'asked');
		const row = item => [linkTo(item.url, `${item.repo}#${item.number} ${item.title}`), ...stateOf(item)];

		this.section('Your pull requests');
		into.append(
			mine.length
				? rows([...mine.filter(standsOut), ...mine.filter(item => !standsOut(item))].map(row))
				: element('p', 'lead', 'None open.'),
		);
		this.section('Waiting on your review');
		into.append(
			asked.length
				? rows(
						asked.map(item => [
							linkTo(item.url, `${item.repo}#${item.number} ${item.title}`),
							element('span', 'quiet', `by ${item.author}`),
						]),
					)
				: element('p', 'lead', 'None.'),
		);
		if (watch.ignore.length)
			into.append(element('p', 'lead', `Not counted as feedback: ${watch.ignore.join(', ')} (paude watch ignore).`));
	}
}
