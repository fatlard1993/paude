// What each of a session's panels is called wherever it's offered: the session page's buttons and phone menu, a
// project's page, and the universe's dock tabs and session menu. The label is the one word on a button or tab; `about`
// is what the panel holds, after a colon in a tooltip.
export const PANELS = {
	terminal: { label: 'Terminal', about: "the session's own screen, live", icon: 'display' },
	git: { label: 'Git', about: 'changes, history, branches', icon: 'code-branch' },
	files: { label: 'Files', about: "the project's files, to read, edit and compare", icon: 'folder-tree' },
	notes: { label: 'Chat', about: 'messages, and comments on the code', icon: 'comments' },
	people: { label: 'People', about: 'who is invited here, and inviting someone', icon: 'user-plus' },
	tasks: {
		label: 'Tasks',
		about: "the project's checks, tests and scripts, and what they found wrong",
		icon: 'list-check',
	},
	running: {
		label: 'Running',
		about: 'its servers, with the ports they serve on, and its other processes',
		icon: 'server',
	},
	activity: { label: 'Activity', about: 'what Claude did, turn by turn', icon: 'clock-rotate-left' },
	artifacts: {
		label: 'Artifacts',
		about: 'the screenshots, pages, scripts and data made along the way',
		icon: 'shapes',
	},
	decisions: {
		label: 'Decisions',
		about: "what was settled here, and what isn't recorded anywhere",
		icon: 'scale-balanced',
	},
	links: { label: 'Links', about: 'the docs, tickets, repos and servers that came up', icon: 'link' },
	watch: { label: 'Watch', about: 'what the watch this session keeps reads, found and handed it', icon: 'binoculars' },
	shares: { label: 'Shared', about: 'services this session runs, files and sites', icon: 'share-nodes' },
	shell: { label: 'Shell', about: 'a terminal in this folder that ends when you close it', icon: 'terminal' },
	arcade: {
		label: 'Arcade',
		about: 'the talk with Claude as the arcade has it: big, read aloud, answered by tapping or talking',
		icon: 'gamepad',
	},
	game: {
		label: 'Output',
		about: 'what this session makes, live: the page it serves, or else what it changed',
		icon: 'play',
	},
};

// Panels that share one button and one place, each one's title in its bar a switch to the others: `label` is the
// button's, and each member's `section` its name within the group
export const GROUPS = {
	tasks: {
		label: 'Tasks',
		about: "the project's checks and tests, what's running, and what this session shares",
		icon: 'list-check',
		members: { tasks: 'Checks', running: 'Running', shares: 'Shared' },
	},
	made: {
		label: 'Made',
		about: 'what was made along the way, and the links that came up',
		icon: 'shapes',
		members: { artifacts: 'Artifacts', links: 'Links' },
	},
	record: {
		label: 'Record',
		about: 'what Claude did turn by turn, and what was settled',
		icon: 'clock-rotate-left',
		members: { activity: 'Turns', decisions: 'Decisions' },
	},
};

export const groupOf = key => Object.keys(GROUPS).find(group => key in GROUPS[group].members) ?? null;

// The members of `key`'s group the viewer has (`present`, the panel keys offered), in the group's order: `key` alone
// when it's in none
export const sectionsOf = (key, present) => {
	const group = GROUPS[groupOf(key)];

	return group ? Object.keys(group.members).filter(member => member === key || present.includes(member)) : [key];
};

// What a button or tab opening `key` is called: its group's name where the viewer has more of it than this one
const named = (key, present) => (sectionsOf(key, present).length > 1 ? GROUPS[groupOf(key)] : PANELS[key]);

// A tooltip: the label, then what it holds. The phone menu takes the label back from before the colon.
export const panelTitle = (key, present = Object.keys(PANELS)) =>
	`${named(key, present).label}: ${named(key, present).about}`;

export const panelLabel = (key, present = Object.keys(PANELS)) => named(key, present).label;

export const panelIcon = (key, present = Object.keys(PANELS)) => named(key, present).icon;
