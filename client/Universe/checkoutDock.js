import { button, element } from '../dom';
import FilesPanel from '../Terminal/FilesPanel';
import GitPanel from '../Terminal/GitPanel';
import { PANELS, panelTitle } from '../Terminal/panels';
import { heading } from './replyCard';

// What a checkout's sidebar holds when no session works in it: its git, and its files for the diffs git opens
const CHECKOUT_VERBS = [
	{ key: 'git', hotkey: 'g' },
	{ key: 'files', hotkey: 'f' },
].map(verb => ({ ...verb, label: PANELS[verb.key].label, icon: PANELS[verb.key].icon, title: panelTitle(verb.key) }));

// Where a project's checkout is, to its paude: the project, and a worktree beside its first checkout by its path
export const checkoutPlace = ({ project, root, worktree }) => ({ project, ...(worktree && { checkout: root }) });

// A checkout's git and files docked beside the universe, as its project's page has them: for a pod no session works in
export const checkoutDock = ({ checkout, open = 'git', onClose }) => {
	const card = element('div', 'dock');
	const tabs = element('div', 'tabs');
	const body = element('div', 'body');
	const panels = new Map();
	const place = checkoutPlace(checkout);
	let showing;

	for (const { key, label, hotkey, icon, title } of CHECKOUT_VERBS) {
		const tab = button(label, () => card.show(key), { icon, className: 'variant-flat', title: `${title} (${hotkey})` });

		tab.dataset.verb = key;
		tabs.append(tab);
	}
	card.append(
		heading(
			checkout.project,
			[checkout.branch, checkout.worktree && checkout.root].filter(Boolean).join(' · '),
			onClose,
			{
				close: 'Close',
			},
		),
		tabs,
		body,
	);

	const common = key => ({ appendTo: body, place, close: onClose, addClass: ['docked', key] });
	const make = {
		git: () =>
			new GitPanel({
				...common('git'),
				openDiff: source => card.show('files').openDiffSet(source),
				changed: () => panels.get('files')?.changesMayHaveChanged(),
			}),
		files: () => new FilesPanel({ ...common('files'), setFullscreen: () => {} }),
	};

	card.show = key => {
		if (!panels.has(key)) panels.set(key, make[key]());

		const shown = panels.get(key);

		if (showing !== key) {
			for (const [other, { elem }] of panels) elem.hidden = other !== key;
			for (const tab of tabs.children) tab.classList.toggle('active', tab.dataset.verb === key);
			showing = key;
			shown.refresh?.();
		}

		return shown;
	};

	card.opened = () => card.show(open);

	card.dispose = () => {
		for (const shown of panels.values()) {
			shown.dropEditor?.();
			shown.elem.remove();
		}
	};

	return card;
};
