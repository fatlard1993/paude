import { Notify } from '@vanilla-bean/components';

import {
	answerDecision,
	dismissDecision,
	getArtifacts,
	getDecisions,
	getLinks,
	markLink,
	writeDownDecision,
} from '../api';
import { canBrowse, canNote, canType, identity } from '../identity';
import { button, element } from '../dom';
import ArcadeGame from '../Arcade/ArcadeGame';
import ArcadeTalk from '../Arcade/ArcadeTalk';
import { NOTE_TYPES } from '../../shared/protocol';
import attach from '../Terminal/attach';
import ActivityPanel from '../Terminal/ActivityPanel';
import ArtifactsPanel from '../Terminal/ArtifactsPanel';
import DecisionsPanel from '../Terminal/DecisionsPanel';
import FilesPanel from '../Terminal/FilesPanel';
import GitPanel from '../Terminal/GitPanel';
import LinksPanel from '../Terminal/LinksPanel';
import NotesPanel from '../Terminal/NotesPanel';
import { groupOf, panelIcon, panelLabel, panelTitle, sectionsOf } from '../Terminal/panels';
import { groupSwitch } from '../Terminal/groupSwitch';
import PeoplePanel from '../Terminal/PeoplePanel';
import SharesPanel from '../Terminal/SharesPanel';
import SideShell from '../Terminal/SideShell';
import TasksPanel from '../Terminal/TasksPanel';
import WatchPanel from '../Terminal/WatchPanel';
import TerminalPanel from './console';
import { heading } from './replyCard';

// What can be done to a session from the universe without leaving it, each the session page's own panel under the
// same name: its key, its hotkey, and whether the viewer's role allows it
export const VERBS = [
	// Its own terminal, while it has one running here
	{ key: 'terminal', hotkey: 't', allowed: () => true },
	{ key: 'git', hotkey: 'g', allowed: canBrowse },
	{ key: 'files', hotkey: 'f', allowed: canBrowse },
	{ key: 'notes', hotkey: 'c', allowed: () => true },
	{ key: 'people', hotkey: 'w', allowed: () => Boolean(identity()?.owner) },
	{ key: 'tasks', hotkey: 'k', allowed: canBrowse },
	{ key: 'running', hotkey: 'j', allowed: canBrowse },
	{ key: 'shares', hotkey: 'p', allowed: () => true },
	{ key: 'artifacts', hotkey: 'm', allowed: canBrowse },
	{ key: 'links', hotkey: 'l', allowed: canBrowse },
	{ key: 'activity', hotkey: 'a', allowed: canBrowse },
	{ key: 'decisions', hotkey: 'd', allowed: canBrowse },
	// A watch's session: its watch, as paude runs it
	{ key: 'watch', hotkey: 'o', allowed: () => Boolean(identity()?.owner) },
	{ key: 'shell', hotkey: 's', allowed: canType },
	// The session as the arcade has it: the talk, and the game it builds
	{ key: 'arcade', hotkey: 'e', allowed: () => true },
	{ key: 'game', hotkey: 'v', allowed: () => true },
];

// The arcade's panels, for a session that is one (a game built by tapping and talking)
export const ARCADE_VERBS = ['arcade', 'game'];

// The verbs for `session` as the viewer may have them: the arcade's talk only for a session that is one, its Output for
// any, and for a guest invited to play the arcade's alone, since the rest is the owner's; the terminal only while
// the session's live
const offered = (key, session) => {
	if (identity()?.role === 'play' || identity()?.view === 'arcade')
		return ARCADE_VERBS.includes(key) && Boolean(session.arcade);

	if (key === 'watch') return Boolean(session.watch);

	return key !== 'arcade' || Boolean(session.arcade);
};

export const verbsFor = (session, { live = false } = {}) =>
	VERBS.filter(({ key, allowed }) => allowed() && (key !== 'terminal' || live) && offered(key, session));

// One tab or command for each panel, or for each group of them, under the group's name and its first panel's hotkey
export const tabsFor = verbs => {
	const keys = verbs.map(({ key }) => key);

	return verbs
		.filter(({ key }) => sectionsOf(key, keys)[0] === key)
		.map(verb => ({
			...verb,
			tab: groupOf(verb.key) ?? verb.key,
			label: panelLabel(verb.key, keys),
			icon: panelIcon(verb.key, keys),
			title: panelTitle(verb.key, keys),
		}));
};

// A session's panels docked beside the universe, one showing at a time, each built when first wanted and wired to the
// others as on the session page; the chat on a connection of its own
export const dockCard = ({ session, live = false, open = 'git', onOpen, onClose, onForked }) => {
	const card = element('div', 'dock');
	const tabs = element('div', 'tabs');
	const body = element('div', 'body');
	const panels = new Map();
	// Another paude's session's panels reach it through this paude, its side shell's socket among them
	const { remote } = session.engine;
	const verbs = verbsFor(session, { live });
	const keys = verbs.map(({ key }) => key);
	// The section last shown in each group, which its tab opens again
	const lastSection = {};
	let connection;
	let showing;

	const head = heading(
		session.title || session.project || 'A new session',
		[session.project, session.engine.name].filter(Boolean).join(' · '),
		onClose,
		{
			close: 'Close',
			buttons: [
				button('', onOpen, {
					icon: 'up-right-from-square',
					title: 'Open the session',
					className: 'icon-only variant-flat',
				}),
			],
		},
	);
	for (const { key, tab: name, label, icon, title, hotkey } of tabsFor(verbs)) {
		const tab = button(element('span', 'label', label), () => card.show(lastSection[name] ?? key), {
			icon,
			className: 'variant-flat',
			title: `${title} (${hotkey})`,
		});

		tab.dataset.verb = name;
		tabs.append(tab);
	}
	card.append(head, tabs, body);

	// Text for Claude's prompt, pasted rather than typed so it lands as one paste and nothing is sent
	const attachToPrompt = text => {
		if (!canType() || !connected().send({ type: 'input', data: `\x1b[200~${text}\x1b[201~` })) {
			new Notify({ intent: 'warning', content: 'Not attached: not connected to the session.' });

			return false;
		}
		new Notify({ intent: 'success', content: 'Added to the prompt', timeout: 1500 });

		return true;
	};

	const connected = () => {
		connection ??= attach(session.id, {
			...(remote && { url: `${window.location.origin}/api/remotes/at/${encodeURIComponent(remote.url)}` }),
			hello: () => ({ kind: 'web', label: 'universe' }),
			onOutput: () => {},
			onMessage: message => {
				if (NOTE_TYPES.includes(message.type)) panels.get('notes')?.receive(message);
				else if (message.type === 'runs') for (const key of ['tasks', 'running']) panels.get(key)?.refresh();
				else if (message.type === 'shares') panels.get('shares')?.refresh();
			},
			onState: () => {},
		});

		return connection;
	};

	const common = key => ({
		appendTo: body,
		sessionId: session.id,
		place: session.id,
		close: onClose,
		addClass: ['docked', key],
	});
	const make = {
		git: () =>
			new GitPanel({
				...common('git'),
				openDiff: source => card.show('files').openDiffSet(source),
				changed: () => panels.get('files')?.changesMayHaveChanged(),
				showComments: () => card.show('notes').showTab('comments'),
			}),
		files: () =>
			new FilesPanel({
				...common('files'),
				setFullscreen: () => {},
				attach: attachToPrompt,
				comment: ({ quote, anchor }) => card.show('notes').startComment(quote, anchor),
				commentsOn: (path, options) => panel('notes').commentsOn(path, options),
				showComment: commentId => card.show('notes').showComment(commentId),
			}),
		notes: () =>
			new NotesPanel({
				...common('notes'),
				send: message => canNote() && Boolean(connected().send(message)),
				// To where a quote is in the terminal, when there's one to open
				jump: quote => verbs.some(({ key }) => key === 'terminal') && card.show('terminal').jumpTo(quote),
				openComment: comment => card.show('files').openComment(comment),
				attach: attachToPrompt,
				commentsChanged: () => panels.get('files')?.commentsChanged(),
				commentActions: () => [],
				reveal: () => card.show('notes'),
				announce: () => {},
				showUnread: () => {},
			}),
		running: () =>
			new TasksPanel({
				...common('running'),
				addClass: ['docked', 'tasks'],
				sections: ['running'],
				openFile: () => {},
				attach: attachToPrompt,
			}),
		tasks: () =>
			new TasksPanel({
				...common('tasks'),
				addClass: ['docked', 'tasks'],
				sections: ['checks'],
				openFile: (path, line) => card.show('files').open(path, line),
				attach: attachToPrompt,
			}),
		activity: () =>
			new ActivityPanel({
				...common('activity'),
				openDiff: source => card.show('files').openDiffSet(source),
				openFile: (path, line) => card.show('files').open(path, line),
			}),
		artifacts: () =>
			new ArtifactsPanel({
				...common('artifacts'),
				load: () => getArtifacts(session.id),
				openFile: (path, options) => card.show('files').open(path, undefined, undefined, options),
			}),
		decisions: () =>
			new DecisionsPanel({
				...common('decisions'),
				load: () => getDecisions(session.id),
				dismiss: id => dismissDecision(session.id, id),
				writeDown: id => writeDownDecision(session.id, id),
				answer: (id, answer) => answerDecision(session.id, id, answer),
			}),
		links: () =>
			new LinksPanel({
				...common('links'),
				load: () => getLinks(session.id),
				mark: (url, change) => markLink(session.id, url, change),
			}),
		terminal: () =>
			new TerminalPanel({
				...common('terminal'),
				session,
				openFile: (path, line, lastLine) => card.show('files').open(path, line, lastLine),
				comment: quote => card.show('notes').startComment(quote),
				...(verbs.some(({ key }) => key === 'shell') && { toShell: text => card.show('shell').paste(text) }),
				onForked,
			}),
		shares: () => new SharesPanel({ ...common('shares') }),
		watch: () => new WatchPanel({ ...common('watch'), watch: session.watch, remote: remote?.url }),
		people: () => new PeoplePanel({ ...common('people') }),
		arcade: () => new ArcadeTalk({ ...common('arcade') }),
		game: () => new ArcadeGame({ ...common('game'), keepRunning: Boolean(session.arcade) }),
		shell: () =>
			new SideShell({
				...common('shell'),
				attach: attachToPrompt,
				ended: why => why && new Notify({ intent: 'warning', content: why }),
			}),
	};

	const panel = key => {
		if (!panels.has(key)) {
			panels.set(key, make[key]());
			panels.get(key).elem.hidden = key !== showing;
			groupSwitch(panels.get(key), key, keys, each => card.show(each));
			if (key === 'notes') connected();
		}

		return panels.get(key);
	};

	card.show = key => {
		const shown = panel(key);

		if (showing !== key) {
			for (const [other, { elem }] of panels) elem.hidden = other !== key;
			for (const tab of tabs.children) tab.classList.toggle('active', tab.dataset.verb === (groupOf(key) ?? key));
			if (groupOf(key)) lastSection[groupOf(key)] = key;
			if (showing === 'shell') panels.get('shell')?.stop();
			showing = key;
			// Its own width again away from the terminal, which sizes the dock to itself
			if (key !== 'terminal' && card.dataset.sized !== 'true') card.style.width = '';
			if (key === 'notes') shown.showTab(shown.tab);
			else if (key === 'shell' || key === 'terminal') shown.start();
			else shown.refresh?.();
		}

		return shown;
	};

	card.opened = () => card.show(verbs.some(({ key }) => key === open) ? open : verbs[0].key);

	card.dispose = () => {
		for (const shown of panels.values()) {
			shown.stop?.();
			shown.dropEditor?.();
			clearTimeout(shown.again);
			shown.elem.remove();
		}
		connection?.close();
	};

	return card;
};
