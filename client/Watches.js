import { View } from '@vanilla-bean/components';

import { Bar, ghostButton } from './Bar';
import { breadcrumbs } from './Breadcrumbs';
import { Scroll } from './Layout';
import { updateTabTitle } from './tabTitle';
import WatchList from './WatchList';

const openSession = id => (window.location.hash = `#/sessions/${id}`);

export default class Watches extends View {
	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({ appendTo: bar, current: 'Watches', addCleanup: (name, stop) => this.addCleanup(name, stop) });
		ghostButton(bar, { icon: 'rotate-right', title: 'Read them again', onPress: () => list.refresh() });

		const list = new WatchList({
			appendTo: new Scroll({ appendTo: this }),
			openSession,
			onStarted: openSession,
		});

		updateTabTitle({ page: 'Watches' });
		this.addCleanup('tabTitle', () => updateTabTitle({ page: '' }));
		list.refresh();
	}
}
