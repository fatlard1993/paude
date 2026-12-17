import { Elem, Notify, View, styled } from '@vanilla-bean/components';

import { runningSummary } from '../shared/checkouts';
import { tintsOf } from '../shared/hues';
import { readProgress, recentLines } from '../shared/progress';
import { LIFETIMES } from '../shared/lifetimes';
import { MODELS } from '../shared/models';
import { READING } from '../shared/arcade';
import {
	createSession,
	getCheckouts,
	getProjectArtifacts,
	getProjectLinks,
	getProjectSessions,
	getProjects,
	markProjectLink,
	setProjectWatching,
	setProjectArcade,
	tidyProject,
} from './api';
import confirmDialog from './confirmDialog';
import { element, literal } from './dom';
import { identity } from './identity';
import { Bar, ghostButton } from './Bar';
import { breadcrumbs } from './Breadcrumbs';
import SessionBrowser from './SessionBrowser';
import { bulkActions, sessionMenu } from './sessionActions';
import { Scroll, sessionCard } from './Layout';
import { openMenu } from './menu';
import { composeBox, placePrompt, takeDraft } from './PromptHome';
import LinksPanel from './Terminal/LinksPanel';
import ArtifactsPanel from './Terminal/ArtifactsPanel';
import FilesPanel, { quickOpenMode } from './Terminal/FilesPanel';
import { PANELS, panelTitle } from './Terminal/panels';
import GitPanel from './Terminal/GitPanel';
import TasksPanel from './Terminal/TasksPanel';
import SideShell from './Terminal/SideShell';
import { PANEL_EDGES, addResizeHandle } from './Terminal/resizeHandle';
import { Body, NARROW } from './Terminal/TerminalView.styles';
import { tabs } from './Tabs';
import { updateTabTitle } from './tabTitle';

// The panels that sit on the right, one at a time
const RIGHT = ['git', 'tasks'];

// The repo's own create command, as it runs
const Progress = styled(
	Elem,
	({ colors, radius, space }) => `
		max-height: 14em;
		overflow: auto;
		margin: ${space.sm} 0;
		padding: ${space.sm} ${space.md};
		border-radius: ${radius.md};
		background: ${colors.alpha(colors.black, 0.35)};
		font-size: 0.85em;
		white-space: pre-wrap;
	`,
);

export default class Project extends View {
	build() {
		const { project } = this.options;

		this.bar = new Bar({ appendTo: this });
		// Its tools stay on it on a phone, so they keep the width a few would take there
		this.bar.elem.classList.add('crowded');
		updateTabTitle({ page: project });
		this.addCleanup('tabTitle', () => updateTabTitle({ page: '' }));
		breadcrumbs({
			appendTo: this.bar,
			current: project,
			project,
			addCleanup: (name, stop) => this.addCleanup(name, stop),
		});
		this.toolButtons();
		this.watchButton = ghostButton(this.bar, {
			icon: 'eye-slash',
			label: element('span', 'spare', 'Watch'),
			onPress: () => this.toggleWatching(),
		});
		// Whether sessions here start in the arcade by default: the owner's to switch (a game paude made always does)
		if (identity()?.owner) {
			this.arcadeDefault = ghostButton(this.bar, {
				icon: 'gamepad',
				title: 'Whether sessions here start in the arcade',
				onPress: () => this.openArcadeDefault(),
			});
			ghostButton(this.bar, {
				icon: 'broom',
				title:
					"Tidy up: Claude goes over the sessions, worktrees and branches here, and cleans up what's done once you agree",
				onPress: () => this.tidy(),
			});
		}
		// The universe, looking at this project's machine
		ghostButton(this.bar, {
			icon: 'rocket',
			title: 'See it in the universe',
			onPress: () => (window.location.hash = `#/universe/projects/${encodeURIComponent(project)}`),
		});

		const body = new Body({ appendTo: this });
		const scroll = new Scroll({ appendTo: body, style: { flex: '1', minWidth: '0' } });
		const compose = composeBox({
			appendTo: scroll,
			keep: `paude.prompt.${project}`,
			placeholder: `What should Claude do in ${project}? (or leave empty to just open Claude)`,
			actions: [
				{
					label: 'Find a session for it',
					title: 'Carry it on in a session already going, if one fits',
					onPress: () =>
						placePrompt({
							prompt: this.prompt.value.trim(),
							project,
							// Started as this page starts one, in the checkout picked here
							startFresh: async (_, lifetime, model) => {
								this.pickLifetime(lifetime);
								this.pickModel(model);

								return (await this.start()) === true;
							},
							onSent: () => this.sent(),
						}),
				},
				{ label: 'Start session', onPress: () => this.start() },
			],
		});

		this.prompt = compose.prompt;
		this.sent = compose.sent;
		this.startButton = compose.buttons[1];
		this.startLabel = this.startButton.querySelector('.label');
		this.checkoutChip = element('button', 'chip variant-chip');
		this.newName = Object.assign(literal(element('input', 'chip-name')), {
			placeholder: 'worktree name (from the prompt)',
		});
		this.fromInput = Object.assign(literal(element('input', 'chip-name')), {
			placeholder: 'branch, tag, commit or PR (#123)',
		});
		this.newName.setAttribute('aria-label', 'Worktree name');
		this.fromInput.setAttribute('aria-label', 'Start from');
		this.lifetimeChip = element('button', 'chip variant-chip');
		this.modelChip = element('button', 'chip variant-chip');
		this.arcadeChip = element('button', 'chip variant-chip');
		this.checkoutChip.style.display = 'none';
		this.newName.style.display = 'none';
		this.fromInput.style.display = 'none';
		this.checkoutChip.addEventListener('click', () => this.openCheckouts());
		this.lifetimeChip.addEventListener('click', () => this.openLifetimes());
		this.modelChip.addEventListener('click', () => this.openModels());
		this.arcadeChip.addEventListener('click', () => this.openArcadeChoices());
		this.pickArcade(null);
		compose.options.append(
			this.checkoutChip,
			this.newName,
			this.fromInput,
			this.lifetimeChip,
			this.modelChip,
			this.arcadeChip,
		);
		this.progress = new Progress({ appendTo: scroll, tag: 'pre', style: { display: 'none' } }).elem;

		// Brought here from home to start in this project, in place of what was left typed here
		const draft = takeDraft(project);

		if (draft) {
			this.prompt.value = draft.text;
			this.prompt.dispatchEvent(new Event('input'));
		}
		this.pickLifetime(draft?.lifetime);
		this.pickModel(undefined);

		this.holdings(scroll);
		this.tools(body);
		this.load();
		this.loadCheckouts();
		this.paint();
	}

	holdings(scroll) {
		const { project } = this.options;
		// What the project holds, one at a time: its sessions, the links they brought up, what they made
		this.tabs = tabs({
			appendTo: scroll,
			key: 'paude.projectTab',
			names: [
				{ name: 'sessions', label: 'Sessions' },
				{ name: 'links', label: PANELS.links.label },
				{ name: 'artifacts', label: PANELS.artifacts.label },
			],
		});

		const sessions = this.tabs.pane('sessions', new Elem({ appendTo: scroll }).elem);

		this.sessions = new SessionBrowser({
			appendTo: sessions,
			key: 'paude.project',
			placeholder: `Find a session in ${project}: its name, first prompt or branch`,
			empty: 'No sessions in this project yet.',
			fetchPage: async searchParameters => {
				const { body, response } = await getProjectSessions(project, { searchParameters });
				const total = Number(response?.headers.get('x-total-count') ?? 0);

				if (!searchParameters.q && !searchParameters.filter) this.tabs.count('sessions', total);

				return { sessions: body ?? [], total };
			},
			renderCard: (session, appendTo, { when } = {}) =>
				sessionCard(session, {
					showProject: false,
					appendTo,
					when,
					menu: () => sessionMenu(session, () => this.load()),
				}),
			bulk: picked => bulkActions(picked, () => this.load()),
		});

		// Every link the project's sessions brought up (docs, tickets, repos, servers), and everything they made; the
		// tab names each, so their own title bars go
		const panel = (Kind, load) =>
			new Kind({
				appendTo: scroll,
				addClass: 'project-links',
				style: { height: 'auto', flexShrink: '0', padding: '0' },
				load,
				mark: (url, change) => markProjectLink(project, url, change),
			});

		this.links = panel(LinksPanel, () => getProjectLinks(project));
		this.artifacts = panel(ArtifactsPanel, () => getProjectArtifacts(project));
		for (const [name, shown] of [
			['links', this.links],
			['artifacts', this.artifacts],
		]) {
			shown.bar.style.display = 'none';
			// Sized by what it holds here, not by the panel's height as at a session's side
			Object.assign(shown.body.style, { flex: '0 1 auto', maxHeight: 'none' });
			this.tabs.pane(name, shown.elem);
		}
		this.countHeld();
		this.tabs.show();
	}

	// A session's own tools, on the project's folder, or the worktree picked to start in
	toolButtons() {
		const tool = (name, icon, title) => {
			this.toolButton[name] = ghostButton(this.bar, {
				icon,
				title,
				className: 'tool',
				onPress: () => this.toggle(name),
			});
		};

		this.toolButton = {};
		const names = ['files', 'tasks', 'git', 'shell'];

		for (const name of names) tool(name, PANELS[name].icon, panelTitle(name, names));
	}

	tools(body) {
		this.place = { project: this.options.project };

		const narrow = () => window.matchMedia(NARROW).matches;
		const toFiles = (from, open) => {
			if (narrow()) this.toggle(from, false);
			this.toggle('files', true);
			open(this.files);
		};

		this.files = new FilesPanel({
			appendTo: body,
			addClass: 'files',
			place: this.place,
			close: () => this.toggle('files', false),
			setFullscreen: on => this.files.elem.classList.toggle('fullscreen', on),
			attach: text => {
				this.attach(text);
				this.toggle('files', false);
			},
		});
		this.git = new GitPanel({
			appendTo: body,
			addClass: 'git',
			place: this.place,
			close: () => this.toggle('git', false),
			openDiff: source => toFiles('git', files => files.openDiffSet(source)),
			changed: () => this.files.changesMayHaveChanged(),
		});
		this.tasks = new TasksPanel({
			appendTo: body,
			addClass: 'tasks',
			place: this.place,
			close: () => this.toggle('tasks', false),
			openFile: (path, line) => toFiles('tasks', files => files.open(path, line)),
			attach: text => this.attach(text),
		});
		this.shell = new SideShell({
			appendTo: body,
			addClass: 'shell',
			place: this.place,
			close: () => this.toggle('shell', false),
			attach: text => this.attach(text),
			ended: why => {
				this.toggle('shell', false);
				if (why) new Notify({ intent: 'warning', content: why });
			},
		});
		addResizeHandle(this.files.elem, PANEL_EDGES.files);
		addResizeHandle(this.git.elem, PANEL_EDGES.side);
		addResizeHandle(this.tasks.elem, PANEL_EDGES.side);
		addResizeHandle(this.shell.elem, PANEL_EDGES.shell);

		const quickOpen = event => {
			const mode = quickOpenMode(event);

			if (!mode) return;
			event.preventDefault();
			this.toggle('files', true);
			this.files.quickOpen(mode);
		};

		document.addEventListener('keydown', quickOpen);
		this.addCleanup('tools', () => {
			document.removeEventListener('keydown', quickOpen);
			this.shell.stop();
		});
	}

	// As a session has them: Files on the left, Git or Tasks on the right, one at a time, the terminal along the bottom
	toggle(name, open) {
		const panel = this[name];
		const opening = open ?? (name === 'shell' ? !panel.running : !panel.elem.classList.contains('open'));

		if (opening && RIGHT.includes(name))
			for (const other of RIGHT)
				if (other !== name && this[other].elem.classList.contains('open')) this.toggle(other, false);
		panel.elem.classList.toggle('open', opening);
		this.toolButton[name].classList.toggle('active', opening);
		if (name === 'shell') {
			if (opening) panel.start();
			else panel.stop();
		} else if (opening) panel.refresh();
		// An opened panel takes the keyboard, so Esc closes it; closed, the keyboard goes back to the prompt
		if (opening && !panel.elem.contains(document.activeElement)) panel.elem.focus({ preventScroll: true });
		else if (!opening && panel.elem.contains(document.activeElement)) this.prompt.focus();
	}

	// What the panels attach goes into the prompt here, for the session it starts
	attach(text) {
		const typed = this.prompt.value.trimEnd();

		this.prompt.value = typed ? `${typed}\n\n${text}` : text;
		this.prompt.dispatchEvent(new Event('input'));
		this.prompt.focus();
		new Notify({ intent: 'success', content: 'Added to the prompt', timeout: 1500 });
	}

	// The tools follow where a session would start: a worktree there, or else the project folder, which a new
	// worktree starts from
	placeTools(checkout) {
		if (!this.place || this.place.checkout === checkout) return;

		this.place.checkout = checkout;
		for (const name of ['files', 'git', 'tasks']) if (this[name].elem.classList.contains('open')) this[name].refresh();
		if (this.files.current) this.files.open(this.files.current);
		if (this.shell.running) {
			this.shell.stop();
			this.shell.start();
		}
	}

	async countHeld() {
		await Promise.all([this.links.refresh(), this.artifacts.refresh()]);
		this.tabs.count('links', this.links.links.length);
		this.tabs.count('artifacts', this.artifacts.artifacts.length);
	}

	// The bar underlined in the project's folder color, as its card on home is, and the open tab with it
	async paint() {
		const { hue, tone, watching, arcade } =
			(await getProjects()).body?.find(({ name }) => name === this.options.project) ?? {};
		const accent = tintsOf(tone ?? hue)?.accent;

		this.showWatching(watching);
		this.projectArcade = arcade;
		this.arcadeDefault?.classList.toggle('active', Boolean(arcade));
		this.pickArcade(this.arcade);

		if (!accent) return;
		this.bar.elem.classList.add('accented');
		this.elem.style.setProperty('--bar-accent', accent);
	}

	showWatching(watching) {
		this.watching = Boolean(watching);
		this.watchButton.classList.toggle('active', this.watching);
		this.watchButton.firstChild.className = `fa-solid fa-${this.watching ? 'eye' : 'eye-slash'}`;
		this.watchButton.lastChild.textContent = this.watching ? 'Watching' : 'Watch';
		this.watchButton.title = this.watching
			? 'Watching every session here, new ones too. Click to stop watching them all.'
			: 'Not watching. Click to watch every session here, new ones too.';
	}

	// The project's arcade default, as the projects list says it: 'game', 'default' or nothing
	async openArcadeDefault() {
		const { project } = this.options;
		const { body } = await getProjects();
		const now = body?.find?.(found => found.name === project)?.arcade;

		if (now === 'game')
			return new Notify({ intent: 'info', content: 'A game made in the arcade always starts its sessions there.' });

		const set = async reading => {
			const { response, body: answer } = await setProjectArcade(project, reading);

			if (!response?.ok)
				return new Notify({
					intent: 'danger',
					content: (typeof answer === 'string' && answer) || 'Could not change it.',
				});
			this.arcadeDefault.classList.toggle('active', Boolean(reading));
			this.projectArcade = reading ? 'default' : undefined;
			this.pickArcade(this.arcade);
			new Notify({
				intent: 'success',
				content: reading ? 'New sessions here start in the arcade.' : 'New sessions here start as ordinary sessions.',
			});
		};

		openMenu(this.arcadeDefault, [
			{ heading: 'New sessions here start' },
			{ label: 'As ordinary sessions', ...(!now && { icon: 'check' }), onPress: () => set(null) },
			...Object.entries(READING).map(([reading, { label, detail }]) => ({
				label: `In the arcade: ${label}`,
				detail,
				onPress: () => set(reading),
			})),
		]);
	}

	async toggleWatching() {
		const { response } = await setProjectWatching(this.options.project, !this.watching);

		if (!response?.ok) return new Notify({ intent: 'danger', content: 'Could not change watching.' });

		this.showWatching(!this.watching);
		this.load();
	}

	// How long the session lasts, as the session's own bar shows it: as the prompt's router suggested (or picked here),
	// 'warm', 'going', 'fabled' or 'brief', anything else ordinary
	pickLifetime(lifetime) {
		this.lifetime = lifetime in LIFETIMES ? lifetime : 'ordinary';

		const { icon, label, detail } = LIFETIMES[this.lifetime];

		this.lifetimeChip.replaceChildren(element('i', `fa-solid fa-${icon}`), ` ${label}`);
		this.lifetimeChip.classList.remove(...Object.keys(LIFETIMES));
		this.lifetimeChip.classList.add('lifetime', this.lifetime);
		this.lifetimeChip.title = `How long it lasts: ${label}, ${detail}. Click to change`;
	}

	openLifetimes() {
		openMenu(this.lifetimeChip, [
			{ heading: 'How long the new session lasts' },
			...Object.entries(LIFETIMES).map(([lifetime, { label, detail }]) => ({
				label,
				...(lifetime === this.lifetime && { icon: 'check' }),
				detail,
				onPress: () => this.pickLifetime(lifetime),
			})),
		]);
	}

	// Whether the new session starts in the arcade, and how Claude writes there: a reading, false for an ordinary
	// session, or undefined for the project's default (in the arcade when the project starts its sessions there)
	pickArcade(reading) {
		this.arcade = reading in READING || reading === false ? reading : undefined;

		const inArcade = Boolean(this.arcade) || (this.arcade === undefined && Boolean(this.projectArcade));
		const words =
			(this.arcade && `Arcade: ${READING[this.arcade].label}`) ||
			(this.arcade === undefined && this.projectArcade && 'Arcade (this project)') ||
			'No arcade';

		this.arcadeChip.replaceChildren(element('i', 'fa-solid fa-gamepad'), ` ${words}`);
		this.arcadeChip.classList.toggle('active', inArcade);
		this.startWords = inArcade ? 'Start in the arcade' : 'Start session';
		if (!this.starting) this.startLabel.textContent = this.startWords;
		this.arcadeChip.title = inArcade
			? 'Starts in the arcade: big talk, read aloud, choices to tap. Click to change'
			: 'An ordinary session. Click to start it in the arcade instead: big talk, read aloud, choices to tap';
	}

	openArcadeChoices() {
		openMenu(this.arcadeChip, [
			{ heading: 'Start it in the arcade?' },
			{
				label: 'No arcade',
				...((this.arcade === false || (this.arcade === undefined && !this.projectArcade)) && { icon: 'check' }),
				detail: 'an ordinary session',
				onPress: () => this.pickArcade(this.projectArcade ? false : undefined),
			},
			...Object.entries(READING).map(([reading, { label, detail }]) => ({
				label: `Arcade: ${label}`,
				...(reading === this.arcade && { icon: 'check' }),
				detail,
				onPress: () => this.pickArcade(reading),
			})),
		]);
	}

	pickModel(model) {
		this.model = model in MODELS ? model : 'default';

		const { label, detail } = MODELS[this.model];

		this.modelChip.replaceChildren(element('i', 'fa-solid fa-microchip'), ` ${label}`);
		this.modelChip.title = `The model it runs on: ${label}, ${detail}. Click to change`;
	}

	openModels() {
		openMenu(this.modelChip, [
			{ heading: 'The model the new session runs on' },
			...Object.entries(MODELS).map(([model, { label, detail }]) => ({
				label,
				...(model === this.model && { icon: 'check' }),
				detail,
				onPress: () => this.pickModel(model),
			})),
		]);
	}

	// Where the session works, asked every time in a git repository: the project folder, a worktree already there, or
	// a new one
	async loadCheckouts() {
		this.checkouts = (await getCheckouts(this.options.project)).body?.checkouts;
		this.checkoutChip.style.display = this.checkouts ? '' : 'none';
		if (!this.checkouts) return this.pickCheckout(undefined);

		const main = this.checkouts.find(checkout => checkout.main);

		this.pickCheckout(main.active ? 'new' : 'main');
	}

	// 'main', 'new', 'from' (a new one on someone's branch or pull request), or 'join:<path>'
	pickCheckout(value) {
		this.checkout = value;
		this.newName.style.display = value === 'new' ? '' : 'none';
		this.fromInput.style.display = value === 'from' ? '' : 'none';
		this.placeTools(value?.startsWith('join:') ? value.slice('join:'.length) : undefined);
		if (!this.checkouts) return;

		const joined = value?.startsWith('join:') && this.checkouts.find(({ path }) => `join:${path}` === value);
		const main = this.checkouts.find(checkout => checkout.main);
		const label =
			(value === 'new' && 'a new worktree') ||
			(value === 'from' && 'a new worktree from') ||
			(joined && joined.name) ||
			main.branch ||
			'the project folder';

		this.checkoutChip.replaceChildren(element('i', 'fa-solid fa-code-branch'), ` ${label}`);
		this.checkoutChip.title = `Where it works: ${label}. ${runningSummary(this.checkouts)} Click to change`;
	}

	openCheckouts() {
		const running = active => (active ? ` · ${active} running` : '');
		const option = (value, label, detail) => ({
			label,
			...(value === this.checkout && { icon: 'check' }),
			detail,
			onPress: () => {
				this.pickCheckout(value);
				if (value === 'new') this.newName.focus();
				if (value === 'from') this.fromInput.focus();
			},
		});
		const main = this.checkouts.find(checkout => checkout.main);

		openMenu(this.checkoutChip, [
			{ heading: runningSummary(this.checkouts) },
			option(
				'main',
				'No worktree',
				`the project folder, on ${main.branch ?? 'a detached HEAD'}${running(main.active)}`,
			),
			...this.checkouts
				.filter(checkout => !checkout.main)
				.map(({ name, path, branch, active }) =>
					option(
						`join:${path}`,
						`Worktree ${name}`,
						`${branch && branch !== name ? `on ${branch}` : 'its own folder'}${running(active)}`,
					),
				),
			option('new', 'A new worktree', 'its own folder and branch, named from the prompt unless you name it'),
			option(
				'from',
				'A new worktree from a branch or PR',
				"someone's branch, a tag, a commit or a pull request, fresh from origin: to review it, or try it",
			),
		]);
	}

	choice() {
		if (this.checkout === 'new') return { create: this.newName.value.trim() };
		if (this.checkout === 'from') return { create: '', from: this.fromInput.value.trim() };
		if (this.checkout?.startsWith('join:')) return { join: this.checkout.slice('join:'.length) };

		return undefined;
	}

	load() {
		return this.sessions.reload();
	}

	async start() {
		const text = this.prompt.value.trim();
		const checkout = this.choice();
		const how = {
			mode: this.lifetime === 'ordinary' ? undefined : this.lifetime,
			model: this.model === 'default' ? undefined : this.model,
			...(this.arcade !== undefined && { arcade: this.arcade && { reading: this.arcade } }),
		};
		const creating = Boolean(checkout && 'create' in checkout);

		if (this.starting) return;
		if (checkout?.from === '') {
			this.fromInput.focus();

			return new Notify({ intent: 'warning', content: 'Name the branch, tag, commit or pull request to start from.' });
		}

		this.starting = true;
		this.startButton.disabled = true;
		this.startLabel.textContent = creating ? 'Making the worktree...' : 'Starting...';

		const result = creating
			? await this.startInNewWorktree(text, checkout, how)
			: await this.startSession(text, checkout, how);

		this.starting = false;
		this.startButton.disabled = false;
		this.startLabel.textContent = this.startWords;

		if (result.error) {
			if (checkout?.join) this.loadCheckouts();

			return new Notify({ intent: 'danger', content: result.error, timeout: 10_000 });
		}

		if (result.files) return this.startAnyway(result, text, how);

		this.sent();
		const inArcade = how.arcade || (how.arcade === undefined && this.projectArcade);

		window.location.hash = inArcade ? `#/arcade/${result.id}` : `#/sessions/${result.id}`;

		return true;
	}

	// A pull request that brings files Claude Code reads on start (hooks it would run among them) is checked out, but
	// Claude starts in it only when asked. Otherwise the worktree stays, picked, to look over and start from later.
	async startAnyway({ worktree, warning }, text, how) {
		const loading = this.loadCheckouts();
		const confirmed = await confirmDialog({
			header: 'Start Claude in this pull request?',
			body: warning,
			cancelLabel: "Don't start",
			confirmLabel: 'Start anyway',
		});

		await loading;
		if (this.checkouts?.some(({ path }) => path === worktree)) this.pickCheckout(`join:${worktree}`);

		if (!confirmed)
			return new Notify({
				intent: 'info',
				content: `Claude wasn't started. The worktree is at ${worktree}; once you've looked, Start session starts Claude there.`,
				timeout: 20_000,
			});

		const started = await this.startSession(text, { join: worktree }, how);

		if (started.error) return new Notify({ intent: 'danger', content: started.error, timeout: 10_000 });
		this.sent();
		window.location.hash = `#/sessions/${started.id}`;
	}

	async tidy() {
		const { body, response } = await tidyProject(this.options.project);

		if (!response?.ok)
			return new Notify({
				intent: 'danger',
				content:
					typeof body === 'string' && body
						? body
						: `Could not start the tidy-up: the server answered ${response?.status}.`,
				timeout: 10_000,
			});
		window.location.hash = `#/sessions/${body.id}`;
	}

	// how: { mode, model, arcade }, as createSession takes them
	async startSession(text, checkout, { mode, model, arcade } = {}) {
		const { body, response } = await createSession(this.options.project, text, checkout, mode, model, arcade);

		if (response?.ok) return { id: body.id };
		if (response?.status === 404 && checkout?.join) return { error: 'That worktree is gone; pick again.' };

		const reason = response?.status === 404 ? 'this project folder is gone' : `the server answered ${response?.status}`;

		return { error: `Could not start the session: ${reason}.` };
	}

	// Streamed, so a repo's own setup shows here while it runs
	async startInNewWorktree(text, checkout, { mode, model, arcade } = {}) {
		const response = await fetch(`/api/projects/${encodeURIComponent(this.options.project)}/sessions`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text, checkout, mode, model, arcade }),
		}).catch(() => null);

		if (!response) return { error: 'Could not reach the server.' };
		if (!response.ok) return { error: await response.text() };

		let output = '';

		this.progress.textContent = '';
		this.progress.style.display = '';

		return readProgress(response, arrived => {
			output += arrived;
			this.progress.textContent = recentLines(output, 12).join('\n');
			this.progress.scrollTop = this.progress.scrollHeight;
		});
	}
}
