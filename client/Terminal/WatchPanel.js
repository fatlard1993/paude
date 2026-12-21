import { styled } from '@vanilla-bean/components';

import { button, closeButton, element } from '../dom';
import WatchDetails, { readWatches, turnWatch } from '../WatchDetails';
import { summaryOf, troublesOf } from '../watchWords';
import Panel from './GitPanel.styles';

// A watch, beside its session: most of what it does never reaches Claude, so this is where it shows, as it does in the
// list of watches. `watch` names which; `remote` the address of the paude it's on when that's another;
// `close` gives it a close button.

const REFRESH_MS = 30 * 1000;

const Sheet = styled(
	Panel,
	({ colors, space }) => `
		.body {
			gap: ${space.md};
			padding: ${space.md};
		}

		.lead, .trouble {
			margin: 0;
		}

		.trouble {
			color: ${colors.orange};
			overflow-wrap: anywhere;
		}
	`,
);

export default class WatchPanel extends Sheet {
	build() {
		this.title = element('span', 'branch', 'Watch');
		this.switch = button('', () => this.toggle(), { className: 'icon-only', icon: 'power-off' });
		this.body = element('div', 'body');
		this.lead = element('p', 'lead');
		this.troubles = element('div');
		this.details = new WatchDetails({ remote: this.options.remote, changed: () => this.refresh() });
		this.body.append(this.lead, this.troubles, this.details.elem);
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

	async refresh() {
		const { watches, why } = await readWatches(this.options.remote);
		const watch = watches?.find(({ name }) => name === this.options.watch);

		clearTimeout(this.again);
		// Read again every half minute while it shows
		this.again = setTimeout(() => this.showing() && this.refresh(), REFRESH_MS);
		this.details.elem.hidden = !watch;
		this.switch.disabled = !watch;
		if (!watch) {
			this.lead.textContent = why ? `Could not read the watch: ${why}.` : 'This watch is no longer defined.';
			this.troubles.replaceChildren();

			return;
		}
		this.watch = watch;
		this.title.textContent = watch.title;
		this.switch.title = watch.on ? 'Turn the watch off' : 'Turn the watch on';
		this.switch.classList.toggle('on', watch.on);
		this.lead.textContent = summaryOf(watch);
		this.troubles.replaceChildren(...troublesOf(watch).map(trouble => element('p', 'trouble', trouble)));
		this.details.show(watch);
	}

	showing() {
		return this.elem.isConnected && !this.elem.hidden && (!this.options.close || this.elem.classList.contains('open'));
	}

	async toggle() {
		if (this.switching || !this.watch) return;
		this.switching = true;
		await turnWatch(this.watch, !this.watch.on, this.options.remote).finally(() => (this.switching = false));
		await this.refresh();
	}
}
