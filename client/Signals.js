import { List, Notify, SectionLabel, View, styled } from '@vanilla-bean/components';

import { getSignals, tidyMachine } from './api';
import { Bar, ghostButton } from './Bar';
import { breadcrumbs } from './Breadcrumbs';
import { button, element } from './dom';
import { Empty, Scroll } from './Layout';
import { updateTabTitle } from './tabTitle';

// What the sessions paude deleted left behind, read together: how they ended and what went still open, what the
// sweep is holding back and the tidy-ups that settle it, and what the setup costs and reaches for. The same summary
// `paude signals` prints.

const Sheet = styled(
	Scroll,
	({ colors, radius, space }) => `
		.lead {
			margin: 0;
			color: ${colors.alpha(colors.white, 0.85)};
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
			gap: ${space.md};
			padding: ${space.xs} 0;
			border-bottom: 1px solid ${colors.alpha(colors.white, 0.06)};
		}

		.rows .name {
			flex: 1;
			min-width: 0;
			overflow-wrap: anywhere;
		}

		.rows .count {
			color: ${colors.alpha(colors.white, 0.65)};
			font-variant-numeric: tabular-nums;
			white-space: nowrap;
		}

		.used {
			display: grid;
			grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
			gap: ${space.lg};
		}

		.used h3 {
			margin: 0 0 ${space.xs};
			font-size: 1em;
		}

		.actions {
			display: flex;
			gap: ${space.sm};
		}
	`,
);

const counted = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const when = at => (at ? new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'never');

const figure = (value, label, { warn = false } = {}) => {
	const node = element('div', `figure${warn && value ? ' warn' : ''}`);

	node.append(element('span', 'value', String(value)), element('span', 'label', label));

	return node;
};

const figures = items => {
	const node = element('div', 'figures');

	node.append(...items);

	return node;
};

const rows = items =>
	new List({
		noStyle: true,
		addClass: 'rows',
		items: items.map(([name, count]) => [element('span', 'name', name), element('span', 'count', count)]),
	}).elem;

const BY = {
	person: 'by you',
	session: "by a tidy-up's Claude",
	sweep: 'by the sweep',
	brief: 'at the end of a short life',
};

// Who deleted them, in words; older records, from before that was kept, said as such
const deletedByWords = deletedBy =>
	Object.entries(deletedBy)
		.map(([who, count]) =>
			who === 'unknown' ? `${count} from before who deleted it was kept` : `${count} ${BY[who] ?? `by ${who}`}`,
		)
		.join(', ');

export default class Signals extends View {
	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({ appendTo: bar, current: 'Signals', addCleanup: (name, stop) => this.addCleanup(name, stop) });
		ghostButton(bar, { icon: 'rotate-right', title: 'Read them again', onPress: () => this.load() });
		this.sheet = new Sheet({ appendTo: this });
		updateTabTitle({ page: 'Signals' });
		this.addCleanup('tabTitle', () => updateTabTitle({ page: '' }));
		this.load();
	}

	async load() {
		const { body, response } = await getSignals();
		const into = this.sheet.elem;

		into.replaceChildren();
		if (!response?.ok) {
			new Empty({
				appendTo: this.sheet,
				message: `Could not read the signals: the server answered ${response?.status}.`,
			});

			return;
		}
		this.ended(into, body);
		this.held(into, body);
		this.tidies(into, body);
		this.cost(into, body);
		this.used(into, body);
	}

	section(into, title) {
		new SectionLabel({ appendTo: this.sheet, textContent: title });

		return into;
	}

	ended(into, summary) {
		const lost = summary.lostWithOpen;
		const punted = summary.puntedWithOpen;

		this.section(into, 'How sessions ended');
		if (!summary.sessions) {
			into.append(element('p', 'lead', 'No session has been deleted since paude began keeping signals.'));

			return;
		}
		const deleted = `${counted(summary.sessions, 'session')} deleted since ${when(summary.since)}: ${deletedByWords(summary.deletedBy)}.`;

		if (!summary.openRead) {
			into.append(element('p', 'lead', `${deleted} None was deleted since paude began reading what each left open.`));

			return;
		}
		into.append(
			element(
				'p',
				'lead',
				`${deleted} Of the ${summary.openRead} whose open work was read, ${punted.sessions} ${punted.sessions === 1 ? 'was' : 'were'} let go by a tidy-up with something still open, and ${lost.sessions} went with something open outside one.`,
			),
			figures([
				figure(lost.questions, 'questions never answered', { warn: true }),
				figure(lost.deferred, 'put off and dropped', { warn: true }),
				figure(lost.unrecorded, 'settled, written down nowhere', { warn: true }),
				figure(lost.unpushed, 'commits left unpushed', { warn: true }),
				figure(lost.uncommitted, 'uncommitted changes', { warn: true }),
			]),
		);
	}

	held(into, { sweep }) {
		this.section(into, 'Held by the sweep');
		if (!sweep) {
			into.append(
				element('p', 'lead', 'The daily sweep has not run yet: it starts ten minutes after the server does.'),
			);

			return;
		}
		into.append(
			element(
				'p',
				'lead',
				`Last swept ${when(sweep.at)}: ${counted(sweep.deleted, 'session')} idle 30 days deleted, ${counted(sweep.held, 'session')} held for what ${sweep.held === 1 ? 'it' : 'they'} left open.`,
			),
		);
		if (sweep.heldFor.length)
			into.append(rows(sweep.heldFor.map(({ reason, sessions }) => [reason, counted(sessions, 'session')])));
		if (sweep.held) {
			const actions = element('div', 'actions');

			actions.append(button('Tidy the ship', () => this.tidy(), { icon: 'broom' }));
			into.append(actions);
		}
	}

	async tidy() {
		if (this.tidying) return;
		this.tidying = true;
		new Notify({ intent: 'info', content: 'Starting the tidy-up: reading what each session left open.' });

		const { body, response } = await tidyMachine().finally(() => (this.tidying = false));

		if (!response?.ok)
			return new Notify({
				intent: 'danger',
				content:
					typeof body === 'string' && body
						? body
						: `Could not start the tidy-up: the server answered ${response?.status}.`,
			});

		window.location.hash = `#/sessions/${body.id}`;
	}

	tidies(into, { tidies }) {
		this.section(into, 'Tidy-ups');
		if (!tidies.length) {
			into.append(element('p', 'lead', 'None yet.'));

			return;
		}
		into.append(
			rows(
				tidies
					.toReversed()
					.map(run => [
						`${when(run.at)} · ${run.projects.join(', ')}`,
						`handed ${run.sessions} (${run.withOpen} open) · deleted ${run.deleted}${run.punted ? `, ${run.punted} let go with something open` : ''}`,
					]),
			),
		);
	}

	cost(into, summary) {
		this.section(into, 'Cost and friction');
		into.append(
			figures([
				...(summary.measured
					? [
							figure(
								`${(summary.spent / 1_000_000).toFixed(1)}M`,
								`spent (base-input-token equivalents), of ${summary.measured} measured`,
							),
							figure(`${(summary.activeMs / 3_600_000).toFixed(1)}h`, 'active'),
							figure(summary.interruptions, 'times stopped mid-turn'),
							figure(summary.declined, 'steps turned down'),
						]
					: []),
				figure(summary.prompts, 'prompts'),
				figure(summary.permissionDenials, 'denied by permission hooks'),
				figure(summary.compactions, 'compactions'),
				figure(`${Math.round(summary.startContextChars / 1000)}k`, 'characters of context at start, on average'),
			]),
		);
	}

	used(into, summary) {
		this.section(into, 'What gets reached for');

		const grid = element('div', 'used');
		const groups = [
			['Tools', summary.tools],
			['Programs', summary.programs],
			['Skills', summary.skills],
			['Agents', summary.agents],
			['Commands', summary.commands],
			['Hooks that pushed back', summary.hookBlocks],
		].filter(([, items]) => items.length);

		for (const [title, items] of groups) {
			const group = element('div');

			group.append(
				element('h3', '', title),
				rows(items.map(({ name, uses, sessions }) => [name, `${uses} in ${counted(sessions, 'session')}`])),
			);
			grid.append(group);
		}
		into.append(groups.length ? grid : element('p', 'lead', 'Nothing yet.'));
	}
}
