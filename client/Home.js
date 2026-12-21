import { Elem, Notify, SectionLabel, View, styled, theme } from '@vanilla-bean/components';

import { huesApart, tintsOf } from '../shared/hues';
import { byWatchedThenRecent } from '../shared/projects';
import mergedPages from '../shared/mergedPages';
import { matchesFilter } from '../shared/sessionSearch';
import byUrgency from '../shared/urgency';
import { promptPlan } from '../shared/promptPlan';
import {
	addFolder,
	listFolders,
	getProjects,
	remoteBase,
	getRecentSessions,
	getRemoteSessions,
	getRemotes,
	getWatching,
	logout,
	openRemote,
	removeFolder,
	setProjectWatching,
} from './api';
import confirmDialog, { addFolderOrMake } from './confirmDialog';
import { folderPicker } from './folderPicker';
import { identity, serverName } from './identity';
import { hueOf, setServers } from './servers';
import SessionBrowser from './SessionBrowser';
import { bulkActions, sessionMenu } from './sessionActions';
import { breadcrumbs } from './Breadcrumbs';
import { button, element, literal } from './dom';
import { Bar, ghostButton } from './Bar';
import { Empty, Scroll, sessionCard } from './Layout';
import {
	arcadePicker,
	composeBox,
	HOME_PROMPT_KEY,
	placePrompt,
	sendLabel,
	sessionChoices,
	startSessionIn,
} from './PromptHome';
import makersCard from './Arcade/makersCard';
import { watchSession } from './watchSession';

// The project list's last row: pressed, it opens into the folder's path
const AddFolder = styled(
	Elem,
	({ colors, radius, space }) => `
		display: flex;
		align-items: center;
		min-height: 56px;

		.open-form {
			flex: 1;
			align-self: stretch;
			border: 1px dashed ${colors.alpha(colors.white, 0.18)};
			border-radius: ${radius.md};
			color: ${colors.muted};
			font: inherit;
		}

		.open-form:hover {
			border-color: ${colors.alpha(colors.white, 0.35)};
			color: ${colors.white};
		}

		form {
			flex: 1;
			display: none;
			gap: ${space.sm};
		}

		form input {
			flex: 1;
			min-width: 0;
			font-family: ui-monospace, monospace;
		}

		&.open .open-form {
			display: none;
		}

		&.open form {
			display: flex;
			flex-wrap: wrap;
		}

		form .folder-tree {
			flex-basis: 100%;
		}
	`,
);

// What needs you heads the page, in the color of a session asking
const urgent = { color: theme.colors.lighter(theme.colors.warning).toString() };

const List = styled.Component`
	display: flex;
	flex-direction: column;
	gap: ${({ space }) => space.sm};
`;

const hereName = () => serverName() ?? 'this machine';

export default class Home extends View {
	constructor(options) {
		const refresh = () => this.load();

		super({
			...options,
			onConnected: () => {
				window.addEventListener('focus', refresh);
				this.addCleanup('focus', () => window.removeEventListener('focus', refresh));
			},
		});
	}

	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({ appendTo: bar, addCleanup: (name, stop) => this.addCleanup(name, stop) });
		ghostButton(bar, {
			icon: 'rocket',
			title: 'Universe: each paude a planet, each running session an alien at work on it',
			onPress: () => (window.location.hash = '#/universe'),
		});
		ghostButton(bar, {
			icon: 'chart-simple',
			title: 'Signals: how deleted sessions ended, what went still open, and what the sweep holds',
			onPress: () => (window.location.hash = '#/signals'),
		});
		ghostButton(bar, {
			icon: 'code-pull-request',
			title: "Watch: your pull requests and the reviews asked of you, in the watch's session",
			onPress: async () => {
				const id = await watchSession();

				if (id) window.location.hash = `#/sessions/${id}`;
			},
		});
		ghostButton(bar, { icon: 'right-from-bracket', title: 'Log out', onPress: () => this.logout() });

		const scroll = new Scroll({ appendTo: this });

		this.promptBox(scroll);
		this.needsTitle = new SectionLabel({
			appendTo: scroll,
			textContent: 'Needs you',
			style: { ...urgent, display: 'none' },
		});
		this.needs = new List({ appendTo: scroll });
		this.watchingTitle = new SectionLabel({
			appendTo: scroll,
			textContent: 'Watching: running, or with news',
			style: { display: 'none' },
		});
		this.watching = new List({ appendTo: scroll });
		this.unreachable = new List({ appendTo: scroll });
		new SectionLabel({ appendTo: scroll, textContent: 'Sessions' });

		this.fetchSessions = this.sessionsFrom([]);
		this.adder = this.addFolderCard();
		this.sessions = new SessionBrowser({
			appendTo: scroll,
			key: 'paude.home',
			placeholder: 'Find a session in any project: its name, first prompt, project or branch',
			empty: 'Nothing yet. Add a folder as a project, or type above to start.',
			fetchPage: searchParameters => this.fetchSessions(searchParameters),
			renderCard: (session, appendTo, options) => this.card(session, appendTo, options),
			bulk: sessions => bulkActions(sessions, () => this.load()),
			projects: () => this.projectList(),
			fetchProject: (project, page) => this.projectSessions(project, page),
			extra: [this.adder],
			always: identity()?.owner ? [makersCard()] : [],
		});

		this.load();
	}

	// A prompt placed before it's sent: in a conversation it carries on, or a new session in the project that fits
	promptBox(appendTo) {
		const arcade = arcadePicker({ onChange: () => said() });
		// Where it goes, and what a new session there runs on and how long it lasts: all said here with the prompt, so
		// sending it asks nothing again. With no project said, paude finds where it goes.
		const where = Object.assign(element('select', 'choice'), { title: 'Where it goes' });

		where.setAttribute('aria-label', 'Where it goes');
		const session = sessionChoices();
		const asked = () => ({
			prompt: prompt.value.trim(),
			project: where.value || undefined,
			arcade: arcade.value(),
			...session.value(),
		});
		const find = () => placePrompt({ ...asked(), onSent: sent });
		const { prompt, sent, options, buttons } = composeBox({
			appendTo,
			placeholder: 'What should Claude do? Pick a project to start a session in, or let paude find where it goes',
			actions: [
				{
					label: 'Find a session for it',
					title: 'Carry it on in a session already going there, if one fits, instead of starting a new one',
					onPress: find,
				},
				{
					label: 'Find where it goes',
					onPress: async () => {
						if (promptPlan(asked()).does !== 'start') return find();
						if (!asked().prompt) return new Notify({ intent: 'warning', content: 'Say what Claude should do first' });
						if (await startSessionIn(asked())) sent();
					},
				},
			],
			keep: HOME_PROMPT_KEY,
		});
		const said = () => {
			buttons[0].style.display = where.value ? '' : 'none';
			buttons[1].querySelector('.label').textContent = sendLabel(asked());
		};

		where.append(Object.assign(element('option', '', 'Let paude find the project'), { value: '' }));
		where.addEventListener('change', said);
		getProjects().then(({ body }) => {
			for (const { name } of [...(body ?? [])].sort((a, b) => a.name.localeCompare(b.name)))
				where.append(Object.assign(element('option', '', name), { value: name }));
		});
		options.append(where, ...session.nodes, arcade.node);
		said();
	}

	addFolderCard() {
		const card = new AddFolder({});
		const opener = element('button', 'open-form variant-flat', '+ Add a folder');
		const form = element('form');
		const input = literal(element('input'));
		const add = element('button', '', 'Add');
		const close = () => {
			card.elem.classList.remove('open');
			input.value = '';
		};

		input.placeholder = 'Pick a folder below, or type: ~/path/to/it, or ~/path/* for each folder in it';
		input.setAttribute('aria-label', 'Folder to add');

		// What's picked in the tree is what's in the field, until the field is typed in
		let chosen = null;
		const tree = folderPicker({
			list: path => listFolders(path),
			onPick: pick => {
				chosen = pick;
				input.value = pick.path;
			},
		});

		input.addEventListener('input', () => (chosen = null));
		form.append(
			input,
			add,
			button('', close, { icon: 'xmark', title: 'Cancel (Esc)', className: 'icon-only' }),
			tree.elem,
		);
		card.elem.append(opener, form);
		opener.addEventListener('click', () => {
			card.elem.classList.add('open');
			chosen = null;
			tree.load();
			input.focus();
		});
		input.addEventListener('keydown', event => event.key === 'Escape' && close());
		form.addEventListener('submit', async event => {
			event.preventDefault();
			if (!input.value.trim()) return;

			const added = await addFolderOrMake(input.value.trim(), (path, options) => addFolder(path, undefined, options), {
				create: chosen?.create && chosen.path === input.value.trim(),
			});

			if (!added) return;

			const { body, response } = added;

			if (!response?.ok) return new Notify({ intent: 'danger', content: body || 'Could not add that folder.' });

			const { names } = JSON.parse(body);

			close();
			new Notify({
				intent: 'success',
				content: names.length === 1 ? `Added "${names[0]}"` : `Added ${names.length} projects: ${names.join(', ')}`,
				timeout: 4000,
			});
			this.load();
		});

		return card.elem;
	}

	// Logs this browser in on that server and goes there: { sessionId } or { project }
	async openThere(remote, to) {
		const { body, response } = await openRemote(remote.url, to);

		if (response?.ok) window.location.href = body.link;
		else new Notify({ intent: 'danger', content: `Could not reach ${remote.name}.` });
	}

	remoteCard(session) {
		return { server: session.remote.name, onOpen: () => this.openThere(session.remote, { sessionId: session.id }) };
	}

	// With other servers in the lists, every card names its server, this one's too, so they read as one list
	card(session, appendTo, { showProject = true, when } = {}) {
		return sessionCard(session, {
			appendTo,
			showProject,
			when,
			...(session.remote
				? this.remoteCard(session)
				: {
						server: this.otherServers ? hereName() : undefined,
						menu: () => sessionMenu(session, () => this.load()),
					}),
		});
	}

	// This server's sessions and those of the other servers that answered, newest first; one that stops answering
	// partway is left out rather than failing the page
	sessionsFrom(remotes) {
		return mergedPages([
			searchParameters => this.sessionsHere(searchParameters),
			...remotes.map(remote => searchParameters => this.sessionsThere(remote, searchParameters)),
		]);
	}

	async sessionsHere(searchParameters) {
		const { body, response } = await getRecentSessions({ searchParameters });

		return { sessions: body ?? [], total: Number(response?.headers.get('x-total-count') ?? 0) };
	}

	// A server older than the filters answers with everything: they're applied here too
	async sessionsThere(remote, searchParameters) {
		const { body, response } = await getRemoteSessions(remote.url, { searchParameters });

		if (!response?.ok) return { sessions: [], total: 0 };

		const { filter, q, project } = searchParameters;

		return {
			sessions: body
				.filter(session => matchesFilter(session, filter, q) && (!project || session.project === project))
				.map(session => ({ ...session, remote })),
			total: Number(response.headers.get('x-total-count') ?? 0),
		};
	}

	projectSessions(project, page) {
		const searchParameters = { ...page, project: project.name };

		return project.remote ? this.sessionsThere(project.remote, searchParameters) : this.sessionsHere(searchParameters);
	}

	// Every project here and on the other servers, the watched first, then the most recently busy
	projectList() {
		// Spaced apart as the universe spaces them, so a project is the same color on home and aboard
		const hues = huesApart([...this.projects, ...this.remoteProjects]);

		return [...this.projects, ...this.remoteProjects].sort(byWatchedThenRecent).map(project => ({
			...project,
			accent: tintsOf(hues.get(project.name) ?? project.tone ?? project.hue)?.accent,
			icon: project.icon && `${remoteBase(project.remote?.url)}${project.icon}`,
			server: project.remote?.name ?? (this.otherServers ? hereName() : undefined),
			serverHue: hueOf(project.remote?.name ?? hereName()),
			href: project.remote ? undefined : `#/projects/${project.name}`,
			onOpen: project.remote ? () => this.openThere(project.remote, { project: project.name }) : undefined,
			menu: () => this.projectMenu(project),
		}));
	}

	projectMenu(project) {
		if (project.remote)
			return [
				{
					label: `Open on ${project.remote.name}`,
					onPress: () => this.openThere(project.remote, { project: project.name }),
				},
			];

		return [
			{ label: 'Open', onPress: () => (window.location.hash = `#/projects/${project.name}`) },
			{
				label: project.watching ? 'Stop watching' : 'Watch',
				detail: project.watching ? '' : 'Every session in it, new ones too',
				onPress: async () => {
					const { response } = await setProjectWatching(project.name, !project.watching);

					if (response?.ok) this.load();
					else new Notify({ intent: 'danger', content: `Could not change watching ${project.name}.` });
				},
			},
			{
				label: 'Remove from list...',
				detail: project.registered ? `Stops treating ${project.path} as a project` : 'Hides it; nothing is deleted',
				onPress: async () => {
					const where = project.path ?? project.name;
					const confirmed = await confirmDialog({
						header: `Take ${project.name} off the list?`,
						body: `Nothing in ${where} is deleted, but its sessions leave these lists and can't be reopened here until you add the folder again.`,
						confirmLabel: 'Remove',
					});

					if (!confirmed) return;
					await removeFolder(project.name);
					this.load();
				},
			},
		];
	}

	async logout() {
		await logout();
		window.location.reload();
	}

	async load() {
		const [{ body: projects }, { body: watching }, { body: remotes }] = await Promise.all([
			getProjects(),
			getWatching(),
			identity()?.remotes ? getRemotes() : { body: [] },
		]);
		const reachable = (remotes ?? []).filter(remote => !remote.error);

		if (remotes) setServers(remotes);

		this.otherServers = reachable.length > 0;
		const remoteWatched = reachable.flatMap(remote => remote.watching.map(session => ({ ...session, remote })));
		const watched = [...(watching ?? []), ...remoteWatched].sort(byUrgency);
		const asking = watched.filter(({ status }) => status === 'waiting');
		// Watching is about what's going on: what's running, or happened since you looked. The rest are in the list.
		const going = watched.filter(
			({ status, unseen }) => status !== 'waiting' && (['working', 'ready'].includes(status) || unseen > 0),
		);
		const above = new Set([...asking, ...going].map(({ id }) => id));

		this.needs.empty();
		this.needsTitle.elem.style.display = asking.length ? '' : 'none';
		for (const session of asking) this.card(session, this.needs);
		this.watching.empty();
		this.watchingTitle.elem.style.display = going.length ? '' : 'none';
		for (const session of going) this.card(session, this.watching);

		this.unreachable.empty();
		for (const remote of (remotes ?? []).filter(({ error }) => error))
			new Empty({ appendTo: this.unreachable, message: `${remote.name}: ${remote.error}` });

		this.projects = projects ?? [];
		this.remoteProjects = reachable.flatMap(remote => (remote.projects ?? []).map(project => ({ ...project, remote })));
		this.fetchSessions = this.sessionsFrom(reachable.map(({ url, name }) => ({ url, name })));
		this.sessions.reload({ exclude: above });
	}
}
