import { Notify, View, theme } from '@vanilla-bean/components';
import { relativeTime } from '@vanilla-bean/components/utils/date';

import {
	deleteSession,
	getRemotes,
	runGit,
	sendPrompt,
	sendRemotePrompt,
	getRemoteUniverse,
	getUniverse,
	leaveClash,
	markRemoteSeen,
	markSeen,
	openRemote,
	setLifetime,
	setProjectWatching,
	setRemoteWatching,
	setWatching,
	sessionElsewhere,
	setCabinetWatched,
	splitClash,
	tidyMachine,
	tidyProject,
	tidyRemote,
	universeFailed,
} from '../api';
import { Bar, ghostButton } from '../Bar';
import { breadcrumbs } from '../Breadcrumbs';
import { button, element, icon } from '../dom';
import { cue, heard, setSounds, soundsOn } from './sounds';
import { certificateSteps } from '../../shared/certificateSteps';
import { certificateUrl, identity, serverName } from '../identity';
import { hueOf, onServersChange, setServers } from '../servers';
import { openMenu } from '../menu';
import { openOnPhone } from '../phoneDialog';
import { LIFETIMES, WARM_LIFETIMES } from '../../shared/lifetimes';
import tokenCount from '../../shared/tokenCount';
import confirmDialog, { confirmDeleteSession } from '../confirmDialog';
import { sessionMenu } from '../sessionActions';
import { PANELS } from '../Terminal/panels';
import { recall, remember } from '../storage';
import { ink, isHue } from '../../shared/hues';
import { openSessionOn } from '../openSession';
import { startSessionIn } from '../PromptHome';
import {
	LOCAL,
	cardBeside,
	fleetBox,
	panelLeft,
	placeShips,
	shipsOf,
	TIP_STILL_PX,
	TIP_WARM_MS,
	tipBeside,
	tipDelay,
} from './shown';
import olderPaude from './olderPaude';
import { checkoutPlace } from '../place';
import { checkoutDock } from './checkoutDock';
import { dockCard } from './dock';
import { tabsFor, verbsFor } from './verbs';
import { machineDock } from './machineDock';
import {
	ROOMS,
	STATUS,
	cargoWords,
	doing,
	flyoutOf,
	fuelGauges,
	latestSaid,
	handoffsOf,
	launchOf,
	limitWords,
	live,
	plural,
	shipWords,
	titled,
} from './flyout';
import {
	cabinetAddress,
	cabinetInfoPane,
	cabinetManagePane,
	cabinetPane,
	cabinetSharePane,
	enginesPane,
	foldersPane,
	listDock,
	projectFilesPane,
	projectPanes,
	projectsPane,
	watchesPane,
	sessionsPane,
} from './shipDock';
import refusal from './reason';
import { airlockCard } from './airlockCard';
import { paintedParts, plate, readings } from './cardParts';
import { logCard, promptCard, replyCard } from './replyCard';
import { arrivalOf } from './sidePanel';
import Ship, {
	BEAM_SECONDS,
	BRIDGE,
	LOUNGE,
	ZOOMS,
	clashOf,
	remoteOfBay,
	sessionKey,
	triage,
	GROUP_SEPARATOR,
	linksOf,
} from './scene';
import { DRAWER_BESIDE, DRAWER_OPENS, FOCUS_WIDTH, Stage } from './universeStyle';

// Panels framed as void-driller frames them, corners cut by augmented-ui
const FRAME = { large: 'tl-clip tr-2-clip-x br-clip bl-2-clip-y border', small: 'tl-clip br-clip border' };

const POLL_MS = 2000;
const HOLD_MS = 550;
// How often a hover card the pointer moves over is drawn again, for readings that changed under it, in ms
const TIP_REDRAW_MS = 500;
// Of a thing pointed at, what says where it's drawn this frame rather than what it is
const PLACED = new Set(['x', 'y', 'r', 'area']);
const REMOTES_MS = 60_000;
// How much of the ship a card beside a dock still leaves to be seen at the least, else it waits for the dock to close
const SHIP_BESIDE = 240;

// A session's panels for talking with it and about it, grouped with its reply among its verbs
const TALK_PANELS = ['notes', 'people'];
// How long another paude's crew stays aboard as last seen once it stops answering: through a restart or a blip, not
// a paude that's gone
const REMOTE_GRACE_MS = 3 * REMOTES_MS;
// How soon to ask again when the list of other paudes didn't come back
const REMOTES_RETRY_MS = 5000;
// A frame after a long pause (a hidden tab) moves things on by this much at most
const LONGEST_FRAME_S = 0.1;
// The least time between frames, in ms: pixel art this size gains nothing past about thirty a second
const FRAME_MS = 1000 / 30;
// While the view itself is moving (the ship coming in, the view flying somewhere, ships sliding alongside) it's drawn
// up to twice as often: a glide across the whole screen shows its steps where a figure crossing a floor doesn't
const GLIDE_MS = 1000 / 60;
// With the window not the one in use (left open on another screen, say) it's drawn a third as often: as often as a
// frame can move things on (LONGEST_FRAME_S) without them slowing down
const UNFOCUSED_MS = 1000 / 10;
const DRAG_PX = 5;
const WHEEL_ZOOM = 0.0015;
// A pinch zooms a step each time the fingers' distance grows or shrinks by this much
const PINCH_STEP = 1.2;

const localName = () => serverName() ?? 'this machine';

// Moved to its spot ({ elem, left, top }), touching its style only when it moves
const place = spot => {
	if (spot && spot.elem.style.left !== spot.left) spot.elem.style.left = spot.left;
	if (spot && spot.elem.style.top !== spot.top) spot.elem.style.top = spot.top;
};

// What pressing a thing selects: the worker behind anything of its session's, or the deck a deck's things are in
const selectionOf = (target, view) => {
	const worker =
		(['worker', 'monitor'].includes(target?.kind) && target.worker) ||
		(['talk', 'subagent', 'background', 'watcher'].includes(target?.kind) && view.workerOf(target.session)) ||
		(target?.kind === 'use' && view.workerOf(target.use.session));

	if (worker)
		return {
			worker,
			title: worker.session.title || worker.session.project || 'A new session',
			about: [worker.session.project, worker.session.engine.name, STATUS[worker.session.status]]
				.filter(Boolean)
				.join(' · '),
		};

	// A pod: its launch control
	if (target?.kind === 'cargo') return { cargo: target.checkout };

	const bay = target?.kind === 'bay' && target.bay;

	if (bay)
		return {
			bay,
			title: bay.name,
			about: `${plural(bay.sessions.length, 'session')} · ${bay.engines.map(({ name }) => name).join(', ')}`,
		};
	if (target?.kind === 'bridge')
		return { place: 'bridge', title: 'Bridge', about: 'every session aboard, and the projects they work in' };
	if (target?.kind === 'lounge')
		return { place: 'lounge', title: 'Lounge', about: 'the stopped sessions you watch, resting' };
	if (target?.kind === 'cloner' || target?.kind === 'materializer')
		return { place: 'new', title: 'New sessions', about: 'a prompt, or a new project to start in' };
	if (target?.kind === 'engine')
		return { engine: target.engine, title: target.engine.name, about: target.engine.detail };

	return null;
};

// Several sessions picked together
const groupOf = group => ({
	group,
	title: `${group.length} sessions`,
	about: 'Shift-click to add or take one away',
});

const titleOf = ({ session }) => session.title || session.project || 'A new session';

// The longest the ship stays sealed waiting for other paudes to answer
const OPEN_AFTER_MS = 6000;
// Which other ships were shown on the one screen, kept for this browser
const FLEET_KEPT = 'paude-universe-fleet';
// How long a ship takes to slide in or out of the screen, in seconds
const FLEET_SLIDE_S = 2.4;
// The width the docks were last dragged to, kept for this browser (where it can be: storage can be off)
const DOCK_WIDTH = 'paude-universe-dock-width';
const DOCK_LEAST = 360;
// On a phone the dock is a drawer up from the bottom, dragged taller or shorter instead; its height kept apart
const DOCK_HEIGHT = 'paude-universe-dock-height';
const DOCK_SHORTEST = 160;
// How long a session just placed is waited for to come aboard, to open its side panel on it
const ARRIVING_MS = 60_000;

const onPhone = () => window.matchMedia?.(theme.media.phone).matches ?? false;

// Set once something has been pressed for its card, so the cards stop saying that a press does that
const PRESS_TAUGHT = 'paude-universe-press-taught';

const savedDockSize = key => {
	try {
		return Number(localStorage.getItem(key)) || null;
	} catch {
		return null;
	}
};

// A dock dragged wider or narrower by a grip along its left edge, and opened at the width it was last left at; once
// sized by hand (`data-sized`), what's in it fits itself to that rather than sizing the dock. On a phone it's a drawer
// instead: see drawerHandle.
const resizable = card => {
	if (onPhone()) return;

	const grip = element('div', 'grip');
	const saved = savedDockSize(DOCK_WIDTH);

	grip.title = 'Drag to resize';
	if (saved) {
		card.style.width = `${saved}px`;
		card.dataset.sized = 'true';
	}
	grip.addEventListener('pointerdown', down => {
		down.preventDefault();
		grip.setPointerCapture(down.pointerId);

		const right = card.getBoundingClientRect().right;
		const most = card.offsetParent.clientWidth - 32;
		const move = event => {
			const width = Math.round(Math.max(DOCK_LEAST, Math.min(most, right - event.clientX)));

			card.style.width = `${width}px`;
			card.dataset.sized = 'true';
		};
		const up = () => {
			grip.removeEventListener('pointermove', move);
			try {
				localStorage.setItem(DOCK_WIDTH, String(card.offsetWidth));
			} catch {
				// Kept for this visit only
			}
		};

		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', up, { once: true });
	});
	card.append(grip);
};

// On a phone one drawer up from the bottom holds the card, the dock and the reply cards; a handle along its top drags
// it taller or shorter (the stage's --drawer), as far up as over the bar (the stage's --over), and the height is kept
// apart from the width kept for wide windows. The handle, to be put in the drawer.
const drawerHandle = (card, stage) => {
	const grip = element('div', 'grip');

	grip.title = 'Drag to resize';
	grip.addEventListener('pointerdown', down => {
		down.preventDefault();
		grip.setPointerCapture(down.pointerId);

		const bottom = card.getBoundingClientRect().bottom;
		const most = stage.clientHeight + (parseFloat(stage.style.getPropertyValue('--over')) || 0);
		const move = event => {
			const height = Math.round(Math.max(DOCK_SHORTEST, Math.min(most, bottom - event.clientY)));

			stage.style.setProperty('--drawer', `${height}px`);
		};
		const up = () => {
			grip.removeEventListener('pointermove', move);
			try {
				localStorage.setItem(DOCK_HEIGHT, String(parseInt(stage.style.getPropertyValue('--drawer'), 10) || ''));
			} catch {
				// Kept for this visit only
			}
		};

		grip.addEventListener('pointermove', move);
		grip.addEventListener('pointerup', up, { once: true });
	});

	return grip;
};

// What a selection is, to tell one from another
// What Launch says it does, by the step it's on
const HANDOFF_KEYS = { review: 'r', finish: 'f', revert: 'v' };
const LAUNCH_WORDS = {
	commit: 'Launch: commit',
	test: 'Launch: test',
	push: 'Launch: push',
	review: 'Launch: open its pull request',
};

const selectionKey = selected =>
	(selected?.group && `group:${selected.group.map(({ session }) => session.key).join(GROUP_SEPARATOR)}`) ||
	(selected?.worker && `worker:${selected.worker.session.key}`) ||
	(selected?.cargo && `cargo:${selected.cargo.key}`) ||
	(selected?.bay && `bay:${selected.bay.name}`) ||
	(selected?.engine && `engine:${selected.engine.key}`) ||
	(selected?.cabinet && `cabinet:${selected.cabinet.id}`) ||
	(selected?.place && `room:${selected.place}`) ||
	null;

// An answer, and how long it took to come
const timed = async asking => {
	const start = performance.now();
	const answer = await asking;

	return { ...answer, latency: Math.round(performance.now() - start) };
};

const NEEDS = { asking: 'needs you', unread: 'has something new' };

// A pull request's checks in a few words
const checkStatus = ({ draft, checks: { passing = 0, failing = 0, pending = 0 } = {} }) =>
	(draft && 'draft') ||
	(failing && `${failing} check${failing === 1 ? '' : 's'} failing`) ||
	(pending && 'checks running') ||
	(passing && 'checks pass') ||
	'no checks';

// A project's icon, where its folder keeps one
const iconOf = src => (src ? Object.assign(element('img', 'icon'), { src, alt: '' }) : null);

// Verbs that start, list or add things aboard are the owner's; a guest, aboard with their one session, has none
const owned = (...commands) => (identity()?.owner ? commands : []);

// A card's facts that are words, each under its name
const rowsOf = rows => {
	const table = element('div', 'rows');

	for (const row of rows.filter(Boolean)) table.append(element('span', 'key', row[0]), element('span', '', row[1]));

	return table;
};

// A panel bordered in a project's color when it's about a project, its own otherwise; its title in the same color, or
// in a session's own (`titleHue`) when it's about one of the project's sessions
const tone = (panel, title, hue, titleHue = hue) => {
	const colorOf = value => (isHue(value) ? ink(value, 60, 68) : '');

	panel.style.setProperty('--aug-border-bg', colorOf(hue));
	title.style.color = colorOf(titleHue);
};

// The universe view: a ship for each subscription, one of them aboard and on the stage, with the cards, docks, panel
// and command bar about it
export default class Universe extends View {
	build() {
		const bar = new Bar({ appendTo: this });

		breadcrumbs({
			appendTo: bar,
			current: 'Universe',
			addCleanup: (name, stop) => this.addCleanup(name, stop),
		});
		// Finding a session from anywhere on the ship, whatever's looked at: the owner's, who has every session to find
		if (identity()?.owner)
			ghostButton(bar, { icon: 'magnifying-glass', title: 'Find a session (/)', onPress: () => this.findAnywhere() });
		// The ship's sounds, off until turned on here
		const sound = ghostButton(bar, {
			icon: soundsOn() ? 'volume-high' : 'volume-xmark',
			title: 'Sounds',
			onPress: () => {
				setSounds(!soundsOn());
				sound.replaceChildren(icon(soundsOn() ? 'volume-high' : 'volume-xmark'));
				sound.title = soundsOn() ? 'Sounds: on' : 'Sounds: off';
			},
		});

		sound.title = soundsOn() ? 'Sounds: on' : 'Sounds: off';
		// A step in and out by button, in the bar as every page's actions are, for a hand without a wheel or a pinch;
		// + and - do the same
		this.zoomButtons = {
			in: ghostButton(bar, { icon: 'magnifying-glass-plus', title: 'Zoom in (+)', onPress: () => this.zoomBy(2) }),
			out: ghostButton(bar, { icon: 'magnifying-glass-minus', title: 'Zoom out (-)', onPress: () => this.zoomBy(0.5) }),
		};

		this.stage = new Stage({ appendTo: this });
		this.canvas = element('canvas');
		this.tip = element('div', 'tip');
		this.tip.dataset.augmentedUi = FRAME.small;
		this.tip.style.display = 'none';
		this.focus = element('div', 'focus-card');
		this.focus.style.display = 'none';
		// On a phone, one drawer up from the bottom holds the card, the dock and the reply cards, whichever are up,
		// dragged taller or shorter by its handle; its height as last dragged. Off a phone it's no box of its own (its
		// style), so turning a phone on its side and back changes which it is without building the page again.
		this.drawer = element('div', 'drawer');
		this.drawer.append(drawerHandle(this.drawer, this.stage.elem), this.focus);
		this.drawer.style.display = 'none';
		this.framed();

		const phone = window.matchMedia(theme.media.phone);
		const turned = () => {
			this.framed();
			this.paintFocus();
		};

		phone.addEventListener('change', turned);
		this.addCleanup('turned', () => phone.removeEventListener('change', turned));

		const drawer = savedDockSize(DOCK_HEIGHT);

		if (drawer) this.stage.elem.style.setProperty('--drawer', `${drawer}px`);

		// How tall it stands, 0 while it's away
		const measure = new ResizeObserver(() => {
			this.drawerTall = this.drawer.offsetHeight;
			this.drawerWide = this.drawer.offsetWidth;
		});

		// How far over the bar it can be dragged: up to where the bar's buttons start, past the phone's notch
		const reach = new ResizeObserver(() => {
			const top = bar.elem.getBoundingClientRect().top + parseFloat(getComputedStyle(bar.elem).paddingTop);

			this.stage.elem.style.setProperty(
				'--over',
				`${Math.max(0, this.stage.elem.getBoundingClientRect().top - top)}px`,
			);
		});

		measure.observe(this.drawer);
		reach.observe(bar.elem);
		reach.observe(this.stage.elem);
		this.addCleanup('drawer', () => {
			measure.disconnect();
			reach.disconnect();
		});
		this.stage.elem.append(this.canvas, this.drawer, this.tip);
		// A ship for each subscription; `aboard` the one on the stage
		this.ships = new Map([['', this.makeShip()]]);
		this.aboard = this.ships.get('');
		this.remotes = [];
		// Each engine's last known Claude account, so a poll that leaves it out doesn't move the engine to another ship
		this.accounts = new Map();
		// A pod's launch step under way, by its checkout's key: what Launch says meanwhile
		this.launching = new Map();
		// The other ships shown on the stage beside the one aboard, by their key
		// How far in each is, 0 (away) to 1 (shown), by key: those between are sliding in or out
		this.fleetIn = new Map();
		this.fleetShown = new Set(
			(() => {
				try {
					return JSON.parse(recall(FLEET_KEPT) || '[]');
				} catch {
					return [];
				}
			})(),
		);
		// An engine whose universe didn't answer isn't asked again for a while
		this.sealed = new Map();
		// What each engine last answered, and when, by its address
		this.heard = new Map();
		this.calm = window.matchMedia('(prefers-reduced-motion: reduce)');

		this.watchSize();
		this.watchPointer();
		this.addCleanup(
			'servers',
			onServersChange(found => {
				if (found) this.remotes = found;
			}),
		);
		this.findRemotes();
		this.poll();
		// However long another paude takes to answer, the ship opens after this long
		const opening = setTimeout(() => this.opened(), OPEN_AFTER_MS);

		this.addCleanup('opening', () => clearTimeout(opening));

		const polling = setInterval(() => this.poll(), POLL_MS);
		const finding = setInterval(() => this.findRemotes(), REMOTES_MS);

		this.addCleanup('polling', () => {
			clearInterval(polling);
			clearInterval(finding);
			clearTimeout(this.retrying);
		});
		this.animate();
	}

	makeShip() {
		const ship = new Ship();

		this.reserve(ship);
		ship.ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));
		// Only the ship aboard is heard
		ship.onSound = ({ cues, loops }) => {
			if (ship !== this.aboard) return;
			for (const { sound, where } of cues) cue(sound, where);
			heard(loops);
		};
		try {
			ship.pressTaught = localStorage.getItem(PRESS_TAUGHT) === '1';
		} catch {
			ship.pressTaught = false;
		}
		// The first sealed until what's aboard has all come in; those that come later, open
		ship.sealed = !this.loaded;

		return ship;
	}

	// A ship for each subscription, this paude's first. Ships come and go with their subscriptions.
	updateShips() {
		const answers = this.answers ?? [];
		const groups = shipsOf(answers, this.accounts);

		// No answers yet: one empty ship, so there's always one to draw
		if (!groups.size) groups.set('', []);

		const keys = [...groups.keys()];

		// The first ship is the one there from the start
		if (this.ships.has('') && keys.length) {
			const first = this.ships.get('');

			this.ships = new Map([[keys[0], first]]);
		}
		for (const key of keys) if (!this.ships.has(key)) this.ships.set(key, this.makeShip());
		for (const key of [...this.ships.keys()]) if (!groups.has(key)) this.ships.delete(key);
		this.ships = new Map(keys.map(key => [key, this.ships.get(key)]));
		if (![...this.ships.values()].includes(this.aboard)) this.aboard = this.ships.values().next().value;

		// One ship on the stage at a time, the one aboard; the rest go on out of sight, heard from by its transporter
		const { width = 0, height = 0 } = this.stageSize ?? {};

		for (const ship of this.ships.values()) ship.resize(width, height);

		// What each ship's transporter hears from the rest: set before it's laid out (whether it has a transporter at all)
		// and again once every ship has its answers
		const summary = (key, ship) => {
			const needed = triage(ship.sessions ?? [], ship.read);

			return {
				key,
				name: groups
					.get(key)
					.map(({ name }) => name)
					.join(' + '),
				needs: needed.filter(({ need }) => need === 'asking').length,
				news: needed.filter(({ need }) => need === 'unread').length,
				working: (ship.sessions ?? []).filter(({ status }) => status === 'working').length,
				hue: groups.get(key)[0]?.hue,
			};
		};
		const hear = () => {
			const all = [...this.ships].map(([key, ship]) => summary(key, ship));

			for (const [key, ship] of this.ships) ship.fleet = all.filter(other => other.key !== key);
		};

		// Those on the screen are heard from there, with no terminal of their own
		const seen = new Set([
			...this.fleetShown,
			...[...this.ships].filter(([, ship]) => ship === this.aboard).map(([key]) => key),
		]);

		for (const ship of this.ships.values()) ship.seen = seen;
		hear();
		for (const [key, ship] of this.ships) ship.update(groups.get(key));
		hear();
		this.dockArrived();
		this.aboard.viewer = this.me()?.key;
	}

	// Whoever is looking, as the ship aboard has them: the owner, or a guest by their name
	me() {
		const viewer = identity();

		// Keyed as the ship keys them, which a person from an older paude, with no key of their own, still has
		const found = [...(this.aboard.people ?? [])].find(([, person]) =>
			viewer?.owner ? person.role === 'owner' : person.name === viewer?.name,
		);

		return found && { ...found[1], key: found[0] };
	}

	// The transporter's: once a ship is picked, beaming to it, or picking again
	beamCommands() {
		const chosen = this.aboard.fleet?.find(({ key }) => key === this.chosenShip);

		if (!chosen) return [];

		return [
			{ label: `Beam to ${chosen.name}'s ship`, hotkey: 'b', run: () => this.travel(chosen.key) },
			{
				label: 'Cancel',
				hotkey: 'c',
				run: () => {
					this.chosenShip = null;
					this.focusPainted = null;
					this.paintFocus();
				},
			},
		];
	}

	// The ships on the screen: this one aboard and those chosen, stacked down the screen in the fleet's order with their bows
	// in line, each by where its own origin falls from the one aboard's, in art pixels: [{ key, ship, at: { x, y } }]
	// `settled`: where they'll stand once those sliding in or out are done, those on their way out left out
	shipsShown({ settled = false } = {}) {
		const { width = 0 } = this.stageSize ?? {};

		return placeShips(
			[...this.ships].map(([key, ship]) => ({
				key,
				ship,
				extent: ship.extent(),
				aboard: ship === this.aboard,
				shown: this.fleetShown.has(key),
				in: this.fleetIn.get(key),
			})),
			{ reach: width / this.aboard.camera.zoom + 200, settled },
		).map(({ key, ship, at }) => ({ key, ship, at }));
	}

	// Each ship's slide moved on by `seconds`, at once when motion is reduced
	slideShips(seconds) {
		for (const key of this.ships.keys()) {
			const goal = this.fleetShown.has(key) ? 1 : 0;
			const now = this.fleetIn.get(key) ?? goal;
			const next = this.calm.matches
				? goal
				: now + Math.sign(goal - now) * Math.min(Math.abs(goal - now), seconds / FLEET_SLIDE_S);

			if (next !== now || !this.fleetIn.has(key)) this.fleetIn.set(key, next);
		}
	}

	// Another ship shown or hidden on the stage, the choice kept
	showShip(key, shown = !this.fleetShown.has(key)) {
		if (!this.ships.has(key) || this.ships.get(key) === this.aboard) return;
		this.fleetShown[shown ? 'add' : 'delete'](key);
		remember(FLEET_KEPT, JSON.stringify([...this.fleetShown]));
		// Its terminal on the bridge goes or comes back, the room it took with it
		this.updateShips();
		this.focusPainted = null;
		this.paintFocus();
		// Shown: brought into view with this one, rather than left to be found below it
		if (shown) this.frameFleet();
	}

	// What's hit at a point on the stage: on the ship aboard, or on another shown beside it ({ ...target, over: the other
	// ship's key })
	hitAt(x, y) {
		const target = this.aboard.hit(x, y);

		if (target) return target;

		for (const { key, ship } of this.shipsShown()) {
			const other = ship !== this.aboard && this.fleetShown.has(key) && ship.hit(x, y);

			if (other) return { ...other, over: key };
		}

		return undefined;
	}

	// Beamed over to another ship: walking onto this one's transporter pad and beaming out, then beaming in on that
	// one's and walking to their place there; straight over when they aren't aboard to walk
	travel(key, { then } = {}) {
		const ship = this.ships.get(key);
		const from = this.aboard;
		const me = this.me();

		if (!ship || ship === from) return;
		// Where it stands from this one on the stage, for the view to carry on from here without a jump
		const apart = this.shipsShown().find(placing => placing.ship === ship)?.at;

		this.closeCard();
		this.closeDock();
		this.select(null);

		const arrive = () => {
			// Gone while beaming (its paude hidden, say), or somewhere else meanwhile: staying put
			if (![...this.ships.values()].includes(ship) || this.aboard !== from) return;
			// Anything opened on the way is left behind with the old ship
			this.closeCard();
			this.closeDock();
			this.select(null);
			heard(new Map());
			this.aboard = ship;
			// Beamed to from the one screen: the ship left stays in view beside, in place of the one beamed to
			if (apart) {
				const left = [...this.ships].find(([, other]) => other === from)?.[0];

				this.fleetShown.delete(key);
				if (left !== undefined) {
					this.fleetShown.add(left);
					this.fleetIn.set(left, 1);
				}
				this.fleetIn.set(key, 1);
				remember(FLEET_KEPT, JSON.stringify([...this.fleetShown]));
				this.updateShips();
			}
			this.chosenShip = null;
			ship.viewer = me?.key;
			ship.beamAt = ship.time;
			if (me) ship.beamIn(me);

			// Seen first on its transporter's pad as they beam in, and once they have, the bridge selected and the view
			// panning to it as they walk there
			const toBridge = () => {
				if (this.aboard !== ship) return;
				this.select(selectionOf({ kind: 'bridge' }, this));
				ship.look(BRIDGE);
				this.focusPainted = null;
				this.paintFocus();
			};

			// What they came over to, once they've stepped out of the pad: the grey they pressed, else the bridge
			const arrived = () => {
				// Pressed there as it was pressed here, once the ship has been drawn as the one aboard
				if (typeof then === 'function') {
					requestAnimationFrame(() => requestAnimationFrame(() => this.aboard === ship && then()));

					return undefined;
				}

				const worker = then && ship.workers.get(then);

				if (!worker || this.aboard !== ship) return toBridge();
				this.select(selectionOf({ kind: 'worker', worker }, this));
				this.openWorker(worker);

				return undefined;
			};

			if (!ship.layout?.transporter) return arrived();
			// Seen from the same place on the screen where the ship was shown beside, the view staying where it is and
			// what was pressed opening at once, as they walk to it from the pad
			if (apart) {
				ship.look('transporter', { fly: false });
				Object.assign(ship.camera, { ...from.camera, x: from.camera.x - apart.x, y: from.camera.y - apart.y });
				this.focusPainted = null;
				this.paintFocus();

				return then ? arrived() : undefined;
			}
			ship.look('transporter');
			Object.assign(ship.camera, ship.goal() ?? {});
			this.focusPainted = null;
			this.paintFocus();
			this.beaming = setTimeout(arrived, BEAM_SECONDS * 1000 + 400);
		};

		clearTimeout(this.beaming);
		// From wherever they stand, landing on the other ship's pad
		if (me && from.beamOut(me.key, arrive, ship.own?.hue, { direct: true })) return;
		from.beamAt = from.time;
		this.beaming = setTimeout(arrive, BEAM_SECONDS * 1000);
	}

	watchSize() {
		const fit = () => {
			const { width, height } = this.stage.elem.getBoundingClientRect();
			// Device pixels, so every art pixel is a whole number of them however dense the screen
			const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));

			this.canvas.width = Math.max(1, Math.round(width * ratio));
			this.canvas.height = Math.max(1, Math.round(height * ratio));
			this.stageSize = { width, height };
			for (const ship of this.ships.values()) {
				ship.ratio = ratio;
				ship.resize(width, height);
			}
		};
		const observer = new ResizeObserver(fit);
		// The screen's density changing at the same size (the window moved to another screen) resizes nothing, but each
		// frame is drawn at the new density: the canvas fits it again, and waits for the next change from there
		let density;
		const watchDensity = () => {
			density?.removeEventListener('change', densityChanged);
			density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
			density.addEventListener('change', densityChanged);
		};
		const densityChanged = () => {
			fit();
			watchDensity();
		};

		observer.observe(this.stage.elem);
		watchDensity();
		this.addCleanup('size', () => {
			observer.disconnect();
			density.removeEventListener('change', densityChanged);
		});
	}

	// A frame that threw, told once for each way it fails rather than every frame: here, and to paude's log, the owner's
	frameFailed(error) {
		this.failures ??= new Set();
		if (this.failures.has(error?.message)) return;
		this.failures.add(error?.message);
		console.error('The universe could not draw a frame:', error);
		if (identity()?.owner) universeFailed({ message: error?.message, stack: error?.stack }).catch(() => {});
	}

	animate() {
		const ctx = this.canvas.getContext('2d');
		let last = performance.now();
		let frame;
		const tick = now => {
			// The next asked for first, so a frame that throws costs that frame, not every one after it
			frame = requestAnimationFrame(tick);
			this.laidOut = null;
			// No more often than FRAME_MS: drawn each refresh, a 120Hz screen drew it four times as often as it needs
			if (now - last < this.frameMs() - 1) return;

			try {
				const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));

				// Every ship going on, the one aboard drawn
				for (const ship of this.ships.values()) this.reserve(ship);
				for (const ship of this.ships.values())
					ship.step(Math.min(LONGEST_FRAME_S, (now - last) / 1000), this.calm.matches);
				this.openFleet();
				this.slideShips(Math.min(LONGEST_FRAME_S, (now - last) / 1000));
				this.aboard.linked = this.linkedNow();
				this.aboard.draw(ctx, ratio);
				// The other ships shown, over the same space, seen from where they stand beside this one
				for (const { ship, at } of this.shipsShown()) {
					if (ship === this.aboard) continue;
					Object.assign(ship.camera, {
						x: this.aboard.camera.x - at.x,
						y: this.aboard.camera.y - at.y,
						zoom: this.aboard.camera.zoom,
					});
					ship.draw(ctx, ratio, { overlay: true });
				}
				this.showZoom();
				// Walked aboard as it opens: what's to be focused is, then and there rather than at the next answer
				if (!this.focusedOpen && !this.settledSeen && this.answers && this.aboard.settled()) {
					this.settledSeen = true;
					this.focusOpened();
					this.refreshSelection();
					this.paintFocus();
				}
				// Everything measured, then everything moved
				for (const spot of [this.cardSpot(), this.focusSpot()]) place(spot);
			} catch (error) {
				// Whatever it left saved, clipped or turned undone, for the next frame to start clean
				ctx.reset?.();
				this.frameFailed(error);
			} finally {
				last = now;
			}
		};

		frame = requestAnimationFrame(tick);
		this.addCleanup('frames', () => {
			cancelAnimationFrame(frame);
			heard(new Map());
		});
	}

	frameMs() {
		if (!document.hasFocus()) return UNFOCUSED_MS;

		return this.gliding() ? GLIDE_MS : FRAME_MS;
	}

	// Whether the view is on the move, so drawn more often: not for someone who asked for less motion, whose view jumps
	gliding() {
		if (this.calm.matches) return false;

		return this.aboard.gliding() || [...this.fleetIn.values()].some(shown => shown > 0 && shown < 1);
	}

	// One pointer drags the view, or taps what's under it, or holds for the menu; two fingers pan together and pinch to
	// zoom, and neither of them taps or holds, so a second finger landing on a pan never opens anything
	watchPointer() {
		const at = event => {
			const box = this.layout().canvas;

			return { x: event.clientX - box.left, y: event.clientY - box.top };
		};
		const pointers = new Map();
		const pinchOf = () => {
			const [a, b] = [...pointers.values()];

			return { distance: Math.hypot(b.x - a.x, b.y - a.y), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
		};
		let press = null;
		let pinch = null;

		this.canvas.addEventListener('pointerdown', event => {
			const point = at(event);

			this.canvas.setPointerCapture(event.pointerId);
			pointers.set(event.pointerId, point);
			if (pointers.size >= 2) {
				// A second finger: whatever the first was about to do is off
				clearTimeout(this.holding);
				press = null;
				pinch = pinchOf();
				this.showTip(null);
				this.canvas.classList.add('dragging');

				return;
			}
			if (pinch) return;
			press = { ...point, last: point, dragged: false };
			// Held without moving, a touch opens the menu
			if (event.pointerType === 'mouse') return;

			const held = press;

			clearTimeout(this.holding);
			this.holding = setTimeout(() => {
				if (held.dragged || press !== held || pinch) return;
				held.ordered = true;
				this.openMenuAt(point, { x: event.clientX, y: event.clientY });
			}, HOLD_MS);
		});
		this.canvas.addEventListener('contextmenu', event => {
			event.preventDefault();
			this.openMenuAt(at(event), { x: event.clientX, y: event.clientY });
		});
		this.canvas.addEventListener('pointermove', event => {
			const point = at(event);

			if (pointers.has(event.pointerId)) pointers.set(event.pointerId, point);
			if (pinch && pointers.size >= 2) {
				const now = pinchOf();

				this.aboard.pan(now.middle.x - pinch.middle.x, now.middle.y - pinch.middle.y);
				// Each step of spread or squeeze is a step of zoom about the fingers' middle
				if (now.distance / pinch.distance >= PINCH_STEP || now.distance / pinch.distance <= 1 / PINCH_STEP) {
					this.aboard.zoom(now.distance > pinch.distance ? 2 : 0.5, now.middle);
					pinch.distance = now.distance;
				}
				pinch.middle = now.middle;

				return;
			}
			if (!press) {
				// A move a script dispatches (untrusted) passes over nothing on its way: its card opens where it lands
				if (event.pointerType === 'mouse') this.hover(this.hitAt(point.x, point.y), point, { rest: event.isTrusted });

				return;
			}
			if (Math.hypot(point.x - press.x, point.y - press.y) > DRAG_PX) press.dragged = true;
			if (!press.dragged) return;

			this.showTip(null);
			this.canvas.classList.add('dragging');
			this.aboard.pan(point.x - press.last.x, point.y - press.last.y);
			press.last = point;
		});
		this.canvas.addEventListener('pointerleave', () => this.showTip(null));

		const lift = event => {
			pointers.delete(event.pointerId);
			// A pinch ends only once every finger is up, and taps nothing
			if (pinch) {
				if (pointers.size >= 2) pinch = pinchOf();
				else if (pointers.size === 0) {
					pinch = null;
					this.canvas.classList.remove('dragging');
				}

				return null;
			}

			const was = press;

			press = null;

			return was;
		};

		this.canvas.addEventListener('pointerup', event => {
			const was = lift(event);

			if (!was) return;

			const { dragged, ordered } = was;

			clearTimeout(this.holding);
			if (ordered) return;
			this.canvas.classList.remove('dragging');
			// Shift, Ctrl or Cmd held adds a session to those picked, or takes it away
			if (!dragged)
				this.press(at(event), event.pointerType === 'mouse', {
					adding: event.shiftKey || event.ctrlKey || event.metaKey,
				});
		});
		this.canvas.addEventListener('pointercancel', event => {
			lift(event);
			clearTimeout(this.holding);
			this.canvas.classList.remove('dragging');
		});
		this.canvas.addEventListener(
			'wheel',
			event => {
				event.preventDefault();
				this.aboard.zoom(Math.exp(-event.deltaY * WHEEL_ZOOM), at(event));
			},
			{ passive: false },
		);

		const escape = event => {
			// A live terminal's keys are Claude's (Escape interrupts it), and a docked panel handles its own
			if (event.target.closest?.('.docked-terminal .screen, .dock > .body, .xterm')) return;
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			// Typing into a box is typing, but Escape still closes the card it's in
			if (event.target.closest?.('input, textarea, [contenteditable]') && event.key !== 'Escape') return;
			// Tab is the next thing needing you only while nothing else has the keyboard; on a button it moves on as usual
			if (event.key === 'Tab') {
				if (![document.body, this.canvas].includes(document.activeElement)) return undefined;
				event.preventDefault();

				return this.nextNeed(event.shiftKey ? -1 : 1);
			}
			if (['+', '=', '-', '_'].includes(event.key)) {
				event.preventDefault();

				return this.zoomBy(event.key === '-' || event.key === '_' ? 0.5 : 2);
			}
			if (event.key === '/' && identity()?.owner) {
				event.preventDefault();

				return this.findAnywhere();
			}
			// The floor's map over the ship, for seeing what's in the way of what
			if (event.key === 'G') {
				for (const ship of this.ships.values()) ship.mapShown = !ship.mapShown;

				return undefined;
			}
			if (event.key !== 'Escape') return this.hotkey(event);
			if (this.card) this.closeCard();
			else if (this.dock) this.closeDock();
			else if (this.selected) this.select(null);
			else if (this.focused?.kind === 'bridge' && this.focus.style.display !== 'none') this.dismissFocus();
			else this.aboard.look('all');
		};

		window.addEventListener('keydown', escape);
		this.addCleanup('keys', () => window.removeEventListener('keydown', escape));
		// Leaving the page lets go of what's open from it, a dock's terminal and shell among them, and what's timed
		this.addCleanup('opened', () => {
			this.closeCard();
			this.closeDock();
			clearTimeout(this.beaming);
			clearTimeout(this.holding);
		});
	}

	// What the mouse is over: the pointer says at once whether it can be pressed; its card opens once it rests there.
	// The rest is timed from when the pointer came to it, not from its last twitch on it
	hover(target, point, { rest = true } = {}) {
		const card = target && this.cardOf(target);
		const key = card ? this.tipKeyOf(target, card) : null;
		const delay = rest ? tipDelay({ key, shown: this.tipShown, warm: performance.now() < this.tipWarm }) : 0;

		this.pointing(target);
		if (!delay) return this.showTip(target, point, card);

		const pending = this.tipPending;
		const resting =
			pending?.key === key && (!key || Math.hypot(point.x - pending.from.x, point.y - pending.from.y) < TIP_STILL_PX);

		if (resting) return Object.assign(pending, { target, point });

		clearTimeout(this.tipTimer);
		this.tipPending = { key, from: point, target, point };
		this.tipTimer = setTimeout(() => this.showTip(this.tipPending.target, this.tipPending.point), delay);
	}

	// The card a hover is over, worked out again only once it may have changed: while the pointer moves over the same
	// thing it's the one worked out last, for as long as the card it opened is drawn
	cardOf(target) {
		const of = [
			target.over,
			target.kind,
			...Object.entries(target)
				.filter(([name, value]) => !PLACED.has(name) && value && typeof value === 'object')
				.map(([, value]) => value),
		];
		const last = this.tipCard;
		const same =
			last &&
			performance.now() - last.at < TIP_REDRAW_MS &&
			last.of.length === of.length &&
			last.of.every((value, index) => value === of[index]);

		if (same) return last.card;

		const card = flyoutOf(target, this.ships.get(target.over) ?? this.aboard);

		this.tipCard = { of, card, at: performance.now() };

		return card;
	}

	// Which card `target` shows, to tell the pointer moving onto another thing from it moving over the same one
	tipKeyOf(target, card) {
		return `${target.over ?? ''}|${target.kind}|${card.title}`;
	}

	pointing(target) {
		this.canvas.classList.toggle(
			'pointing',
			[
				'worker',
				'monitor',
				'bay',
				'engine',
				'cloner',
				'bridge',
				'lounge',
				'system',
				'log',
				'use',
				'cargo',
				'subagent',
				'background',
				'watcher',
				'delivery',
				'clash',
				'talk',
				'processes',
				...Object.keys(ROOMS),
			].includes(target?.kind),
		);
	}

	showTip(target, { x, y } = {}, card = target && this.cardOf(target)) {
		const key = card ? this.tipKeyOf(target, card) : null;
		const now = performance.now();
		// The one open, followed by the pointer: moved, and drawn again only once its readings may have changed
		const fresh = key && key === this.tipShown && now - this.tipDrawn < TIP_REDRAW_MS;

		clearTimeout(this.tipTimer);
		this.tipPending = null;
		if (this.tipShown && !key) this.tipWarm = now + TIP_WARM_MS;
		this.pointedAt = target?.over ? null : target;
		this.tipShown = key;
		this.pointing(target);
		if (!target) {
			this.tip.style.display = 'none';

			return;
		}
		if (!fresh) this.paintTip(card);

		this.placeTip({ x, y });
	}

	paintTip(card) {
		this.tipDrawn = performance.now();
		const { title, rows = [], hint, hue, titleHue, glance } = card;
		const heading = element('strong', '', title);
		// A glance: the instruments, and of the rows only those it names
		const table = rowsOf(glance ? rows.filter(row => row && glance.includes(row[0])) : rows);

		tone(this.tip, heading, hue, titleHue);
		this.tip.replaceChildren(
			plate({ ...card, title: heading, icon: iconOf(card.projectIcon) }),
			...readings(card),
			table,
			...(hint ? [element('div', 'about', hint)] : []),
		);
		this.tip.style.display = '';
		this.tipSize = { width: this.tip.offsetWidth, height: this.tip.offsetHeight };
	}

	placeTip({ x, y }) {
		const { height } = this.layout().canvas;
		const tip = this.tipSize;
		// The stage ends where the side panel begins
		const width = this.layout().beside;

		const { left, top } = tipBeside({ point: { x, y }, tip, stage: { width, height } });

		// Moved by a transform, which leaves the page's layout as it was: the next move reads it without laying it out again
		this.tip.style.transform = `translate(${left}px, ${top}px)`;
	}

	// A worker shows its card, its monitor opens its terminal; the materializer opens a new prompt; a room, a deck or an engine
	// makes the panel about it, and pressed again gives the panel back to the whole ship. Anywhere else closes what's
	// open and gives the panel back to the ship. None of it moves the view: that stays where the hand put it.
	press(point, mouse, { adding = false } = {}) {
		const target = this.hitAt(point.x, point.y);
		const { looking } = this.aboard;

		this.showTip(null);
		// A grey or terminal on another ship shown beside this one: beam over to it, and go to it
		if (target?.over && (target.kind === 'monitor' || target.kind === 'worker'))
			return this.travel(target.over, { then: target.worker.session.key });
		// Anything else on one: gone over to, and pressed there
		if (target?.over) return this.travel(target.over, { then: () => this.press(point, mouse, { adding }) });
		if (adding && (target?.kind === 'worker' || target?.kind === 'monitor')) return this.pickAlso(target.worker);
		// A terminal that's off: its last reply beside it, the view and the card about what's looked at left as they are
		if (target?.kind === 'monitor' && !live(target.worker.session)) return this.openReply(target.worker);
		// The spark between two greys: the both of them, picked together
		if (target?.kind === 'clash') {
			this.select(this.pickedAs([target.one, target.other]));
			this.focusBesideDock = true;

			return this.paintFocus();
		}
		this.select(selectionOf(target, this));
		// Something pressed is asked about, so its card comes back beside a dock; the empty dark puts things away
		this.focusBesideDock = Boolean(target);
		// A pod: its launch control, and nothing else opened
		if (target?.kind === 'cargo') {
			this.closeDock();

			return this.paintFocus();
		}
		// Its terminal opens it; the grey itself only says what it is
		if (target?.kind === 'monitor') return this.openWorker(target.worker);
		if (target?.kind === 'worker') return this.paintFocus();
		if (target?.kind === 'cloner') return this.newPrompt(undefined, point);
		// Another ship's terminal: to the transporter with it picked, to beam over once confirmed
		if (target?.kind === 'fleet') {
			this.chosenShip = target.ship.key;
			this.aboard.look('transporter', { fly: false });
			this.focusPainted = null;

			return this.paintFocus();
		}
		if (target?.kind === 'log') return this.openLog(target, point);
		if (target?.kind === 'airlock') return this.openAirlock(point);
		// The work itself opens where it's worked on: a checkout's cargo or pull request in its git, a chat in the chat, a
		// small grey in the tasks, what runs behind a seat in its ports
		if (target?.kind === 'delivery') {
			this.openChanges(target.checkout, 'review');

			return undefined;
		}
		if (target?.kind === 'person' && target.person.sessions.length) return this.openPersonChat(target.person, point);
		if (target?.kind === 'talk' && this.workerOf(target.session))
			return this.dockOrReply(this.workerOf(target.session), 'notes');
		if (target?.kind === 'subagent' && this.workerOf(target.session))
			return this.dockOrReply(this.workerOf(target.session), 'tasks');
		if (['watcher', 'background'].includes(target?.kind) && this.workerOf(target.session))
			return this.openWorker(this.workerOf(target.session));
		if (target?.kind === 'processes') return this.openRack(target, point);
		if (target?.kind === 'use' && this.workerOf(target.use.session))
			return this.openWorker(this.workerOf(target.use.session));
		// A cabinet in the lounge: its card, and its game right here in the dock
		if (target?.kind === 'cabinet') {
			this.select({ cabinet: target.cabinet });

			return this.openCabinet(target.cabinet);
		}
		if (target?.kind === 'bridge' || target?.kind === 'lounge') {
			const at = target.kind === 'bridge' ? BRIDGE : LOUNGE;

			// The bridge pressed opens its card, put away or not, as it stays until closed by hand
			if (target.kind === 'bridge') {
				this.bridgeOpen = true;
				this.bridgeFolded = false;
			}

			return this.pressFor(looking === at ? 'all' : at);
		}
		// A press says what the panel is about; the view stays where the hand put it (Look closer flies it)
		if (target?.kind === 'bay') return this.pressFor(looking === target.bay.name ? 'all' : target.bay.name);
		if (target?.room && (target.kind === 'system' || ROOMS[target.kind]))
			return this.pressFor(looking === target.room.name ? 'all' : target.room.name);
		// An MCP server's rack, or its antenna on the hull: the bank it's in
		const bank = target?.kind === 'system' && target.system?.key?.startsWith('mcp:') && this.aboard.layout.uplinks;

		if (bank) return this.pressFor(looking === bank.name ? 'all' : bank.name);
		if (target?.kind === 'engine') return this.pressFor(looking === target.engine.key ? 'all' : target.engine.key);
		// A tank: engineering, whose panel has every tank's gauges and the engines they feed
		if (target?.kind === 'fuel') {
			const engine = target.tank.engines[0]?.key;

			return this.pressFor(this.aboard.engines.some(({ key }) => key === looking) ? 'all' : engine);
		}
		// No hover on a touch screen: a touch says what it landed on
		if (target && !mouse) return this.showTip(target, point);
		if (this.card) return this.closeCard();

		this.select(null);
		this.aboard.look('all', { fly: false });
	}

	// A room, a deck or an engine pressed: the panel about it, the view left where it is; and the cards needn't say
	// that a press does that again
	pressFor(at) {
		this.aboard.look(at, { fly: false });
		if (this.aboard.pressTaught) return;
		this.aboard.pressTaught = true;
		try {
			localStorage.setItem(PRESS_TAUGHT, '1');
		} catch {
			// Kept for this page alone
		}
	}

	// Someone aboard: the chat they spoke in last, or of the one session they're in, or a pick of theirs
	openPersonChat(person, point) {
		const workers = person.sessions.map(key => this.aboard.workers.get(key)).filter(Boolean);
		const said = latestSaid(
			workers.map(({ session }) => session),
			person.name,
		);
		const spoken = said && workers.find(({ session }) => session === said.session);

		if (spoken || workers.length === 1) return this.dockOrReply(spoken ?? workers[0], 'notes');
		if (!workers.length) return undefined;

		const box = this.canvas.getBoundingClientRect();

		return openMenu({ x: box.left + point.x, y: box.top + point.y }, [
			{ heading: `Chat with ${person.name} in` },
			...workers.map(worker => ({
				label: worker.session.title || worker.session.project || 'A session',
				detail: worker.session.project,
				onPress: () => this.dockOrReply(worker, 'notes'),
			})),
		]);
	}

	// A project's rack: the ports and processes of the session in it that runs some, or a pick of each that does
	openRack({ worker, workers = [worker] }, point) {
		if (workers.length < 2) return this.dockOrReply(worker, 'shares');

		const box = this.canvas.getBoundingClientRect();

		return openMenu({ x: box.left + point.x, y: box.top + point.y }, [
			{ heading: 'Ports and processes of' },
			...workers.map(each => ({
				label: each.session.title || each.session.project || 'A session',
				detail: `${(each.session.processes ?? []).length} ${(each.session.processes ?? []).length === 1 ? 'process' : 'processes'}`,
				onPress: () => this.dockOrReply(each, 'shares'),
			})),
		]);
	}

	// The menu for what's under the point: a worker's session menu, a bay's project, an engine to look at
	openMenuAt(point, at) {
		const target = this.aboard.hit(point.x, point.y);

		this.showTip(null);
		if (target?.kind === 'worker' || target?.kind === 'monitor') return openMenu(at, this.workerMenu(target.worker));
		if (target?.kind === 'bay' || (target?.kind === 'cargo' && target.bay))
			return openMenu(at, this.bayMenu(target.bay, point));
		if (target?.kind === 'engine')
			openMenu(at, [
				{ heading: target.engine.name },
				{ label: 'Look closer', onPress: () => this.aboard.look(target.engine.key) },
			]);
	}

	// A stopped session wakes when it's answered or opened, and goes by archiving or deleting it
	workerMenu(worker) {
		const { session } = worker;
		const { remote } = session.engine;
		const stopped = session.status === 'stopped';

		return [
			{ heading: session.title || session.project || 'A new session' },
			{
				label: stopped ? 'Wake with a prompt' : 'Read and answer',
				detail: stopped ? 'Read its last reply, and answering takes it back up' : '',
				onPress: () => this.openReply(worker),
			},
			...(live(session) ? [{ label: PANELS.terminal.label, onPress: () => this.dockOrReply(worker, 'terminal') }] : []),
			{
				label: stopped ? 'Wake' : `Open session${remote ? ` on ${remote.name}` : ''}`,
				detail: stopped ? 'In its side panel, on its terminal' : '',
				onPress: () => (stopped ? this.wake(worker) : this.open(session)),
			},
			...(remote
				? [
						{
							label: session.watching ? 'Stop watching' : 'Watch',
							onPress: () => this.watch(worker, !session.watching),
						},
					]
				: sessionMenu({ ...session, live: session.status !== 'stopped' }, () => this.poll())),
		];
	}

	// Watched, a session stays aboard stopped; unwatched, it's aboard only while it runs
	async watch(worker, watching) {
		const { session } = worker;
		const { response } = session.engine.remote
			? await setRemoteWatching(session.engine.remote.url, session.id, watching)
			: await setWatching(session.id, watching);

		if (!response?.ok)
			return new Notify({ intent: 'warning', content: `Couldn't ${watching ? 'watch' : 'unwatch'} it.` });
		this.poll();
	}

	// Watched, a project stays aboard with nothing running in it, every session in it watched, new ones too; not
	// watched, it's aboard only while one of its sessions is
	watchBayAction(bay) {
		return {
			label: bay.watching ? 'Stop watching' : 'Watch',
			detail: bay.watching
				? 'It leaves the ship once nothing runs in it'
				: 'It stays aboard, and every session in it is watched, new ones too',
			onPress: () => this.watchBay(bay, !bay.watching),
		};
	}

	// On every engine the project is on: a project of one name on two paudes is one bay
	async watchBay(bay, watching) {
		const answers = await Promise.all(
			bay.engines.map(({ remote }) => setProjectWatching(bay.name, watching, remote?.url)),
		);

		if (answers.some(({ response }) => !response?.ok))
			return new Notify({ intent: 'warning', content: `Couldn't ${watching ? 'watch' : 'unwatch'} ${bay.name}.` });
		this.poll();
	}

	// What's selected: a worker or a deck, ringed on the ship; a worker or an engine has its own card in the panel
	select(selected) {
		const same = selectionKey(selected) === selectionKey(this.selected);

		this.selected = selected;
		this.aboard.selected = selectionKey(selected);
		if (!same) this.paintFocus();
	}

	// What's linked to what's pointed at and what's selected aboard: a session's pod, a pod's sessions, bracketed so the
	// one is found from the other
	linkedNow() {
		const about = thing =>
			(thing?.worker && { session: thing.worker.session }) ||
			(thing?.checkout && { checkout: thing.checkout }) ||
			(thing?.bay && { bay: thing.bay }) ||
			(thing?.engine && { engine: thing.engine }) ||
			{};
		const pointed = linksOf(about(this.pointedAt), this.aboard);
		const selected = linksOf(
			about(this.selected?.cargo ? { checkout: this.selected.cargo } : this.selected),
			this.aboard,
		);

		return [...new Set([...pointed, ...selected])];
	}

	// Several sessions picked together, for doing the same to all: `worker` added, or taken away when already picked; down
	// to one, that one selected alone
	pickAlso(worker) {
		const picked = this.selected?.group ?? (this.selected?.worker ? [this.selected.worker] : []);
		const key = worker.session.key;
		const group = picked.some(({ session }) => session.key === key)
			? picked.filter(({ session }) => session.key !== key)
			: [...picked, worker];

		this.select(this.pickedAs(group));
	}

	// Sessions picked, selected as they are: several a group, one alone, none nothing
	pickedAs(group) {
		if (group.length > 1) return groupOf(group);

		return group[0] ? selectionOf({ kind: 'worker', worker: group[0] }, this) : null;
	}

	// What's done to each of a group picked together: unwatched, so the stopped ones leave the ship
	async unwatchAll(group) {
		await Promise.all(group.map(worker => this.watch(worker, false)));
		this.select(null);
	}

	// Which of two clashing sessions has the file, or which moves, picked from a menu by the pressed button
	settleMenu([one, other], how, event) {
		const box = this.focus.getBoundingClientRect();
		const at = event?.clientX ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom };

		openMenu(at, [
			{ heading: how === 'leave' ? 'Who has the file?' : 'Who moves to a worktree?' },
			...[
				[one, other],
				[other, one],
			].map(([picked, rest]) => ({
				label: titleOf(picked),
				detail:
					how === 'leave'
						? `${titleOf(rest)} leaves it until the change is committed`
						: `${titleOf(rest)} stays where it is`,
				onPress: () => (how === 'leave' ? this.leave(rest, picked) : this.splitOff(picked, rest)),
			})),
		]);
	}

	async leave(leaver, keeper) {
		const { response, body } = await leaveClash(
			leaver.session.id,
			keeper.session.id,
			leaver.session.engine.remote?.url,
		);

		// A paude too old to know how answers with its page
		if (response?.status !== 204)
			return new Notify({ intent: 'danger', content: refusal("Couldn't settle it", response?.ok ? '' : body) });
		new Notify({
			intent: 'success',
			content: `${titleOf(keeper)} has the file. ${titleOf(leaver)} is told when it's free.`,
		});
		this.select(null);
		this.poll();
	}

	async splitOff(mover, stayer) {
		new Notify({
			intent: 'info',
			content: `Making a worktree for ${titleOf(mover)}: a repo's own setup can take a while.`,
		});

		const { error } = await splitClash(mover.session.id, stayer.session.id, mover.session.engine.remote?.url);

		if (error) return new Notify({ intent: 'danger', content: `Couldn't split them: ${error}`, timeout: 10_000 });
		new Notify({ intent: 'success', content: `${titleOf(mover)} is moving its changes to a worktree of its own.` });
		this.select(null);
		this.poll();
	}

	// Each of a group picked together deleted, asked once for all of them
	async removeAll(group) {
		const confirmed = await confirmDialog({
			header: `Delete ${group.length} sessions?`,
			body: `${group.map(({ session }) => `"${session.title || session.project || 'A new session'}"`).join(', ')}: their conversations, chats and comments are removed, and anyone invited to them loses access. This cannot be undone.`,
			confirmLabel: `Delete ${group.length}`,
			intent: 'danger',
		});

		if (!confirmed) return;

		const done = await Promise.all(
			group.map(async worker => {
				const { id, engine } = worker.session;

				return (await deleteSession(id, engine.remote?.url)).response?.ok ? worker : null;
			}),
		);
		const failed = done.filter(worker => !worker).length;

		for (const worker of done.filter(Boolean)) this.aboard.vaporize(worker.session.key);
		if (failed) new Notify({ intent: 'danger', content: `Could not delete ${plural(failed, 'session')}.` });
		this.select(null);
		this.poll();
	}

	// After each answer: a selected worker that's gone is let go, and one still aboard has its card say how it is now
	refreshSelection() {
		const { group } = this.selected ?? {};

		if (group) {
			const now = group.map(({ session }) => this.aboard.workers.get(session.key)).filter(Boolean);

			if (now.length !== group.length || now.some((worker, index) => worker !== group[index]))
				this.select(this.pickedAs(now));

			return;
		}

		const worker = this.selected?.worker;

		if (!worker) return;

		const now = this.aboard.workers.get(worker.session.key);

		if (!now || now.leaving) return this.select(null);
		this.selected = selectionOf({ kind: 'worker', worker: now }, this);
	}

	// A session pressed: running here or there, its terminal in the side panel; stopped, looked at closely where its
	// terminal waits, its card beside it
	openWorker(worker) {
		this.select(selectionOf({ kind: 'worker', worker }, this));
		if (live(worker.session)) return this.dockOrReply(worker, 'terminal');
		this.closeDock();
		this.closeCard();
		this.aboard.lookAt(worker.homeSeat ?? worker.seat);
		this.paintFocus();
	}

	workerCommands(worker) {
		const { session } = worker;
		const { remote } = session.engine;
		const stopped = session.status === 'stopped';

		// Talking to it first, then its work, then how the ship keeps it
		const panels = tabsFor(verbsFor(session)).map(({ key, label, hotkey, title }) => ({
			label,
			hotkey,
			about: title,
			group: TALK_PANELS.includes(key) ? 'talk' : 'work',
			run: () => this.openDock(worker, key),
		}));

		return [
			{
				label: stopped ? 'Wake' : 'Reply',
				hotkey: 'r',
				group: 'talk',
				run: () => (stopped ? this.wake(worker) : this.openReply(worker)),
			},
			...(live(session)
				? [
						{
							label: PANELS.terminal.label,
							hotkey: 't',
							about: PANELS.terminal.about,
							group: 'talk',
							run: () => this.dockOrReply(worker, 'terminal'),
						},
					]
				: []),
			// Another paude's session's panels are relayed through this one, its side shell among them
			...panels.filter(({ group }) => group === 'talk'),
			...panels.filter(({ group }) => group === 'work'),
			...this.podCommand(session),
			{
				label: session.watching ? 'Stop watching' : 'Watch',
				hotkey: 'w',
				group: 'ship',
				run: () => this.watch(worker, !session.watching),
			},
			...(!identity()?.owner || !session.lifetime
				? []
				: [{ label: 'Lifetime', hotkey: 'i', group: 'ship', run: event => this.lifetimeMenu(worker, event) }]),
			{ label: remote ? `Open on ${remote.name}` : 'Open', hotkey: 'o', group: 'ship', run: () => this.open(session) },
			...(!identity()?.owner
				? []
				: [{ label: 'Delete', hotkey: 'x', group: 'ship', danger: true, run: () => this.remove(worker) }]),
		];
	}

	// What a card links to made the pressed card, by its key as the ship brackets it: a grey, a pod, a project's machine
	// or an engine, as pressing it on the ship would; the view stays where it is
	focusLink(key) {
		const { aboard } = this;
		const [kind, ...rest] = key.split(':');
		const name = rest.join(':');

		this.focusBesideDock = true;
		if (kind === 'worker' && aboard.workers.get(name))
			this.select(selectionOf({ kind: 'worker', worker: aboard.workers.get(name) }, this));
		if (kind === 'cargo' && aboard.cargo.some(pod => pod.key === name))
			this.select({ cargo: aboard.cargo.find(pod => pod.key === name) });
		if (kind === 'bay' && aboard.bays.some(bay => bay.name === name)) {
			this.select(selectionOf({ kind: 'bay', bay: aboard.bays.find(bay => bay.name === name) }, this));
			this.pressFor(name);
		}
		if (kind === 'engine' && aboard.engines.some(engine => engine.key === name)) {
			this.select(selectionOf({ kind: 'engine', engine: aboard.engines.find(engine => engine.key === name) }, this));
			this.pressFor(name);
		}
		this.paintFocus();
	}

	// A session's pod in the hold, its launch control a press away from the session's card
	podCommand(session) {
		const pod = this.aboard.podOf(session);

		return pod
			? [
					{
						label: 'Its pod',
						hotkey: 'q',
						group: 'work',
						about: 'Its work not yet shipped, in the hold: its launch control',
						run: () => this.focusLink(`cargo:${pod.key}`),
					},
				]
			: [];
	}

	// How long it lasts, picked from a menu by the pressed button, or by the panel when its key was pressed: running, it
	// can be kept warm, kept going or fabled; stopped, only ordinary or short-lived
	lifetimeMenu(worker, event) {
		const { session } = worker;
		const box = this.focus.getBoundingClientRect();
		const at = event?.clientX ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom };
		const running = session.status !== 'stopped';

		openMenu(at, [
			{ heading: 'How long it lasts' },
			...Object.entries(LIFETIMES)
				.filter(([key]) => running || !WARM_LIFETIMES.includes(key))
				.map(([key, { label, detail }]) => ({
					label: key === session.lifetime ? `${label} ✓` : label,
					detail,
					onPress: () => this.setLifetime(worker, key),
				})),
		]);
	}

	async setLifetime(worker, lifetime) {
		if (worker.session.lifetime === lifetime) return;

		const { response, body } = await setLifetime(worker.session.id, lifetime, worker.session.engine.remote?.url);

		if (!response?.ok)
			return new Notify({ intent: 'warning', content: refusal("Couldn't change how long it lasts", body) });
		this.poll();
	}

	// Deleted once that's confirmed, and gone from the ship at the next answer
	// Deleting a session, for its cards: only the owner's to do
	deleter(worker) {
		return identity()?.owner ? () => this.remove(worker) : undefined;
	}

	async remove(worker) {
		const remote = worker.session.engine.remote?.url;

		if (!(await confirmDeleteSession(worker.session, id => deleteSession(id, remote)))) return;
		if (this.selected?.worker === worker) this.select(null);
		if (this.dock?.key === `session:${worker.session.key}`) this.closeDock();
		if (this.card?.anchor === worker.screen) this.closeCard();
		this.aboard.vaporize(worker.session.key);
		this.poll();
	}

	// A project's verbs. On more than one engine, each one that acts on one engine's copy says which: new prompts and
	// its lists are this paude's, and each other engine's copy is opened there
	bayCommands(bay) {
		const local = bay.engines.find(({ remote }) => !remote);
		const remotes = bay.engines.filter(({ remote }) => remote);
		const on = name => (bay.engines.length > 1 ? ` on ${name}` : '');
		const anchor = this.aboard.screen({ x: bay.x + bay.w / 2, y: bay.y + bay.d / 2 });
		const watch = this.watchBayAction(bay);

		const worker = [...this.aboard.workers.values()].find(
			({ session }) => session.project === bay.name && !session.engine.remote && session.status !== 'stopped',
		);

		return [
			...owned({
				label: local && remotes.length ? `New prompt${on(local.name)}` : 'New prompt here',
				hotkey: 'n',
				run: () => this.newPrompt(bay.name, anchor),
			}),
			...(local
				? [
						...owned({
							label: `Sessions${on(local.name)}`,
							hotkey: 'h',
							run: () => this.openProjectDock(bay.name, 'sessions'),
						}),
						{
							label: `${PANELS.files.label}${on(local.name)}`,
							hotkey: 'f',
							// The owner reads the project's folder itself; a guest only through a session they're in
							run: () => {
								if (identity()?.owner) return this.openProjectDock(bay.name, 'files');
								if (worker) return this.openDock(worker, 'files');
								new Notify({
									intent: 'warning',
									content: `Files are read through a session: start one in ${bay.name} first.`,
								});
							},
						},
						{
							label: `${PANELS.links.label}${on(local.name)}`,
							hotkey: 'l',
							run: () => this.openProjectDock(bay.name, 'links'),
						},
						{
							label: `${PANELS.artifacts.label}${on(local.name)}`,
							hotkey: 'm',
							run: () => this.openProjectDock(bay.name, 'artifacts'),
						},
					]
				: []),
			{ label: 'Look closer', hotkey: 'z', run: () => this.aboard.look(bay.name) },
			{ label: watch.label, hotkey: 'w', run: watch.onPress },
			// Each engine's copy gone over by a tidy-up of its own there
			...owned(
				...bay.engines.map((engine, index) => ({
					label: `Tidy up${on(engine.name)}`,
					...(index ? {} : { hotkey: 'y' }),
					run: () => this.tidy(engine, bay.name),
				})),
			),
			...(local
				? [
						{
							label: `Open project${on(local.name)}`,
							hotkey: 'o',
							run: () => (window.location.hash = `#/projects/${encodeURIComponent(bay.name)}`),
						},
					]
				: []),
			// Each other engine's copy by its number, or by o when there's no copy here
			...remotes.map((engine, index) => ({
				label: `Open on ${engine.name}`,
				hotkey: local || index ? String(index + 1) : 'o',
				run: () => this.openProject(engine, bay.name),
			})),
		];
	}

	bayMenu(bay, point) {
		const local = bay.engines.find(({ remote }) => !remote);
		const remotes = bay.engines.filter(({ remote }) => remote);
		const on = name => (bay.engines.length > 1 ? ` on ${name}` : '');

		return [
			{ heading: bay.name },
			...owned({
				label: local && remotes.length ? `New prompt${on(local.name)}` : 'New prompt here',
				detail: 'paude finds the session it carries on, or starts one in this project',
				onPress: () => this.newPrompt(bay.name, point),
			}),
			{ label: 'Look closer', onPress: () => this.aboard.look(bay.name) },
			this.watchBayAction(bay),
			...(local
				? owned({
						label: `Open project${on(local.name)}`,
						onPress: () => (window.location.hash = `#/projects/${encodeURIComponent(bay.name)}`),
					})
				: []),
			...remotes.map(engine => ({
				label: `Open project on ${engine.name}`,
				onPress: () => this.openProject(engine, bay.name),
			})),
		];
	}

	// The download, and what this device wants done with it after, until tapped away
	downloadCertificate() {
		window.location.href = certificateUrl();
		const steps = element('ol');

		steps.append(...certificateSteps().map(step => element('li', undefined, step)));
		new Notify({ intent: 'info', timeout: 0, content: steps });
	}

	// A pod's launch control: Launch does the next step between it and leaving, from here; pushing goes ahead of the
	// tests when asked; its changes open as a diff, in its session's side panel, or its checkout's own with none working in it
	launchCommands(checkout) {
		const worker = this.workerIn(checkout);
		const sessions = [...this.aboard.workers.values()]
			.map(({ session }) => session)
			.filter(session => session.checkout && `${session.engine.key}:${session.checkout}` === checkout.key);
		const launch = launchOf(checkout, sessions);
		const busy = this.launching.get(checkout.key);
		const changes = { label: 'Changes', hotkey: 'g', group: 'ship', run: () => this.openChanges(checkout, 'changes') };
		const session = worker && {
			label: worker.session.title || 'Its session',
			hotkey: 's',
			group: 'ship',
			run: () => {
				this.select(selectionOf({ kind: 'worker', worker }, this));
				this.paintFocus();
			},
		};

		// Another paude's checkout is launched there
		if (checkout.remote) return [changes, session].filter(Boolean);

		const launching = busy
			? { label: `${busy}…`, hotkey: 'l', group: 'launch', launch: 'busy', run: () => {} }
			: launch.next && {
					label: LAUNCH_WORDS[launch.next],
					hotkey: 'l',
					group: 'launch',
					launch: 'ready',
					run: () => this.launchStep(checkout, launch.next, sessions),
				};
		const pushAnyway = !busy &&
			checkout.unpushed > 0 &&
			!checkout.changed &&
			launch.next !== 'push' && {
				label: 'Push anyway',
				hotkey: 'p',
				group: 'launch',
				run: () => this.launchStep(checkout, 'push'),
			};

		// With no session working there, one started to see to it
		const handoffs = worker
			? []
			: handoffsOf(checkout).map(({ key, label, prompt, danger }) => ({
					label,
					hotkey: HANDOFF_KEYS[key],
					group: 'handoff',
					danger,
					about: `Starts a new session in this checkout, asked: "${prompt}"`,
					run: () => this.handOff(checkout, label, prompt),
				}));

		return [launching, pushAnyway, ...handoffs, changes, session].filter(Boolean);
	}

	// A new session in the pod's own checkout, started on `prompt`, and its terminal opened once it's aboard
	async handOff(checkout, label, prompt) {
		this.launching.set(checkout.key, `Starting a session: ${label.toLowerCase()}`);
		this.focusPainted = null;
		this.paintFocus();
		try {
			await startSessionIn({
				prompt,
				project: checkout.project,
				...(checkout.worktree && { checkout: { join: checkout.root } }),
				onArrive: place => this.dockWhenAboard(place),
			});
		} finally {
			this.launching.delete(checkout.key);
			this.focusPainted = null;
			this.poll();
		}
	}

	// One step of a pod's launch, done here: its loose files committed under the message Claude writes for them; the
	// session working there asked to run its tests or fix them; its commits pushed; its pull request opened in its git
	async launchStep(checkout, step, sessions = []) {
		const worker = this.workerIn(checkout);
		const place = worker ? worker.session.id : checkoutPlace(checkout);
		const repo = worker ? { repo: checkout.root } : undefined;
		const git = (action, body) => runGit(place, action, body, repo);
		const busy = async (words, doing) => {
			this.launching.set(checkout.key, words);
			this.focusPainted = null;
			this.paintFocus();
			try {
				return await doing();
			} finally {
				this.launching.delete(checkout.key);
				this.focusPainted = null;
				this.poll();
			}
		};
		const refused = (what, body) =>
			new Notify({ intent: 'danger', content: `Could not ${what}${body?.output ? `: ${body.output}` : '.'}` });

		if (step === 'review') return this.openChanges(checkout, 'review');
		if (step === 'test') {
			const asked = sessions.find(({ status }) => status !== 'working') ?? null;

			if (!asked)
				return new Notify({
					intent: 'warning',
					content: sessions.length
						? 'Its session is at work: ask once it has stopped.'
						: 'No session works here to run them.',
				});

			const failing = asked.tested?.state === 'failing' || sessions.some(({ tested }) => tested?.state === 'failing');
			const prompt = failing ? 'Fix the failing tests.' : 'Run the tests.';
			const { response } = asked.engine.remote
				? await sendRemotePrompt(asked.engine.remote.url, asked.id, prompt)
				: await sendPrompt(asked.id, prompt);

			if (!response?.ok) return refused(`ask ${asked.title || 'its session'}`);

			return new Notify({
				intent: 'success',
				content: `Asked ${asked.title || 'its session'}: ${prompt}`,
				timeout: 3000,
			});
		}
		if (step === 'commit')
			return busy('Claude is writing the commit', async () => {
				const { body: staged } = await git('stage', { all: true });

				if (!staged?.ok) return refused('stage its changes', staged);

				const { body: written } = await git('message');

				if (!written?.ok || !written.message) return refused('write the message', written);

				const { body: made } = await git('commit', { message: written.message });

				if (!made?.ok) return refused('commit', made);

				return new Notify({
					intent: 'success',
					content: `Committed: ${written.message.split('\n')[0]}`,
					timeout: 4000,
				});
			});
		if (step === 'push')
			return busy('Pushing', async () => {
				const { body: pushed } = await git('push');

				if (!pushed?.ok) return refused('push', pushed);

				return undefined;
			});

		return undefined;
	}

	engineCommands(engine) {
		const remote = this.remotes.find(({ url }) => url === engine.key);

		return [
			{ label: 'Look closer', hotkey: 'z', run: () => this.aboard.look(engine.key) },
			...owned(
				{ label: 'Files', hotkey: 'f', run: () => this.openMachineDock(engine, 'files') },
				{ label: 'Shell', hotkey: 's', run: () => this.openMachineDock(engine, 'shell') },
				{ label: 'Update', hotkey: 'u', run: () => this.openMachineDock(engine, 'update') },
			),
			// This paude's own certificate root, for a phone to trust it enough to install it as an app
			...(!remote && certificateUrl()
				? [{ label: 'Certificate', hotkey: 'c', run: () => this.downloadCertificate() }]
				: []),
			...(!remote && identity()?.owner ? [{ label: 'Open on phone', hotkey: 'p', run: () => openOnPhone() }] : []),
			...(remote
				? [
						{ label: 'Sessions', hotkey: 'h', run: () => this.openShipDock('sessions', [remote], engine.name) },
						...owned({
							label: 'Watches',
							hotkey: 'w',
							run: () => this.openShipDock('watches', [remote], engine.name),
						}),
						{ label: `Open ${engine.name}`, hotkey: 'o', run: () => this.openEngine(remote) },
					]
				: owned(
						{ label: 'Sessions', hotkey: 'h', run: () => this.openShipDock('sessions', [], engine.name) },
						{ label: 'Watches', hotkey: 'w', run: () => this.openShipDock('watches', [], engine.name) },
					)),
		];
	}

	placeCommands(place) {
		const prompt = { label: 'New prompt', hotkey: 'n', run: () => this.newPrompt() };
		const folder = { label: 'Add a folder', hotkey: 'a', run: () => this.openShipDock('folders') };

		if (place === 'new')
			return owned(prompt, { label: 'Find a session', hotkey: 'f', run: () => this.findSession(null) }, folder);

		return [
			...owned(
				{ label: 'All sessions', hotkey: 'h', run: () => this.openShipDock('sessions') },
				folder,
				prompt,
				{
					label: 'Tidy the ship',
					hotkey: 'y',
					run: () => this.tidyShip(),
				},
				{
					label: 'Signals',
					hotkey: 'i',
					run: () => (window.location.hash = '#/signals'),
				},
				{
					label: 'Watches',
					hotkey: 'w',
					run: () => this.openShipDock('watches'),
				},
			),
			{ label: 'Look closer', hotkey: 'z', run: () => this.aboard.look(BRIDGE) },
		];
	}

	// However it was opened (from home, a session's page or a project's), it opens on the bridge, selected and framed:
	// where the one looking has just walked to; selected only once the ship has come in and opened with them walked
	// aboard, so nothing is picked under their arrival
	focusOpened() {
		if (this.focusedOpen) return;
		// The view is told the bridge from the first answer, to go there the moment it's let go of over the airlock:
		// told only once they'd walked aboard, it had set off for the whole ship meanwhile and turned
		if (!this.bridgeLooked && this.answers) {
			this.bridgeLooked = true;
			this.aboard.look(BRIDGE);
		}
		if (!this.aboard?.settled()) return;
		this.focusedOpen = true;
		this.select(selectionOf({ kind: 'bridge' }, this));
		// Other ships were left showing beside this one: the view opens on all of them, or the choice looks forgotten,
		// with them out of sight below the bridge
		this.frameFleet();
	}

	// The view flown to take in this ship and every other shown beside it; left as it is when there's none
	frameFleet() {
		// Where each will stand, not where one just shown is now: that's still far astern, on its way in
		const box = fleetBox(
			this.shipsShown({ settled: true })
				.filter(({ key, ship }) => ship === this.aboard || this.fleetShown.has(key))
				.map(({ ship, at }) => ({ extent: ship.extent(), at })),
		);

		if (box) this.aboard.lookOver(box);
	}

	// Everything aboard come in: the plating of the ship the viewer boards opened, and the rest's once it's done, so
	// none shows what's aboard before the one being boarded does
	opened() {
		if (this.loaded) return;
		this.loaded = true;
		this.aboard.open();
	}

	// The other ships' plating opens once the boarded one's has all gone
	openFleet() {
		if (!this.loaded || this.aboard.sealed || this.aboard.coverOf() > 0) return;
		for (const ship of this.ships.values()) if (ship.sealed) ship.open();
	}

	// Which engines and projects the ship shows, each toggled; every one listed, those hidden too
	// A dock for the whole ship, or one engine: its sessions to find, read and wake, and folders to add as projects
	// The projects list, with the view on where the projects are aboard: their bays, all of them
	openProjects() {
		this.openShipDock('projects');
		this.aboard.lookOverBays();
	}

	// The devices that are this ship's engines, with the view on engineering, where they are
	openDevices() {
		this.openShipDock('devices');

		const [engine] = this.aboard.engines;

		if (engine) this.aboard.look(engine.key);
	}

	openShipDock(open, remotes = this.remotes, only) {
		const withLocal = !only || only === localName();
		const watches = watchesPane({
			machines: () => [
				...(withLocal ? [{ name: localName() }] : []),
				...((only ? remotes : this.remotes) ?? []).map(({ name, url }) => ({ name, url })),
			],
			openSession: (id, machine) => this.openWatchSession(id, machine),
			onStarted: (id, { url }) => this.dockWhenAboard({ id, ...(url && { remote: { url } }) }),
		});

		this.openListDock(`ship:${only ?? 'all'}`, {
			title: only ? `Sessions and watches on ${only}` : 'Sessions, projects and watches',
			about: only ? 'find, wake or start one' : 'on every paude you use: find, wake or start one',
			entries: [
				sessionsPane({
					remotes,
					local: withLocal,
					onPick: session => this.pick(session),
					changed: () => this.poll(),
				}),
				...(withLocal
					? [
							projectsPane({
								remotes: only ? [] : remotes,
								onStart: (project, remote) => (this.closeDock(), this.newPrompt(project, undefined, remote)),
								onOpenThere: (remote, project) => this.openProject({ name: remote.name, remote }, project),
								onWatched: () => this.poll(),
							}),
							foldersPane({
								onAdded: names => this.added(names),
								machines: [
									{ name: localName(), url: null },
									...(only ? [] : (this.remotes ?? []).filter(({ error }) => !error)),
								],
							}),
							watches,
							enginesPane({
								remotes: this.remotes,
								localName: localName(),
								onConnected: () => (this.closeDock(), this.findRemotes().then(() => this.poll())),
							}),
						]
					: owned(watches)),
			],
			open,
		});
	}

	// A project's dock: its sessions, and what they brought up and made
	openProjectDock(project, open) {
		this.openListDock(`project:${project}`, {
			title: project,
			about: 'every session in it, and what they brought up and made',
			entries: [
				sessionsPane({ project, onPick: session => this.pick(session), changed: () => this.poll() }),
				...(identity()?.owner ? [projectFilesPane(project)] : []),
				...projectPanes(project),
			],
			open,
		});
	}

	openCabinet(cabinet, open = 'game') {
		const opened = this.openCabinetDock(cabinet, open);

		// Whoever is looking walks over to the cabinet to play it, for as long as its dock is open
		this.aboard.playAt(cabinet.id);

		return opened;
	}

	openCabinetDock(cabinet, open) {
		const current = () => (this.aboard.cabinets ?? []).find(({ id }) => id === cabinet.id) ?? cabinet;

		// A guest of the lounge plays the game and sees how it's doing; its addresses and managing it are the owner's
		if (!identity()?.owner)
			return this.openListDock(`cabinet:${cabinet.id}`, {
				title: cabinet.title,
				about: 'a game on the mother hub',
				entries: [cabinetPane({ cabinet }), cabinetInfoPane({ current })],
				open,
				buttons: [],
			});

		return this.openListDock(`cabinet:${cabinet.id}`, {
			title: cabinet.title,
			about: 'a game on the mother hub',
			entries: [
				cabinetPane({ cabinet }),
				cabinetSharePane({ cabinet }),
				cabinetManagePane({ current, changed: () => this.poll() }),
			],
			open,
			// Where a session's dock has its button to open the session, and the same mark
			buttons: [
				button('', () => this.openCabinetTab(cabinet), {
					icon: 'up-right-from-square',
					title: 'Open in its own tab',
					className: 'icon-only variant-flat',
				}),
			],
		});
	}

	// A cabinet's game in a tab of its own. The tab is opened at the press, before its address is known, so the
	// browser takes it as the person's doing and doesn't block it
	async openCabinetTab(cabinet) {
		const tab = window.open('', '_blank');
		const address = await cabinetAddress(cabinet);

		if (address && tab) tab.location = address;
		else {
			tab?.close();
			new Notify({
				intent: 'warning',
				content: address ? 'The browser would not open a tab.' : `${cabinet.title} has nowhere to open from.`,
			});
		}
	}

	// A cabinet into the lounge or out of it, then the ship laid again with it or without
	async watchCabinet(id, watch, remote) {
		const { response } = await setCabinetWatched(id, watch, remote?.url);

		if (!response?.ok) return new Notify({ intent: 'danger', content: 'Could not change the lounge.' });
		if (!watch && this.dock?.key === `cabinet:${id}`) this.closeDock();
		this.poll();
	}

	// Every cabinet the hub has, each to put in the lounge or take out of it
	cabinetMenu(point) {
		const cabinets = this.aboard?.cabinets ?? [];
		const box = this.canvas.getBoundingClientRect();

		return openMenu({ x: box.left + (point?.x ?? box.width / 2), y: box.top + (point?.y ?? box.height / 2) }, [
			{ heading: cabinets.length ? 'Cabinets in the lounge' : 'No games on a mother hub' },
			...cabinets.map(cabinet => ({
				label: cabinet.title,
				detail: cabinet.running ? 'on' : 'off',
				...(cabinet.watched && { icon: 'check' }),
				onPress: () => this.watchCabinet(cabinet.id, !cabinet.watched, cabinet.remote),
			})),
		]);
	}

	openListDock(key, options) {
		if (this.dock?.key === key) return this.dock.card.show(options.open);

		this.closeDock();
		this.closeCard();

		const card = listDock({ ...options, onClose: () => this.closeDock() });

		resizable(card);
		this.dock = { card, key };
		// A dock opened takes the card's place; pressing something on the ship brings it back beside the dock
		this.focusBesideDock = false;
		this.house(card);

		return card.opened();
	}

	// A session picked from a list: its worker if it's aboard, selected and its reply open; otherwise a card to read
	// what's known of it and wake it with a prompt
	pick(session) {
		const key = sessionKey(session.remote ? session.remote.url : LOCAL, session.id);
		const worker = this.aboard.workers.get(key);

		if (worker?.seat) return this.openWorker(worker);

		const engine = session.remote
			? { key: session.remote.url, name: session.remote.name, remote: session.remote }
			: { key: LOCAL, name: localName() };
		const known = { ...session, engine, status: 'stopped', reply: null };

		this.closeDock();
		this.openCard(
			replyCard({
				session: known,
				note: 'Not running: a prompt here wakes it and carries on where it left off.',
				onOpen: () => this.open(known),
				onClose: () => this.closeCard(),
			}),
			{
				x: this.stage.elem.clientWidth / 2,
				y: this.stage.elem.clientHeight / 3,
			},
		);
	}

	// Folders just added: their projects show aboard at the next answer, and a prompt to start the first of them
	added(names) {
		this.closeDock();
		this.poll();
		if (names.length === 1) this.newPrompt(names[0]);
	}

	async openEngine(remote) {
		const { body, response } = await openRemote(remote.url, { home: true });

		if (response?.ok) window.location.href = body.link;
		else
			new Notify({
				intent: 'danger',
				content: refusal(`Could not reach ${remote.name}`, body),
			});
	}

	// A step in or out about the middle of the view
	zoomBy(factor) {
		const { clientWidth: width, clientHeight: height } = this.stage.elem;

		this.aboard.zoom(factor, { x: width / 2, y: height / 2 });
	}

	// The zoom buttons greyed at the ends of the range, as the view stands this frame
	showZoom() {
		const { zoom } = this.aboard.camera;

		if (this.shownZoom === zoom) return;
		this.shownZoom = zoom;
		this.zoomButtons.in.disabled = zoom >= ZOOMS.most;
		this.zoomButtons.out.disabled = zoom <= this.aboard.leastZoom;
	}

	hotkey(event) {
		if (event.shiftKey || event.repeat) return;

		const command = this.focusCommands?.find(({ hotkey }) => hotkey === event.key.toLowerCase());

		if (!command) return;
		event.preventDefault();
		command.run();
	}

	// The next session needing you, most pressing first, selected and looked at; round again after the last
	nextNeed(direction) {
		const needed = triage(this.aboard.sessions, this.aboard.read);

		if (!needed.length) return;

		const at = needed.findIndex(({ session }) => session.key === this.selected?.worker?.session.key);
		const { session } = needed[(at + direction + needed.length) % needed.length];
		const worker = this.aboard.workers.get(session.key);

		if (!worker?.seat) return;
		this.select(selectionOf({ kind: 'worker', worker }, this));
		this.aboard.lookAt(worker.seat);
	}

	// A watch's session, on `machine`: docked while it runs; one not running, or not aboard yet, on its own page
	openWatchSession(id, machine) {
		const worker = this.aboard.workers.get(sessionKey(machine.url ?? LOCAL, id));

		if (worker && live(worker.session)) this.openDock(worker, 'terminal');
		else openSessionOn(id, machine);
	}

	// A session's panels docked at the side, opened on `key`; the same session's dock switches to it
	openDock(worker, key, { wake = false } = {}) {
		const { session } = worker;

		if (this.dock?.key !== `session:${session.key}`) {
			this.closeDock();
			this.closeCard();

			const card = dockCard({
				session,
				// Waking it: its terminal attached is what wakes it
				live: wake || live(session),
				open: key,
				onOpen: () => this.open(session),
				onClose: () => this.closeDock(),
				onDelete: this.deleter(worker),
				// Started from one of its past turns: opened here once it's aboard, as a new session is
				onForked: id => this.dockWhenAboard({ id }),
			});

			resizable(card);
			this.dock = { card, key: `session:${session.key}` };
			// A dock opened takes the card's place; pressing something on the ship brings it back beside the dock
			this.focusBesideDock = false;
			this.house(card);

			return card.opened();
		}

		return this.dock.card.show(key);
	}

	// A machine's own Files and Shell docked at the side, in its home folder, opened on `key`; the same machine's dock
	// switches to it
	// The changes of a pod, as one diff of all it would ship, its git a tab away; or its git, on the tab `key`: in its session's side panel, on the pod's repository, with one working in it;
	// else its checkout's own git and files. The pod's launch control stays beside it
	openChanges(checkout, key = 'git') {
		const worker = this.workerIn(checkout);
		const git = worker ? this.openDock(worker, 'git') : this.openCheckoutDock(checkout);

		this.focusBesideDock = true;
		git.showTab(key);
		git.showRepo(checkout.root);
		if (key !== 'changes' || !(checkout.changed || checkout.unpushed)) return git;

		const files = this.dock.card.show('files');

		files.openDiffSet({ source: 'compare', ...(worker && { repo: checkout.root }) });

		return files;
	}

	openCheckoutDock(checkout) {
		if (this.dock?.key !== `checkout:${checkout.key}`) {
			this.closeDock();
			this.closeCard();

			const card = checkoutDock({ checkout, onClose: () => this.closeDock() });

			resizable(card);
			this.dock = { card, key: `checkout:${checkout.key}` };
			this.house(card);

			return card.opened();
		}

		return this.dock.card.show('git');
	}

	openMachineDock(engine, key) {
		if (this.dock?.key !== `machine:${engine.key}`) {
			this.closeDock();
			this.closeCard();

			const card = machineDock({
				engine,
				remote: this.remotes.find(({ url }) => url === engine.key)?.url,
				open: key,
				onClose: () => this.closeDock(),
			});

			resizable(card);
			this.dock = { card, key: `machine:${engine.key}` };
			// A dock opened takes the card's place; pressing something on the ship brings it back beside the dock
			this.focusBesideDock = false;
			this.house(card);

			return card.opened();
		}

		return this.dock.card.show(key);
	}

	// Woken in its side panel, on its terminal: attaching it wakes it, here or on another paude
	wake(worker) {
		this.select(selectionOf({ kind: 'worker', worker }, this));
		this.seen(worker.session);

		return this.openDock(worker, 'terminal', { wake: true });
	}

	// A tidy-up started on `engine`'s paude, of `project` there or of every project it has: its session's panel opens once
	// it's aboard (`open`), or a note says it's started
	async tidy(engine, project, { open = true } = {}) {
		const url = engine.key === LOCAL ? null : engine.key;
		const local = () => (project ? tidyProject(project) : tidyMachine());
		// Its server reads what every session left open before it answers, which takes a while: asked again meanwhile,
		// it's already on its way
		const scope = `${engine.key} ${project ?? ''}`;

		this.tidiesStarting ??= new Set();
		if (this.tidiesStarting.has(scope)) return;
		this.tidiesStarting.add(scope);
		new Notify({
			intent: 'info',
			content: `Starting a tidy-up on ${engine.name}: reading what each session left open.`,
		});

		const { body, response } = await (url ? tidyRemote(url, project) : local()).finally(() =>
			this.tidiesStarting.delete(scope),
		);

		if (!response?.ok)
			return new Notify({
				intent: 'danger',
				content:
					typeof body === 'string' && body
						? body
						: `Could not start the tidy-up on ${engine.name}: the server answered ${response?.status}.`,
				timeout: 10_000,
			});
		if (open) this.dockWhenAboard({ id: body.id, remote: url && { url, name: engine.name } });
		else new Notify({ intent: 'info', content: `Tidying up ${engine.name}: its session is on the bridge.` });
	}

	// Every machine on the ship gone over, each by a tidy-up of its own there, as deleting is each machine's own; this
	// paude's opened, the others told
	async tidyShip() {
		const engines = this.aboard.engines.filter(({ quiet }) => !quiet);
		const opened = engines.find(({ key }) => key === LOCAL) ?? engines[0];

		await Promise.all(engines.map(engine => this.tidy(engine, undefined, { open: engine === opened })));
	}

	// A session just placed (`id`, on `remote` or here): its side panel opens on its terminal once it's aboard, which
	// may be a few answers away for a new one
	dockWhenAboard({ id, remote }) {
		this.arriving = { key: sessionKey(remote ? remote.url : LOCAL, id), until: Date.now() + ARRIVING_MS };
		this.poll();
	}

	dockArrived() {
		const { worker, arriving } = arrivalOf(this.arriving, this.aboard.workers, Date.now());

		this.arriving = arriving;
		if (worker) this.wake(worker);
	}

	// A panel of a session, here or on another paude (relayed through this one); another paude's stopped session opens
	// its reply for its terminal
	dockOrReply(worker, key) {
		this.select(selectionOf({ kind: 'worker', worker }, this));
		if (worker.session.engine.remote) {
			if (key === 'terminal' && !live(worker.session)) return this.openReply(worker);
			this.seen(worker.session);

			return this.openDock(worker, key);
		}
		// Its terminal attached marks it seen on its engine; here at once
		if (key === 'terminal' && this.aboard.needs(worker.session) === 'unread') {
			this.aboard.markRead(worker.session);
			this.paintFocus();
		}

		return this.openDock(worker, key);
	}

	// A session on this paude working in a checkout, the one at work first, for its git
	workerIn(checkout) {
		const working = [...this.aboard.workers.values()].filter(
			({ session }) =>
				!session.engine.remote && session.checkout && `${session.engine.key}:${session.checkout}` === checkout.key,
		);

		return (
			working.find(({ session }) => session.status === 'working') ??
			working.find(({ session }) => session.status !== 'stopped') ??
			working[0]
		);
	}

	closeDock() {
		// Done with a cabinet's game: back from it to where they belong
		for (const ship of this.ships.values()) ship.playAt(null);
		this.dock?.card.dispose();
		this.dock?.card.remove();
		this.dock = null;
		this.focusPainted = null;
		this.tendDrawer();
	}

	// A prompt placed as from home: anywhere, or in `project`
	// A new prompt, in `project` to begin with: one only another paude has starts a session there, and the card's choice
	// of projects says which those are
	newPrompt(project, anchor, remote) {
		const projects = this.aboard.bays.map(bay => ({ name: bay.name, remote: remoteOfBay(bay) }));
		const picked = project && (projects.find(({ name }) => name === project) ?? { name: project, remote });

		this.openCard(
			promptCard({
				project: picked ? { ...picked, remote: picked.remote ?? remote } : undefined,
				projects,
				onSent: () => this.aboard.charge(),
				onArrive: place => this.dockWhenAboard(place),
				onFind: found => this.findSession(found),
				onClose: () => this.closeCard(),
			}),
			anchor ?? this.aboard.screen(this.bridgeDoor()),
		);
	}

	// The sessions to search and open: a project's here, every one on the paude a project is on, or every one aboard
	// The search over every session on every paude, its box ready to type in
	findAnywhere() {
		this.findSession(null);
		requestAnimationFrame(() => this.dock?.card.querySelector('input[type="search"]')?.focus());
	}

	findSession(project) {
		if (project?.remote) return this.openShipDock('sessions', [project.remote], project.remote.name);
		if (project) return this.openProjectDock(project.name, 'sessions');

		return this.openShipDock('sessions');
	}

	bridgeDoor() {
		const bridge = this.aboard.bridge;

		return bridge ? { x: bridge.x + bridge.w / 2, y: bridge.y + bridge.d } : { x: 0, y: 0 };
	}

	async openProject(engine, project) {
		const { body, response } = await openRemote(engine.remote.url, { project });

		if (response?.ok) window.location.href = body.link;
		else
			new Notify({
				intent: 'danger',
				content: refusal(`Could not reach ${engine.name}`, body),
			});
	}

	openCard(card, anchor, { focus = true } = {}) {
		this.closeCard();
		this.card = { card, anchor };
		this.framed();
		this.house(card);
		this.placeCard();
		card.opened?.();
		if (focus) card.querySelector('textarea')?.focus({ preventScroll: true });
	}

	// What a ship's view keeps clear for the panel about what's looked at: the card's width at the right, or on a
	// phone the drawer as big as it stands: its height under the ship, or on its side its width beside it. The bridge's
	// put away because the ship didn't fit beside it (tucked), the drawer is kept clear as big as it opens at most, so
	// the room made doesn't open it again.
	reserve(ship) {
		if (!onPhone()) return ship.keepClear({ aside: FOCUS_WIDTH + 32, below: 0 });

		const { width = 0, height = 0 } = this.stageSize ?? {};
		const tucked = Boolean(this.bridgeTucked);

		if (window.matchMedia(DRAWER_BESIDE).matches) {
			const opens = Math.min(width / 2, FOCUS_WIDTH);

			return ship.keepClear({ aside: tucked ? (ship.tight && opens) || 0 : (this.drawerWide ?? 0), below: 0 });
		}

		const opens = parseFloat(this.stage.elem.style.getPropertyValue('--drawer')) || height * DRAWER_OPENS;

		// Over the bar, it covers none of the stage
		if (!tucked) return ship.keepClear({ aside: 0, below: Math.min(this.drawerTall ?? 0, height) });

		return ship.keepClear({ aside: 0, below: ship.tight ? Math.min(opens, height - 24) : 0 });
	}

	// A dock or a card put on the stage, in the drawer: a phone's, or no box of its own on a wider screen
	house(card) {
		this.drawer.append(card);
		this.tendDrawer();
	}

	// The panel about what's looked at and the card open, framed off a phone; on one, plain blocks in its drawer
	framed() {
		for (const card of [this.focus, this.card?.card].filter(Boolean))
			if (onPhone()) delete card.dataset.augmentedUi;
			else card.dataset.augmentedUi = FRAME.large;
	}

	// The drawer shows while anything is in it
	tendDrawer() {
		const shown = this.focus.style.display !== 'none';

		this.drawer.style.display = shown || this.dock || this.card ? '' : 'none';
		this.drawer.classList.toggle('fits', !this.dock && !this.card);
	}

	workerOf(session) {
		return session && this.aboard.workers.get(session.key);
	}

	// The airlock: who's come aboard by invite, by the session of this machine each came in to, each session's People
	// a press away
	openAirlock(point) {
		const people = [...(this.aboard.people?.values() ?? [])].filter(({ role }) => role !== 'owner');
		const aboard = [...this.aboard.workers]
			.filter(([, { leaving, session }]) => !leaving && !session.engine.remote)
			.map(([key, { session }]) => ({ session, guests: people.filter(({ sessions }) => sessions.includes(key)) }));

		this.openCard(
			airlockCard({
				aboard,
				onPeople: session => {
					const worker = this.workerOf(session);

					this.closeCard();
					if (worker) this.openDock(worker, 'people');
				},
				onClose: () => this.closeCard(),
			}),
			point,
			{ focus: false },
		);
	}

	// A system's log beside its console, each use in it opening its session's reply
	openLog({ room, system }, point) {
		this.openCard(
			logCard({
				title: `${titled(room.name)} log`,
				about: `${plural(system.uses ?? 0, 'use')} in the last ten minutes${system.failures ? `, ${system.failures} failed` : ''}`,
				log: system.log ?? [],
				onPick: use => this.workerOf(use.session) && this.openWorker(this.workerOf(use.session)),
				onClose: () => this.closeCard(),
			}),
			point,
		);
	}

	// Reading it is seeing it, here and on the engine it runs on
	// A running session opens its side panel on its terminal, to read and type in; the card is only for one stopped, to
	// wake it
	openReply(worker) {
		const { session } = worker;

		if (live(session)) {
			this.seen(session);

			return this.dockOrReply(worker, 'terminal');
		}

		this.openCard(
			replyCard({
				session,
				onOpen: () => this.open(session),
				// Answered stopped, it wakes: its side panel opens on it
				onSent: () => this.wake(worker),
				onClose: () => this.closeCard(),
				onDelete: this.deleter(worker),
				onPanel: key => this.openDock(worker, key),
			}),
			worker.screen,
		);
		this.card.worker = worker;
		this.seen(session);
	}

	seen(session) {
		if (this.aboard.needs(session) !== 'unread') return;

		this.aboard.markRead(session);
		this.paintFocus();
		if (session.engine.remote) markRemoteSeen(session.engine.remote.url, session.id);
		else markSeen(session.id);
	}

	closeCard() {
		this.card?.card.dispose?.();
		this.card?.card.remove();
		this.card = null;
		this.tendDrawer();
	}

	// Beside what it came from, following it as it moves, kept inside the stage
	placeCard() {
		place(this.cardSpot());
	}

	// Where the card goes, measured before anything's moved, so a frame lays the page out once; on a phone it's a drawer,
	// placed by its style
	cardSpot() {
		if (!this.card || onPhone()) return null;

		const { card, worker } = this.card;
		const point = worker?.screen ?? this.card.anchor;

		if (!point) return null;

		const stage = this.stageSize ?? this.stage.elem.getBoundingClientRect();
		// Kept to what the side panel leaves, so it isn't opened under it
		const { left, top } = cardBeside({
			point,
			card: card.getBoundingClientRect(),
			stage: { width: this.besideDock(), height: stage.height },
		});

		return { elem: card, left: `${left}px`, top: `${top}px` };
	}

	// The room looked at, whichever way it came to be; nothing while the whole ship, a worker's seat or free roaming is
	focusedRoom() {
		const { aboard, selected } = this;
		const { looking } = aboard;

		// What's selected first: several sessions picked together, a session, or an engine
		if (selected?.group)
			return { key: selectionKey(selected), kind: 'group', group: selected.group, room: aboard.bridge };
		if (selected?.worker) {
			const { worker } = selected;
			const seat = worker.homeSeat ?? worker.seat;
			// Beside its terminal, where it's looked at
			const room = seat ? { x: seat.x - 0.9, y: seat.y - 1.6, w: 1.8, d: 1.8 } : aboard.bridge;

			return { key: `worker:${worker.session.key}`, kind: 'worker', worker, room };
		}
		// A cabinet in the lounge: as it is now, by its game
		if (selected?.cabinet) {
			const cabinet = (aboard.cabinets ?? []).find(({ id }) => id === selected.cabinet.id) ?? selected.cabinet;

			return { key: `cabinet:${cabinet.id}`, kind: 'cabinet', cabinet, room: aboard.lounge ?? aboard.bridge };
		}
		// A pod, as it is now: gone once it's shipped
		if (selected?.cargo) {
			const checkout = aboard.cargo.find(({ key }) => key === selected.cargo.key);

			if (checkout) return { key: `cargo:${checkout.key}`, kind: 'cargo', checkout, room: aboard.layout.hold };
		}
		if (selected?.engine)
			return {
				key: `engine:${selected.engine.key}`,
				kind: 'engine',
				engine: selected.engine,
				room: aboard.layout.engineering,
			};

		// The whole ship has the bridge's panel, where the ship's health, what needs you and starting work are kept
		if (!looking || looking === 'all')
			return aboard.bridge ? { key: 'bridge', kind: 'bridge', room: aboard.bridge } : null;

		const bay = aboard.bays.find(({ name }) => name === looking);

		if (bay) return { key: `bay:${bay.name}`, kind: 'bay', room: bay, bay };
		if (looking === BRIDGE && aboard.bridge) return { key: 'bridge', kind: 'bridge', room: aboard.bridge };
		if (looking === LOUNGE && aboard.lounge) return { key: 'lounge', kind: 'lounge', room: aboard.lounge };
		if (aboard.engines.some(({ key }) => key === looking))
			return { key: 'engineering', kind: 'engineering', room: aboard.layout.engineering };

		const room = aboard.roomOf(looking);

		return room?.kind ? { key: `room:${room.kind}:${room.name}`, kind: room.kind, room } : null;
	}

	// What the panel beside a room says, with Look closer last among its verbs: the view flies to what the panel is about
	// only when asked, so everything it can be about offers the ask
	focusOf(focus) {
		const panel = this.panelOf(focus);

		return {
			...panel,
			commands: [
				...(panel.commands ?? []).filter(({ hotkey }) => hotkey !== 'z'),
				{ label: 'Look closer', hotkey: 'z', group: 'ship', run: () => this.lookCloser(focus) },
			],
		};
	}

	// A card's crew, each face pressed as its grey on the ship is: picked, the card about it
	pressableCrew(crew = []) {
		return crew.map(member => ({
			...member,
			run: () => {
				const worker = this.aboard.workers.get(member.session.key);

				if (!worker) return;
				this.select(selectionOf({ kind: 'worker', worker }, this));
				this.paintFocus();
			},
		}));
	}

	// The view flown to what the panel is about: a grey where it is (its seat, its couch, its way), a project's machine,
	// engineering, the bridge, the lounge or another room
	lookCloser({ kind, worker, group, bay, engine, room }) {
		const { aboard } = this;
		const spot = worker && (aboard.walking(worker) ? worker : worker.seat);

		if (spot) return aboard.lookAt(spot);
		if (bay) return aboard.look(bay.name);
		if (engine || kind === 'engineering') return aboard.look((engine ?? aboard.engines[0])?.key);
		if (kind === 'lounge') return aboard.look(LOUNGE);
		if (worker || group || kind === 'bridge' || !room?.name) return aboard.look(BRIDGE);

		return aboard.look(room.name);
	}

	// What the panel beside a room says: the room's facts as its flyout has them, what's in it to pick, and its verbs
	panelOf(focus) {
		const { aboard } = this;
		const { kind, room, bay, worker, engine } = focus;

		if (kind === 'worker')
			return { ...flyoutOf({ kind: 'worker', worker }, aboard), commands: this.workerCommands(worker) };
		if (kind === 'engine')
			return { ...flyoutOf({ kind: 'engine', engine }, aboard), commands: this.engineCommands(engine) };
		if (kind === 'cargo') {
			const card = flyoutOf({ kind: 'cargo', checkout: focus.checkout }, aboard);

			return {
				...card,
				hint: undefined,
				crew: this.pressableCrew(card.crew),
				commands: this.launchCommands(focus.checkout),
			};
		}
		if (kind === 'cabinet') {
			const { cabinet } = focus;

			return {
				...flyoutOf({ kind: 'cabinet', cabinet }, aboard),
				commands: [
					{ label: 'Play here', hotkey: 'p', run: () => this.openCabinet(cabinet) },
					{ label: 'Open in its own tab', hotkey: 't', run: () => this.openCabinetTab(cabinet) },
					{ label: 'Share', hotkey: 's', run: () => this.openCabinet(cabinet, 'share') },
					...owned({ label: 'Manage', hotkey: 'm', run: () => this.openCabinet(cabinet, 'manage') }),
				],
			};
		}
		if (kind === 'group') {
			const { group } = focus;
			const clash = clashOf(group);

			if (clash) {
				const card = flyoutOf({ kind: 'clash', ...clash }, aboard);

				return {
					...card,
					hint: undefined,
					crew: this.pressableCrew(card.crew),
					commands: [
						...owned(
							{
								label: 'Let one have it',
								hotkey: 'l',
								about: 'The other leaves the file, and picks it up again once the change there is done',
								run: event => this.settleMenu(group, 'leave', event),
							},
							{
								label: 'Split them',
								hotkey: 's',
								about: 'One moves to a worktree of its own, with its changes',
								run: event => this.settleMenu(group, 'split', event),
							},
						),
						{ label: 'Clear', hotkey: 'c', run: () => this.select(null) },
					],
				};
			}

			return {
				title: `${group.length} sessions picked`,
				rows: [
					['on', [...new Set(group.map(({ session }) => session.engine.name))].join(', ')],
					['stopped', String(group.filter(({ session }) => session.status === 'stopped').length)],
				],
				items: group.map(worker => ({
					label: worker.session.title || worker.session.project || 'A new session',
					detail: worker.session.project,
					run: () => this.select(selectionOf({ kind: 'worker', worker }, this)),
				})),
				commands: [
					{ label: 'Stop watching all', hotkey: 'u', run: () => this.unwatchAll(group) },
					...(identity()?.owner ? [{ label: 'Delete all', hotkey: 'x', run: () => this.removeAll(group) }] : []),
					{ label: 'Clear', hotkey: 'c', run: () => this.select(null) },
				],
			};
		}

		const workerItem = worker => {
			const { session } = worker;
			const need = aboard.needs(session);

			return {
				label: session.title || session.project || 'A new session',
				project: session.project,
				detail: [need ? NEEDS[need] : doing(session), session.tested?.said].filter(Boolean).join(' · '),
				tone: (need === 'asking' && 'warn') || ({ working: 'busy', stopped: 'off' }[session.status] ?? ''),
				run: () => this.openWorker(worker),
			};
		};
		const workersIn = keys => keys.map(key => aboard.workers.get(key)).filter(Boolean);

		if (kind === 'bay') {
			const flyout = flyoutOf({ kind: 'bay', bay }, aboard);
			const checkouts = aboard.repos.filter(({ project }) => project === bay.name);

			return {
				...flyout,
				crew: this.pressableCrew(flyout.crew),
				items: [
					...workersIn(bay.sessions).map(workerItem),
					...checkouts.map(checkout => ({
						label: checkout.branch ?? 'no branch',
						detail: [
							cargoWords(checkout),
							checkout.pullRequest?.state === 'OPEN' &&
								`#${checkout.pullRequest.number} ${checkStatus(checkout.pullRequest)}`,
						]
							.filter(Boolean)
							.join(' · '),
						tone: checkout.pullRequest?.checks?.failing ? 'warn' : '',
						run: () => this.openChanges(checkout, 'changes'),
					})),
				],
				commands: this.bayCommands(bay),
			};
		}
		if (kind === 'system') {
			const system = aboard.systemOf(room);
			const flyout = flyoutOf({ kind: 'system', room, system }, aboard);

			return {
				...flyout,
				items: (system?.log ?? []).slice(0, 6).map(use => ({
					label: use.detail ?? use.tool,
					detail: [use.failed && 'failed', use.tool, relativeTime(Date.now() - use.ago)].filter(Boolean).join(' · '),
					tone: use.failed ? 'warn' : '',
					run: () => this.workerOf(use.session) && this.openWorker(this.workerOf(use.session)),
				})),
				commands: system
					? [{ label: 'Whole log', hotkey: 'l', run: () => this.openLog({ room, system }, this.aboard.screen(room)) }]
					: [],
			};
		}
		if (kind === 'uplinks')
			return {
				...flyoutOf({ kind, room }, aboard),
				items: room.racks
					.map(({ key }) => aboard.systems.get(key))
					.filter(Boolean)
					.map(system => ({
						label: system.word,
						detail: [
							system.active ? system.users.map(({ title, project }) => title || project).join(', ') : 'not in use',
							plural(system.uses, 'use'),
							system.failures && `${system.failures} failed`,
						]
							.filter(Boolean)
							.join(' · '),
						tone: (system.failures && 'warn') || (system.active && 'busy') || '',
						run: () => this.openLog({ room: { name: `${system.word} (MCP)` }, system }, this.aboard.screen(room)),
					})),
			};
		if (kind === 'engineering')
			return {
				title: titled(room.name),
				instruments: fuelGauges(aboard.tanks),
				// A tank of no known size says its burn on its gauge
				rows: aboard.tanks
					.filter(({ unknown, usage, level }) => !unknown && (usage || level !== null))
					.map(({ plan, rate }) => [
						`burning${plan && aboard.tanks.length > 1 ? ` (${plan})` : ''}`,
						`${tokenCount(rate)} a minute`,
					]),
				items: aboard.engines.map(engine => ({
					label: engine.name,
					detail: [engine.detail, engine.limit && limitWords(engine.limit.resetAt)].filter(Boolean).join(' · '),
					tone: (engine.limit && 'warn') || (engine.busy && 'busy') || '',
					run: () => this.select(selectionOf({ kind: 'engine', engine }, this)),
				})),
				commands: [
					...owned({ label: 'All sessions', hotkey: 'h', run: () => this.openShipDock('sessions') }),
					...owned({ label: 'Projects', hotkey: 'p', run: () => this.openProjects() }),
					...(identity()?.remotes ? [{ label: 'Devices', hotkey: 'd', run: () => this.openDevices() }] : []),
				],
			};
		if (kind === 'lounge') {
			const flyout = flyoutOf({ kind: 'lounge', room }, aboard);

			return {
				...flyout,
				crew: this.pressableCrew(flyout.crew),
				items: workersIn(room.sessions).map(workerItem),
				commands: [
					...owned({ label: 'All sessions', hotkey: 'h', run: () => this.openShipDock('sessions') }),
					...(aboard.cabinets?.length ? owned({ label: 'Cabinets', hotkey: 'k', run: () => this.cabinetMenu() }) : []),
				],
			};
		}
		if (kind === 'bridge') {
			const flyout = flyoutOf({ kind: 'bridge', room }, aboard);
			const needed = triage(aboard.sessions, aboard.read)
				.map(({ session }) => aboard.workers.get(session.key))
				.filter(Boolean);
			const watched = aboard.screens
				.map(key => aboard.workers.get(key))
				.filter(worker => worker && !needed.includes(worker));

			return {
				...flyout,
				// Bordered in the ship's own color, as the ship is trimmed in it
				hue: aboard.own?.hue,
				rows: [
					...flyout.rows,
					...this.aboard.fleet.map(ship => [`${ship.name}'s ship`, shipWords(ship)]),
					...this.elsewhereRows(),
				],
				items: [...needed.map(workerItem), ...this.healthItems(), ...watched.map(workerItem)],
				commands: [
					...this.placeCommands('bridge'),
					...owned({ label: 'Projects', hotkey: 'p', run: () => this.openProjects() }),
					...(this.aboard.layout?.transporter
						? [{ label: 'Transporter', hotkey: 'x', run: () => this.aboard.look('transporter') }]
						: []),
					// Each other ship shown on the screen beside this one, or put away
					...this.aboard.fleet.map(ship => ({
						label: `${this.fleetShown.has(ship.key) ? 'Hide' : 'Show'} ${ship.name}'s ship`,
						run: () => this.showShip(ship.key),
					})),
					...(identity()?.remotes ? [{ label: 'Devices', hotkey: 'd', run: () => this.openDevices() }] : []),
				],
			};
		}

		const flyout = flyoutOf({ kind, room }, aboard);

		return {
			...flyout,
			// Picked, then confirmed: a slip of the hand doesn't beam anyone away
			...(kind === 'transporter' && {
				fleet: flyout.fleet.map(ship => ({
					...ship,
					chosen: ship.key === this.chosenShip,
					run: () => {
						this.chosenShip = ship.key;
						this.focusPainted = null;
						this.paintFocus();
					},
				})),
			}),
			items:
				kind === 'hold'
					? aboard.cargo.map(checkout => ({
							label: `${checkout.path ? `${checkout.project}/${checkout.path}` : checkout.project}: ${checkout.branch ?? 'no branch'}`,
							project: checkout.project,
							detail: [cargoWords(checkout), checkout.remote && `on ${checkout.engineName}`]
								.filter(Boolean)
								.join(' · '),
							tone: checkout.unpushed ? 'warn' : '',
							// To the git of a session working in it, or else to its project, where its changes are looked over
							// and shipped from
							run: () => {
								const worker = this.workerIn(checkout);

								if (worker) this.dockOrReply(worker, 'git');
								else if (!checkout.remote) window.location.hash = `#/projects/${encodeURIComponent(checkout.project)}`;
							},
						}))
					: [],
			commands:
				(kind === 'materializer' && this.placeCommands('new')) || (kind === 'transporter' && this.beamCommands()) || [],
		};
	}

	// No panel while they're still arriving, nor beside a dock until something on the ship is pressed while it's open,
	// nor beside one that leaves it too little of the stage; on a phone, whose drawer holds one thing, none under a dock
	// or a card either
	hidesFocus() {
		if (!this.focusedOpen) return true;
		if (onPhone()) return Boolean(this.dock || this.card);

		return Boolean(this.dock) && (!this.focusBesideDock || this.besideDock() < FOCUS_WIDTH + SHIP_BESIDE);
	}

	// How much of the stage's width the dock leaves at its left, the whole stage with none open
	// Where the canvas is on the page and where the side panel begins, read once a frame: read on each move of the
	// pointer, after its card moved, it lays the whole page out again for every event the mouse sends
	layout() {
		this.laidOut ??= { canvas: this.canvas.getBoundingClientRect(), beside: this.besideDock() };

		return this.laidOut;
	}

	besideDock() {
		const { width } = this.stageSize ?? this.stage.elem.getBoundingClientRect();

		if (!this.dock?.card?.isConnected) return width;

		return this.dock.card.getBoundingClientRect().left - this.stage.elem.getBoundingClientRect().left;
	}

	// The panel beside the room looked at, painted when the room or what's in it changes
	paintFocus() {
		const focus = this.hidesFocus() ? null : this.focusedRoom();

		this.focused = focus;
		if (!focus) {
			this.focus.style.display = 'none';
			this.focusCommands = [];
			this.focusPainted = null;
			this.tendDrawer();

			return;
		}

		// Too narrow a window to keep the bridge's panel beside the whole ship without shrinking it: put away until the
		// bridge is pressed, and put away again from the open panel
		const whole = !this.aboard.looking || this.aboard.looking === 'all';
		const tight = whole && focus.kind === 'bridge' && this.aboard.tight;

		this.paintedTight = this.aboard.tight;
		// Put away: too narrow a window unless it's been opened, or closed by hand wherever there's room
		this.bridgeTucked = tight && !this.bridgeOpen && !this.bridgeFolded;
		if (whole && focus.kind === 'bridge' && (tight ? !this.bridgeOpen : this.bridgeFolded))
			return this.hideFocus(focus);

		const card = this.focusOf(focus);
		const { title, rows = [], items = [], commands = [], hue, titleHue } = card;
		const painted = JSON.stringify([
			tight,
			focus.key,
			title,
			paintedParts(card),
			rows,
			items.map(({ label, detail, tone, project }) => [label, detail, tone, project]),
			commands.map(({ label, group: each }) => [label, each]),
		]);

		this.focusCommands = commands;
		if (painted === this.focusPainted) return;
		this.focusPainted = painted;

		const table = rowsOf(rows);
		const list = element('div', 'items');

		for (const { label, detail, tone, run, project } of items) {
			const item = element('button', `item${tone ? ` ${tone}` : ''}`);
			const name = element('span', 'label', label);
			// Among another project's things, or none's, each marked with its own
			const marked = project && project !== card.project;
			const hue = marked ? this.aboard.projectHues?.get(project) : null;

			if (marked) name.prepend(...[iconOf(this.aboard.bays.find(bay => bay.name === project)?.icon)].filter(Boolean));
			if (isHue(hue)) item.style.setProperty('--project', ink(hue, 60, 68));
			item.append(name, element('span', 'detail', detail || ''));
			item.addEventListener('click', run);
			list.append(item);
		}

		const verbs = element('div', 'verbs');

		// Each group of verbs on rows of its own, and what can't be taken back last, apart from the rest
		const ordered = [...commands.filter(({ danger }) => !danger), ...commands.filter(({ danger }) => danger)];
		let group;

		for (const { label, hotkey, run, about, danger, launch, group: each } of ordered) {
			const press = element('button', (danger && 'danger') || (launch && `launch ${launch}`) || '');

			if (group && each && each !== group) verbs.append(element('span', 'break'));
			group = each ?? group;
			press.append(element('kbd', '', hotkey), document.createTextNode(label));
			if (about) press.title = about;
			press.addEventListener('click', run);
			verbs.append(press);
		}
		const heading = element('strong', 'title', title);

		tone(this.focus, heading, hue, titleHue);
		// Closed: whatever was selected is let go, and the bridge's panel is put away until the bridge is pressed
		heading.append(
			button('', () => this.dismissFocus(), {
				icon: 'xmark',
				title: 'Close (Esc)',
				className: 'icon-only variant-flat fold',
			}),
		);
		// Only what's between the title and the verbs scrolls, so closing and acting stay in reach however long it runs
		const scroll = element('div', 'scroll');

		scroll.append(
			...readings({ ...card, links: card.links?.map(link => ({ ...link, run: () => this.focusLink(link.key) })) }),
			table,
			...(items.length ? [list] : []),
		);
		this.focus.replaceChildren(
			plate({ ...card, title: heading, icon: iconOf(card.projectIcon) }),
			scroll,
			...(commands.length ? [verbs] : []),
		);
		this.focus.style.display = '';
		this.tendDrawer();
	}

	// The card closed: nothing selected, no room looked at (the view left where it is), and the bridge's panel put away
	// until the bridge is pressed
	dismissFocus() {
		this.bridgeOpen = false;
		this.bridgeFolded = true;
		if (this.selected) this.select(null);
		if (this.aboard.looking !== 'all') this.aboard.look('all', { fly: false });
		this.paintFocus();
	}

	// The card put away, still about `focus`, so it isn't painted again each frame; its keys still work
	hideFocus(focus) {
		this.focused = focus;
		this.focusCommands = this.focusOf(focus).commands ?? [];
		this.focusPainted = null;
		this.focus.style.display = 'none';
		this.tendDrawer();
	}

	// Against the room's right edge, following it as the camera moves, inside the stage
	focusSpot() {
		const focus = this.hidesFocus() ? null : this.focusedRoom();

		if ((focus?.key ?? null) !== (this.focused?.key ?? null) || this.aboard.tight !== this.paintedTight)
			this.paintFocus();
		// In the drawer on a phone, placed by its style
		if (!this.focused || onPhone()) return null;

		const area = this.aboard.area(this.focused.room);
		const { width, height } = this.stageSize ?? this.stage.elem.getBoundingClientRect();
		const box = this.focus.getBoundingClientRect();
		// The bridge's stands off the ship's nose, so the window there is seen; another room's beside it. Either inside
		// the stage; for the whole ship, at the screen's right edge when the nose leaves it no room
		const left = panelLeft({
			bridge: this.focused.kind === 'bridge',
			room: area.right,
			nose: this.aboard.noseTip(),
			// Beside a dock, the stage ends where the dock begins
			stage: Math.min(width, this.besideDock()),
			panel: box.width,
		});
		const top = Math.min(height - box.height - 12, Math.max(52, area.top));

		return { elem: this.focus, left: `${Math.round(left)}px`, top: `${Math.round(top)}px` };
	}

	// What's failing its tests, waiting to be pushed or in review, each going where it's dealt with
	healthItems() {
		const { aboard } = this;
		const failing = aboard.bays.filter(
			bay => Ship.worstVerdict(bay.sessions.map(key => aboard.workers.get(key)?.session).filter(Boolean)) === 'failing',
		);
		const git = checkout => () => {
			const worker = this.workerIn(checkout);

			if (worker) this.dockOrReply(worker, 'git');
		};

		return [
			...failing.map(bay => ({
				label: `${bay.name}: failing tests`,
				project: bay.name,
				detail: 'the latest run failed',
				tone: 'warn',
				run: () => {
					this.select(selectionOf({ kind: 'bay', bay }, this));
					this.aboard.look(bay.name);
				},
			})),
			...aboard.cargo
				.filter(({ unpushed }) => unpushed > 0)
				.map(checkout => ({
					label: `${checkout.project}: to push`,
					project: checkout.project,
					detail: cargoWords(checkout),
					run: git(checkout),
				})),
			...aboard.repos
				.filter(({ pullRequest }) => pullRequest?.state === 'OPEN')
				.map(checkout => ({
					label: `${checkout.project}: in review`,
					project: checkout.project,
					detail: `#${checkout.pullRequest.number} ${checkout.pullRequest.title ?? ''}`.trim(),
					run: git(checkout),
				})),
		];
	}

	// The paudes logged into but out of reach, or too old to show everything
	elsewhereRows() {
		return [
			...this.aboard.unseen.map(engine => [engine.name, engine.detail]),
			...this.aboard.engines
				.filter(({ older }) => older)
				.map(engine => [engine.name, 'an older paude; update it there to see everything']),
		];
	}

	async open(session) {
		const { remote } = session.engine;

		if (!remote) {
			window.location.hash = `#/sessions/${session.id}`;

			return;
		}

		const { body, response } = await openRemote(remote.url, { sessionId: session.id });

		if (response?.ok) window.location.href = body.link;
		else
			new Notify({
				intent: 'danger',
				content: refusal(`Could not reach ${remote.name}`, body),
			});
	}

	async findRemotes() {
		// Not yet known who's looking, or a server mid-restart answering with an error: asked again shortly, waiting twice
		// as long each time it still doesn't come, up to REMOTES_MS
		const again = () => {
			if (this.retrying) return;
			this.retryMs = Math.min(REMOTES_MS, this.retryMs ? this.retryMs * 2 : REMOTES_RETRY_MS);
			this.retrying = setTimeout(() => {
				this.retrying = null;
				this.findRemotes();
			}, this.retryMs);
		};

		if (!identity()) return again();
		if (!identity().remotes) return (this.remotesKnown = true);

		const { body } = await getRemotes().catch(() => ({}));

		if (!Array.isArray(body)) return again();
		this.retryMs = 0;
		setServers(body);
		this.remotesKnown = true;
	}

	// Each engine's universe; one that can't be reached, or is too old to say, adds nothing until it answers
	async poll() {
		if (this.polling || document.hidden) return;
		this.polling = true;

		try {
			const remotes = this.remotes ?? [];
			const knew = this.remotesKnown;
			const [local, ...elsewhere] = await Promise.all([
				getUniverse(),
				...remotes.map(remote =>
					remote.error || this.sealed.get(remote.url) > Date.now() ? null : timed(getRemoteUniverse(remote.url)),
				),
			]);

			// This paude mid-restart, or failing: what's aboard stays as last seen until it answers, not emptied
			if (!local.response?.ok) return;
			this.answers = [
				{ key: LOCAL, ...local.body, name: localName(), hue: hueOf(localName()) },
				...remotes.map((remote, index) => {
					const asked = elsewhere[index];
					const answered = asked?.response?.ok ? asked.body : null;

					if (answered) {
						this.sealed.delete(remote.url);
						this.heard.set(remote.url, { body: answered, at: Date.now() });
					} else if (asked) this.sealed.set(remote.url, Date.now() + REMOTES_MS);

					const heard = this.heard.get(remote.url);
					const kept = !answered && heard && Date.now() - heard.at < REMOTE_GRACE_MS ? heard.body : null;

					// Its sessions' panels and actions reach it through this paude
					for (const { id } of answered?.sessions ?? []) sessionElsewhere(id, remote.url);

					return {
						...(answered ?? kept ?? (remote.error ? {} : olderPaude(remote))),
						// After what it answered, so no answer can claim to be another paude (this one, say)
						key: remote.url,
						name: remote.name,
						hue: hueOf(remote.name),
						remote: { url: remote.url, name: remote.name },
						error: remote.error,
						latency: answered ? asked.latency : null,
					};
				}),
			];
			this.updateShips();
			// Asked of every paude there is, the ship opens
			if (knew) this.opened();
			this.focusOpened();
			this.refreshSelection();
			this.paintFocus();
		} finally {
			this.polling = false;
		}
	}
}
