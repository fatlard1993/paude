import { Component, Notify, styled } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import { describeWatch } from './api';
import { button, element, icon, sendsOnEnter } from './dom';
import WatchDetails, { readWatches, refusal, turnWatch } from './WatchDetails';
import { summaryOf, troublesOf } from './watchWords';

// Every watch there is to turn on, those built in and those defined: a row each, opening to what it found and its
// settings. On a page of its own from home, and a pane in the universe. `openSession` is given a watch's session's id,
// and `onStarted` that of the session a described watch is written in.

const REFRESH_MS = 30 * 1000;

const Sheet = styled(
	Component,
	({ colors, radius, space }) => `
		display: flex;
		flex-direction: column;
		gap: ${space.sm};

		.watch {
			border: 1px solid ${colors.alpha(colors.white, 0.1)};
			border-radius: ${radius.md};
			background: ${colors.alpha(colors.vantablack, 0.35)};
		}

		.row {
			display: flex;
			align-items: center;
			gap: ${space.sm};
			padding: ${space.sm} ${space.md};
		}

		.row .opener {
			flex: 1;
			min-width: 0;
			display: flex;
			align-items: center;
			gap: ${space.md};
			padding: 0;
			background: none;
			color: inherit;
			font: inherit;
			text-align: left;
		}

		.row .actions {
			flex: none;
			display: flex;
			align-items: center;
			gap: ${space.xs};
		}

		.opener .words {
			min-width: 0;
		}

		.opener strong, .opener .summary {
			display: block;
			white-space: normal;
		}

		.describer {
			display: flex;
			align-items: flex-end;
			gap: ${space.sm};
		}

		.describer textarea {
			flex: 1;
			min-width: 0;
			resize: vertical;
			font: inherit;
		}

		.summary, .trouble {
			margin: 0;
			font-size: 0.85em;
			color: ${colors.alpha(colors.white, 0.6)};
		}

		.light {
			flex: none;
			width: 8px;
			height: 8px;
			border-radius: 50%;
			background: ${colors.alpha(colors.white, 0.25)};
		}

		.watch.on .light {
			background: ${colors.light(colors.green)};
		}

		.trouble {
			padding: 0 ${space.md} ${space.sm};
			color: ${colors.orange};
			overflow-wrap: anywhere;
		}

		.details {
			padding: ${space.sm} ${space.md} ${space.md};
			border-top: 1px solid ${colors.alpha(colors.white, 0.1)};
		}

		[hidden] {
			display: none !important;
		}
	`,
);

export default class WatchList extends Sheet {
	build() {
		this.rows = new Map();
		this.said = element('p', 'trouble');
		this.said.hidden = true;
		this.elem.append(this.said, this.describer());
	}

	// A new watch, said in a few words: a session writes it with the person, and it's listed here once it has
	describer() {
		const form = element('form', 'describer');
		const text = Object.assign(element('textarea'), {
			rows: 2,
			placeholder: 'Describe a new watch: what to look at, how often, and what should reach you',
		});
		const create = element('button', '', 'Create');

		text.setAttribute('aria-label', 'Describe a new watch');
		text.addEventListener('keydown', event => {
			if (!sendsOnEnter(event)) return;
			event.preventDefault();
			form.requestSubmit();
		});
		form.append(text, create);
		form.addEventListener('submit', async event => {
			event.preventDefault();
			if (!text.value.trim()) return text.focus();
			if (create.disabled) return;
			create.disabled = true;

			const started = await describeWatch(text.value).finally(() => (create.disabled = false));

			if (!started.response?.ok)
				return new Notify({ intent: 'danger', content: `The new watch could not be started: ${refusal(started)}.` });
			text.value = '';
			this.options.onStarted(started.body.id);
		});

		return form;
	}

	showing() {
		return this.elem.isConnected && !this.elem.hidden;
	}

	async refresh() {
		const { watches = [], why } = await readWatches();

		clearTimeout(this.again);
		// Read again every half minute while it shows
		this.again = setTimeout(() => this.showing() && this.refresh(), REFRESH_MS);
		this.said.hidden = !why;
		if (why) return void (this.said.textContent = `Could not read the watches: ${why}.`);

		// A folder named as a built-in watch is listed too, saying it needs another name
		const keyOf = watch => `${watch.builtIn ? 'built in' : 'defined'} ${watch.name}`;

		for (const [key, { node }] of this.rows)
			if (!watches.some(watch => keyOf(watch) === key)) {
				node.remove();
				this.rows.delete(key);
			}
		for (const watch of watches) {
			if (!this.rows.has(keyOf(watch))) this.rows.set(keyOf(watch), this.row());

			const row = this.rows.get(keyOf(watch));

			row.show(watch);
			if (!row.node.parentNode) this.elem.lastChild.before(row.node);
		}
	}

	row() {
		const node = element('div', 'watch');
		const bar = element('div', 'row');
		const title = element('strong');
		const summary = element('span', 'summary');
		const words = element('span', 'words');
		const troubles = element('div');
		const actions = element('span', 'actions');
		const details = new WatchDetails({ addClass: ['details'], changed: () => this.refresh() });
		const chevron = icon('chevron-right');
		const opener = button(
			'',
			() => {
				details.elem.hidden = !details.elem.hidden;
				opener.setAttribute('aria-expanded', String(!details.elem.hidden));
				chevron.className = `fa-solid fa-chevron-${details.elem.hidden ? 'right' : 'down'}`;
			},
			{ className: 'variant-flat opener' },
		);
		let turning = false;
		const turn = (watch, on) => async () => {
			if (turning) return;
			turning = true;
			for (const each of actions.children) each.disabled = true;
			await turnWatch(watch, on);
			turning = false;
			await this.refresh();
		};

		details.elem.hidden = true;
		opener.setAttribute('aria-expanded', 'false');
		words.append(title, summary);
		opener.append(chevron, element('span', 'light'), words);
		bar.append(opener, actions);
		node.append(bar, troubles, details.elem);

		return {
			node,
			show: watch => {
				node.classList.toggle('on', watch.on);
				title.textContent = watch.title;
				summary.textContent = [summaryOf(watch), watch.on && watch.readAt && `read ${relativeTime(watch.readAt)}`]
					.filter(Boolean)
					.join(' · ');
				troubles.replaceChildren(...troublesOf(watch).map(trouble => element('p', 'trouble', trouble)));
				details.show(watch);
				if (turning) return;
				actions.replaceChildren(
					...(watch.session && !watch.sessionGone
						? [
								button('', () => this.options.openSession(watch.session), {
									icon: 'terminal',
									title: watch.on ? 'Open its session' : 'Open its last session',
									className: 'icon-only variant-flat',
								}),
							]
						: []),
					...(watch.on && watch.sessionGone ? [button('New session', turn(watch, true))] : []),
					// One whose definition can't be read has nothing to turn on
					...(watch.on || watch.builtIn || !watch.error
						? [
								button(watch.on ? 'Turn off' : 'Turn on', turn(watch, !watch.on), {
									className: watch.on ? 'variant-flat turn' : 'turn',
								}),
							]
						: []),
				);
			},
		};
	}
}
