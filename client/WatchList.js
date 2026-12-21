import { Component, Notify, styled } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import { describeWatch } from './api';
import { button, element, icon, sendsOnEnter } from './dom';
import WatchDetails, { readWatches, refusal, turnWatch } from './WatchDetails';
import { summaryOf, troublesOf } from './watchWords';

// Every watch there is to turn on, those built in and those defined, on each paude you use: under its machine's name, a
// row each, opening to what it found and its settings. On a page of its own from home, and a pane in the universe.
// `machines()` gives them, { name, url } with no url for this one. `openSession` is given a watch's session's id and
// its machine, and `onStarted` those of the session a described watch is written in.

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

		.machine {
			display: flex;
			flex-direction: column;
			gap: ${space.sm};
		}

		.machine h2 {
			margin: ${space.sm} 0 0;
			font-size: 1em;
		}

		.machine > .trouble {
			padding: 0;
		}

		.describer {
			flex-wrap: wrap;
			display: flex;
			align-items: flex-end;
			gap: ${space.sm};
		}

		.describer select {
			width: auto;
			margin-left: auto;
		}

		.describer select[hidden] + button {
			margin-left: auto;
		}

		.describer textarea {
			flex: 1 1 100%;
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
		this.groups = new Map();
		this.machines = [];
		this.elem.append(this.describer());
	}

	// A new watch, said in a few words: a session writes it with the person, and it's listed here once it has
	describer() {
		const form = element('form', 'describer');
		const text = Object.assign(element('textarea'), {
			rows: 2,
			placeholder: 'Describe a new watch: what to look at, how often, and what should reach you',
		});
		const create = element('button', '', 'Create');

		this.where = element('select');
		this.where.setAttribute('aria-label', 'Machine to watch from');

		text.setAttribute('aria-label', 'Describe a new watch');
		text.addEventListener('keydown', event => {
			if (!sendsOnEnter(event)) return;
			event.preventDefault();
			form.requestSubmit();
		});
		form.append(text, this.where, create);
		form.addEventListener('submit', async event => {
			event.preventDefault();
			if (!text.value.trim()) return text.focus();
			if (create.disabled) return;
			create.disabled = true;

			const machine = this.machines.find(({ url }) => (url ?? '') === this.where.value);
			const started = await describeWatch(text.value, machine.url).finally(() => (create.disabled = false));

			if (!started.response?.ok)
				return new Notify({
					intent: 'danger',
					content: `The new watch could not be started on ${machine.name}: ${refusal(started)}.`,
				});
			text.value = '';
			this.options.onStarted(started.body.id, machine);
		});

		return form;
	}

	showing() {
		return this.elem.isConnected && !this.elem.hidden;
	}

	async refresh() {
		this.machines = await this.options.machines();
		this.offer();

		for (const [url, { node }] of this.groups)
			if (!this.machines.some(machine => machine.url === url)) {
				node.remove();
				this.groups.delete(url);
			}
		for (const machine of this.machines)
			if (!this.groups.has(machine.url)) {
				const group = this.group(machine);

				this.groups.set(machine.url, group);
				this.elem.lastChild.before(group.node);
			}
		// Each drawn as it answers, so one that's slow or away holds up no other
		await Promise.all([...this.groups.values()].map(group => group.refresh()));
		clearTimeout(this.again);
		// Read again every half minute while it shows
		this.again = setTimeout(() => this.showing() && this.refresh(), REFRESH_MS);
	}

	// The machines a new watch can be on, the one picked kept
	offer() {
		const picked = this.where.value;
		const options = this.machines.map(({ name, url }) =>
			Object.assign(element('option', '', `on ${name}`), { value: url ?? '' }),
		);

		this.where.hidden = options.length < 2;
		this.where.replaceChildren(...options);
		if (options.some(({ value }) => value === picked)) this.where.value = picked;
	}

	// One machine's watches, under its name
	group(machine) {
		const node = element('section', 'machine');
		const said = element('p', 'trouble', 'Reading its watches...');
		const rows = new Map();
		// A folder named as a built-in watch is listed too, saying it needs another name
		const keyOf = watch => `${watch.builtIn ? 'built in' : 'defined'} ${watch.name}`;
		const refresh = async () => {
			const { watches = [], why } = await readWatches(machine.url);
			const older = !why && !watches.some(({ builtIn }) => builtIn);

			said.hidden = !why && !older;
			said.textContent = why
				? `Could not read its watches: ${why}.`
				: 'Its paude is too old to watch your pull requests and reviews: update it first.';
			if (why) return;

			for (const [key, row] of rows)
				if (!watches.some(watch => keyOf(watch) === key)) {
					row.node.remove();
					rows.delete(key);
				}
			for (const watch of watches) {
				if (!rows.has(keyOf(watch))) {
					rows.set(keyOf(watch), this.row(machine, refresh));
					node.append(rows.get(keyOf(watch)).node);
				}
				rows.get(keyOf(watch)).show(watch);
			}
		};

		if (this.machines.length > 1 || machine.url) node.append(element('h2', '', machine.name));
		node.append(said);

		return { node, refresh };
	}

	row(machine, refresh) {
		const node = element('div', 'watch');
		const bar = element('div', 'row');
		const title = element('strong');
		const summary = element('span', 'summary');
		const words = element('span', 'words');
		const troubles = element('div');
		const actions = element('span', 'actions');
		const details = new WatchDetails({ addClass: ['details'], remote: machine.url, changed: refresh });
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
			await turnWatch(watch, on, machine.url);
			turning = false;
			await refresh();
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
								button('', () => this.options.openSession(watch.session, machine), {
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
