import { View } from '@vanilla-bean/components';

import { getRemotes } from './api';
import { Bar, ghostButton } from './Bar';
import { breadcrumbs } from './Breadcrumbs';
import { identity, serverName } from './identity';
import { Scroll } from './Layout';
import { openSessionOn } from './openSession';
import { updateTabTitle } from './tabTitle';
import WatchList from './WatchList';

// This paude, and each other this machine is logged into
const machinesUsed = async () => {
	const { body } = identity()?.remotes ? await getRemotes() : {};

	return [{ name: serverName() ?? 'this machine' }, ...(body ?? []).map(({ name, url }) => ({ name, url }))];
};

export default class Watches extends View {
	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({ appendTo: bar, current: 'Watches', addCleanup: (name, stop) => this.addCleanup(name, stop) });
		ghostButton(bar, { icon: 'rotate-right', title: 'Read them again', onPress: () => list.refresh() });

		let machines;
		const list = new WatchList({
			appendTo: new Scroll({ appendTo: this }),
			// Which there are is asked once; whether each answers, on every reading
			machines: () => (machines ??= machinesUsed()),
			openSession: openSessionOn,
			onStarted: openSessionOn,
		});

		updateTabTitle({ page: 'Watches' });
		this.addCleanup('tabTitle', () => updateTabTitle({ page: '' }));
		list.refresh();
	}
}
