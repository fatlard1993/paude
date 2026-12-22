import { canBrowse, canType, identity } from '../identity';
import { groupOf, panelIcon, panelLabel, panelTitle, sectionsOf } from '../Terminal/panels';

// What can be done to a session from the universe without leaving it, each the session page's own panel under the
// same name: its key, its hotkey, and whether the viewer's role allows it
export const VERBS = [
	// Its own terminal, while it has one running here
	{ key: 'terminal', hotkey: 't', allowed: () => true },
	{ key: 'git', hotkey: 'g', allowed: canBrowse },
	{ key: 'files', hotkey: 'f', allowed: canBrowse },
	{ key: 'notes', hotkey: 'c', allowed: () => true },
	{ key: 'people', hotkey: 'u', allowed: () => Boolean(identity()?.owner) },
	{ key: 'tasks', hotkey: 'k', allowed: canBrowse },
	{ key: 'running', hotkey: 'j', allowed: canBrowse },
	{ key: 'shares', hotkey: 'p', allowed: () => true },
	{ key: 'artifacts', hotkey: 'm', allowed: canBrowse },
	{ key: 'links', hotkey: 'l', allowed: canBrowse },
	{ key: 'activity', hotkey: 'a', allowed: canBrowse },
	{ key: 'decisions', hotkey: 'd', allowed: canBrowse },
	// A watch's session: its watch, as paude runs it
	{ key: 'watch', hotkey: 'b', allowed: () => Boolean(identity()?.owner) },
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
