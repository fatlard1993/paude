import { facilitiesFor, facilityOf } from '../../shared/facilities';
import { cksum, hsl, huesApart, ink, sessionHue } from '../../shared/hues';
import { PALETTE, cheeksOf, commTipOf, drawSprite, spriteSize } from './art';
import {
	CELL,
	FLOOR,
	SOLID,
	VOID,
	WALL,
	clearBetween,
	floorOf,
	footprintsOf,
	nearestOpen,
	pathAcross,
	standingSpot,
} from './floor';
import { drawLighting, lightOf } from './lighting';
import { FORMS, drawCore, drawFailing, drawHousing } from './machine';
import { pixelText, textWidth } from './retro';
import {
	TANK_COLORS,
	clipToShip,
	drawBridge,
	REACTOR_SIDE,
	drawEngineering,
	drawHangar,
	drawHold,
	drawHull,
	drawLounge,
	drawMaterializer,
	drawSystem,
	drawTransporter,
	drawUplinks,
	RACK_TALL,
	drawHullCover,
	drawShuttle,
	shuttleAt,
	drawTanker,
	drawTank,
	hullEdges,
	drawTug,
} from './hull';
import {
	BRIEF_SIT,
	BRIEF_W,
	busAt,
	standingOf,
	RACK_ASIDE,
	SUIT_HALF,
	clearStanding,
	walkwayOf,
	airlockAt,
	clonerAt,
	holdSpotAt,
	layOut,
	navAt,
	padAt,
	panelAt,
	recyclerAt,
	seatOf,
	stockAt,
	systemFootOf,
	systemTallOf,
	NOSE,
	SMALL_W,
} from './plan';
import {
	DESK_PITCH,
	DESK_ROW,
	FACE,
	HALL_FACE,
	HULL_FACE,
	UNIT,
	COUCH_SEAT,
	drawIsland,
	drawIslandOutline,
	drawJoystick,
	drawLaptop,
	drawScreen,
	drawBeacon,
	drawSeat,
	housingOf,
	drawHall,
	CABINET_W,
	CABINET_LAYER,
	LOUNGE_LAYER,
	ROOM_LAYER,
	cabinetAt,
	cabinetPlayerAt,
	cabinetStandAt,
	couchEndOf,
	loungeSeatAt,
	tvStandAt,
	rect,
	noise,
	seeded,
	HALL_TRAY_IN,
	SCREEN_RISE,
	cableStep,
	cableWeight,
	setTrim,
} from './station';

const TAU = Math.PI * 2;
// How far behind the stern the engines reach, in world units, kept in view when looking at the whole ship
const ENGINE_REACH = 2.2;
// How fast the nearest stars stream past, in screen pixels a second: this at a standstill, and up to `most` times it
// with the engines burning flat out (tokens a minute, on the tanks' scale); easing to a new pace over a few seconds
const STAR_SPEED = 4;
const STAR_PACE = { most: 8, easing: 0.6 };
const WALK_SPEED = 1.2;
// Anyone seen this soon after the view opens was already aboard
const ABOARD_SECONDS = 6;
// A shuttle bringing someone aboard or taking them off: how long it takes to fly in, its tube to reach the hull, them
// to walk its length, its tube to draw back up, and it to fly off, in seconds; and how long one come to take someone
// off waits for them before going anyway
const SHUTTLE = { fly: 1.6, tube: 0.4, walk: 1.3, retract: 0.5 };
// The one opening the view comes aboard as the ship comes in: in warp, just their shuttle among the streaking stars,
// close up (`warp`); the ship pulling in under it as the view draws back to all of it (the ship's own coming in,
// ENTER_SECONDS); its plating shimmering as the shuttle settles on it (`settle`); then its tube and their walk, and
// their step out of the airlock (`stepped`, after they've walked the tube), the view in close over it. How much closer
// than the whole ship the view starts, in zoom, and how much closer it comes in over the airlock.
const JOIN = { warp: 0.7, settle: 0.8, closer: 3, tubeCloser: 1, closing: 1.8, stepped: 1 };
// How long the view watches the one looking walk out from the airlock before what's to be focused on opening is, in
// seconds: long enough to see them clear it, not the whole way to where they belong
const WALK_IN_MOST = 1.4;
// How long someone just come aboard stands in the airlock's doorway as its door opens before stepping out, in seconds
const DOORWAY_SECONDS = 0.6;
// How fast the view's zoom eases to where it's going, as a rate
const ZOOM_EASE = 2.6;
// Let go of over the airlock, how long the view takes to gather speed towards where it's going next, in seconds: it
// sets off from rest rather than at full pace
const RELEASE_SECONDS = 0.9;
const SHUTTLE_WAITS = 20;
// Who a shuttle carries, and who has climbed its tube to leave: a monitor's craft, or one from before people shared
// them, says so by its key and `climbAt` alone
const ridersOf = shuttle => shuttle.riders ?? [{ key: shuttle.key, hue: shuttle.hue }];
const climbsOf = shuttle =>
	shuttle.climbs ??
	(shuttle.climbAt === undefined ? [] : [{ key: shuttle.key, hue: shuttle.hue, at: shuttle.climbAt }]);
// How long a can's toss onto its pile takes, and a drink of a grey's coffee or energy drink
const TOSS_SECONDS = 0.7;
// How far apart the crew's bots wait in line below engineering's door, and the first of them below it
const BERTH_GAP = 0.55;
// The most sleds a project's rack of processes shows
const RACK_SLEDS = 4;
// How fast an island rises out of the floor, and then its terminals out of it, as a part of each a second; how tall
// its console stands, in art pixels
const ISLAND_RISE_RATE = 1.8;
// How much faster an island sinks than it rises, and how long one that's moving takes under the floor, its outline
// lit through the plates from where it sank to where it rises
const ISLAND_SINK = 1.5;
const UNDER_SECONDS = 0.7;
const CONSOLE_TALL = 14;
// How far before its seats an island's console reaches, in world units: nobody walks there but to stand before it
const CONSOLE_FOOT = 0.5;
// A top deck's machine's name, inside the hull under its ceiling: how far down it's drawn, and how far down the machine
// starts to clear it, in art pixels
const NAME_INSIDE = 9;
const NAME_ROOM = 12;
// How far aft of the transporter's pad the viewer waits while looking at it, in world units
const BESIDE_PAD = 1.1;
// A grey on its feet, half its width and its height, in art pixels, for what it passes behind
const GREY_SIZE = { half: 6, tall: 26 };
// How long a commit's press takes over its pod, and how much of a push the pod spends lifting off its cradle before it
// drops
const PACK_SECONDS = 1.4;
// How fast the hold's crane wanders its rail when it has nothing to press, as a rate
const CRANE_WANDER = 0.3;
// How far under the hopper a part hangs on the crane's hook as it's carried, in world units
const HOOK_HANG = 0.6;
const HAUL_LIFT = 0.08;
// A pod whose cradle changed (one before it gone): how long it takes sliding over to its new one, and how high it
// hovers on the way, in art pixels
const SLIDE_SECONDS = 0.9;
const SLIDE_PIXELS = 3;
// How far a jettisoned pod falls away under the ship and is left aft of it by the end of its push, in world units, and
// how much smaller it's gone with the distance
const JETTISON = { down: 14, aft: 10, shrink: 0.7 };
// Pods pushed together fall in as a wedge once they're all out under the hull: how far each rank is behind the one
// before and out to either side of the lead, how far under the ship they start for it, in world units, and how much of
// the fall they take over it
const WEDGE = { behind: 1.75, aside: 0.95, under: 1.8, gather: 0.28 };
// The tug's flight seeing a push off, as parts of it: lifting off its pad, down out through the hangar's belly doors,
// after the pod until both are gone from sight, away, and back up onto its pad from under the ship
const TUG_FLIGHT = { lifted: 0.08, below: 0.28, escorting: 0.45, gone: 0.76, home: 1 };
// How far the tug hovers over its pad lifting off, and under the ship it waits for the pod, in world units
const TUG_HOVER = 0.7;
const TUG_UNDER = 1.6;
const DRINK_SECONDS = 6;
// How long the tube's nozzle takes to bring a grey its coffee or its giant cup, or take them away: down from the ceiling, a
// moment at the desk, and back up
const SERVE_SECONDS = 1.6;
// Thinking: how long a grey's thought bubble takes to drift up and back down, in seconds
const THINK_DRIFT = 1.8;
// The part of a drink spent lifting the cup to its mouth, and again setting it back
const DRINK_LIFT = 0.15;
const LIFT_SECONDS = DRINK_LIFT * DRINK_SECONDS;
// How long a beam off a transporter, or onto one, lasts
export const BEAM_SECONDS = 0.9;
// How long the ship takes coming in out of warp, opened no sooner however fast what's aboard comes in
const ENTER_SECONDS = 2.4;
// How quickly islands and seats glide to where a changed layout puts them: the share of the way left gone each second,
// as a rate (about a third of a second to get most of the way)
const LAYOUT_EASE = 7;
// How long a conduit laid anew takes to fade from where it ran to where it runs now
const CABLE_FADE_SECONDS = 0.5;
// How long the conduits last drawn stay while a changed layout has none yet, at most
const CABLE_HOLD_SECONDS = 0.25;
// How far before the short-lived sessions' laptops their dataline runs along the floor, in art pixels
const DATALINE_FRONT = 3;
// How long the stars' streaks are at the start of it, in screen pixels for the nearest
const WARP_STREAK = 160;
// How long the outer plating takes to fade once what's aboard has come in
const OPEN_SECONDS = 0.8;
// Between the sessions' keys of a group picked together, in its selection's key: a session's key holds ':' and '/'
export const GROUP_SEPARATOR = '|';
// Someone off to the transporter walks this many times as fast, and beams out after this long however far they got
const HURRY = 5;
// How many times as fast the one looking walks to what they've asked for, an arcade cabinet they've opened or the
// terminal of a grey they've picked: brisk, the way often being long, not a dash
const TO_ARCADE = 1.8;
const TRAVEL_MOST = 3;
// How long a stream stays after its tool, fading, and how far apart its packets run
const STREAM_LINGER = 4;
const PACKET_GAP = 14;
// How many of a lounger's empties lie crushed about its feet before the rest pile on the backrest
const CANS_DROPPED = 6;
// How long the pilot stands by one grey they watch before moving on to the next
const MILL_SECONDS = 25;
// A worker crosses the ship quicker than a visitor strolls it
const WORKER_SPEED = 2.6;
// How fast the service crew trundles about the ship
const BOT_SPEED = 2.2;
// How far in from the bridge's aft wall those walking along it go: clear of the ends of its islands' consoles
const BRIDGE_WALL = 0.4;
// How long after another the next bot sent out sets off
const BOT_GAP = 0.45;
// How long a worker takes to be made in the materializer
const MAKE_SECONDS = 1.6;
// How long the materializer stays charged for a prompt sent, waiting for its session to show
const CHARGE_SECONDS = 30;
const EASE = 4;
// Screen pixels to an art pixel, from the least to the most
export const ZOOMS = { least: 1, room: 5, most: 8 };
// What a step by hand moves the zoom by above 1: half a screen pixel, a whole number of device pixels on a dense
// screen, so twice as many steps as whole ones at the cost of art pixels a screen pixel uneven on a 1x one
const ZOOM_STEP = 0.5;
// The least the whole ship is shown at for its pixels to read; the bridge's panel folds rather than push it below
const READABLE_ZOOM = 2;
// What the plans station and the lounge are looked at by, apart from any project's name
export const BRIDGE = '#bridge';
export const LOUNGE = '#lounge';
// Words stay this many screen pixels to the font's pixel at any zoom, as a pixel game's lettering does
const TEXT = 2;
// How much cargo shows, however much there is
const MOST = { papers: 8, crates: 6, canisters: 6, cans: 12, smallGreys: 4, bots: 4 };

// What a session has out beside it on the island: a small grey for each subagent, a lone terminal for each thing it
// left running in the background
const outOf = session => (Number(session.agents) || 0) + (session.background?.length ?? 0);
// A lounger's empties pile up, one more every half hour since its session's prompt cache went cold; and they go to its
// head, until it's passed out on the couch's arm after this many
const CAN_MS = 30 * 60_000;
const PASS_OUT_CANS = 8;
// How long a lounger's session has been cold, in ms: since its cache went cold, or since it stopped where that isn't known
const coldOf = session => session.coldAgo ?? session.context?.cache?.ago ?? session.stoppedAgo ?? 0;
// Whether Claude's prompt cache no longer holds a session's context, whatever else the session is doing: its terminal
// is frosted over, at its desk or left behind for the lounge, lit or switched off. A running one says so itself; a
// stopped one's went cold some while ago, and is taken as cold where it isn't known when
export const cacheCold = session =>
	session.status === 'stopped' ? (session.coldAgo ?? 1) > 0 : session.context?.warm === false;
const HAUL_SECONDS = 6;
// One in the lounge on its feet stands at one of the arcade cabinets, two to a cabinet
// A grey is too short for a cabinet's stick: it plays stood on a stool pulled out from the cabinet's foot. How tall the
// stool is, in art pixels, and how long the grey takes to bend down for it, to slide it out to where it stands, to
// straighten up again, and to step up onto it; and, done playing, how long it stands down off it and swings a foot
// (`windup`) before the stool shoots back under the cabinet from its kick (`kicked`), the grey not walking off until
// both are done
const STOOL = { tall: 8, reach: 0.25, slide: 0.4, rise: 0.2, step: 0.25, windup: 0.22, kicked: 0.2 };
const PLAYERS_PER_CABINET = 2;
// How fast the bay doors in the belly slide, as a part of their way a second
const BAY_DOOR_RATE = 2.5;
// How long a refuel ship's visit takes, and how much fuller a tank must read than it did to have been refuelled (a
// usage limit's window rolling over)
const REFUEL_SECONDS = 9;
const REFUELLED = 0.04;
// How far forward of its tank a refuel ship settles, clear of the stern's fin, in art pixels
const REFUEL_FORWARD = 16;
// How far above the last a tank stands on the rack over the reactors, in art pixels
const TANK_RACK = 17;
// Something said in a session's chat shows over its speaker this long
const SPOKE_MS = 90_000;
// How fast what the work made travels the ship
const PARCEL_SPEED = 4;
// How fast a part shoots through the tube, in art pixels a second; how high its run along the floor is; and where in
// the drawing order the tube stands, in front of everything in the rooms it runs over
const TUBE_PX = 90;
// How long a nozzle takes to come down from the ceiling, draw a part up and go back; how far above its seat's foot the
// pipe over a row of islands runs, in art pixels
const POP_SECONDS = 1;
// The other ships' terminals: how far in from the bridge's near wall they stand, and how far apart
const FLEET_FROM_WALL = 0.45;
const FLEET_PITCH = 1.8;
const TUBE_GLASS = { body: '#34506a', shine: 'rgba(210, 240, 255, 0.6)' };
// How far down a tube coming out of the ceiling fades in, in art pixels
const FADE_IN = 8;
const CEILING = 36;
const TUBE_Z = 0.25;
const TUBE_FRONT = 1e6;
// What's drawn over everything that stands on the floor, by name, in the order it's drawn: whoever is walking where
// nothing stands before them (a monitor, a grey, a droid of the crew), a part on the crane's hook, and the tube's
// front. Each at the depth it had as a number.
export const OVER_LAYER = {
	watcherWalking: TUBE_FRONT - 0.0016,
	greyWalking: TUBE_FRONT - 0.0015,
	// A droid, and the net of the hold
	droid: TUBE_FRONT - 0.001,
	craned: TUBE_FRONT - 0.0005,
	tube: TUBE_FRONT,
};
// What's drawn at a place of its own on the floor, a little before or behind it, by name
export const SPOT_LAYER = {
	// A machine's housing, behind what stands on its deck's floor
	housing: -0.3,
	// The emitter over a grey being deleted, and empties on their way up the tube, just before what they're over
	over: 0.01,
	// A heap of dust or ash, before whatever it lies on (a couch's cushion, a desk)
	heap: 0.3,
	// A parcel being carried, before whoever carries it
	parcel: 0.5,
};
// Under everything: what's laid on the floor
export const FLOOR_LAYER = -Infinity;
const SPARKLE_SECONDS = 1.2;
// A small grey takes this long to bud from its grey's bench, or to go
const SMALL_GREY_SECONDS = 0.7;
// Where a fabled session's monitor stands: behind its grey's seat (far enough back to be drawn behind it), just to its
// right, in room units; and how long its pointing arm is, in art pixels
const WATCHER_ASIDE = 1.0;
// How far right of its grey's seat the first of its small greys sits, in room units; a monitor stands behind the desk,
// so they sit where they would without one
const SMALL_GREY_ASIDE = 1.8;
// How far left of a seat someone means to stand before its terminal, in room units: in the gap before its screen where
// seats are spread out; where they're packed, the nearest place along the row with room
export const BEFORE_SCREEN = 1.1;
const WATCHER_BEHIND = 0.4;
const WATCHER_REACH = 9;
// How tall the monitor and a suited person stand, in art pixels; the monitor's footprint for what it walks behind
const WATCHER_TALL = 30;
const SUIT_TALL = 30;
const WATCHER_SIZE = { half: 6, tall: WATCHER_TALL };
// When its session stops to ask something, the monitor takes it in first, its skull glowing as a thinking grey's does,
// then raises its arm to point at the terminal: how long each takes, in seconds
const WATCHER_THINK = 1.6;
const WATCHER_RAISE = 0.5;
// For how long after its monitor prompts it (a nudge typed in) the monitor is seen jabbing at the terminal
const WATCHER_PROMPT = 4;
// A failed tool throws sparks for a moment and smokes a while after; a cube of compacted context takes this long to
// go; a turn running this long steams, and this long glows hot
const SPARK_SECONDS = 2.5;
const SMOKE_SECONDS = 20;
const COMPACT_SECONDS = 3.5;
// Of compacting: its head squeezed down to size over the first part, then the cube of what was squeezed out popping
// from its skull onto the floor, then carted off
const SQUEEZED = 0.25;
const POPPED = 0.4;
// Heads from the biggest down, for squeezing one down through the sizes between
const HEAD_SIZES = ['bursting', 'huge', 'big', 'small'];
// This close to compacting itself (percent of its context left, as Claude counts it), a grey's skull bursts, a faint
// red glow breathing slowly round it
const BURSTING = 5;
const GLOW_RATE = 0.4;
// How quickly a lit comm unit's and antenna's halos pulse, a second apart
const LINEAGE_RATE = 1;
const STEAM_SECONDS = 5 * 60;
const HOT_SECONDS = 15 * 60;
// A walk's frames by turns, as suffixes of the standing sprite's name
// Where each part of a seat at a console is drawn among the rest: how far before the seat itself (or behind it), in
// world units, by name, in the order they're drawn. A new part is put by what it goes before and after, not by a
// number squeezed between two others.
export const SEAT_LAYER = {
	// The island's base, under everything that stands on it
	island: 0.139,
	// A seat's desk and screen
	console: 0.14,
	// The grey sat there, behind its desk but its head before its screen, looking into it: cut off at the desk's top
	sitter: 0.145,
	// A small grey's terminal, on the desk beside its grey's
	smallScreen: 0.15,
	// What's pinned up over the desk
	pins: 0.16,
	// A laptop's cord, under the laptop
	cord: 0.19,
	// What stands on the desk before the screen: a drink, a laptop
	onDesk: 0.2,
};
const STEPS = ['', 'StepLeft', '', 'StepRight'];
// A person's stride has more to it than a grey's: each boot on its way up, high, and on its way down, one after the
// other with no standing still between
const SUIT_STEPS = ['StepLeftLow', 'StepLeft', 'StepLeftLow', 'StepRightLow', 'StepRight', 'StepRightLow'];
// An island's hit sorts after every figure on it and before the rooms round it
const ISLAND_HIT = 1e6;
// Where each kind of stream runs from, in the order their packets are spaced along a shared conduit
const STREAM_LANES = ['library', 'forge', 'reactor', 'dish', 'uplink', 'tower', 'outpost'];
// How long a deleted session takes to crumble to dust under the emitter's beam
const VAPOR_SECONDS = 1.6;
// A heap of ash where a deleted session crumbled: how long it lies before the tube's nozzle comes down for it, takes
// coming down, takes sucking it up, and takes going back up, in seconds
const ASH = { lies: 2.5, down: 0.6, sucks: 1.4, up: 0.6 };
const DUST_SECONDS = ASH.lies + ASH.down + ASH.sucks + ASH.up;
// Its heap sucked up, how long a deleted session's terminal takes to sink into its console before its seat goes and
// the island is laid again without it
const SEAT_SINK_SECONDS = 0.6;
// A couch dropped into the lounge by the tube: how long its nozzle takes to come down, the couch to fall out of it and
// settle, and the nozzle to go back up; and one no longer needed, zapped by the emitter let down from the ceiling: how
// long it takes to come down, fires while the couch crumbles to ash under its beam, and takes to go back up, in seconds
const COUCH_DROP = { down: 0.5, fall: 0.45, settle: 0.25, up: 0.5 };
const COUCH_ZAP = { down: 0.5, fire: 0.8, up: 0.5 };
// The same emitter let down over a deleted session's grey: it stands whole while the emitter comes down, crumbles
// under its beam, and the emitter goes back up once nothing but its heap is left
const GREY_ZAP = { down: 0.5, fire: VAPOR_SECONDS, up: 0.5 };
const DUST = { light: '#a7adb6', dark: '#6f7680' };

// The giant cup's colors, its zap the dot on its band
const CUP = {
	red: '#d63a3a',
	lit: '#ef7a6a',
	shade: '#9e2626',
	white: '#f2eee6',
	whiteShade: '#c4bdb0',
	zap: '#ffe14a',
	lid: '#b8c4d4',
	straw: '#ff8a1c',
	strawLit: '#ffc27a',
};
// The paper cup's: a session kept warm to go, Claude's own short keeping
const PAPER = { cup: '#f2eee6', sleeve: '#a8774a', hole: '#3a2a1e', dregs: '#1c1611' };
// The coffee pot's, on its warmer beside a session kept warm the long way
const POT = { glass: '#9fb4c8', coffee: '#3a2414', lit: '#6a4a30', lid: '#2a2e36', hot: '#d0502e', cold: '#4a4f58' };
// Where a drink stands, from its seat's desk front `at`: on the desk's top just past the keyboard
const drinkSpot = at => ({ x: at.x + 8, y: at.y - 8 });
// How far right of the mug the coffee pot stands
const POT_ASIDE = 7;
// How fast a grey bobs at its keyboard, by the caffeine on its desk: a paper cup, a pot, a giant cup (or a monitor
// keeping it going); with none it sits still and types
const BOB_RATE = { none: 0, 'to-go': 2.5, warm: 3.5, going: 6 };
const caffeineOf = session =>
	(keepingOf(session) === 'fabled' && 'going') ||
	(drinkOf(session) === 'warm' && (paperOf(session) ? 'to-go' : 'warm')) ||
	drinkOf(session) ||
	'none';
// Keys pressed a second, and how often a beat goes by with none down
const TYPING_RATE = 7;
const TYPING_PAUSE = 0.15;
// A context this much emptier than last seen was compacted (or cleared)
const COMPACTED = 0.2;
// Whether what changed was tested since, worst first, and how inspection shows each
const VERDICTS = ['failing', 'stale', 'untested', 'current'];
const VERDICT_COLORS = { failing: '#d4524a', stale: '#f0b43c', untested: '#77829a', current: '#2fb39a' };
// The most of a system's latest uses its log keeps, as each engine's does
const LOG_LENGTH = 12;

// The pip on a worker's chest, by the model its session runs: gold, silver, bronze, and violet for Fable
const RANKS = [
	['opus', PALETTE.y],
	['sonnet', PALETTE.w],
	['haiku', PALETTE.o],
	['fable', PALETTE.p],
];

const rankOf = model => RANKS.find(([name]) => model?.includes(name))?.[1] ?? PALETTE.a;

// The paude a deck's project is only on, as { url, name }: none when this paude has it too, since a prompt for it
// is placed here then
export const remoteOfBay = bay =>
	bay?.engines?.length && bay.engines.every(({ remote }) => remote) ? bay.engines[0].remote : undefined;

// 'warm', 'going', 'fabled' or none; paudes before `keeping` send it as `kept`
const keepingOf = session => session.keeping ?? session.kept;
// The drink on its console: coffee kept warm, the giant cup kept going; fabled, its monitor keeps it and it has none
const drinkOf = session => {
	const keeping = keepingOf(session);

	return keeping === 'fabled' ? undefined : keeping;
};
// What's left on its console of a drink it finished: kept warm or kept going until that ran out its time, and not
// kept since (`spent`, as its paude tells it); fabled, it had none
const spentDrinkOf = session =>
	!drinkOf(session) && ['warm', 'going'].includes(session.spent) ? session.spent : undefined;
// Kept warm to go, its coffee comes in a paper cup rather than a mug
const paperOf = session => Boolean(session.toGo);
// Sat on the floor of a short-lived spot with a laptop, rather than at an island's seat
// The key of the machine's own place a worker's seat is at, its island or its short-lived spot; undefined at a project's
const homeOf = ({ seat }) => {
	const place = seat?.spot ?? seat?.island;

	return place?.name === null ? place.key : undefined;
};
const onSpot = worker => Boolean(worker.seat?.spot) && !worker.lounging && !worker.seat?.housing;
// How far left of where it sits its laptop stands, in art pixels
const LAPTOP_ASIDE = 14;

// In the lounge rather than at its terminal: its prompt cache gone cold, or stopped. While the cache holds a grey stays
// at its terminal, and waking it warms the cache again, so it's back there until that goes cold in turn; one at work,
// or kept warm, stays too. The one exception is a stopped session, which is in the lounge from the moment it stops
// (on its feet with the arcade's lot while its cache still holds, see the standing in update).
export const resting = session =>
	session.status === 'stopped' ||
	(['ready', 'waiting'].includes(session.status) && session.context?.warm === false && !keepingOf(session));

const burstingOf = session => (session.untilCompact ?? Infinity) <= BURSTING;
const headFor = fill => (fill >= 0.75 && 'huge') || (fill >= 0.5 && 'big') || 'small';

// The colors the rest aboard are drawn in: a subagent's small grey in its session's color, a Fable monitor in its
// session's with Fable's pip, and someone in a pressure suit in their own. The ship draws them so, and so do their
// cards' portraits
export const smallGreyColors = session => ({ c: hsl(session.hue ?? 200, 55, 55) });
export const watcherColors = session => ({ c: hsl(session.hue ?? 200, 55, 55), s: rankOf('fable') });
export const suitColors = hue => ({ c: hsl(hue, 45, 45), s: hsl(hue, 45, 45) });

// A session's own color, by its id, whatever its project's: the comm unit it wears once it has started others is in
// it, and so is the lamp on the antenna of each terminal it started
export const familyColor = id => hsl(sessionHue(id) ?? 200, 55, 55);

// How a session's grey looks: its skull as full as its context, its collar in its session's color and its chest pip in
// its model's, and once it has started other sessions, a comm unit at its temple in its own color (`worn`). The ship
// draws it so, and so does its card's portrait
export const greyLook = session => ({
	head: burstingOf(session) ? 'bursting' : headFor(session.context?.fill ?? 0),
	worn: session.startedOthers ? '-comm' : '',
	colors: { c: hsl(session.hue ?? 200, 55, 55), s: rankOf(session.context?.model), h: familyColor(session.id) },
});

// A keeper's color on the screen of a session whose reply it's reading: keeps going green, fabled purple, as the
// lifetimes' marks are
const KEEPER_HUES = { going: 140, fabled: 275 };

export const screenOf = session => {
	const facility = facilityOf(session.tool);
	const working = session.status === 'working';
	const kind =
		(session.limit && !working && 'limit') ||
		(working && !session.tool && 'think') ||
		(working && facility === 'reactor' && 'terminal') ||
		(working && 'work') ||
		// Its reply gone out to its keeper to decide what next: not waiting on anyone
		(session.reading && 'send') ||
		{ waiting: 'ask', ready: 'idle' }[session.status] ||
		'off';

	return { kind, hue: kind === 'send' ? (KEEPER_HUES[session.reading.kind] ?? 200) : accentOf(facility) };
};

// A branch's hue, the same for it on every engine
const branchHue = branch => Math.round(seeded(`branch:${branch}`) * 360);

// When a usage limit resets, from now, as the reactor shows it
export const countdown = (resetAt, now) => {
	if (!resetAt) return 'LIMIT';

	const minutes = Math.max(0, Math.ceil((resetAt - now) / 60_000));

	if (!minutes) return 'RESETTING';

	return `${minutes >= 60 ? `${Math.floor(minutes / 60)}H ` : ''}${minutes % 60}M`;
};

// Each system's own color, far enough apart that their packets in one conduit tell apart
const ACCENTS = { library: 209, forge: 29, reactor: 164, dish: 320, hatchery: 254, tower: 45, outpost: 215 };

const APPLIANCE_WORDS = {
	library: 'files',
	forge: 'edits',
	reactor: 'shell',
	dish: 'web',
	hatchery: 'agents',
	tower: 'plans',
	outpost: 'other',
};

const accentOf = key => (key?.startsWith('mcp:') ? Math.round(seeded(key) * 360) : (ACCENTS[key] ?? 200));

// How hard a facility has worked lately, 0 to 1: a use a minute for ten minutes is about half, a few a minute full
const loadOf = uses => Math.min(1, Math.log2(1 + uses) / 6);

// An engine's appliances: Claude itself (its reactor), then one for each thing it can reach, its MCP servers among
// them; each with the sessions at it, its uses and failures in the last ten minutes (`usage`, as the server counts
// them), and its latest uses, each with its session where that's still known (`log`)
// Two counts by the minute added, either of which may not be known (an older paude doesn't count them)
export const addMinutes = (a, b) => (a && b ? a.map((count, index) => count + (b[index] ?? 0)) : (a ?? b ?? null));

export const appliancesOf = (tools, sessions, usage = {}, log = {}) => {
	const working = sessions.filter(({ status }) => status === 'working');
	const at = key => working.filter(({ tool }) => tool && facilityOf(tool) === key);
	const all = Object.values(usage).reduce(
		(sum, { uses, failures, minutes }) => ({
			uses: sum.uses + uses,
			failures: sum.failures + failures,
			minutes: addMinutes(sum.minutes, minutes),
		}),
		{ uses: 0, failures: 0, minutes: null },
	);

	return [
		{ key: 'claude', word: 'claude', label: 'The core', about: 'Claude at work', hue: 200, users: working, ...all },
		...facilitiesFor(tools).map(({ key, label, about, mcp }) => ({
			key,
			word: mcp
				? key
						.slice(4)
						.replace(/^claude_ai_/, '')
						.replaceAll('_', ' ')
				: APPLIANCE_WORDS[key],
			label,
			about: mcp ? `the ${label.replace(/ uplink$/, '')} MCP server` : about,
			hue: accentOf(key),
			users: at(key),
			uses: usage[key]?.uses ?? 0,
			failures: usage[key]?.failures ?? 0,
			minutes: usage[key]?.minutes ?? null,
			log: (log[key] ?? []).map(use => ({ ...use, session: sessions.find(({ id }) => id === use.session) })),
		})),
	].map(appliance => ({ ...appliance, active: appliance.users.length > 0, load: loadOf(appliance.uses) }));
};

// An arm from `from` to `to`, in art pixels: one straight line of `color`, `thick` pixels of it (a grey's thin arm
// one, a suit's sleeve two), with a dark edge along either side, every pixel of its length drawn, so it reads as a
// limb rather than a string of blobs
const drawLimb = (ctx, from, to, color, thick = 1) => {
	const [across, down] = [to.x - from.x, to.y - from.y];
	const steps = Math.max(Math.abs(across), Math.abs(down), 1);
	const flat = Math.abs(across) >= Math.abs(down);
	const along = step => ({
		x: Math.round(from.x + (across * step) / steps),
		y: Math.round(from.y + (down * step) / steps),
	});

	for (let step = 0; step <= steps; step++) {
		const { x, y } = along(step);

		rect(ctx, x - (flat ? 0 : 1), y - (flat ? 1 : 0), flat ? 1 : thick + 2, flat ? thick + 2 : 1, PALETTE.k);
	}
	// Its hand, closed off
	rect(
		ctx,
		to.x + Math.sign(across) * (flat ? 1 : 0),
		to.y + Math.sign(down) * (flat ? 0 : 1),
		flat ? 1 : thick,
		flat ? thick : 1,
		PALETTE.k,
	);
	for (let step = 0; step <= steps; step++) {
		const { x, y } = along(step);

		rect(ctx, x, y, flat ? 1 : thick, flat ? thick : 1, color);
	}
};

// How a pod shows the age of the oldest work in it waiting to ship (`since`, epoch ms) at `now`: dust settled on it
// after a day, cobwebs in its corners after three, rust on its hull after a week; null while it's fresher
const AGES = [
	['rust', 7],
	['cobwebs', 3],
	['dust', 1],
];

export const podAge = (since, now) => (since && AGES.find(([, days]) => now - since >= days * 86_400_000)?.[0]) || null;

// How what's failing its tests smokes, by how long it has (`failing`, ms; null while nothing fails): a wisp at first,
// thicker and taller over half an hour, and past an hour on fire
export const smokeOf = failing => {
	if (failing === null) return null;

	const grown = Math.min(1, failing / 1_800_000);

	return {
		puffs: 2 + Math.round(grown * 4),
		size: 1 + Math.round(grown * 3),
		height: 8 + Math.round(grown * 14),
		fire: failing >= 3_600_000,
	};
};

// How long the longest failing of `sessions` has failed its tests, in ms; null when none is failing
export const failingFor = (sessions, now) => {
	const since = sessions
		.filter(({ tested }) => tested?.state === 'failing')
		.map(({ tested }) => tested.failingSince ?? now);

	return since.length ? now - Math.min(...since) : null;
};

// Whether a session's tool failed since `was`: its last failure newer than it was then
const freshFault = (was, now) =>
	now.faultAgo !== undefined && (was.faultAgo === undefined || now.faultAgo < was.faultAgo);

// What moving things sound like this step, from what they were (`was`, a Map by key of { value, moving }) and are
// (`sources`, each { key, sound, value, at }): a loop for each moving now, and a cue as each starts or comes to rest
// (`<sound>-start`, `<sound>-stop`). Nothing sounds for a thing first seen. `now` is what to pass as `was` next step
const STILL = 1e-4;

export const hear = (was, sources) => {
	const loops = new Map();
	const cues = [];
	const now = new Map();

	for (const source of sources) {
		const before = was.get(source.key);
		const moving =
			source.value !== null &&
			before?.value !== null &&
			before !== undefined &&
			Math.abs(source.value - before.value) > STILL;

		now.set(source.key, { value: source.value, moving });
		if (!before) continue;
		if (moving) loops.set(source.key, source);
		if (moving && !before.moving) cues.push({ sound: `${source.sound}-start`, at: source.at });
		if (!moving && before.moving) cues.push({ sound: `${source.sound}-stop`, at: source.at });
	}

	return { loops, cues, now };
};

// How long two sessions told they're changing the same file are seen colliding, before they're working it out; and how
// long working it out goes before it's stuck and the person's to settle
export const CLASH_COLLIDE_MS = 15_000;
export const CLASH_STUCK_MS = 10 * 60_000;

// Where a clash stands, from when paude told the pair of it (`toldAt`) and their sessions: 'glaring' as they collide
// or while neither has been told; 'talking' once told, each working around the other; 'stuck' when it has lasted, or
// one of them has stopped to ask for you
export const clashState = ({ toldAt }, sessions, now) => {
	if (!toldAt) return 'glaring';
	if (now - toldAt > CLASH_STUCK_MS || sessions.some(session => session?.status === 'waiting')) return 'stuck';

	return now - toldAt < CLASH_COLLIDE_MS ? 'glaring' : 'talking';
};

// The keys (as a ship's boxesOf takes them) of what's linked to a session or a pod: a session's pod in the hold, a pod's
// sessions working in its checkout, and for either its project's machine and the engine it's on. A session's lineage
// on the same paude is lit rather than bracketed: the comm unit of the one that started it and its own, and the
// antennas of those it started and its own (`comm:` and `antenna:` by session key), each only while the other end is
// aboard. `cargo` the hold's pods, `workers` the ship's by session key
export const linksOf = ({ session, checkout, bay, engine }, { cargo, workers, bays = [] }) => {
	const keyOf = ({ engine, checkout: root }) => root && `${engine.key}:${root}`;

	const around = (project, engine) => [project && `bay:${project}`, engine && `engine:${engine}`].filter(Boolean);

	if (session) {
		const near = [...workers.values()]
			.map(({ session: each }) => each)
			.filter(each => each.engine?.key === session.engine?.key);
		const lead = session.startedFrom && near.find(({ id }) => id === session.startedFrom);
		const led = near.filter(({ startedFrom }) => startedFrom && startedFrom === session.id);

		return [
			...cargo.filter(({ key }) => key === keyOf(session)).map(({ key }) => `cargo:${key}`),
			...(lead ? [`comm:${lead.key}`, `antenna:${session.key}`] : []),
			...(led.length ? [`comm:${session.key}`, ...led.map(({ key }) => `antenna:${key}`)] : []),
			...around(session.project, session.engine?.key),
		];
	}
	if (checkout)
		return [
			...[...workers.values()]
				.filter(({ session: each }) => keyOf(each) === checkout.key)
				.map(({ session: each }) => `worker:${each.key}`),
			...around(checkout.project, checkout.engine),
		];
	if (bay)
		return [
			...cargo.filter(({ project }) => project === bay.name).map(({ key }) => `cargo:${key}`),
			...bay.engines.map(({ key }) => `engine:${key}`),
		];
	if (engine)
		return bays
			.filter(({ sessions }) => sessions.some(key => key.startsWith(`${engine.key}/`)))
			.map(({ name }) => `bay:${name}`);

	return [];
};

// Two sessions picked that are changing the same file, as the arc between them has it: { one, other, files, state };
// null for any other group
export const clashOf = ([one, other, ...more]) => {
	if (more.length || !other || one.session.engine.key !== other.session.engine.key) return null;

	const clash = (one.session.clashes ?? []).find(each => each.with === other.session.id);

	return clash
		? { one, other, files: clash.files, state: clashState(clash, [one.session, other.session], Date.now()) }
		: null;
};

// Each pair of seated greys whose sessions are editing the same still-changed file, once: [one, other, clash], the
// clash as the first of them has it
export const clashPairs = workers => {
	const seated = new Map(
		[...workers]
			.filter(worker => worker.seat && !worker.lounging && !worker.leaving)
			.map(worker => [worker.session.key, worker]),
	);

	return [...seated.values()].flatMap(worker =>
		(worker.session.clashes ?? [])
			.map(clash => [worker, seated.get(sessionKey(worker.session.engine.key, clash.with)), clash])
			.filter(([one, other]) => other && one.session.key < other.session.key),
	);
};

// Where a rack stands: at its island's left end behind the desk's line, or beside the machine or seat it's for
const rackSpotOf = ({ island, seat }) =>
	(island && { x: island.x - RACK_ASIDE, y: island.y - 0.15 }) ||
	(seat.housing && { x: seat.x - 0.65, y: seat.y + 0.05 }) || { x: seat.x - 1.1, y: seat.y - 0.15 };

// One of a lounger's empties as it lies: crushed flat on the floor, or on the backrest stood up, on its side or dented
const drawCan = (ctx, { x, y, dropped, flip, lie }, color) => {
	if (dropped) {
		rect(ctx, x - 2, y - 1, 4, 2, PALETTE.k);
		rect(ctx, x - (flip > 0 ? 1 : 2), y - 2, 2, 1, PALETTE.k);
		rect(ctx, x - 1, y - 1, 2, 1, color);
		rect(ctx, x + (flip > 0 ? 1 : -2), y - 1, 1, 1, PALETTE.g);
	} else if (lie < 0.45) {
		rect(ctx, x - 1, y - 4, 3, 5, PALETTE.k);
		rect(ctx, x, y - 3, 1, 3, color);
		rect(ctx, x, y - 3, 1, 1, PALETTE.g);
	} else if (lie < 0.8) {
		rect(ctx, x - 2, y - 2, 5, 3, PALETTE.k);
		rect(ctx, x - 1, y - 1, 3, 1, color);
		rect(ctx, lie < 0.62 ? x + 1 : x - 1, y - 1, 1, 1, PALETTE.g);
	} else {
		rect(ctx, x - 2, y - 1, 4, 2, PALETTE.k);
		rect(ctx, x - 1, y - 2, 2, 1, PALETTE.k);
		rect(ctx, x - 1, y - 1, 2, 1, color);
	}
};

const mix = (a, b, amount) => a + (b - a) * amount;
// 0 to 1, starting and ending at rest
const eased = amount => Math.max(0, Math.min(1, amount)) ** 2 * (3 - 2 * Math.max(0, Math.min(1, amount)));

// How fast fuel runs to an engine, 0 to 1, from what it burns a minute (in input-token equivalents): a trickle for a
// quiet turn, full for several sessions at it
const flowOf = rate => Math.min(1, Math.log10(1 + rate) / 5);

// A fuel tank for each Claude account the engines run on, or for each engine that doesn't say its account: what they
// burned this window, how fast, and its size as measured when a limit last stopped one of them (each engine measures
// only its own burn, so the largest is the closest); empty while any is limited
const EMPTY_TANK = { burned: 0, rate: 0, capacity: null, capacityAgo: null };
// What's left of a limit, 0 to 1; one not told of has all of it left
const leftOf = limit => Math.max(0, Math.min(1, 1 - (limit?.percent ?? 0) / 100));

export const tanksOf = engines => {
	const tanks = new Map();

	for (const engine of engines) {
		// A guest's ship shows no fuel at all
		if (engine.fuel === null) continue;
		// Those that don't say what they run on (paudes too old to) share one tank, what's in it not known
		if (!engine.fuel) {
			const unknown = tanks.get('unknown') ?? { ...EMPTY_TANK, engines: [], unknown: true };

			unknown.engines.push(engine);
			tanks.set('unknown', unknown);
			continue;
		}

		const key = engine.fuel.account ?? engine.key;
		const tank = tanks.get(key) ?? {
			account: engine.fuel.account,
			plan: engine.fuel.plan,
			engines: [],
			...EMPTY_TANK,
		};

		tank.engines.push(engine);
		tank.burned += engine.fuel.burned ?? 0;
		tank.rate += engine.fuel.rate ?? 0;
		if ((engine.fuel.capacity ?? 0) > (tank.capacity ?? 0))
			Object.assign(tank, { capacity: engine.fuel.capacity, capacityAgo: engine.fuel.capacityAgo });
		// The account's own limits, as the machine that asked them latest heard
		if (engine.fuel.usage && (!tank.usage || engine.fuel.usage.ago < tank.usage.ago)) tank.usage = engine.fuel.usage;
		tanks.set(key, tank);
	}

	return [...tanks.values()].map(tank => {
		// What's left of each limit, 0 to 1; the tank as full as the one nearest running out
		const gauges = tank.usage && {
			session: leftOf(tank.usage.session),
			week: leftOf(tank.usage.week),
		};
		const estimate = tank.capacity ? Math.max(0, Math.min(1, 1 - tank.burned / tank.capacity)) : null;

		return {
			...tank,
			empty: tank.engines.some(({ limit }) => limit),
			gauges,
			level: gauges ? Math.min(gauges.session, gauges.week) : estimate,
			flow: flowOf(tank.rate),
		};
	});
};

// Hazard tape from `from` to `to` (art pixels), painted once for its size and where its stripes fall
const tapes = new Map();
const tapeOf = (from, to) => {
	const [w, h] = [to.x - from.x, to.y - from.y];
	const phase = (((from.x + from.y) % 4) + 4) % 4;
	const key = `${w},${h},${phase}`;

	if (tapes.has(key)) return tapes.get(key);
	if (tapes.size > 60) tapes.clear();

	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	const stripe = (x, y) => rect(ctx, x, y, 1, 1, Math.floor((x + y + phase) / 2) % 2 ? PALETTE.y : PALETTE.k);

	canvas.width = Math.max(1, w + 1);
	canvas.height = Math.max(1, h + 1);
	for (let x = 0; x < w; x++) for (const y of [0, h]) stripe(x, y);
	for (let y = 0; y < h; y++) for (const x of [0, w]) stripe(x, y);
	tapes.set(key, canvas);

	return canvas;
};

// A line through `points` (art pixels), its legs' pixels from each point up to the next as boxes to fill, a straight
// leg one box and a slanted one a pixel at a time; and each leg with the index along the line of its first pixel
const trackOf = points => {
	const runs = [];
	const legs = [];
	let first = 0;

	for (let index = 1; index < points.length; index++) {
		const [from, to] = [points[index - 1], points[index]];
		const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
		const whole = [from.x, from.y, to.x, to.y].every(Number.isInteger);

		if (length && whole && from.y === to.y) runs.push([Math.min(from.x, to.x + 1), from.y, length, 1]);
		else if (length && whole && from.x === to.x) runs.push([from.x, Math.min(from.y, to.y + 1), 1, length]);
		else
			for (let step = 0; step < length; step++)
				runs.push([
					Math.round(from.x + ((to.x - from.x) * step) / length),
					Math.round(from.y + ((to.y - from.y) * step) / length),
					1,
					1,
				]);
		legs.push({ from, to, length, first });
		first += Math.ceil(length);
	}

	return { runs, legs };
};

// How far behind an island's console someone walks to or from its seats, and how far past its end they go round it,
// in world units: far enough back that they show over the screens and the heads of those sat there (a grey's head
// stands 26 art pixels over its feet, a screen 31 over the desk), rather than being swallowed by the desk
export const BEHIND_CONSOLE = 1.4;
// Far enough past an island's aft end that a grey or its monitor, eleven art pixels wide, clears the console's end cap
// (drawn four art pixels past the island) on its way round, rather than crossing it drawn in front and then popping
// behind it
const ROUND_ISLAND = 0.5;

// Whether an island or a short-lived spot now `place` ({ row, along }) has moved from where it `stood`: to another row
// or along its own, not just with its row as the rows spread or close up
const movedFrom = (stood, place) => stood.row !== place.row || Math.abs(stood.along - place.along) > 0.05;

// Where an island's room along its row ends: past its desk, and past the floor beyond it where its short-lived
// sessions sit
const islandEnd = ({ x, w, seats = [] }) =>
	Math.max(x + w, ...seats.filter(({ floor }) => floor).map(seat => seat.x - BRIEF_SIT + 0.3 + BRIEF_W));

// The island on the bridge whose seat `point` is at: behind where anyone stands before its console, back to where
// those walking behind it go
const islandAt = (bridge, point) =>
	bridge.islands?.find(
		({ x, y, w }) =>
			point.x >= x && point.x <= x + w && point.y < standingOf(bridge, y) && point.y >= y - BEHIND_CONSOLE - 0.1,
	);

// The ways from `point` on the bridge out to its row's walkway: from a seat, behind its island's console, past the
// others sat there, to either end (the aft one first) and round it; from anywhere else, straight down to it
const waysToWalkway = (bridge, point) => {
	// At the bridge's foot, where its stations stand, there's no row under them to walk before: along its near edge
	const walkway = Math.min(walkwayOf(bridge, point.y), bridge.y + bridge.d - 0.3);
	const island = islandAt(bridge, point);

	if (!island) return [[{ x: point.x, y: walkway }]];

	const back = island.y - BEHIND_CONSOLE;

	return [island.x - ROUND_ISLAND, islandEnd(island) + ROUND_ISLAND].map(end => [
		{ x: point.x, y: back },
		{ x: end, y: back },
		{ x: end, y: walkway },
	]);
};

// Out to the walkway by the aft end: the way off the bridge
const toWalkway = (bridge, point) => waysToWalkway(bridge, point)[0];

// The island or short-lived spot a seat is at, by its key
const placeKeyOf = seat => (seat?.island ?? seat?.spot)?.key;

// Whether `point` is on the floor of `room`
const inRoom = (room, { x, y }) =>
	Boolean(room) && x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.d;

// Whether `box` ({ left, right, top, bottom }) has `point` in it
const contains = (box, { x, y }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

// Whether a walk from `from` along `path` keeps out of `blocks`: every leg but its first step out of where it starts
// and its last into where it ends, each of which may lie inside one
const keepsClear = (from, path, blocks) => {
	const points = [from, ...path];

	return points.slice(1).every((to, index) => {
		const at = points[index];
		const [first, last] = [index === 0, index === points.length - 2];

		return blocks.every(box => (first && contains(box, at)) || (last && contains(box, to)) || !through(at, to, box));
	});
};

// Whether two points are one, to within what gliding leaves
const samePlace = (one, other) => Math.hypot(one.x - other.x, one.y - other.y) < 0.01;

// `path` without a point repeated on the heels of the one before
const unrepeated = path =>
	path.filter((point, index) => !index || point.x !== path[index - 1].x || point.y !== path[index - 1].y);

// From inside a room out to the spine at `lane`: across to its door and through it
const exitOf = (room, from, lane) => {
	// A project's section is left by the deck the point is on
	if (room.parts) return exitOf(room.parts.find(part => from.y <= part.y + part.d) ?? room.parts.at(-1), from, lane);

	const { door } = room;

	if (!room.kind) {
		const gap = from.x + DESK_PITCH / 2 - 0.3;
		const aisle = Math.min(from.y + 0.6, room.y + room.d - 0.15);

		return [
			{ x: from.x, y: from.y - 0.3 },
			{ x: gap, y: from.y - 0.3 },
			{ x: gap, y: aisle },
			{ x: door.x, y: aisle },
			door,
			{ x: door.x, y: lane },
		];
	}

	if (door.side === 'left' || door.side === 'right') {
		const inside = room.aisle ?? door.x + (door.side === 'left' ? 0.6 : -0.6);
		const outside = door.x + (door.side === 'left' ? -0.4 : 0.4);

		// Off the bridge down its row's walkway, then along its aft wall, never through an island nor over the screens of
		// the row before it
		if (room.kind === 'bridge') {
			const out = toWalkway(room, from);
			const wall = door.x + (door.side === 'left' ? BRIDGE_WALL : -BRIDGE_WALL);

			return [
				...out,
				{ x: wall, y: out.at(-1).y },
				{ x: wall, y: lane },
				{ x: door.x, y: lane },
				{ x: outside, y: lane },
			];
		}

		return [
			{ x: inside, y: from.y },
			{ x: inside, y: lane },
			{ x: door.x, y: lane },
			{ x: outside, y: lane },
		];
	}

	return [{ x: door.x, y: from.y }, door, { x: door.x, y: lane }];
};

// The ship's systems from its engines' appliances: by default one of each for the whole ship, its users, uses,
// failures and log from every engine, each MCP server one mast; or one for each engine and appliance, as `keyOf` keys
// them
const systemsOf = (engines, keyOf = (engine, appliance) => appliance.key) => {
	const systems = new Map();

	for (const engine of engines)
		for (const appliance of engine.appliances ?? []) {
			const known = systems.get(keyOf(engine, appliance)) ?? {
				...appliance,
				users: [],
				uses: 0,
				failures: 0,
				minutes: null,
				log: [],
				engines: [],
			};

			known.users.push(...appliance.users);
			known.log = [...known.log, ...(appliance.log ?? [])].sort((a, b) => a.ago - b.ago).slice(0, LOG_LENGTH);
			known.uses += appliance.uses;
			known.failures += appliance.failures;
			known.minutes = addMinutes(known.minutes, appliance.minutes);
			known.engines.push({ name: engine.name, hue: engine.hue, uses: appliance.uses });
			systems.set(keyOf(engine, appliance), known);
		}

	return new Map(
		[...systems].map(([key, system]) => [
			key,
			{ ...system, active: system.users.length > 0, load: Math.min(1, Math.log2(1 + system.uses) / 6) },
		]),
	);
};

// Where something in a row of cradles is shown at `time`, sliding from the cradle it had (`slide`: { from, at }) to
// the one it has now (`index`): its cradle as a fraction, and how far it's lifted on the way, 0 to 1
export const slidOf = (slide, index, time) => {
	const t = slide ? Math.min(1, (time - slide.at) / SLIDE_SECONDS) : 1;

	if (t >= 1) return { index, lift: 0 };

	const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;

	return { index: slide.from + (index - slide.from) * eased, lift: Math.sin(t * Math.PI) };
};

// The wedge pods from `cradles` ([{ x, y }]) fall in as: each one's place in it from its lead, in their order, the
// aftmost cradle's the lead and the rest in pairs behind it, the upper of each pair above, so few cross on the way
export const wedgeOf = cradles => {
	const order = cradles
		.map((_, index) => index)
		.sort((a, b) => cradles[a].x - cradles[b].x || cradles[b].y - cradles[a].y);
	const places = new Array(cradles.length);

	order.forEach((which, nth) => {
		if (!nth) {
			places[which] = { x: 0, y: 0 };

			return;
		}

		const rank = Math.ceil(nth / 2);
		const mate = order[nth % 2 ? nth + 1 : nth - 1];
		const above =
			mate === undefined || cradles[which].y === cradles[mate].y ? nth % 2 : cradles[which].y < cradles[mate].y;

		places[which] = { x: rank * WEDGE.behind, y: (above ? -1 : 1) * rank * WEDGE.aside };
	});

	return places;
};

// A pull request's pod in the hangar, by its place in the row
const deliverySpotAt = (hangar, index) => ({ x: hangar.x + 0.55 + index * 0.6, y: hangar.y + hangar.d - 0.35 });

// Someone along their path as far as `budget` takes them, facing the way they go
const walk = (mover, budget, seconds) => {
	let left = budget;

	while (mover.path.length && left > 0) {
		const [next] = mover.path;
		const across = next.x - mover.x;
		const down = next.y - mover.y;
		const distance = Math.hypot(across, down);
		const travel = Math.min(distance, left);

		if (distance > 0) {
			mover.x += (across / distance) * travel;
			mover.y += (down / distance) * travel;
			if (Math.abs(across) > 0.01) mover.facing = Math.sign(across);
		}
		left -= travel;
		if (distance - travel < 0.005) mover.path.shift();
	}
	if (mover.path.length) mover.step += seconds * 8;
};

// Axis-aligned points bent round `box` ({ left, right, top, bottom }) wherever a straight run of them would cross it end
// to end: out to its nearer edge (its far one, the top, when it's `walled` at the bottom; `over` in place of its top
// when the way over it runs elsewhere), along it, and back, `apart` further out and `step` clear of its sides; then without the back-and-forth that leaves where the run before or after
// already heads that way
export const bendAround = (points, box, { walled = false, apart = 0, step = 1, over } = {}) => {
	const bent = [points[0]];

	for (const [index, to] of points.slice(1).entries()) {
		const at = points[index];
		const across = at.y === to.y && at.y > box.top && at.y < box.bottom;
		const down = at.x === to.x && at.x > box.left && at.x < box.right;

		if (across && Math.min(at.x, to.x) < box.left && Math.max(at.x, to.x) > box.right) {
			const edge = walled || at.y - box.top < box.bottom - at.y ? (over ?? box.top) - apart : box.bottom + apart;
			const [near, far] = [box.left - step - apart, box.right + step + apart];
			const [enter, leave] = to.x > at.x ? [near, far] : [far, near];

			bent.push({ x: enter, y: at.y }, { x: enter, y: edge }, { x: leave, y: edge }, { x: leave, y: at.y });
		} else if (down && Math.min(at.y, to.y) < box.top && Math.max(at.y, to.y) > box.bottom) {
			const edge = at.x - box.left < box.right - at.x ? box.left - apart : box.right + apart;
			const [near, far] = [box.top - step - apart, box.bottom + step + apart];
			const [enter, leave] = to.y > at.y ? [near, far] : [far, near];

			bent.push({ x: at.x, y: enter }, { x: edge, y: enter }, { x: edge, y: leave }, { x: at.x, y: leave });
		}
		bent.push(to);
	}

	return bent.length === points.length ? points : withoutDoublingBack(bent, box);
};

const within = (value, a, b) => value >= Math.min(a, b) && value <= Math.max(a, b);
// The most a step across can be and still be a jog to straighten, in art pixels
const JOG = 6;

// Whether an axis-aligned run from `a` to `b` passes through the inside of `box`
const through = (a, b, box) =>
	Math.max(a.x, b.x) > box.left &&
	Math.min(a.x, b.x) < box.right &&
	Math.max(a.y, b.y) > box.top &&
	Math.min(a.y, b.y) < box.bottom;

// Axis-aligned points without a U or a jog: a run out, across, and straight back toward where it came from is cut short
// at the turn it needed, and one that steps across on its way goes across first, so long as the shorter way stays out
// of `box`
const withoutDoublingBack = (points, box) => {
	const out = [...points];

	for (let index = 0; index + 3 < out.length; index++) {
		const [a, b, c, d] = out.slice(index, index + 4);

		for (const [main, cross] of [
			['y', 'x'],
			['x', 'y'],
		]) {
			if (a[cross] !== b[cross] || b[main] !== c[main] || c[cross] !== d[cross]) continue;

			// Out, across and back: cut short at the turn it needed. Out and on the same way, a jog across between: across
			// at the start instead
			const turn =
				(b[main] - a[main]) * (d[main] - c[main]) < 0
					? (within(d[main], a[main], b[main]) && { [cross]: a[cross], [main]: d[main] }) ||
						(within(a[main], c[main], d[main]) && { [cross]: c[cross], [main]: a[main] })
					: Math.abs(c[cross] - b[cross]) <= JOG && { [cross]: c[cross], [main]: a[main] };

			if (turn && !through(a, turn, box) && !through(turn, d, box)) {
				out.splice(index + 1, 2, turn);
				index = Math.max(-1, index - 2);
				break;
			}
		}
	}

	return out;
};

const pathLength = points =>
	points
		.slice(1)
		.reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);

// The point `along` pixels down a path
const pointAlong = (points, along) => {
	let left = along;

	for (const [index, to] of points.slice(1).entries()) {
		const from = points[index];
		const length = Math.hypot(to.x - from.x, to.y - from.y);

		if (left <= length)
			return {
				x: Math.round(from.x + ((to.x - from.x) * left) / (length || 1)),
				y: Math.round(from.y + ((to.y - from.y) * left) / (length || 1)),
			};
		left -= length;
	}

	return points.at(-1);
};

// Where risers as thick as `weights` stand along the bridge's aft wall at `wall`, in art pixels across, the first 4 in:
// side by side with a clear gap between each (their outlines included), as wide as RISER_GAP, narrower where that
// would bring the last within a few pixels of the lounge's stern edge at `lounge` (null for none)
export const risersFor = (wall, lounge, weights) => {
	const thick = weights.reduce((sum, weight) => sum + weight + 2, 0);
	const room = lounge === null ? Infinity : lounge - 5 - (wall + 4);
	const gap =
		weights.length < 2
			? RISER_GAP
			: Math.max(0, Math.min(RISER_GAP, Math.floor((room - thick) / (weights.length - 1))));
	let x = wall + 4;

	return weights.map(weight => {
		const at = x + 1 + Math.floor(weight / 2);

		x += weight + 2 + gap;

		return at;
	});
};
// The height each island's cable runs along its row at, in art pixels, for cables as thick as their `weight` ending at
// `x`, `y` (an island's console's foot): islands sharing a row each at their own, the nearest the wall along the foot
// and each further one a cable's width below the last, in the aisle under the row, their outlines meeting; so none lies
// on another or over a nearer island, and each comes up into its own. Neighbors of one project (`group`) share one
// run, their cable one line that branches up into each.
export const runsFor = ends => {
	const runs = [];
	const rows = new Map();

	ends.forEach((end, index) => rows.set(end.y, [...(rows.get(end.y) ?? []), { ...end, index }]));
	for (const row of rows.values()) {
		let below = 0;
		let above = null;
		let last = null;

		for (const { y, weight, index, group } of row.sort((a, b) => a.x - b.x)) {
			const joined = group !== undefined && group === last;

			if (above !== null && !joined) below += cableStep(above, weight);
			runs[index] = y + below;
			above = weight;
			last = group;
		}
	}

	return runs;
};

// The clear gap between neighbouring risers, outlines apart, when there's room
const RISER_GAP = 2;
// How far into the lounge, from its back wall, its couches start, in world units: a droid by the wall is clear of them
const LOUNGE_FURNISHED = 0.6;
// How quickly the couches left slide up to close the gap where one stood: the share of the way left gone each second,
// as a rate (most of the way in a second), slow enough to watch them go
const COUCH_SLIDE = 3;
// How many times the risers of a bridge with too many to try every order are gone over, pairs swapped
const SWAP_PASSES = 4;

// A project's conduit: in its color while any of its sessions is at an island, dark with all of them away
const wireColor = (hue, manned) => {
	if (!manned) return hue === null || hue === undefined ? PALETTE.d : hsl(hue, 25, 24);

	return hue === null || hue === undefined ? PALETTE.l : hsl(hue, 60, 52);
};

// A layout's shape, to tell two apart by: where its hull, rooms, islands and seats are, to a thousandth, which is
// finer than anything drawn and coarser than what arithmetic leaves different between two layings of one shape
const shapeOf = ({ building, rooms, bridge }) => {
	const near = value => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);

	return JSON.stringify([
		building && Object.values(building).map(near),
		rooms.map(({ kind, name, x, y, w, d }) => [kind, name, x, y, w, d].map(near)),
		(bridge?.islands ?? []).map(({ key, x, y, w, seats }) =>
			[key, x, y, w, ...seats.flatMap(seat => [seat.key, seat.x, seat.y])].map(near),
		),
	]);
};

export const sessionKey = (engineKey, id) => `${engineKey}/${id}`;

// What needs this person, most pressing first: those asking something, then those with something new for them
// News not yet read, unless Claude is still waiting on what it left running in the background: it'll go on by itself
const unread = (session, read) => session.unseen > (read.get(session.key) ?? 0) && !session.background?.length;

export const triage = (sessions, read = new Map()) => {
	return [
		...sessions.filter(session => session.status === 'waiting').map(session => ({ session, need: 'asking' })),
		...sessions
			.filter(session => session.status !== 'waiting' && unread(session, read))
			.sort((a, b) => (b.reply?.at ?? 0) - (a.reply?.at ?? 0))
			.map(session => ({ session, need: 'unread' })),
	];
};

// Your work as one ship. `update` takes what the engines answered, `step` moves it on, `draw` paints it, `hit` names
// what's under a point.
export default class Ship {
	bays = [];
	engines = [];
	unseen = [];
	labels = [];
	// The engines that have answered at least once
	answered = new Set();
	workers = new Map();
	walkers = new Map();
	haulers = [];
	refuels = [];
	// The shuttles on their way to or from the airlock: [{ key, hue, kind: 'in' | 'out', at, riders, climbs, climbAt }],
	// the people aboard one as `riders` [{ key, hue }], down its tube one after another, and those taken off as
	// `climbs` [{ key, hue, at }] in the order they climbed (a monitor's craft has neither: one aboard, `climbAt`); `at` not yet
	// set for one that waits for the ship to come in out of warp
	shuttles = [];
	// Monitors on their way off the ship, to the airlock, where a craft of their own comes for each: [{ key, session,
	// watcher }], key the session's
	monitorsGone = [];
	// The shared systems, each from every engine's appliances, and the hold's cargo
	systems = new Map();
	engineSystems = new Map();
	cargo = [];
	// Where each pod was last drawn, by its checkout's key, in art pixels, for brackets round it
	podBoxes = new Map();
	// The keys of what's linked to what's pointed at or selected, as boxesOf takes them (`worker:<session>`,
	// `cargo:<checkout>`)
	linked = [];
	repos = [];
	tanks = [];
	// Each checkout's commits not pushed, as last seen: fewer now means a push went; and its files changed, more meaning
	// more parts made
	pushed = new Map();
	changed = new Map();
	// What the work made, waiting to set off from its seat, and on its way: replies to the bridge, parts to the hold
	outgoing = [];
	parcels = [];
	// Heaps of dust where deleted sessions crumbled: { x, y, depth, at }
	dust = [];
	// The emitters over deleted sessions' greys: { key, x, top, floor, depth, at }
	zaps = [];
	// Each session's changes as of when they were read here, until the server says it's seen them too
	read = new Map();
	stars = [];
	// Screen pixels at the right reserved for the panel about a room looked at, and at the bottom for a phone's drawer
	aside = 0;
	below = 0;
	// Device pixels to a screen pixel, a whole number: under a zoom of 1 the view steps by one of them at a time
	ratio = 1;
	bots = new Map();
	drift = 0;
	pace = 1;
	hits = [];
	// Thought bubbles over the greys and monitors thinking this frame, drawn last so none hides behind a screen
	thoughts = [];
	// Called each step with what's heard: { cues: [{ sound, where }], loops: Map of key to { sound, pan, level } }
	onSound = null;
	// The one-off sounds made this step, and what was moving last step
	cues = [];
	heardBefore = new Map();
	time = 0;
	width = 0;
	height = 0;
	// Where the view's middle is, in art pixels, and how many screen pixels each art pixel takes
	camera = { x: 0, y: 0, zoom: 2 };
	// Each worker's stream as last routed, and what it was routed from
	streamPaths = new WeakMap();
	// Each label's words and size for its place, as last worked out
	fitted = new Map();
	layout = layOut();
	// What's looked at: 'all', a bay's name, an engine's key or a room's name; the view is flown to it only when asked
	looking = 'all';

	resize(width, height) {
		const first = !this.width;
		const framed = !first && this.resting();

		this.width = width;
		this.height = height;
		this.stars = Array.from({ length: Math.round((width * height) / 3000) }, (_, index) => ({
			x: seeded(`x${index}`) * width,
			y: seeded(`y${index}`) * height,
			big: seeded(`s${index}`) > 0.92,
			phase: seeded(`p${index}`) * TAU,
			depth: 0.25 + seeded(`d${index}`) * 0.75,
		}));
		if (first) Object.assign(this.camera, this.goal());
		else if (framed) this.flying = true;
	}

	// The view where its frame of what's looked at puts it, not moved by hand nor flying anywhere: refitted when the
	// room it's framed in changes
	resting() {
		const goal = this.goal();

		return (
			!this.flying &&
			!this.joinGoal() &&
			this.camera.zoom === goal.zoom &&
			Math.hypot(this.camera.x - goal.x, this.camera.y - goal.y) < 1
		);
	}

	// Screen pixels kept clear for the panel at the right and a phone's drawer at the bottom. As they change, a view
	// resting on its frame is flown to the frame for what's left; one put elsewhere keeps what was in the middle of the
	// clear part there, at its zoom: a drawer put away leaves no half a screen of stars under what was looked at
	keepClear({ aside, below }) {
		if (aside === this.aside && below === this.below) return;

		const framed = this.width > 0 && this.resting();
		const { x, y, zoom } = this.camera;
		const shift = { x: (aside - this.aside) / 2 / zoom, y: (below - this.below) / 2 / zoom };

		this.aside = aside;
		this.below = below;
		if (framed) this.flying = true;
		else if (this.width > 0 && !this.flying && !this.joinGoal()) {
			this.flyingTo = { x: x + shift.x, y: y + shift.y, zoom };
			this.flying = true;
		}
	}

	get sessions() {
		return [...this.workers.values()].filter(({ leaving }) => !leaving).map(({ session }) => session);
	}

	// A point in the world, in art pixels: across, and down the screen less however high it stands
	art({ x, y, z = 0 }) {
		return { x: Math.round(x * UNIT.x), y: Math.round(y * UNIT.y - z * UNIT.z) };
	}

	// The other ships of its fleet, as its transporter hears from them: [{ key, name, needs, news, working }]
	fleet = [];
	// Which of them are shown on the screen, by key, so need no terminal of their own to be heard from
	seen = new Set();

	unseenFleet() {
		return this.fleet.filter(({ key }) => !this.seen.has(key));
	}

	// Whether the view is on its way to its goal, or the hand's where it is
	flying = true;
	beamAt = -Infinity;
	// Someone traveling by the transporter: aboard from another ship (`visitor`), gone to one (`away`, their key), walking
	// to its pad to go (`departing`), and just beamed in (`arriving`)
	visitor = null;
	away = null;
	// When each checkout last had its changes pressed into a commit's crate, by its key
	packings = new Map();
	departing = null;
	arriving = null;

	get offset() {
		return {
			x: Math.round(this.width / 2 - this.camera.x * this.camera.zoom),
			y: Math.round(this.height / 2 - this.camera.y * this.camera.zoom),
		};
	}

	// The same point on the screen, for what's hit there and what opens beside it
	screen(point) {
		const at = this.art(point);
		const { x, y } = this.offset;

		return { x: at.x * this.camera.zoom + x, y: at.y * this.camera.zoom + y };
	}

	toScreen({ x, y }) {
		const offset = this.offset;

		return { x: x * this.camera.zoom + offset.x, y: y * this.camera.zoom + offset.y };
	}

	// Where the view would frame what's looked at (or the point flown to): flown to only while `flying`, except coming
	// aboard, which the view is told the whole way; anything asked of it meanwhile waits till they've stepped aboard
	goal() {
		const joining = this.joinGoal();

		if (joining) return joining;
		if (this.flyingTo) return this.flyingTo;

		const room = this.roomOf(this.looking);
		const { left, right, top, bottom } = room
			? { left: room.x - 0.4, right: room.x + room.w + 0.4, top: room.y - 1, bottom: room.y + room.d + 1 }
			: this.ship();
		const [from, to] = [this.art({ x: left, y: top }), this.art({ x: right, y: bottom })];
		// The screen's right edge (a phone's bottom) is left to the panel about what's looked at (the bridge's, for the
		// whole ship), and the room or ship sits in what's left. For the whole ship, where that would shrink it below
		// READABLE_ZOOM, the bridge's panel folds to a summary in the corner instead (`tight`), and the ship has the
		// whole screen
		const zoomWith = (aside, below) => {
			const fit = Math.min((this.width - 32 - aside) / (to.x - from.x), (this.height - 48 - below) / (to.y - from.y));

			return Math.min(room ? ZOOMS.room : ZOOMS.most, this.zoomUnder(fit));
		};

		// Only where it would drop the ship below the zoom it reads at: a wide window that fits it a step larger alone
		// keeps the panel
		this.tight = !room && zoomWith(this.aside, this.below) < Math.min(zoomWith(0, 0), READABLE_ZOOM);

		const [aside, below] = this.tight ? [0, 0] : [this.aside, this.below];
		const zoom = zoomWith(aside, below);

		return {
			x: (from.x + to.x) / 2 + aside / 2 / zoom,
			y: (from.y + to.y) / 2 + this.lift((to.y - from.y) * zoom, below) / zoom,
			zoom,
		};
	}

	// Screen pixels the view is raised for a phone's drawer `below` high over a frame `tall` high: the frame centered
	// in what the drawer leaves, but never so far up that its top leaves the screen
	lift(tall, below = this.below) {
		return Math.min(below, Math.max(0, this.height - 48 - tall)) / 2;
	}

	// Coming aboard as the ship comes in, the view tells it: centered on the shuttle close up in warp, drawn back from
	// it to the whole ship as that pulls in under it and shimmers, drawn in on the airlock as the shuttle's tube comes
	// down, they walk it and step out; null once they have, or for anyone not coming aboard
	joinGoal() {
		if (this.joinAt === undefined || !this.layout?.building || !this.airlock) return null;

		const since = this.time - this.joinAt;
		const shuttle = this.shuttles.find(({ join }) => join);

		if (!shuttle || since >= this.approachOf(shuttle) + SHUTTLE.tube + SHUTTLE.walk + JOIN.stepped) return null;

		// The whole ship's frame, whatever the view has been asked to look at once they're aboard
		const { looking, flyingTo } = this;

		Object.assign(this, { joinAt: undefined, looking: 'all', flyingTo: null });
		const whole = this.goal();

		Object.assign(this, { joinAt: this.time - since, looking, flyingTo });

		const dock = this.shuttleDock();
		const pulled = JOIN.warp + ENTER_SECONDS;

		// Settled on the hull: over its tube while they walk it, and on through the airlock as its door opens on them, the
		// plating fading round them and they step out
		const over = { x: dock.x, y: dock.y + 8, zoom: Math.min(ZOOMS.most, whole.zoom + JOIN.tubeCloser) };

		if (since >= pulled + JOIN.closing) return over;
		// From the shuttle's settling on into their walk down the tube, the view is on its way in from the whole ship,
		// unhurried, so it never stops and starts again
		if (since >= pulled) {
			const closing = eased((since - pulled) / JOIN.closing);

			return {
				x: mix(whole.x, over.x, closing),
				y: mix(whole.y, over.y, closing),
				zoom: whole.zoom * (over.zoom / whole.zoom) ** closing,
			};
		}

		// On the shuttle's hull itself, where it's drawn, and back from it to the whole ship as that pulls in, setting
		// off and arriving gently
		const at = shuttleAt(dock, this.shuttleState(shuttle).away);
		const back = eased((since - JOIN.warp) / ENTER_SECONDS);

		return {
			x: mix(at.x - 1, whole.x, back),
			y: mix(at.y - 8, whole.y, back),
			// Drawn back smoothly rather than a step at a time, ending on the whole ship's own zoom
			zoom: Math.min(ZOOMS.most, whole.zoom + JOIN.closer * (1 - back) ** 2),
		};
	}

	// How far right the hull's nose reaches on the screen, its tip's spar (eight art pixels) and all; nothing before there's a hull
	noseTip() {
		const { building } = this.layout ?? {};

		return building ? this.screen({ x: building.right + NOSE + 8 / UNIT.x, y: 0 }).x : null;
	}

	// The whole ship: the building and a little of the saucer round it, its rim cut off at the sides when it must be
	ship() {
		const { building, bounds } = this.layout;

		if (!building) return { ...bounds, bottom: bounds.bottom + 1.6 };

		// The engines behind the stern always in view; the fins and the nose's tip may be cut short
		return {
			left: Math.max(bounds.left, building.left - ENGINE_REACH),
			right: Math.min(bounds.right, building.right + 1.2),
			top: building.top - 2.6,
			bottom: building.bottom + 3.2,
		};
	}

	// The ship's size in art pixels, for stacking it with others: its stern edge's x, its bow edge's x, and its height
	extent() {
		const { left, right, top, bottom } = this.ship();
		const [from, to] = [this.art({ x: left, y: top }), this.art({ x: right, y: bottom })];

		return { left: from.x, right: to.x, top: from.y, height: to.y - from.y };
	}

	// What's looked at: what the panel is about, and where whoever is looking stands (at the transporter, they walk onto
	// its pad, ready to go). The view flies to it only when asked (`fly`): a press on a room says what it's about and
	// leaves the view where the hand put it; a look command, an arrival or Escape frame it.
	look(at, { fly = true } = {}) {
		const known = Boolean(this.roomOf(at));
		const readying = this.roomOf(at)?.kind === 'transporter';

		this.looking = known ? at : 'all';
		this.flyingTo = null;
		this.flying = fly;
		if (readying !== Boolean(this.readying)) {
			this.readying = readying;
			if (this.layout) this.board();
		}
	}

	// A room by what it's looked at by: a bay by its project, engineering by an engine's key, or the bridge or lounge
	roomOf(at) {
		if (at === BRIDGE) return this.bridge;
		if (at === LOUNGE) return this.lounge;
		if (this.engines.some(({ key }) => key === at)) return this.layout.engineering;

		return (
			this.bays.find(({ name }) => name === at) ?? this.layout.rooms?.find(({ kind, name }) => kind && name === at)
		);
	}

	// Somewhere particular, closely: a worker's seat
	// Flown to a point, the view gliding there and drawing in rather than jumping; free to roam once there. What's looked
	// at is unchanged: the view and the panel are managed apart.
	lookAt(point) {
		const at = this.art(point);

		const zoom = Math.max(Math.round(this.camera.zoom), 4);

		this.flyingTo = { x: at.x, y: at.y - 10 + this.lift(0) / zoom, zoom };
		this.flying = true;
	}

	// Flown to a stretch of the stage, in art pixels, fitted in what the panel leaves of the screen: for a view of
	// more than this ship, the others shown beside it
	lookOver({ left, right, top, bottom }) {
		const fit = Math.min(
			(this.width - 32 - this.aside) / Math.max(1, right - left),
			(this.height - 48 - this.below) / Math.max(1, bottom - top),
		);
		const zoom = Math.min(ZOOMS.most, this.zoomUnder(fit));

		this.flyingTo = {
			x: (left + right) / 2 + this.aside / 2 / zoom,
			y: (top + bottom) / 2 + this.lift((bottom - top) * zoom) / zoom,
			zoom,
		};
		this.flying = true;
	}

	// Flown to the projects' bays, all of them at once with a little round them; nowhere with none aboard
	lookOverBays() {
		const bays = this.bays ?? [];

		if (!bays.length) return;

		const [from, to] = [
			this.art({ x: Math.min(...bays.map(({ x }) => x)) - 1, y: Math.min(...bays.map(({ y }) => y)) - 1 }),
			this.art({
				x: Math.max(...bays.map(({ x, w }) => x + w)) + 1,
				y: Math.max(...bays.map(({ y, d }) => y + d)) + 1,
			}),
		];

		this.lookOver({ left: from.x, right: to.x, top: from.y, bottom: to.y });
	}

	// By hand: the view is the hand's from here, and nothing flies it until asked; not while coming aboard
	pan(across, down) {
		if (this.joinGoal()) return;
		this.flying = false;
		this.flyingTo = null;
		this.camera.x -= across / this.camera.zoom;
		this.camera.y -= down / this.camera.zoom;
	}

	// The least the view zooms out to: an art pixel a device pixel, so a phone's dense screen takes in the whole ship
	get leastZoom() {
		return ZOOMS.least / this.ratio;
	}

	// The nearest zoom at or under `fit` that draws every art pixel as a whole number of device pixels, never under the
	// least: a dense screen's frame fills all but a device pixel an art pixel of what it's given, not up to a whole
	// screen pixel short of it
	zoomUnder(fit) {
		return Math.max(this.leastZoom, Math.floor(fit * this.ratio + 1e-9) / this.ratio);
	}

	// A step in or out, keeping what's under the pointer there: to the next half zoom, or under 1, by a device pixel
	zoom(factor, { x, y }) {
		const before = this.camera.zoom;
		const steps = before / ZOOM_STEP;
		const ahead = (factor > 1 ? Math.floor(steps + 1e-9) + 1 : Math.ceil(steps - 1e-9) - 1) * ZOOM_STEP;
		const step = factor > 1 ? 1 / this.ratio : -1 / this.ratio;
		const whole = factor > 1 ? before >= 1 : before > 1;
		const zoom = Math.max(this.leastZoom, Math.min(ZOOMS.most, whole ? ahead : before + step));

		if (zoom === before || this.joinGoal()) return;
		this.flying = false;
		this.flyingTo = null;
		this.camera.x += (x - this.width / 2) * (1 / before - 1 / zoom);
		this.camera.y += (y - this.height / 2) * (1 / before - 1 / zoom);
		this.camera.zoom = zoom;
	}

	// answers: [{ key, name, hue, remote, error, projects, sessions, people }], what each engine last answered
	update(answers) {
		// Its own paude's, for its name and color on its hull
		this.own = answers[0];

		const sessions = answers.flatMap(answer =>
			(answer.sessions ?? []).map(session => ({
				...session,
				key: sessionKey(answer.key, session.id),
				engine: { key: answer.key, name: answer.name, hue: answer.hue, remote: answer.remote },
			})),
		);
		const keys = new Set(sessions.map(({ key }) => key));

		for (const worker of this.workers.values())
			worker.leaving = !keys.has(worker.session.key) || worker.vaporizedAt !== undefined;
		for (const session of sessions) {
			const worker = this.workers.get(session.key);

			if (worker && (session.reply?.turn ?? 0) > (worker.session.reply?.turn ?? 0)) {
				worker.finishedAt = this.time;
				this.outgoing.push({ kind: 'reply', key: session.key });
			}
			if (worker)
				for (const sound of this.soundsOf(worker.session, session))
					this.cueAt(sound, worker.seat ?? this.placeOf(worker));
			const lounging = resting(session);

			// Its empties don't go with it from the lounge, so a pile is only ever since its cache last went cold: woken,
			// it leaves them by its couch for the tube to take
			if (worker && !lounging) {
				if (worker.lounging && !worker.leaving) this.leaveLitter(worker);
				Object.assign(worker, { cans: undefined, playing: null, standing: false, stoodAt: undefined });
			}
			if (worker?.seat && worker.lounging !== lounging)
				worker.trip = {
					from: { x: worker.x ?? this.placeOf(worker).x, y: worker.y ?? this.placeOf(worker).y },
					room: worker.room ?? worker.bay,
				};
			if (worker && (worker.session.context?.fill ?? 0) - (session.context?.fill ?? 1) >= COMPACTED) {
				worker.compactedAt = this.time;
				worker.compactedFrom = this.headOf(worker.session);
			}
			// Its coffee or giant cup given or taken: the tube brings it, or takes it away
			// Run out its time, its drink isn't taken away: it's left where it stands, finished
			if (worker && drinkOf(worker.session) !== drinkOf(session) && !spentDrinkOf(session))
				worker.serving = {
					at: this.time,
					give: drinkOf(session),
					take: drinkOf(worker.session),
					paper: drinkOf(session) ? paperOf(session) : paperOf(worker.session),
				};
			if (worker) this.noteWatcher(worker, session);
			if (worker) Object.assign(worker, { session, lounging, leaving: worker.vaporizedAt !== undefined });
			if (worker) this.noteKeeping(worker, session);
			else
				this.workers.set(session.key, {
					session,
					lounging,
					seed: seeded(session.key) * TAU,
					opacity: 0,
					leaving: false,
					path: [],
					// New since its engine first answered, it's made in the materializer and walks to its place
					arriving: this.answered.has(session.engine.key) && !lounging,
					// Fabled from the start: its monitor is made and walks with it, or is simply there at first sight
					watcherDue: keepingOf(session) === 'fabled' ? this.watcherDueFor(session) : null,
				});
			Object.assign(this.workers.get(session.key), {
				faultAt: session.faultAgo === undefined ? null : this.time - session.faultAgo / 1000,
				turnAt: session.turnAge === undefined ? null : this.time - session.turnAge / 1000,
			});
			// When it was born, for its seat: as its paude says, or an older paude's age at first sight, kept so a stop or a
			// waking (which starts its age over) doesn't move it
			this.workers.get(session.key).born ??= session.born ?? Date.now() - (session.age ?? 0);
			if (session.unseen === 0) this.read.delete(session.key);
		}

		// Where each project's machine was last drawn, kept for its new bay until it's drawn again: the conduits and
		// streams are routed from it before the machines draw
		const built = new Map((this.bays ?? []).map(({ name, built: where }) => [name, where]));

		this.projectHues = huesApart(answers.flatMap(answer => answer.projects ?? []));
		this.bays = this.baysFor(answers);
		// Each grey in its project's color, the one its machine, island and conduit have
		for (const bay of this.bays)
			for (const key of bay.sessions) {
				const worker = this.workers.get(key);

				if (worker && bay.hue !== null) worker.session = { ...worker.session, hue: bay.hue };
			}
		this.people = this.peopleOf(answers);
		// The mother hub's games, as cabinets: one each, however many paudes told of the same hub
		// Each in its project's color, as the project's machine and its greys are
		this.cabinets = [
			...new Map(
				answers.flatMap(({ cabinets, remote, projects }) =>
					(cabinets ?? []).map(cabinet => {
						// The game's own icon, or where it has none, its project's
						const icon = cabinet.icon ?? projects?.find(({ name }) => name === cabinet.project)?.icon ?? null;

						return [
							cabinet.id,
							// Another paude's icon address is its own: asked of it by way of this one, as a project's icon is
							{
								...cabinet,
								icon: icon && remote ? `/api/remotes/at/${encodeURIComponent(remote.url)}${icon}` : icon,
								remote,
							},
						];
					}),
				),
			).values(),
		].map(cabinet => ({ ...cabinet, hue: this.projectHues?.get(cabinet.project) ?? null }));

		const onCouches = [...this.workers]
			.filter(([, worker]) => worker.lounging && (!worker.leaving || worker.opacity > 0))
			.map(([key]) => key);
		// Not everyone in the lounge is sat down; some stand about, at the arcade's cabinets or round the TV. One stopped
		// with its cache still holding, until it goes cold; one still running, gone cold with something for the person (a
		// question open, a reply unread), until that's seen to. Once sat, it stays sat.
		const sat = new Set(this.lounging ?? []);
		const standing = onCouches.filter(key => {
			const { session, leaving } = this.workers.get(key);
			const up = session.status === 'stopped' ? !cacheCold(session) : Boolean(this.needs(session));

			return !sat.has(key) && !leaving && up;
		});
		const lounging = this.seatLoungers(onCouches.filter(key => !standing.includes(key)));

		// Each session watched by whoever isn't any one session's guest, once
		const pilots = [...this.people.values()].filter(person => !this.guestOf(person));

		this.screens = [...new Set(pilots.flatMap(({ sessions: keys }) => keys))].filter(key => this.workers.has(key));
		const engines = answers.map(answer => this.engineOf(answer, sessions));

		this.systems = systemsOf(engines.filter(({ quiet }) => !quiet));
		this.engineSystems = systemsOf(
			engines.filter(({ quiet }) => !quiet),
			(engine, appliance) => `${engine.key}/${appliance.key}`,
		);
		this.loadCargo(answers);
		// Each island in the row it stood in last time
		const keptOf = bridge =>
			bridge?.islands &&
			Object.fromEntries([...bridge.islands, ...(bridge.spots ?? [])].map(({ key, row, at }) => [key, { row, at }]));
		const first = !this.bridge;
		const heldOf = bridge =>
			bridge && { pitch: bridge.pitch, need: bridge.need, stern: bridge.stern, levels: bridge.levels };
		const lay = (kept, held) =>
			layOut({
				kept,
				held,
				bays: this.bays.map(bay => ({ ...bay, seated: bay.sessions.length })),
				home: this.home,
				engines: engines.filter(({ quiet }) => !quiet),
				uplinks: [...this.systems.keys()].filter(key => key.startsWith('mcp:')).sort(),
				lounge: {
					count: Math.max(lounging.length, this.couchesHeld() * 2 - 1),
					sessions: lounging,
					cabinets: this.cabinets.filter(({ watched }) => watched),
				},
				// Its subagents' small terminals and its background work's beside them
				agents: Object.fromEntries([...this.workers].map(([key, worker]) => [key, outOf(worker.session)])),
				watched: Object.fromEntries(
					[...this.workers].map(([key, worker]) => [key, keepingOf(worker.session) === 'fabled']),
				),
				brief: Object.fromEntries([...this.workers].map(([key, worker]) => [key, worker.session.lifetime === 'brief'])),
				checkouts: this.cradlesHeld(),
				fleet: this.fleet.length,
				terminals: this.unseenFleet().length,
			});

		let laid = lay(first ? undefined : keptOf(this.bridge), first ? undefined : heldOf(this.bridge));

		// Laid again from where its islands stand, a ship can come out another shape than laid afresh: the first is laid
		// twice, so it comes in the shape it keeps rather than changing under its plating at the next answer
		if (first) laid = lay(keptOf(laid.bridge));
		// And it can come out one of two shapes turn about, each laid from the other, with nothing aboard changed: the
		// ship then rearranged itself at every answer. So a shape that's new is laid once more from itself, and where
		// that gives back the shape it has now, that's the laying kept (it's as fresh as the other, and nothing moves):
		// the ship changes shape when something aboard does, not by turns.
		else if (shapeOf(laid) !== this.laidShape) {
			const again = lay(keptOf(laid.bridge), heldOf(this.bridge));

			if (shapeOf(again) === this.laidShape) laid = again;
		}
		this.layout = laid;
		this.laidShape = shapeOf(laid);
		// What can't be seen into takes no room aboard; it's named off to the side
		this.unseen = engines.filter(({ quiet }) => quiet);
		this.bays = this.layout.bays;
		for (const bay of this.bays) bay.built ??= built.get(bay.name);
		this.engines = this.layout.engines;
		this.tanks = this.refuelled(tanksOf(this.engines));
		this.crew = answers.reduce(
			(all, { crew }) => {
				all.busy.push(...(crew?.busy ?? []));
				for (const [job, count] of Object.entries(crew?.lately ?? {})) all.lately[job] = (all.lately[job] ?? 0) + count;

				return all;
			},
			{ busy: [], lately: {} },
		);
		this.carryAlong(this.bridge, this.layout.bridge);
		this.bridge = this.layout.bridge;
		this.lounge = this.layout.lounge;

		// The rooms moved round as bays came and went: whoever was aboard is put straight where they're going
		const plan = this.layout.rooms.map(({ name, x, y, w }) => `${name}@${x},${y},${w}`).join('|');

		this.moved = plan !== this.plan;
		this.plan = plan;
		for (const worker of this.workers.values()) worker.homeSeat = undefined;
		this.bays.forEach(bay =>
			bay.sessions.forEach(key => {
				const worker = this.workers.get(key);
				const seat = seatOf(this.bridge, key);

				if (worker && seat) Object.assign(worker, { seat, homeSeat: seat, bay, room: this.bridge });
			}),
		);
		// The machine's own, on their spot, of no bay
		for (const key of this.home ?? []) {
			const worker = this.workers.get(key);
			const seat = seatOf(this.bridge, key);

			if (worker && seat) Object.assign(worker, { seat, homeSeat: seat, bay: null, room: this.bridge });
		}
		// A place held for one gone from it (its dust still there) seats nobody
		this.lounge?.sessions.forEach((key, index) => {
			const worker = this.workers.get(key);

			// Gone cold on its feet: it walks from where it stood to its couch
			if (worker?.stoodAt && !worker.trip && !this.walking(worker))
				worker.trip = { from: worker.stoodAt, room: this.lounge };
			Object.assign(worker ?? {}, {
				seat: loungeSeatAt(this.lounge, index),
				bay: this.lounge,
				room: this.lounge,
				playing: null,
				standing: false,
				stoodAt: undefined,
			});
		});

		// Those on their feet: at a cabinet while there's one free, the rest gathered round the TV
		const players = this.cabinetPlayers(standing);
		// Where anyone stands in the lounge so far: the people there, then each grey as it's placed, so the floor's map
		// gives no two of them one place
		const standers = [...this.walkers.values()]
			.filter(({ spot, room }) => spot && room === this.lounge)
			.map(({ spot }) => spot);
		let gathered = 0;

		for (const key of this.lounge ? standing : []) {
			const worker = this.workers.get(key);
			const playing = players.get(key) ?? null;
			// At a cabinet, exactly where its stick is reached from; by the TV, the nearest open floor to its turn there
			const seat = playing
				? cabinetStandAt(this.lounge, playing.index, playing.side)
				: standingSpot(this.floor, tvStandAt(this.lounge, gathered++), standers);
			const was = worker.stoodAt;

			standers.push(seat);

			// Its place changed as others came and went: it walks over rather than turning up there
			if (was && !this.moved && !worker.trip && !this.walking(worker) && (was.x !== seat.x || was.y !== seat.y))
				worker.trip = { from: was, room: this.lounge };
			Object.assign(worker, {
				seat,
				bay: this.lounge,
				room: this.lounge,
				playing,
				standing: !playing,
				stoodAt: { x: seat.x, y: seat.y },
			});
		}
		// Islands and short-lived spots that had to move: those sat at them get up and walk to where they've gone,
		// rather than gliding there
		const stood = this.placesStood ?? new Map();

		this.placesStood = new Map(
			[...(this.bridge?.islands ?? []), ...(this.bridge?.spots ?? [])].map(place => [
				place.key,
				{ row: place.row, along: place.x - this.bridge.x },
			]),
		);

		const relocated = new Set(
			[...this.placesStood]
				.filter(([key, place]) => stood.has(key) && movedFrom(stood.get(key), place))
				.map(([key]) => key),
		);

		for (const worker of this.workers.values()) this.easeSeats(worker, relocated);
		this.tendIslands(0);
		this.send();
		this.board();
		this.launch();
		for (const answer of answers) if (answer.sessions) this.answered.add(answer.key);
	}

	// The bridge laid somewhere else in the ship (`was` to `now`): what's on it is where it was on the bridge, and goes
	// on from there, rather than left behind to cross a wall that moved
	carryAlong(was, now) {
		if (!was || !now || (was.x === now.x && was.y === now.y)) return;

		const shift = point => {
			if (point) Object.assign(point, { x: point.x + now.x - was.x, y: point.y + now.y - was.y });
		};
		const carry = mover => {
			if (mover?.x === undefined || !inRoom(was, mover)) return;
			for (const point of new Set([mover, ...(mover.path ?? []).filter(each => inRoom(was, each))])) shift(point);
		};

		for (const shown of this.islandsShown?.values() ?? []) {
			shift(shown);
			shift(shown.from);
		}
		for (const worker of this.workers.values()) {
			if (worker.seatShown?.bridge) shift(worker.seatShown);
			shift(worker.homeShown);
			if (this.walking(worker)) carry(worker);
			carry(worker.watcher);
		}
		for (const { watcher } of this.monitorsGone) carry(watcher);
		for (const walker of this.walkers.values()) carry(walker);
	}

	placeOf(worker) {
		const { seat } = worker;

		if (worker.lounging) return { x: seat.x, y: seat.y };

		// Its head over its screen's near corner
		return { x: seat.x + 0.1, y: seat.y + 0.2 };
	}

	// Where a seat's work comes to it in the tube: under its console; a short-lived one's, at its laptop on the floor
	deskOf(seat) {
		return this.art({ x: seat.x + (seat.floor ? 0.3 - LAPTOP_ASIDE / UNIT.x : 0.55), y: seat.y + 0.2 });
	}

	// From a point in one room to one in another: to its door, out to the spine (along `lane`, the spine's middle unless
	// given), along it, and in; from nowhere (`room` null) it starts on the spine
	route(from, was, to, bound, lane) {
		return this.overFloor(from, this.laneRoute(from, was, to, bound, lane), to);
	}

	// A way to walk, checked against the floor's map: kept as it is while every leg of it is over open floor and
	// through no wall (so those who keep to the halls' lanes and the bridge's aisles still do); where any leg isn't,
	// the way across the floor is taken in its place, round whatever stands in it and by the doorways. The step out of
	// a seat to behind its island, and the one back in, are over its console whichever way is taken: they're kept, and
	// only the way between them looked at. Either end may be under something else: the way is to the open floor beside
	// it, and then into place.
	overFloor(from, path, to) {
		if (!this.layout?.building || !path.length || from?.x === undefined) return path;

		const { floor, bridge } = this;
		const seated = point => Boolean(bridge && islandAt(bridge, point));
		const onFloor = point => nearestOpen(floor, point, 0.75) ?? point;
		const way = [from, ...path];
		const [first, last] = [seated(from) ? 1 : 0, way.length - (seated(to) ? 2 : 1)];

		if (last <= first) return path;

		const between = way.slice(first, last + 1);

		if (
			between.every(
				(point, index) => !between[index + 1] || clearBetween(floor, onFloor(point), onFloor(between[index + 1])),
			)
		)
			return path;

		const [start, end] = [between[0], between.at(-1)];
		const found = pathAcross(floor, start, end);

		if (!found) return path;

		return unrepeated([
			...way.slice(1, first + 1),
			...(floor.open(start) ? [] : [onFloor(start)]),
			...found,
			end,
			...way.slice(last + 1),
		]);
	}

	// From wherever someone already on their way is to `to`, in `room`, without going back to a door to start again
	wayFrom(from, to, room) {
		if (this.bridge && inRoom(this.bridge, from) && (room === this.bridge || room?.within === this.bridge))
			return this.overFloor(from, this.acrossBridge(from, to), to);

		const island = this.bridge && islandAt(this.bridge, to);

		return this.overFloor(from, [...(island ? [{ x: to.x, y: island.y - BEHIND_CONSOLE }] : []), to], to);
	}

	laneRoute(from, was, to, bound, lane = this.layout.halls[0]?.lane) {
		const [room, toRoom] = [this.roomNow(was), this.roomNow(bound)];
		// Within one room, or between rooms on the bridge, straight there
		const home = place => place?.within ?? place;

		if (lane === undefined || home(room) === home(toRoom))
			return home(room) === this.bridge ? this.acrossBridge(from, to) : [to];

		const out = room ? exitOf(room, from, lane) : [{ x: from.x, y: lane }];

		// Round the lounge on the way, whoever's walking
		return this.walkAround(from, [...out, ...exitOf(toRoom, to, lane).reverse(), to]);
	}

	// From one place on the bridge to another, the shortest way that walks through nothing: along one console to another
	// of its seats behind it; otherwise out to the row's walkway round either end of the island, between rows along
	// the aft wall, forward past every island and the lounge between, or straight up or down where the floor is open,
	// and in round either end of the island it's bound for. Through something when nothing else is open (round the
	// lounge, then, as ever).
	acrossBridge(from, to) {
		const { bridge } = this;
		const [here, there] = [islandAt(bridge, from), islandAt(bridge, to)];

		if (here && here === there) {
			const back = here.y - BEHIND_CONSOLE;

			return [{ x: from.x, y: back }, { x: to.x, y: back }, to];
		}

		const blocks = this.blocksOnBridge();
		const wall = bridge.x + BRIDGE_WALL;
		const ways = [];

		for (const out of waysToWalkway(bridge, from))
			for (const back of waysToWalkway(bridge, to)) {
				const home = [...back].reverse();
				const [leave, reach] = [out.at(-1).y, home[0].y];

				if (leave === reach) {
					ways.push([...out, ...home, to]);
					continue;
				}

				const between = ({ top, bottom }) => top < Math.max(leave, reach) && bottom > Math.min(leave, reach);
				const fore = Math.max(wall, ...blocks.filter(box => box.island && between(box)).map(({ right }) => right));

				for (const x of new Set([wall, fore, out.at(-1).x, home[0].x]))
					ways.push([...out, { x, y: leave }, { x, y: reach }, ...home, to]);
			}

		const clear = ways.filter(way => keepsClear(from, way, blocks));
		const way = clear.sort((a, b) => pathLength([from, ...a]) - pathLength([from, ...b]))[0] ?? ways[0];

		return this.walkAround(from, unrepeated(way));
	}

	// What nobody walks through on the bridge, as boxes: each island from where those walking behind it go to its
	// console's foot, out past either end cap (`island`); the lounge; the stations at the bridge's foot
	blocksOnBridge() {
		const { bridge, lounge } = this;
		const CLEAR = 0.01;

		return [
			...(bridge.islands ?? []).map(island => ({
				island: true,
				left: island.x - ROUND_ISLAND + CLEAR,
				right: islandEnd(island) + ROUND_ISLAND - CLEAR,
				top: island.y - BEHIND_CONSOLE + CLEAR,
				bottom: island.y + CONSOLE_FOOT,
			})),
			...(lounge?.count ? [{ island: true, ...this.loungeBox() }] : []),
			...this.layout.rooms
				.filter(({ kind }) => kind === 'materializer' || kind === 'transporter')
				.map(room => ({ left: room.x, right: room.x + room.w, top: room.y, bottom: room.y + room.d })),
		];
	}

	// From where a walker is to a new spot: across the ship by the spine; within the bridge along its aisles; within
	// any other room straight there
	walkTo(walker, spot, room) {
		if (this.roomNow(walker.room) !== room) return this.route(walker, walker.room, spot, room);

		// Within a room too the way is checked against the floor's map: straight across the lounge from one cabinet to
		// another is through the cabinets between
		return this.overFloor(walker, room?.kind === 'bridge' ? this.acrossBridge(walker, spot) : [spot], spot);
	}

	// The room `room` is now: the layout's rooms are made anew with each update, so one kept from before is found again
	// by what it is; one no longer aboard as it was
	roomNow(room) {
		if (!room) return room;
		if (room.kind === 'bridge') return this.bridge;
		if (room.kind === 'lounge') return this.lounge ?? room;
		if (!room.kind) return this.bays.find(({ name }) => name === room.name) ?? room;

		return this.layout.rooms.find(({ kind, name }) => kind === room.kind && name === room.name) ?? room;
	}

	// A walk's path from `from`, bent round the lounge rather than over its couches
	walkAround(from, path) {
		const { lounge } = this;

		if (!lounge?.count) return path;

		return bendAround([from, ...path], this.loungeBox(), {
			walled: this.loungeWalled(),
			step: 0.1,
			over: this.loungeOver(),
		}).slice(1);
	}

	// Who stands at which cabinet ({ index, side } by session) of those on their feet, `standing`, in their order: two
	// to a cabinet, the first before it (side 0) and the second a little further out (side 1). Whoever is at one keeps
	// their place there while they stay, so nobody shuffles over when another leaves; newcomers take the places free,
	// before each cabinet first, those whose game is on first. Anyone past what the cabinets hold has none, and nobody
	// has a place at a cabinet the one looking is playing
	cabinetPlayers(standing) {
		const players = new Map();
		const cabinets = (this.lounge?.cabinets ?? [])
			.map((cabinet, index) => ({ ...cabinet, index }))
			.sort((one, other) => Boolean(other.running) - Boolean(one.running));
		const taken = new Set();
		const place = ({ index, side }) => `${index}:${side > 0 ? 1 : 0}`;
		// The one looking has a cabinet's game open: it's theirs alone, and the greys at it make way
		const theirs = cabinets.find(({ id }) => id === this.arcading && this.viewer);

		for (let side = 0; theirs && side < PLAYERS_PER_CABINET; side++) taken.add(place({ index: theirs.index, side }));

		for (const key of standing) {
			const { playing } = this.workers.get(key) ?? {};

			if (!playing || !cabinets.some(({ index }) => index === playing.index) || taken.has(place(playing))) continue;
			taken.add(place(playing));
			players.set(key, playing);
		}

		const free = Array.from({ length: PLAYERS_PER_CABINET }, (_, side) =>
			cabinets.map(({ index }) => ({ index, side })),
		)
			.flat()
			.filter(spot => !taken.has(place(spot)));

		for (const key of standing) if (!players.has(key) && free.length) players.set(key, free.shift());

		return players;
	}

	// The lounge as a box nobody walks through: its couches and the step before them
	loungeBox() {
		const { lounge } = this;

		return {
			left: lounge.x - 0.1,
			right: lounge.x + lounge.w + 0.2,
			top: lounge.y + 0.2,
			bottom: lounge.y + lounge.d,
		};
	}

	// Workers set off: one new from the materializer, one stopped or woken from where it was; and one already on its way
	// goes on from there to wherever its place is now.
	send() {
		for (const worker of this.workers.values()) {
			if (!worker.seat || worker.leaving) continue;

			const place = this.placeOf({ ...worker, seat: worker.seatGoal ?? worker.seat });

			this.sendWatcher(worker);

			// Laid out anew, a new one still comes out of the materializer, and one stopped or woken sets off from its old
			// room's door, or from the hall where that room was
			if (this.moved && worker.trip && !worker.trip.fromSeat) worker.trip = this.tripAfterMoving(worker.trip);
			if (worker.arriving && this.layout.materializer) {
				const cloner = clonerAt(this.layout.materializer);

				Object.assign(worker, cloner, {
					path: this.route(cloner, this.layout.materializer, place, worker.room),
					madeAt: this.time,
					facing: 1,
					step: 0,
				});
				this.chargedAt = -Infinity;
			} else if (worker.trip)
				Object.assign(worker, worker.trip.from, {
					path: this.pathOfTrip(worker.trip, place, worker.room),
					facing: 1,
					step: 0,
				});
			// On its way as the rooms or its place moved: on from where it is, unless that's no longer aboard
			else if (worker.path.length && (this.moved || !samePlace(worker.path.at(-1), place)))
				worker.path = nearestOpen(this.floor, worker, 0.75) ? this.wayFrom(worker, place, worker.room) : [];
			Object.assign(worker, { arriving: false, trip: null });
		}
	}

	// The way of a trip to `place`: up from a seat at an island that's moving, back behind where it stood first, as from
	// any seat, though the bridge as it's laid now has no island there to go round
	pathOfTrip({ from, room, fromSeat }, place, toRoom) {
		if (!fromSeat) return this.route(from, room, place, toRoom);

		const behind = { x: from.x, y: from.y - 0.2 - BEHIND_CONSOLE };

		return unrepeated([behind, ...this.route(behind, room, place, toRoom)]);
	}

	tripAfterMoving({ room }) {
		const origin = room?.kind === 'lounge' ? this.lounge : this.roomOf(room?.name);
		const lane = this.layout.halls[0]?.lane;

		if (origin) return { from: { ...origin.door }, room: origin };
		if (lane === undefined || !room?.door) return null;

		return { from: { x: room.door.x, y: lane }, room: null };
	}

	// A prompt was just sent from here: the materializer charges, until a new session shows or it's waited long enough
	charge() {
		this.chargedAt = this.time;
	}

	get charged() {
		return this.time - (this.chargedAt ?? -Infinity) < CHARGE_SECONDS;
	}

	walking(worker) {
		return worker.path?.length > 0 && !worker.leaving;
	}

	// What's not shipped from the checkout a session works in: { changed, unpushed }, or null when all is
	pendingOf(session) {
		const checkout = session.checkout && this.checkouts?.get(`${session.engine.key}:${session.checkout}`);

		return checkout?.changed || checkout?.unpushed ? { changed: checkout.changed, unpushed: checkout.unpushed } : null;
	}

	// The repositories the hold knows (`repos`): every checkout a session works in, and every one in a watched project
	// with files changed or commits not pushed (the manifest), each with the project it's for. The hold's cargo is a
	// pod for each with anything in it. Fewer commits to push than last time pushed them, and a hauler takes them away:
	// from its pod's cradle, or from where its pod stood when that left it empty.
	loadCargo(answers) {
		const was = this.cargo ?? [];
		const launch = (key, crates, project, pod = this.cargo.findIndex(({ key: other }) => other === key)) =>
			pod >= 0
				? this.haulers.push({ crates, time: 0, pod, project })
				: this.haulers.push({
						crates,
						time: 0,
						pod: was.findIndex(({ key: other }) => other === key),
						project,
						gone: true,
					});
		const pushes = [];
		const flying = this.haulers.length;

		this.checkouts = new Map();
		this.repos = [];
		for (const answer of answers) {
			const worked = new Set((answer.checkouts ?? []).map(({ root }) => root));
			const manifest = (answer.unshipped ?? []).filter(({ root }) => !worked.has(root));

			for (const checkout of [...(answer.checkouts ?? []), ...manifest]) {
				const key = `${answer.key}:${checkout.root}`;

				this.checkouts.set(key, checkout);
				const users = (answer.sessions ?? []).filter(session => session.checkout === checkout.root);
				const project =
					checkout.project ?? users.find(({ project: name }) => this.bays.some(bay => bay.name === name))?.project;
				const before = this.pushed.get(key);
				const changed = this.changed.get(key);

				this.pushed.set(key, checkout.unpushed);
				this.changed.set(key, checkout.changed);
				if (changed !== undefined && checkout.changed > changed) {
					const maker = users.find(({ status }) => status === 'working') ?? users[0];

					if (maker)
						this.outgoing.push({
							kind: 'part',
							key: sessionKey(answer.key, maker.id),
							checkout: key,
							count: Math.min(3, checkout.changed - changed),
						});
				}
				if (!project) continue;

				this.repos.push({
					...checkout,
					key,
					engineName: answer.name,
					remote: answer.remote,
					project,
					engine: answer.key,
					manifest: !worked.has(checkout.root),
				});
				// Committed: its changes pressed into a crate of their own
				if (before !== undefined && checkout.unpushed > before) {
					this.packings.set(key, this.time);
					if (this.layout?.hold)
						this.cueAt('press', { x: this.layout.hold.x + this.layout.hold.w / 2, y: this.layout.hold.y });
				}
				// Pushed: its pod drops out through the doors under the dock
				if (before > checkout.unpushed) pushes.push([key, before - checkout.unpushed, project]);
			}
		}
		this.cargo = this.repos.filter(({ changed, unpushed }) => changed || unpushed);
		for (const push of pushes) launch(...push);

		// A pod no session works in leaves the manifest once it's all shipped: pushed, it drops out from where it stood.
		// Not one whose project is no longer watched, or whose machine's manifest hasn't been looked over.
		const known = new Set(this.repos.map(({ key }) => key));

		was.forEach(({ key, engine, project, unpushed, manifest }) => {
			const answer = answers.find(({ key: other }) => other === engine);
			const watched = answer?.projects?.some(({ name, watching }) => name === project && watching);

			if (manifest && unpushed && !known.has(key) && Array.isArray(answer?.unshipped) && watched)
				launch(key, unpushed, project, -1);
		});

		// Those pushed together fly together
		const wave = this.haulers.slice(flying);

		for (const hauler of wave) hauler.wave = wave.map(({ pod }) => pod);
		this.deliveries = this.repos.filter(({ pullRequest }) => pullRequest?.state === 'OPEN').slice(0, 3);
		this.noteRow(
			'hold',
			this.cargo.map(({ key }) => key),
		);
		this.noteRow(
			'hangar',
			this.deliveries.map(({ key }) => key),
		);
	}

	// How many cradles the hold keeps: one for each pod, and those a push is leaving from till it's away, so the hold
	// doesn't close up over a pod still dropping out of it
	cradlesHeld() {
		return Math.max(this.cargo.length, ...this.haulers.map(({ pod }) => pod + 1));
	}

	// A row of cradles as it is now, by what's in each: whatever had another cradle last time (one before it gone)
	// slides over from where it's shown, rather than appearing in its new one
	noteRow(name, keys) {
		const row = ((this.rows ??= {})[name] ??= { slots: new Map(), slides: new Map() });

		keys.forEach((key, index) => {
			const had = row.slots.get(key);

			if (had !== undefined && had !== index)
				row.slides.set(key, { from: slidOf(row.slides.get(key), had, this.time).index, at: this.time });
		});
		row.slots = new Map(keys.map((key, index) => [key, index]));
		for (const [key, slide] of row.slides)
			if (!row.slots.has(key) || this.time - slide.at >= SLIDE_SECONDS) row.slides.delete(key);
	}

	// Where `key` in the row `name` is shown now, at cradle `index`: { index, lift } as slidOf gives them
	cradleOf(name, key, index) {
		return slidOf(this.rows?.[name]?.slides.get(key), index, this.time);
	}

	checkoutOf(session) {
		return session.checkout ? this.checkouts?.get(`${session.engine.key}:${session.checkout}`) : undefined;
	}

	// The pod in the hold holding a session's work not yet shipped, if any
	podOf(session) {
		const [key] = linksOf({ session }, this);

		return key && this.cargo.find(pod => `cargo:${pod.key}` === key);
	}

	// A started session's terminal's antenna: its lamp lit in the color of the session that started it while that one is
	// aboard to answer, dark once it's gone; none on a session nobody started
	antennaOf(session) {
		if (!session.startedFrom) return undefined;

		return this.workers.has(`${session.engine?.key}/${session.startedFrom}`)
			? familyColor(session.startedFrom)
			: PALETTE.m;
	}

	// A session's comm unit or terminal antenna lit up while its lineage is pointed at or pressed (`kind`, as linksOf
	// keys it): { hue, beat } in the color of the session the comm is, or the antenna answers to, pulsing; undefined unlit
	litOf(kind, session) {
		if (!this.linked?.includes(`${kind}:${session.key}`)) return undefined;

		return {
			hue: sessionHue(kind === 'comm' ? session.id : session.startedFrom) ?? 200,
			beat: 0.5 + 0.5 * Math.sin(this.time * LINEAGE_RATE * 2 * Math.PI),
		};
	}

	// An engine as engineering shows it: Claude at its reactor, its appliances, and whether it's busy at all
	engineOf(answer, sessions) {
		const own = sessions.filter(({ engine }) => engine.key === answer.key);
		const running = own.filter(({ status }) => status !== 'stopped').length;
		const quiet = Boolean(answer.error) || !answer.projects;
		const limited = own.filter(({ limit }) => limit);
		const resets = limited.map(({ limit }) => limit.resetAt).filter(Boolean);

		return {
			key: answer.key,
			name: answer.name,
			hue: answer.hue,
			quiet,
			busy: own.some(({ status }) => status === 'working'),
			older: Boolean(answer.older),
			detail:
				(quiet && (answer.error ? 'out of reach' : "can't see in")) ||
				`${running || 'nothing'} running${answer.older ? ', on an older paude' : ''}`,
			...(([claude, ...appliances]) => ({ claude, appliances }))(
				quiet ? [] : appliancesOf(answer.tools ?? [], own, answer.usage, answer.log),
			),
			limit: limited.length ? { sessions: limited.length, resetAt: resets.length ? Math.min(...resets) : null } : null,
			link: answer.remote ? (answer.latency ?? null) : undefined,
			fuel: answer.fuel,
		};
	}

	// A bay for each project with a session aboard, or watched; a project of the same name on two engines is one
	// bay
	baysFor(answers) {
		const bays = new Map();
		const bayOf = (name, hue) => {
			const bay = bays.get(name) ?? { name, hue: hue ?? null, engines: [], sessions: [], watching: false };

			bays.set(name, bay);

			return bay;
		};

		for (const answer of answers)
			for (const project of answer.projects ?? []) {
				const has = (answer.sessions ?? []).some(
					session => session.project === project.name && session.status !== 'stopped',
				);

				const bay = bayOf(project.name, project.hue);

				bay.active ||= has;
				// Its icon, where its folder keeps one; another paude's through the relay to it
				if (project.icon && !bay.icon)
					bay.icon = `${answer.remote ? `/api/remotes/at/${encodeURIComponent(answer.remote.url)}` : ''}${project.icon}`;

				bay.watching ||= project.watching;
				// The ship's own works: the project the paude showing it runs from (not another engine's own)
				bay.own ||= Boolean(project.own) && !answer.remote;
				bay.character ??= project.character;
				bay.engines.push({ key: answer.key, name: answer.name, remote: answer.remote, hue: answer.hue });
			}

		// Gone to rest in the lounge, it keeps its seat at its project's island all the same: its terminal frosted over
		// gone cold, switched off stopped; deleted, it keeps it until its dust has gone
		// The machine's own, in no project, aren't any bay's: they sit on their own spot
		this.home = [];
		for (const [key, worker] of this.workers)
			if (!worker.leaving || worker.opacity > 0 || worker.ashedAt !== undefined)
				if (worker.session.project) bayOf(worker.session.project).sessions.push(key);
				else this.home.push(key);
		this.home.sort((a, b) => this.workers.get(a).born - this.workers.get(b).born || a.localeCompare(b));
		// Seated oldest born first from the island's aft end, each newer one to the right of the last, so one coming
		// aboard takes the end and nobody shifts along, whatever stops and wakes; its short-lived ones after them all,
		// on the floor past the desk
		for (const bay of bays.values())
			bay.sessions.sort((a, b) => {
				const [one, other] = [this.workers.get(a), this.workers.get(b)];

				return (
					Number(one.session.lifetime === 'brief') - Number(other.session.lifetime === 'brief') ||
					one.born - other.born ||
					a.localeCompare(b)
				);
			});

		// A project is a section of the hull while one of its sessions is aboard or it's watched; the rest stay off the
		// ship. Along the ship by name, so each is where it's expected whenever it's aboard and wherever it's looked at
		// from; one that leaves and comes back is where it was.
		const rank = bay => {
			if (bay.sessions.length || bay.active) return 0;

			return bay.watching ? 1 : 2;
		};
		const ranked = [...bays.values()].filter(bay => rank(bay) < 2).sort((a, b) => a.name.localeCompare(b.name));

		// Only a project at work has a color: idle ones are plain metal. Its color is its own, the same whatever else is
		// at work (huesApart)
		for (const bay of ranked) bay.hue = rank(bay) > 0 ? null : (this.projectHues?.get(bay.name) ?? null);

		return ranked;
	}

	peopleOf(answers) {
		const people = new Map();
		// Each in a suit of their own color: a hue seeded by their name, stepped apart from everyone else's aboard, so two
		// whose names fall near each other are still told apart; one aboard keeps the color it was given as others come and
		// go (a branded hue is kept as it is)
		// Another paude counts whoever asks it for its universe as looking at it, and it's this paude that asks, as its
		// owner, on behalf of whoever is looking here: its owner with no terminal open there is that asking, not someone
		// aboard, and would stand as a second copy of the one looking
		const aboardOf = answer =>
			(answer.people ?? []).filter(person => !(answer.remote && person.role === 'owner' && !person.sessions?.length));
		const hues = huesApart(
			answers.flatMap(answer =>
				aboardOf(answer).map(person => {
					const key = person.key ?? person.name;
					const kept = this.people?.get(key)?.hue;

					return { name: key, hue: kept ?? Math.round(seeded(person.name) * 360), branded: kept !== undefined };
				}),
			),
			{ slots: 6 },
		);

		for (const answer of answers)
			for (const person of aboardOf(answer)) {
				// Told apart by the mark their paude gives them: the owner's is the same on every paude, so they're one person
				// across them, and two guests going by one name are two
				const key = person.key ?? person.name;
				const known = people.get(key) ?? {
					...person,
					sessions: [],
					hue: hues.get(key),
				};

				known.sessions.push(...person.sessions.map(id => sessionKey(answer.key, id)));
				people.set(key, known);
			}

		// Someone beamed aboard from another ship, though this one's paude doesn't list them; and someone beamed away
		if (this.visitor && !people.has(this.visitor.key)) people.set(this.visitor.key, { ...this.visitor, sessions: [] });
		if (this.away) people.delete(this.away);

		return people;
	}

	// Where each person aboard stands, by what their invite lets them do, all of them in the bridge's aisles where
	// nothing hides them: the owner, the pilot, by one of the sessions whose terminal they have open (or any aboard),
	// moving on to the next every little while; someone who may drive a session by its grey, as its co-pilot; someone
	// who may only watch or comment past that, looking on. Each stands at the nearest place along the row where they
	// hide no screen or grey, nor anyone already standing. Invites are for one session, so a guest is only ever there.
	// One with no terminal aboard to watch waits by the nav table.
	spotsOfPeople() {
		const names = [...this.people.keys()].sort();
		const seatedHostOf = person => this.guestOf(person)?.seat && this.guestOf(person);
		const pilots = names.filter(name => !seatedHostOf(this.people.get(name)));
		const crowd = new Map();
		// Each row's people so far, so the next stands beside them rather than in them
		const stood = new Map();
		const aside = (x, y) => {
			const placed = stood.get(standingOf(this.bridge, y)) ?? [];
			const spot = clearStanding(this.bridge, x, y, placed);

			stood.set(spot.y, [...placed, { left: spot.x - SUIT_HALF, right: spot.x + SUIT_HALF }]);

			return spot;
		};

		return new Map(
			names.map(name => {
				// Off to another ship: onto the middle of the transporter's pad, only once beaming there is chosen
				if (this.departing?.key === name && !this.departing.direct && this.layout.transporter)
					return [name, { pose: 'traveler', spot: clonerAt(this.layout.transporter), room: this.layout.transporter }];

				// Playing one of the arcade's games: at its cabinet, while its game is open
				const cabinet =
					this.viewer === name && this.lounge
						? (this.lounge.cabinets ?? []).findIndex(({ id }) => id === this.arcading)
						: -1;

				if (cabinet >= 0) {
					const { facing, ...spot } = cabinetPlayerAt(this.lounge, cabinet);

					return [name, { pose: 'player', spot, room: this.lounge, facing }];
				}

				// The grey the one looking has picked comes before anything they're looking at: they go and stand at its
				// terminal, which for one resting in the lounge is the one it left at its island. (Beamed over to another
				// ship to it, they'd otherwise stay by the pad they arrived on, which is what's looked at there.)
				const picked =
					name === this.viewer && this.selected?.startsWith('worker:')
						? this.workers.get(this.selected.slice('worker:'.length))
						: null;
				const terminal =
					picked && !picked.leaving && (picked.lounging ? !picked.homeSeat?.floor && picked.homeSeat : picked.seat);

				if (terminal && this.bridge)
					return [
						name,
						{
							pose: 'overseer',
							room: picked.lounging ? this.bridge : picked.room,
							spot: aside(terminal.x - BEFORE_SCREEN, terminal.y),
							facing: 1,
						},
					];

				// The viewer goes to whatever they've looked at closely: the transporter's side, by its pad but not on it,
				// or the room's floor, just in from its front; the bridge, or the whole ship, as a pilot does
				const focus =
					this.viewer === name && this.looking !== 'all' && this.looking !== BRIDGE && this.roomOf(this.looking);

				if (focus && focus !== this.bridge) {
					const pad = focus.kind === 'transporter' && clonerAt(focus);

					return [
						name,
						{
							pose: 'overseer',
							spot: pad
								? { x: pad.x - BESIDE_PAD, y: pad.y + 0.1 }
								: { x: focus.x + focus.w / 2, y: focus.y + focus.d - 0.35 },
							room: focus,
						},
					];
				}

				const person = this.people.get(name);
				const worker = seatedHostOf(person);

				if (!worker) {
					const index = pilots.indexOf(name);
					const seated = other => other?.seat && !other.lounging && !other.leaving;
					// Those whose terminals they have open, or with none open, every grey aboard: all of them are watched
					const open = person.sessions.map(key => this.workers.get(key)).filter(seated);
					const watched = open.length ? open : [...this.workers.values()].filter(seated);

					if (!watched.length) {
						const nav = navAt(this.bridge);

						return [
							name,
							{ pose: 'overseer', spot: { x: nav.x + 0.9 + index * 0.45, y: nav.y + 0.4 }, room: this.bridge },
						];
					}

					// One of them a while, then the next, each pilot on their own turn through them; in the aisle before its
					// island, to its left
					const by = watched[(Math.floor(this.time / MILL_SECONDS) + index) % watched.length];

					return [
						name,
						{
							pose: 'overseer',
							room: by.room,
							spot: aside(by.seat.x - BEFORE_SCREEN - index * 0.4, by.seat.y),
							facing: 1,
						},
					];
				}

				const pose = person.role === 'drive' ? 'copilot' : 'tourist';
				const place = `${pose}:${pose === 'copilot' ? worker.session.key : (worker.bay?.name ?? 'home')}`;
				const index = crowd.get(place) ?? 0;

				crowd.set(place, index + 1);

				return [
					name,
					{
						pose,
						room: worker.room,
						spot: aside(worker.seat.x + (pose === 'copilot' ? 0.55 + index * 0.4 : 0.95 + index * 0.45), worker.seat.y),
					},
				];
			}),
		);
	}

	// The grey a guest belongs beside: the first of their sessions seated aboard; none for the owner
	guestOf(person) {
		if (person.role === 'owner') return null;

		return person.sessions
			.map(key => this.workers.get(key))
			.find(worker => worker && !worker.lounging && !worker.leaving);
	}

	// The airlock in the bridge's far wall, where those who come aboard come in and go out
	get airlock() {
		return this.bridge && airlockAt(this.bridge);
	}

	// How many times their walking pace someone goes at: off to the transporter in a hurry, to what they've asked for
	// briskly
	paceOf(name) {
		if (this.departing?.key === name || (this.readying && this.viewer === name)) return HURRY;

		// To a cabinet they've opened, or the terminal of a grey they've picked: they're on their way to something
		return (this.arcading || this.selected?.startsWith('worker:')) && this.viewer === name ? TO_ARCADE : 1;
	}

	// Whether a person is inside the ship's rooms and halls, where they're drawn among what stands there rather than
	// over everything
	amongFurniture(walker) {
		const { building } = this.layout ?? {};

		return Boolean(
			building &&
			walker.x >= building.left &&
			walker.x <= building.right &&
			walker.y >= building.top &&
			walker.y <= building.bottom,
		);
	}

	// How far back a person is drawn: where their feet are; at a cabinet they're playing, just over it, as the greys at
	// it are, so their arm on its stick shows
	depthOf(walker) {
		const cabinet =
			walker.pose === 'player' && !walker.path.length
				? (this.lounge?.cabinets ?? []).findIndex(({ id }) => id === this.arcading)
				: -1;

		return cabinet >= 0 ? cabinetAt(this.lounge, cabinet).y + CABINET_LAYER.person : walker.y;
	}

	// The floor as one map of what's open and what stands where (floor.js), made again when the ship is laid again or
	// the lounge's couches change
	get floor() {
		const terminals = this.bridge ? this.fleetSpots().map(({ x, y }) => ({ x, y })) : [];
		// A rack is there only while something runs at its island
		const racks = this.racks().map(({ spot }) => spot);
		const made = [
			this.couches ?? 0,
			this.cargo?.length ?? 0,
			terminals.map(({ x }) => x.toFixed(2)),
			racks.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`),
		].join('|');

		if (this.floorFor !== this.layout || this.floorMade !== made) {
			this.floorFor = this.layout;
			this.floorMade = made;
			// The lounge's couches and the step before them are kept off, and the islands: nobody cuts through those
			// resting, nor walks over the screens of those at work
			const box = this.lounge?.count ? this.loungeBox() : null;

			this.floorMap = floorOf(
				this.layout,
				footprintsOf(this.layout, { couches: this.couches, pods: this.cargo?.length ?? 0, terminals, racks }),
				{
					quiet: [
						...(box ? [{ x: box.left, y: box.top, w: box.right - box.left, d: box.bottom - box.top }] : []),
						// From an island's screens to its console's foot, but for the line behind it and the ways round its ends
						...(this.bridge?.islands ?? []).map(island => ({
							x: island.x - ROUND_ISLAND + CELL,
							y: island.y - BEHIND_CONSOLE + CELL,
							w: islandEnd(island) - island.x + (ROUND_ISLAND - CELL) * 2,
							d: BEHIND_CONSOLE - CELL + CONSOLE_FOOT,
						})),
					],
				},
			);
		}

		return this.floorMap;
	}

	// The floor's map drawn over the ship, for seeing why something walks or stands where it does: walls red, what
	// stands on the floor amber with its footprint outlined, and the way each walker has left to go
	drawFloorMap(ctx) {
		const { floor } = this;
		const tints = { [WALL]: 'rgba(255, 70, 70, 0.4)', [SOLID]: 'rgba(255, 180, 60, 0.4)' };

		for (let down = 0; down < floor.rows; down++)
			for (let across = 0; across < floor.columns; across++) {
				const kind = floor.cells[down * floor.columns + across];

				if (kind === VOID || !tints[kind]) continue;

				const from = this.art({ x: floor.left + across * CELL, y: floor.top + down * CELL });
				const to = this.art({ x: floor.left + (across + 1) * CELL, y: floor.top + (down + 1) * CELL });

				rect(ctx, from.x, from.y, to.x - from.x, to.y - from.y, tints[kind]);
			}
		// The walls between rooms, which take no floor: a line wherever the way from a cell to the next is shut; a doorway
		// green
		for (let down = 0; down < floor.rows; down++)
			for (let across = 0; across < floor.columns; across++) {
				const at = down * floor.columns + across;

				if (floor.cells[at] !== FLOOR) continue;

				const from = this.art({ x: floor.left + across * CELL, y: floor.top + down * CELL });
				const to = this.art({ x: floor.left + (across + 1) * CELL, y: floor.top + (down + 1) * CELL });

				if (floor.doors[at]) rect(ctx, from.x, from.y, to.x - from.x, to.y - from.y, 'rgba(110, 255, 160, 0.3)');
				// Kept off: open, but gone round by anyone not bound for it
				if (floor.quiet[at]) rect(ctx, from.x, from.y, to.x - from.x, to.y - from.y, 'rgba(120, 150, 255, 0.18)');
				if (across + 1 < floor.columns && floor.cells[at + 1] === FLOOR && !floor.passable(at, at + 1))
					rect(ctx, to.x - 1, from.y, 2, to.y - from.y, '#ff5a5a');
				if (
					down + 1 < floor.rows &&
					floor.cells[at + floor.columns] === FLOOR &&
					!floor.passable(at, at + floor.columns)
				)
					rect(ctx, from.x, to.y - 1, to.x - from.x, 2, '#ff5a5a');
			}
		for (const thing of floor.things) {
			const from = this.art(thing);
			const to = this.art({ x: thing.x + thing.w, y: thing.y + thing.d });

			// What's stood on rather than in the way, in green
			const edge = thing.open ? '#7dffb0' : '#ffd27a';

			rect(ctx, from.x, from.y, to.x - from.x, 1, edge);
			rect(ctx, from.x, to.y - 1, to.x - from.x, 1, edge);
			rect(ctx, from.x, from.y, 1, to.y - from.y, edge);
			rect(ctx, to.x - 1, from.y, 1, to.y - from.y, edge);
		}
		for (const mover of [...this.walkers.values(), ...this.workers.values()]) {
			if (mover.x === undefined || !mover.path?.length) continue;
			[mover, ...mover.path].forEach((point, index, way) => {
				const next = way[index + 1];

				if (!next) return;

				const [from, to] = [this.art(point), this.art(next)];
				const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), 1);

				for (let step = 0; step <= steps; step += 2)
					rect(
						ctx,
						Math.round(from.x + ((to.x - from.x) * step) / steps),
						Math.round(from.y + ((to.y - from.y) * step) / steps),
						1,
						1,
						'#7af0ff',
					);
			});
		}
	}

	// The one looking has opened a cabinet's game (by its id), or shut it (null): they walk over to play it, and back
	playAt(id) {
		if ((this.arcading ?? null) === (id ?? null)) return;
		this.arcading = id ?? null;
		this.boardWalking();
	}

	// What's picked on this ship, by its key (`worker:<session>`, `bay:<project>`, ...), as the view tells it. Picking a
	// grey sends the one looking over to stand before its terminal, there and then, rather than when its paude next
	// says whose terminals they have open (which another ship's never does of a visitor)
	get selected() {
		return this.selectedKey ?? null;
	}

	set selected(key) {
		const was = this.selectedKey ?? null;

		this.selectedKey = key ?? null;
		if (was !== this.selectedKey && this.viewer) this.boardWalking();
	}

	// Everyone sent to where they belong now, on foot: whatever the last answer did to the rooms (`moved` is that
	// answer's, and would put them straight there)
	boardWalking() {
		if (!this.layout?.building) return;

		const { moved } = this;

		this.moved = false;
		this.board();
		this.moved = moved;
	}

	// Each person comes aboard by the airlock and walks to where they belong, and walks back out when they go; one
	// whose place moved walks there. Whoever was aboard when the ship was first seen, or stood off the bridge when the
	// rooms moved round, is put straight in place.
	board() {
		const { airlock } = this;
		const spots = this.spotsOfPeople();

		for (const [name, walker] of this.walkers) {
			if (spots.has(name) || walker.leaving) continue;
			if (!airlock || walker.x === undefined) this.walkers.delete(name);
			else {
				Object.assign(walker, { leaving: true, path: this.route(walker, walker.room, airlock, this.bridge) });
				// A shuttle comes for them while they walk to the airlock
				this.shuttleFor('out', name, walker.person?.hue, this.time);
			}
		}

		for (const [name, { pose, spot, room, facing }] of spots) {
			const walker = this.walkers.get(name) ?? { name: this.people.get(name).name, path: [], step: 0, facing: 1 };
			const moved = walker.spot && (walker.spot.x !== spot.x || walker.spot.y !== spot.y);

			walker.person = this.people.get(name);
			walker.leaving = false;
			this.walkers.set(name, walker);

			// Whoever was aboard before anyone looked is found there; the one looking, opening it, comes aboard by shuttle
			// as it comes in, its plating held shut until they're in
			const joining = walker.x === undefined && airlock && name === this.viewer && this.sealed;
			const placed =
				walker.x === undefined && !joining && (!airlock || !this.answered.size || this.time < ABOARD_SECONDS);

			// Still coming aboard through the airlock when the rooms move round: kept at it, wherever it is now, and
			// walking out of it from there, rather than put in place
			const arriving =
				walker.shuttle?.kind === 'in' &&
				(this.boarding(walker) || this.inDoorway(walker) || (name === this.viewer && this.walkingIn()));

			if (this.moved && walker.spot && arriving && airlock) {
				const out = this.boarding(walker) || this.inDoorway(walker) ? airlock : walker;

				Object.assign(walker, out, { path: this.route(out, this.bridge, spot, room), room: this.bridge });
			} else if (this.moved && walker.spot && this.keepsFeet(walker, room)) {
				walker.path = samePlace(walker, spot) ? [] : this.wayFrom(walker, spot, room);
			} else if (placed || (this.moved && walker.spot)) Object.assign(walker, spot, { path: [] });
			else if (walker.x === undefined) {
				Object.assign(walker, airlock, { path: this.route(airlock, this.bridge, spot, room), room: this.bridge });
				// Brought by shuttle, held at the airlock till they've come down its tube
				this.ride(walker, this.shuttleFor('in', name, walker.person?.hue, joining ? undefined : this.time));
			}
			// Beamed in on the transporter's pad: from there to where they belong
			else if (!walker.spot) walker.path = this.route(walker, walker.room, spot, room);
			// Along the console to a new seat as others come and go; across the ship to a new place
			else if (moved) walker.path = this.walkTo(walker, spot, room);
			Object.assign(walker, { spot, pose, room, stand: facing ?? 1 });
		}
	}

	// Whether someone on the bridge as the rooms moved round still stands on its floor, bound for somewhere on it
	keepsFeet(walker, room) {
		return (
			(room === this.bridge || room?.within === this.bridge) &&
			inRoom(this.bridge, walker) &&
			Boolean(nearestOpen(this.floor, walker, 0.75))
		);
	}

	// The person `key` walks onto the transporter's pad, in a hurry, and beams away in the color of the ship they're off
	// to (`hue`), `then` called once they're gone; false when there's no transporter or they're not aboard, so they go
	// at once. `direct`: from wherever they stand, no walk to the pad, dissolving where they are
	beamOut(key, then, hue = null, { direct = false } = {}) {
		if (!this.walkers.has(key) || (!direct && !this.layout.transporter)) return false;
		if (direct) {
			this.departing = { key, then, since: this.time, hue, beamAt: this.time, direct };

			return true;
		}
		this.departing = { key, then, since: this.time, hue };
		this.board();
		this.look('transporter');

		return true;
	}

	// The person beams in on the transporter's pad and walks to where they belong: a visitor where this ship's paude
	// doesn't list them
	beamIn(person) {
		const transporter = this.layout.transporter;

		this.away = null;
		if (!this.people.has(person.key)) {
			this.visitor = person;
			this.people = new Map([...this.people, [person.key, { ...person, sessions: [] }]]);
		}
		if (transporter) {
			const pad = clonerAt(transporter);
			const walker = this.walkers.get(person.key) ?? { name: person.name, person, step: 0, facing: 1 };

			this.walkers.set(person.key, Object.assign(walker, pad, { path: [], spot: null, room: transporter }));
			this.arriving = { key: person.key, at: this.time };
		}
		this.board();
	}

	// Whether the person `key` is in the beam, going or just come, so standing still for it
	beamingNow(key) {
		const { departing, arriving } = this;

		return (
			(departing?.key === key && departing.beamAt !== undefined) ||
			(arriving?.key === key && this.time - arriving.at < BEAM_SECONDS)
		);
	}

	// One walking to the pad beams out once there (or once they've taken too long), and is gone a beam later
	tendTravel() {
		const going = this.departing;

		if (!going) return;

		const walker = this.walkers.get(going.key);
		// By its kind: the layout's rooms are made anew with each look
		const there = walker && !walker.path.length && walker.room?.kind === 'transporter';

		if (walker && going.beamAt === undefined && (there || this.time - going.since > TRAVEL_MOST))
			going.beamAt = this.beamAt = this.time;
		if (walker && (going.beamAt === undefined || this.time - going.beamAt < BEAM_SECONDS)) return;
		this.away = going.key;
		if (this.visitor?.key === going.key) this.visitor = null;
		this.walkers.delete(going.key);
		this.people.delete(going.key);
		this.departing = null;
		going.then();
	}

	step(seconds, calm) {
		this.time += seconds;
		this.tendLayoutEase(calm ? Infinity : seconds);
		this.slideCouches(calm ? Infinity : seconds);
		// Sealed, it comes in out of warp once there's a ship to show, and is opened only once it's arrived
		if (this.sealed && this.enteredAt === undefined && this.answered.size) {
			this.enteredAt = this.time;
			// The one looking comes in with it, on their shuttle, from the first
			const joining = this.shuttles.find(({ key, at }) => key === this.viewer && at === undefined);

			if (joining) Object.assign(joining, { at: this.time, join: true });
			this.joinAt = joining ? this.time : undefined;
			// Opening on their shuttle, not flown to it
			if (joining) Object.assign(this.camera, this.joinGoal() ?? {});
		}
		if (this.openWanted && this.arrived() && !this.joining()) this.open();
		// The ship under way: space streams past astern, faster the faster its fuel burns
		const burning = flowOf(this.tanks.reduce((sum, { rate }) => sum + rate, 0));

		const pace = 1 + (STAR_PACE.most - 1) * burning ** 2;

		this.pace = calm ? pace : this.pace + (pace - this.pace) * Math.min(1, seconds * STAR_PACE.easing);
		if (!calm) this.drift += seconds * STAR_SPEED * this.pace;

		for (const [key, worker] of this.workers) {
			// Deleted, it waits whole for the emitter, then crumbles under its beam
			const zapped = worker.vaporizedAt !== undefined;
			const fade = (() => {
				if (!zapped) return seconds * 1.5;

				return this.time - worker.vaporizedAt < GREY_ZAP.down ? 0 : seconds / VAPOR_SECONDS;
			})();

			worker.opacity = worker.leaving ? worker.opacity - fade : Math.min(1, worker.opacity + seconds * 2);
			if (worker.opacity > 0 || !worker.leaving) continue;
			if (worker.vaporizedAt === undefined) {
				this.workers.delete(key);
				continue;
			}
			// Crumbled: its dust stays a while where it was, and it keeps its seat until the dust has gone, so the island
			// isn't laid again under the heap and the emitter
			if (worker.ashedAt === undefined) {
				worker.ashedAt = this.time;
				if (worker.dustAt) {
					const heap = { ...worker.dustAt, hue: worker.session.hue, at: this.time, ...(worker.lounging && { key }) };

					this.dust.push(heap);
					// On a couch, its empties go up the tube with its dust
					if (worker.lounging) this.leaveLitter(worker, heap);
				}
			}
			if (this.time - worker.ashedAt >= DUST_SECONDS + SEAT_SINK_SECONDS) this.workers.delete(key);
		}
		this.dust = this.dust.filter(({ at }) => this.time - at < DUST_SECONDS);
		this.litter = (this.litter ?? []).filter(({ heap }) => this.time - heap.at < DUST_SECONDS);
		this.zaps = this.zaps.filter(({ at }) => this.time - at < GREY_ZAP.down + GREY_ZAP.fire + GREY_ZAP.up);

		for (const worker of this.workers.values()) {
			this.tendSmallGreys(worker, calm);
			this.tendSip(worker);
			// At its cabinet and still: its stool comes out from then, where it stands kept for when it's done
			if (worker.playing && !this.walking(worker)) {
				worker.stoolAt ??= this.time;
				if (this.lounge && this.stoolOf(worker).out > 0)
					worker.stoolWas = {
						...this.stoolSpot(worker),
						home: this.art(cabinetAt(this.lounge, worker.playing.index)).x,
						depth: cabinetAt(this.lounge, worker.playing.index).y,
					};
			} else {
				// Done playing: down off it, and it's kicked back under the cabinet before the grey walks off
				if (worker.stoolWas && !calm) worker.kick = { ...worker.stoolWas, at: this.time };
				worker.stoolAt = worker.stoolWas = undefined;
				if (worker.kick && this.time - worker.kick.at >= STOOL.windup + STOOL.kicked) worker.kick = undefined;
			}
		}
		this.tendCrew(seconds);
		this.tendCrane(seconds);
		for (const [name, walker] of this.walkers) {
			// People walk at their pace even asked for less motion: one small figure crossing the floor is no sweep of
			// the view, and their coming aboard through the airlock is what's to be seen
			if (!this.boarding(walker) && !this.inDoorway(walker) && !this.beamingNow(name))
				walk(walker, WALK_SPEED * seconds * this.paceOf(name), seconds);
		}
		this.tendTravel();
		for (const worker of this.workers.values()) {
			// Its island not up yet: it waits behind where its seat will be
			if (!calm && worker.path?.length === 1 && worker.seat?.island && !this.deskOn(worker.seat, worker.deskUp).up)
				worker.step = 0;
			else if (
				worker.path?.length &&
				!worker.kick &&
				(calm || this.time - (worker.madeAt ?? -Infinity) >= MAKE_SECONDS)
			)
				walk(worker, calm ? Infinity : WORKER_SPEED * seconds, seconds);
			this.walkWatcher(worker, calm, seconds);
		}
		this.walkMonitorsGone(calm, seconds);
		this.tendShuttles();

		for (const parcel of this.parcels) {
			parcel.step += seconds * 9;
			if (parcel.step < 0) continue;
			if (parcel.tube) this.tendTube(parcel, calm ? Infinity : seconds);
			else walk(parcel, calm ? Infinity : PARCEL_SPEED * seconds, seconds);
			if (!parcel.tube && !parcel.path.length && parcel.legs?.length) Object.assign(parcel, parcel.legs.shift());
		}
		this.parcels = this.parcels.filter(({ path, tube }) => tube || path.length);
		for (const hauler of this.haulers) hauler.time += seconds / HAUL_SECONDS;
		this.tendBayDoors(calm ? Infinity : seconds);
		this.listen();
		this.ashCouches();
		for (const refuel of this.refuels) refuel.time += seconds / REFUEL_SECONDS;
		this.refuels = this.refuels.filter(({ time }) => time < 1);
		this.haulers = this.haulers.filter(({ time }) => time < 1);

		// The frame is worked out every step (it says whether the bridge's panel fits beside the ship); the view flies
		// to it only while asked, and is the hand's once it's there; coming aboard, it's flown the whole way
		const joining = this.joinGoal();
		const goal = joining ?? this.goal();

		if (joining) this.flying = true;
		else if (this.wasJoining) this.releasedAt = this.time;
		this.wasJoining = Boolean(joining);
		if (goal && this.flying) {
			const gathering = calm ? 1 : eased((this.time - (this.releasedAt ?? -Infinity)) / RELEASE_SECONDS);
			const ease = calm ? 1 : Math.min(1, seconds * EASE * gathering);

			// Its zoom eased there too, evenly however far (by its ratio), settling exactly on it once it's near
			const zooming = calm ? 1 : Math.min(1, seconds * ZOOM_EASE * gathering);
			const zoom = this.camera.zoom * (goal.zoom / this.camera.zoom) ** zooming;

			this.camera.zoom = Math.abs(zoom - goal.zoom) < 0.01 ? goal.zoom : zoom;
			for (const measure of ['x', 'y']) this.camera[measure] = mix(this.camera[measure], goal[measure], ease);
			// Flown there: free to roam from it
			if (
				!joining &&
				this.camera.zoom === goal.zoom &&
				Math.hypot(this.camera.x - goal.x, this.camera.y - goal.y) < 0.5
			) {
				this.flyingTo = null;
				this.flying = false;
			}
		}
	}

	// Deleted from here: it crumbles to dust rather than beaming away
	vaporize(key) {
		const worker = this.workers.get(key);

		if (!worker) return;

		const walking = this.walking(worker);
		const place = walking ? worker : this.placeOf(worker);
		const ground = this.art(place);
		const standing = this.standingAt(worker);
		// Where its dust lands: on the desk before it at its console, on the cushion on a couch, else on the floor
		const desk = !walking && !worker.lounging && !onSpot(worker) && !worker.seat?.housing;
		const lift = (desk && -13) || (worker.lounging && !walking && -2) || 1;
		const dustAt = { x: ground.x, y: ground.y + lift, depth: place.y + SPOT_LAYER.heap };

		Object.assign(worker, { vaporizedAt: this.time, leaving: true, dustAt });
		// The emitter over it, outlasting the grey by its way back up
		this.zaps.push({ key, x: standing.x, top: standing.y - 26, floor: dustAt.y, depth: dustAt.depth, at: this.time });
		// Its monitor isn't deleted with it: it walks off to the airlock, where its craft comes for it
		this.departWatcher(worker);
	}

	// Read here: its marker goes until something newer comes
	markRead(session) {
		this.read.set(session.key, session.unseen);
	}

	// What the work made sets off from its grey's seat: a reply forward to the pilot; each part (a file newly changed) to
	// its checkout's stack in the hold. Nothing sets off from a grey away from its seat, or before the first answer.
	launch() {
		const hold = this.layout.hold;
		// A reply goes to the pilot wherever they're standing, or to the nav table while nobody is aboard to take it
		const pilot = [...this.walkers.values()].find(({ pose, leaving }) => pose === 'overseer' && !leaving);
		const console = pilot?.spot ?? navAt(this.bridge);
		const consoleRoom = (pilot?.spot && pilot.room) || this.bridge;

		for (const { kind, key, checkout, count = 1 } of this.outgoing) {
			const worker = this.workers.get(key);

			if (!worker?.seat || worker.lounging || !this.answered.size) continue;

			const from = this.placeOf(worker);
			const spot = this.cargo.findIndex(({ key: other }) => other === checkout);
			const to = kind === 'reply' ? console : hold && spot >= 0 && holdSpotAt(hold, spot);

			if (!to) continue;

			// A part from the bridge goes by the tube: drawn up into it from the desk, through the ceiling and down the walls
			// to the hold, and out of its hopper onto its stack
			const pipe = kind !== 'reply' && worker.room === this.bridge && this.pipeFrom(worker.seat);
			const { tube } = this.layout;

			for (let index = 0; index < count; index++)
				this.parcels.push({
					kind,
					hue: worker.session.hue,
					...from,
					...(pipe
						? {
								path: [],
								tube: { pipe, desk: this.deskOf(worker.seat), along: 0 },
								// Out of the hopper on the crane's hook, along the rail to over its pod, and let down onto it
								legs: [
									{
										x: tube.drop,
										y: tube.hopper,
										path: [{ x: tube.drop, y: tube.hopper + HOOK_HANG }, { x: to.x, y: tube.hopper + HOOK_HANG }, to],
										craned: true,
									},
								],
							}
						: { path: this.route(from, worker.room, to, kind === 'reply' ? consoleRoom : hold), legs: [] }),
					step: -index * 4,
				});
		}
		this.outgoing = [];
	}

	needs(session) {
		if (session.status === 'waiting') return 'asking';

		return unread(session, this.read) ? 'unread' : null;
	}

	// Each frame: the sky and its stars on the screen, then the world in art pixels, every one a square of `zoom`
	// screen pixels
	// `overlay`: drawn over another ship's, on its space and stars, which it leaves as they are
	draw(ctx, ratio = 1, { overlay = false } = {}) {
		setTrim(this.own?.hue);
		this.hits = [];
		this.thoughts = [];
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		ctx.imageSmoothingEnabled = false;
		if (!overlay) {
			ctx.fillStyle = '#07090f';
			ctx.fillRect(0, 0, this.width, this.height);
		}

		const size = this.camera.zoom;
		// Coming out of warp, the stars drawn out into streaks, shortening as it slows
		const warp = (1 - this.entering()) ** 2 * WARP_STREAK;

		// The stars on a grid of whole screen pixels, so they hold still and stay crisp while the zoom glides between steps
		const grain = Math.max(1, Math.round(size));

		for (const star of overlay ? [] : this.stars) {
			const on = Math.sin(this.time * 1.3 + star.phase) > -0.4;
			const x =
				Math.round(((((star.x - this.drift * star.depth) % this.width) + this.width) % this.width) / grain) * grain;
			const y = Math.round(star.y / grain) * grain;

			ctx.fillStyle = (!on && '#434d61') || (star.depth > 0.7 && '#c3cad6') || '#77829a';
			if (warp >= 1) {
				ctx.fillRect(x - Math.round(warp * star.depth), y, Math.round(warp * star.depth) + grain, grain);
				continue;
			}
			ctx.fillRect(x, y, grain, grain);
			if (star.big && on) {
				ctx.fillRect(x - grain, y, grain * 3, grain);
				ctx.fillRect(x, y - grain, grain, grain * 3);
			}
		}

		// Only stars until the first answer
		if (!this.answered.size) return;

		const { y } = this.offset;
		const x = this.offset.x + Math.round(this.entryShift());

		ctx.setTransform(size * ratio, 0, 0, size * ratio, x * ratio, y * ratio);

		const art = point => this.art(point);
		const label = (text, at, options) => this.labels.push({ text, at, ...options });
		const standing = [];
		const working = key => this.workers.get(key)?.session.status === 'working';
		const running = this.bays.some(bay => bay.sessions.some(working));
		const sessions = this.sessions;
		const bank = this.layout.uplinks;
		const racks = (bank?.racks ?? []).map(rack => {
			const system = this.systems.get(rack.key);

			return {
				...rack,
				system,
				active: Boolean(system?.active),
				load: system?.load ?? 0,
				color: hsl(accentOf(rack.key), 75, 64),
				dim: hsl(accentOf(rack.key), 35, 40),
				faulty: (system?.failures ?? 0) > 0,
			};
		});
		this.labels = [];
		drawHull(ctx, this.layout, {
			time: this.time,
			hue: this.own?.hue ?? 200,
			// The sky's stream in art pixels, so the window's stars move with the sky's
			drift: this.drift / this.camera.zoom,
			engines: this.engines.map((engine, index) => ({
				y: this.thrusterAt(index),
				hue: engine.hue ?? 215,
				// Full on, coming in
				thrust:
					this.entering() < 1
						? 1
						: Math.min(
								1,
								sessions.filter(session => session.engine.key === engine.key && session.status === 'working').length /
									3,
							),
				limited: Boolean(engine.limit),
			})),
			comms: {
				active: Boolean(this.systems.get('dish')?.active),
				hue: hsl(accentOf('dish'), 75, 64),
			},
			uplinks: bank && { room: bank, racks },
			bayDoors: this.bayDoors,
			sections: this.sectionsOfHull(),
			// The plumes as long as the stars are fast
			pace: 1 + ((this.pace - 1) * 3) / (STAR_PACE.most - 1),
		});
		// Each server by its rack's middle and its antenna's head
		for (const { system, mast, ...rack } of racks) {
			if (!system) continue;

			const foot = this.art(rack);

			for (const [at, r] of [[{ x: foot.x, y: foot.y - RACK_TALL / 2 }, 6], ...(mast ? [[mast, 4]] : [])])
				this.hits.push({ ...this.toScreen(at), r: r * this.camera.zoom, kind: 'system', system });
		}
		this.tanks.forEach((tank, index) => {
			tank.at = { ...this.tankAt(index), y: this.tankAt(index).y - 10 };
			this.hits.push({ ...this.toScreen(tank.at), r: 9 * this.camera.zoom, kind: 'fuel', tank });
		});

		clipToShip(ctx, this.layout);
		// Whoever's on the way down a shuttle's tube isn't at the airlock yet: its door opens only as they reach it
		const movers = [
			...[...this.walkers.values()].filter(walker => !this.boarding(walker)),
			...[...this.workers.values()].filter(worker => this.walking(worker)),
		];

		this.airlockOpen = Boolean(
			this.airlock && movers.some(mover => Math.hypot(mover.x - this.airlock.x, mover.y - this.airlock.y) < 0.9),
		);
		for (const hall of this.layout.halls) {
			// Through the rooms, no walls
			const gaps = this.layout.rooms.map(room => ({
				from: art({ x: room.x, y: 0 }).x,
				to: art({ x: room.x + room.w, y: 0 }).x,
			}));

			standing.push(...drawHall(ctx, art, hall, { gaps }));
		}
		standing.push(
			// The streams' trunk in the bay's inner wall, behind its units
			{ y: this.layout.engineering.y + ROOM_LAYER.trunk, draw: () => this.drawTrunk(ctx) },
			// Its account's tanks on their rack against the bay's back wall, over the reactors
			...this.tanks.map((tank, index) => ({
				y: this.tankSpot().y,
				draw: () =>
					drawTank(ctx, this.tankAt(index), this.tankShown(tank), {
						time: this.time,
						color: TANK_COLORS[index % TANK_COLORS.length],
					}),
			})),
			...drawEngineering(ctx, art, label, this.layout.engineering, {
				time: this.time,
				systems: Object.values(this.layout.systems),
				engines: this.engines.map((engine, index) => {
					const tank = this.tanks.findIndex(({ engines }) => engines.includes(engine));

					return {
						...engine,
						thruster: this.thrusterAt(index),
						working: sessions.filter(session => session.engine.key === engine.key && session.status === 'working')
							.length,
						outage: engine.limit ? countdown(engine.limit.resetAt, Date.now()) : undefined,
						feed:
							tank < 0
								? undefined
								: {
										tank,
										x: this.tankAt(tank).x,
										y: this.tankAt(tank).y - 1,
										color: TANK_COLORS[tank % TANK_COLORS.length],
									},
					};
				}),
				recycling: [...this.workers.values()].some(
					worker => this.time - (worker.compactedAt ?? -Infinity) < COMPACT_SECONDS,
				),
				zoom: this.camera.zoom,
			}),
		);
		for (const engine of this.engines) {
			const at = this.art(engine.reactor);

			this.hits.push({
				...this.toScreen({ x: at.x, y: at.y - 11 }),
				r: 12 * this.camera.zoom,
				kind: 'engine',
				engine,
			});
		}
		for (const room of Object.values(this.layout.systems)) {
			const system = this.systemOf(room) ?? { active: false, load: 0, failures: 0 };
			const panel = this.art(panelAt(room));

			this.hits.push({
				...this.toScreen({ x: panel.x, y: panel.y - 10 }),
				r: 6 * this.camera.zoom,
				kind: 'log',
				room,
				system,
			});
			stockAt(room, system.uses).forEach((spot, index) => {
				const at = this.art(spot);
				const use = system.log?.[index];

				if (use)
					this.hits.push({
						...this.toScreen({ x: at.x, y: at.y - 4 }),
						r: 4 * this.camera.zoom,
						kind: 'use',
						use,
						room,
					});
			});

			standing.push(
				...drawSystem(ctx, art, label, room, {
					time: this.time,
					system: { ...system, hue: accentOf(room.key) },
				}),
			);
		}
		if (bank) standing.push(...drawUplinks(ctx, art, label, bank, { time: this.time, racks }));
		if (this.layout.materializer)
			standing.push(
				...drawMaterializer(ctx, art, label, this.layout.materializer, {
					time: this.time,
					charge: this.charged ? 1 : 0,
				}),
			);
		if (this.layout.transporter) {
			const beam = (this.time - this.beamAt) / BEAM_SECONDS;

			standing.push(
				...drawTransporter(ctx, art, label, this.layout.transporter, {
					time: this.time,
					ships: this.fleet,
					beaming: beam >= 0 && beam < 1 ? beam : null,
					// Beaming out, the beam is the color of the ship being gone to; beaming in, this ship's
					hue: this.departing?.hue ?? this.own?.hue ?? null,
				}),
			);
		}
		if (this.layout.hold) standing.push(...drawHold(ctx, art, label, this.layout.hold));
		if (this.layout.hangar)
			standing.push(
				...drawHangar(ctx, art, label, this.layout.hangar, {
					time: this.time,
					launching: this.haulers.length > 0,
					tugAway: this.haulers.length > 0,
				}),
				...this.deliveryParts(ctx),
			);
		standing.push(...this.crewParts(ctx));
		standing.push(...this.rackParts(ctx));
		for (const bay of this.bays) {
			// Drawn where it's shown, gliding along its deck to where the layout puts it
			const shift = this.bayShift(bay);
			const shifted = draw => () => {
				ctx.save();
				ctx.translate(shift, 0);
				draw();
				ctx.restore();
			};

			shifted(() => this.drawBayOfMachine(ctx, bay))();
			standing.push(...this.machineParts(ctx, bay).map(part => (shift ? { ...part, draw: shifted(part.draw) } : part)));
			this.bayHits(bay);
		}
		if (this.bridge) standing.push(...this.bridgeParts(ctx, art, label));
		if (this.lounge)
			standing.push(
				...drawLounge(ctx, art, label, this.lounge, {
					time: this.time,
					lifted: this.couchesLifted(),
					gone: this.couchesGone(),
					shifts: (this.couchShifts ?? []).map(
						shift => shift && { x: Math.round(shift.x * UNIT.x), y: Math.round(shift.y * UNIT.y) },
					),
				}),
				...this.couchParts(ctx),
			);
		for (const room of this.layout.rooms.filter(({ kind }) => kind))
			this.hits.push({
				...this.screen({ x: room.x + room.w / 2, y: room.y + room.d / 2 }),
				area: this.area(room),
				kind: room.kind === 'system' ? 'system' : room.kind,
				room,
				system: room.kind === 'system' ? this.systemOf(room) : undefined,
			});
		// Each cabinet in the lounge, to press and play
		this.hits.push(...this.cabinetHits());
		this.cables = this.conduitsOf();
		this.datalines = this.conduits?.lines ?? [];
		this.fed = this.feedsOf();
		// Each whole, machine to island, in one layer so none is broken where two would meet; on the floor, under all that
		// stands or walks on it
		standing.push({ y: FLOOR_LAYER, draw: () => this.drawTerminalCables(ctx) });
		standing.push(...this.inspectionParts(ctx));
		this.drawMats(ctx);
		standing.push(...this.cargoParts(ctx));
		for (const worker of this.workers.values()) if (worker.seat) standing.push(...this.workerParts(ctx, worker));
		for (const gone of this.monitorsGone) standing.push(this.watcherWalkingPart(ctx, gone));
		standing.push(...this.tubeParts(ctx));
		standing.push(...this.fleetParts(ctx));
		// The deleted crumbling, over what they sat at, and their dust after, fading out in its last seconds
		for (const [key, worker] of this.workers) {
			if (worker.vaporizedAt === undefined || worker.ashedAt !== undefined) continue;
			if (worker.crumble)
				standing.push({
					y: worker.dustAt.depth,
					draw: () => this.drawCrumbling(ctx, worker.crumble, worker.dustAt, key),
				});
		}
		for (const heap of this.dust) standing.push({ y: heap.depth, draw: () => this.drawAshSucked(ctx, heap) });
		standing.push(...this.litterParts(ctx));
		standing.push(...this.kickedStools(ctx));
		for (const zap of this.zaps)
			standing.push({ y: zap.depth + SPOT_LAYER.over, draw: () => this.drawGreyZap(ctx, zap) });
		for (const parcel of this.parcels)
			standing.push({
				// On the crane's hook, over the pods it's carried above
				y:
					(parcel.tube && (parcel.tube.age ?? 0) >= POP_SECONDS && OVER_LAYER.tube) ||
					(parcel.craned && OVER_LAYER.craned) ||
					parcel.y + SPOT_LAYER.parcel,
				draw: () => this.drawParcel(ctx, parcel),
			});

		// Someone aboard is drawn in among what stands there, by how far back their feet are: the screens of the row
		// before them, the lounge's cabinets and couches, hide them where they pass behind, and they hide what they pass
		// before
		for (const walker of this.walkers.values())
			if (walker.x !== undefined && !this.boarding(walker) && this.amongFurniture(walker))
				standing.push({ y: this.depthOf(walker), draw: () => this.drawWalker(ctx, walker) });
		for (const thing of standing.sort((a, b) => a.y - b.y)) thing.draw();
		this.light(ctx, working, running);
		this.drawCoreCharge(ctx);
		// Lit, so laid over the light; but under whoever's stood or walking over them, who was drawn before the light:
		// each person's shape (helmet, body, legs) is cut out of where the cables' lights are drawn
		const over = [...this.walkers.values()].filter(walker => walker.x !== undefined && !this.boarding(walker));

		ctx.save();
		ctx.beginPath();
		ctx.rect(-1e5, -1e5, 2e5, 2e5);
		for (const walker of over) {
			const at = this.art(walker);

			ctx.rect(at.x - 6, at.y - SUIT_TALL, 13, 10);
			ctx.rect(at.x - 8, at.y - SUIT_TALL + 10, 16, 11);
			ctx.rect(at.x - 5, at.y - SUIT_TALL + 21, 11, SUIT_TALL - 20);
		}
		ctx.clip('evenodd');
		this.drawPathways(ctx);
		ctx.restore();
		// Anyone not in a room of the ship (there's none, as the ship is laid) over everything
		for (const walker of this.walkers.values())
			if (walker.x !== undefined && !this.boarding(walker) && !this.amongFurniture(walker)) {
				this.drawWalker(ctx, walker);
				this.drawWatchersOver(ctx, walker);
			}
		for (const thought of this.thoughts) this.drawConcentrating(ctx, thought);
		for (const [one, other, clash] of clashPairs(this.workers.values())) {
			const state = clashState(clash, [one.session, other.session], Date.now());

			this.drawClash(ctx, one.crown, other.crown, state, { kind: 'clash', one, other, files: clash.files, state });
		}
		if (this.mapShown) this.drawFloorMap(ctx);

		const cover = this.coverOf();

		// Sealed in its plating until what's aboard has all come in, so nothing is seen moving into place; opened then
		drawHullCover(ctx, this.layout, cover, {
			time: this.time,
			name: this.own?.name ?? '',
			hue: this.own?.hue ?? 200,
		});
		// Sealed, only the shuttles flying up to it show over its plating, someone coming aboard as it opens
		// Opening: the one who just came aboard seen stepping out of the airlock over the fading plating
		const stepping = cover > 0 && cover < 1 && this.viewer && this.walkers.get(this.viewer);

		if (stepping?.x !== undefined && !this.boarding(stepping)) this.drawWalker(ctx, stepping);
		if (cover >= 1) {
			ctx.restore();
			for (const shuttle of this.shuttles) this.drawShuttleOf(ctx, shuttle);

			return;
		}
		this.drawSelection(ctx);
		ctx.restore();
		for (const hauler of this.haulers) this.drawHauler(ctx, hauler);
		for (const refuel of this.refuels) this.drawRefuel(ctx, refuel);
		for (const shuttle of this.shuttles) this.drawShuttleOf(ctx, shuttle);
		this.drawTugFlight(ctx);
		this.drawLabels(ctx, ratio);
	}

	// A worker's seat and the console it left, moved by the layout, shown gliding there from where they were rather than
	// jumping: each kept as the layout's, its place where it was shown, eased toward the layout's own each step. On the
	// bridge only, and only from a place it was shown at; anywhere else, or new, it's there at once.
	easeSeats(worker, relocated = new Set()) {
		// Its island moved, or it's at another now: up from where it sat, to walk to where its seat has gone
		const elsewhere = (seat, shown) =>
			relocated.has(placeKeyOf(seat)) || (shown?.place !== undefined && shown.place !== placeKeyOf(seat));
		const shownSeat = worker.seatShown;

		if (
			elsewhere(worker.seat, shownSeat) &&
			shownSeat?.bridge &&
			worker.room === this.bridge &&
			!worker.lounging &&
			!this.walking(worker)
		) {
			worker.trip = { from: { x: shownSeat.x + 0.1, y: shownSeat.y + 0.2 }, room: this.bridge, fromSeat: true };
			// Its monitor, stood behind it, walks over with it from where it stood
			if (worker.watcher && !worker.watcher.path.length) worker.watcher.from = this.watcherAt({ seat: shownSeat });
		}
		for (const [key, goalKey, shownKey] of [
			['seat', 'seatGoal', 'seatShown'],
			['homeSeat', 'homeGoal', 'homeShown'],
		]) {
			const goal = worker[key];
			const shown = worker[shownKey];
			// The console it left is always the bridge's; its seat only while it sits there, and sat there before. At an
			// island that moved it's drawn where that island is shown (deskOn), not gliding there by itself
			const glides = (key === 'homeSeat' || (worker.room === this.bridge && shown?.bridge)) && !elsewhere(goal, shown);

			worker[goalKey] = goal && shown && glides ? goal : null;
			if (worker[goalKey]) worker[key] = { ...goal, x: shown.x, y: shown.y };
		}
	}

	// Each step: seats and islands a little nearer where the layout puts them
	tendLayoutEase(seconds) {
		const near = 1 - Math.exp(-seconds * LAYOUT_EASE);
		const toward = (from, to) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * near);

		for (const worker of this.workers.values())
			for (const [key, goalKey, shownKey] of [
				['seat', 'seatGoal', 'seatShown'],
				['homeSeat', 'homeGoal', 'homeShown'],
			]) {
				const goal = worker[goalKey];

				if (goal && worker[key])
					Object.assign(worker[key], { x: toward(worker[key].x, goal.x), y: toward(worker[key].y, goal.y) });
				worker[shownKey] = worker[key]
					? {
							x: worker[key].x,
							y: worker[key].y,
							bridge: worker.room === this.bridge,
							place: placeKeyOf(worker[key]),
						}
					: null;
			}

		// Each project's machine along its deck, where it was shown; a new one is at its place at once
		if (this.bayGoalsFor !== this.layout) {
			this.bayGoalsFor = this.layout;
			this.bayGoals = new Map((this.layout?.bays ?? []).map(bay => [bay.name, bay.x]));
		}

		const placed = this.bayGoals;

		this.baysShown ??= new Map();
		for (const [name, x] of placed) this.baysShown.set(name, toward(this.baysShown.get(name) ?? x, x));
		for (const name of this.baysShown.keys()) if (!placed.has(name)) this.baysShown.delete(name);

		this.tendIslands(seconds);
	}

	// Islands by their key: a new one rises out of the floor, its terminals then rising out of it; one that has to move
	// sinks into the floor with its terminals, runs under it to where it's going, its outline lit through the plates,
	// and rises there; one gone sinks away. Where only the bridge or its rows moved, they glide with it.
	tendIslands(seconds) {
		// Looked up afresh only when the layout changes
		if (this.islandGoalsFor !== this.layout) {
			this.islandGoalsFor = this.layout;
			this.islandGoals = new Map((this.bridge?.islands ?? []).map(island => [island.key, island]));
		}

		const goals = this.islandGoals;
		const first = !this.islandsShown;
		const rising = seconds * ISLAND_RISE_RATE;
		const near = 1 - Math.exp(-seconds * LAYOUT_EASE);
		const toward = (from, to) => (Math.abs(to - from) < 0.002 ? to : from + (to - from) * near);

		this.islandsShown ??= new Map();

		// A terminal come to an island already standing rises out of its console once there's console under it
		for (const worker of this.workers.values()) {
			const key = (worker.homeSeat ?? worker.seat)?.island?.key;
			const island = this.islandsShown.get(key);

			if (worker.deskAt !== key) {
				worker.deskAt = key;
				worker.deskUp = island?.rise >= 2 ? 1 : 2;
			} else if (worker.deskUp < 2 && island?.rise >= 2 && Math.abs(island.w - island.island.w) < 0.05)
				worker.deskUp = Math.min(2, worker.deskUp + rising);
		}

		// One growing waits for those it pushes along to have sunk out of its way
		const inTheWay = [...this.islandsShown.values()].filter(({ moving, rise }) => moving && rise > 0);

		for (const [key, island] of goals) {
			const along = island.x - this.bridge.x;
			const shown = this.islandsShown.get(key) ?? {
				x: island.x,
				y: island.y,
				w: island.w,
				along,
				row: island.row,
				rise: first ? 2 : 0,
			};

			shown.moving = movedFrom(shown, { row: island.row, along }) || shown.from !== undefined;
			if (shown.moving && shown.rise > 0) shown.rise = Math.max(0, shown.rise - rising * ISLAND_SINK);
			else if (shown.moving) {
				if (!shown.from || shown.bound !== island) {
					// Bound somewhere else again on the way: on from where it's got to
					if (!shown.from || movedFrom(shown.toward, { row: island.row, along }))
						Object.assign(shown, { from: { x: shown.x, y: shown.y, w: shown.w }, under: 0 });
					Object.assign(shown, { bound: island, toward: { row: island.row, along } });
				}
				shown.under = Math.min(1, shown.under + seconds / UNDER_SECONDS);

				const eased = shown.under ** 2 * (3 - 2 * shown.under);

				for (const measure of ['x', 'y', 'w'])
					shown[measure] = shown.from[measure] + (island[measure] - shown.from[measure]) * eased;
				if (shown.under >= 1)
					Object.assign(shown, { along, row: island.row, from: undefined, bound: undefined, moving: false });
			} else {
				const pushing = island.w > shown.w && inTheWay.some(({ row }) => row === island.row);

				Object.assign(shown, {
					x: toward(shown.x, island.x),
					y: toward(shown.y, island.y),
					w: pushing ? shown.w : toward(shown.w, island.w),
					along,
					rise: Math.min(2, shown.rise + rising),
				});
			}
			shown.island = island;
			this.islandsShown.set(key, shown);
		}
		for (const [key, shown] of this.islandsShown) {
			if (goals.has(key)) continue;
			shown.rise = Math.max(0, shown.rise - rising * ISLAND_SINK);
			if (shown.rise === 0) this.islandsShown.delete(key);
		}
	}

	// Where a seat's desk is shown: at its island, still where that stood while it sinks there to move. `at` its foot in
	// art pixels, `y` how far back it is, `up` whether it stands whole, `gone` with no console under it to stand on
	deskOn(seat, own = 2) {
		const shown = this.islandsShown?.get(seat.island?.key);
		const lag = shown?.moving ? { x: shown.x - shown.island.x, y: shown.y - shown.island.y } : { x: 0, y: 0 };
		const [x, y] = [seat.x + lag.x, seat.y + lag.y];

		return {
			at: this.art({ x, y: y + 0.2 }),
			y,
			up: Math.min(own, shown?.rise ?? 2) >= 2,
			gone: Boolean(shown) && (shown.rise <= 0 || x > shown.x + shown.w),
		};
	}

	// How far an island has risen out of the floor, by its key: 0 sunk, 1 its console up, 2 its terminals up too
	islandRise(key) {
		return this.islandsShown?.get(key)?.rise ?? 2;
	}

	// How far a seat's terminal stands out of its console, 0 to 2 as an island's rise: a deleted session's sinks back in
	// once its heap is sucked up, before its seat goes, and one new to its island comes up out of it
	seatRise(worker) {
		if (worker.ashedAt === undefined) return worker.deskUp ?? 2;

		return 2 - Math.max(0, Math.min(1, (this.time - worker.ashedAt - DUST_SECONDS) / SEAT_SINK_SECONDS));
	}

	// A seat at an island as far up as it's risen: its console's front with the console, its terminal rising out of the
	// console's top once that's up, and sunk with it below the floor; `own` the seat's own rise, when lower than its
	// island's
	drawRisingSeat(ctx, at, options, key, own = 2) {
		const rise = Math.min(own, key === undefined ? 2 : this.islandRise(key));

		if (rise <= 0) return undefined;
		if (rise >= 2) return drawSeat(ctx, at, options);

		const sunk = Math.round((1 - Math.min(1, rise)) * CONSOLE_TALL);
		const lowered = Math.round((1 - Math.max(0, Math.min(1, rise - 1))) * SCREEN_RISE);
		const top = at.y - CONSOLE_TALL + sunk;

		for (const [from, to, drop] of [
			[top, at.y + 4, sunk],
			[at.y - SCREEN_RISE - 8, top, sunk + lowered],
		]) {
			if (to <= from) continue;
			ctx.save();
			ctx.beginPath();
			ctx.rect(at.x - 30, from, 60, to - from);
			ctx.clip();
			drawSeat(ctx, { x: at.x, y: at.y + drop }, options);
			ctx.restore();
		}

		return undefined;
	}

	// How far, in art pixels across, a project's machine is drawn from where the layout puts it while it glides there
	bayShift(bay) {
		const shown = this.baysShown?.get(bay.name);

		return shown === undefined ? 0 : Math.round((shown - bay.x) * UNIT.x);
	}

	// How much of the ship its outer plating still covers: all of it while sealed, fading once opened
	coverOf() {
		if (this.sealed) return 1;

		return Math.max(0, 1 - (this.time - (this.openedAt ?? -Infinity)) / OPEN_SECONDS);
	}

	// Its plating opened, showing what's aboard; asked before it's arrived, once it has
	open() {
		if (!this.sealed) return;
		if (!this.arrived() || this.joining()) {
			this.openWanted = true;

			return;
		}
		this.sealed = false;
		this.openWanted = false;
		this.openedAt = this.time;
	}

	// How far through its coming in out of warp it is, 0 to 1; 1 for one that never came in
	entering() {
		if (this.enteredAt === undefined) return this.sealed ? 0 : 1;

		const held = this.joinAt === undefined ? 0 : JOIN.warp;

		return Math.max(0, Math.min(1, (this.time - this.enteredAt - held) / ENTER_SECONDS));
	}

	arrived() {
		return this.entering() >= 1;
	}

	// Where it is on its way in, in screen pixels left of its place: far off at first, slowing as it nears
	entryShift() {
		return -((1 - this.entering()) ** 3) * (this.width + 200);
	}

	light(ctx, working, running) {
		const { building, halls } = this.layout;

		if (!building) return;

		const WARM = [255, 228, 186];
		const IDLE = [120, 140, 196];
		const box = (room, color, level, deep = FACE) => ({
			from: this.art(room),
			to: this.art({ x: room.x + room.w, y: room.y + room.d }),
			face: Math.round((room.hull?.top ? HULL_FACE : deep) * UNIT.y),
			color,
			level,
		});
		const tinted = (hue, warmth = 0.7) => {
			const color = hue === null || hue === undefined ? WARM : lightOf(hue, 50, 72);

			return color.map((part, index) => Math.round(WARM[index] * warmth + part * (1 - warmth)));
		};
		const rooms = [];
		const lights = [];
		const pools = [];

		for (const hall of halls) {
			rooms.push(box(hall, IDLE, 0.45, HALL_FACE));
			for (let x = hall.x + 1.2; x < hall.x + hall.w - 0.5; x += 2.4) {
				const at = this.art({ x, y: hall.y + hall.d * 0.6 });

				pools.push({ ...at, r: 18, deep: 0.45, color: WARM, strength: running ? 0.35 : 0.22 });
			}
		}
		for (const bay of this.bays) {
			const sessions = bay.sessions.map(key => this.workers.get(key)?.session).filter(Boolean);
			const busy = bay.sessions.some(working);
			const asking = sessions.some(session => this.needs(session) === 'asking');
			const room = this.layout.bays?.find(({ name }) => name === bay.name);

			// A project's machine lights itself: a glow from each housing, its color while it runs, a steady amber while one
			// asks, low while it waits; no lamps over a floor that isn't there
			if (room?.parts) {
				room.parts.forEach(part => {
					const housing = housingOf(part);
					const at = this.art({ x: housing.middle, y: (part.y + housing.floor) / 2 });

					lights.push({
						...at,
						r: 34,
						color: (asking && [255, 176, 70]) || (busy && lightOf(bay.hue ?? 200, 60, 66)) || [110, 130, 175],
						strength: (asking && 0.85) || (busy && 0.9) || (sessions.length ? 0.45 : 0.25),
					});
				});
				continue;
			}
			if (asking) rooms.push(box(bay, [255, 176, 70], 0.85));
			else if (busy) rooms.push(box(bay, tinted(bay.hue), 1));
			else rooms.push(box(bay, IDLE, sessions.length ? 0.4 : 0.2));
		}
		for (const room of Object.values(this.layout.systems)) {
			const active = this.systemOf(room)?.active;

			rooms.push(box(room, active ? lightOf(accentOf(room.key), 55, 70) : IDLE, active ? 0.95 : 0.35));
		}
		const engineering = this.layout.engineering;

		if (engineering) rooms.push(box(engineering, running ? WARM : IDLE, running ? 0.55 : 0.3));
		if (this.bridge) {
			rooms.push(box(this.bridge, [170, 200, 255], this.people.size ? 0.95 : 0.45));
		}
		if (this.lounge) rooms.push(box(this.lounge, [255, 186, 140], 0.5));
		if (this.layout.materializer)
			rooms.push(box(this.layout.materializer, this.charged ? [120, 240, 220] : IDLE, this.charged ? 0.9 : 0.35));
		for (const room of [this.layout.hold, this.layout.hangar].filter(Boolean))
			rooms.push(box(room, [255, 214, 160], 0.5));
		// The transporter lit always, violet, its pad glowing, so the way to the other ships is never in the dark
		if (this.layout.transporter) {
			rooms.push(box(this.layout.transporter, [200, 170, 255], 0.9));
			lights.push({ ...this.art(clonerAt(this.layout.transporter)), r: 26, color: [190, 160, 255], strength: 0.7 });
		}

		for (const worker of this.workers.values()) {
			// Its screen's glow at its desk; off in the lounge, at the desk it left where that's still lit
			const lit = worker.lounging && this.screenLit(worker) && !worker.homeSeat?.floor && worker.homeSeat;
			const desk = worker.lounging ? lit : !this.walking(worker) && worker.seat;

			if (!desk) continue;

			const at = this.art({ x: desk.x, y: desk.y + 0.2 });
			const { status } = worker.session;
			const asking = this.needs(worker.session) === 'asking';
			const glow = { x: at.x - 8, y: at.y - 16 };

			// A stopped one's is dark, but for the one it left lit
			if ((status === 'stopped' && !lit) || !glow) continue;
			lights.push({
				x: glow.x,
				y: glow.y,
				r: status === 'working' || asking ? 26 : 16,
				color: (asking && [255, 190, 80]) || (status === 'working' && [150, 215, 255]) || [110, 130, 175],
				strength: status === 'working' || asking ? 0.8 : 0.35,
			});
		}
		for (const engine of this.engines) {
			const at = this.art(engine.reactor);
			const flicker = engine.limit && Math.floor(this.time * 7) % 3 === 0;

			lights.push({
				x: at.x,
				y: at.y - 11,
				r: 42,
				color: engine.limit ? [220, 70, 60] : lightOf(engine.hue ?? 215, 70, 66),
				strength: (engine.limit && (flicker ? 0.15 : 0.55)) || (running ? 0.95 : 0.6),
				moving: Boolean(engine.limit),
			});
		}
		if (this.lounge) {
			const at = this.art({ x: this.lounge.x + (this.lounge.w - 0.9) / 2, y: this.lounge.y + FACE + 1.75 });
			const show = Math.floor(this.time / 4) % 3;

			lights.push({
				x: at.x,
				y: at.y - 12,
				r: 34,
				color: [
					[120, 170, 255],
					[150, 230, 140],
					[255, 130, 160],
				][show],
				strength: 0.7,
			});
		}
		if (this.layout.materializer && this.charged) {
			const at = this.art(clonerAt(this.layout.materializer));

			lights.push({ x: at.x, y: at.y - 14, r: 30, color: [120, 255, 230], strength: 0.9 });
		}

		const [from, to] = [
			this.art({ x: building.left, y: building.top }),
			this.art({ x: building.right, y: building.bottom }),
		];

		drawLighting(ctx, { left: from.x, top: from.y, right: to.x, bottom: to.y }, { rooms, pools, lights });
	}

	// Corner brackets round what's selected (a worker at its seat, a deck, engineering for an engine, the bridge or the
	// materializer), pulsing a little; one resting on a couch both there and at the terminal it left
	// What's linked to what's pointed at or selected (a session's pod, a pod's sessions) gets brackets of its own, still and
	// amber, so the one is found from the other
	drawSelection(ctx) {
		for (const box of this.selectionBoxes()) this.drawBrackets(ctx, box);
		for (const key of this.linked) for (const box of this.boxesOf(key)) this.drawBrackets(ctx, box, { linked: true });
	}

	// A project's islands too, however it was picked: its machine, its islands and the conduit between them are one thing
	selectionBoxes() {
		return [...this.boxesOf(this.selected), ...this.islandBoxes(this.selectedProject)];
	}

	get selectedProject() {
		return this.selected?.startsWith('bay:') ? this.selected.slice('bay:'.length) : null;
	}

	// Round each of a project's islands as it's shown, its console and the screens on it; none sunk in the floor
	islandBoxes(project) {
		if (!project) return [];

		return this.islandsNow()
			.filter(({ name, rise = 2 }) => name === project && rise >= 1)
			.map(({ x, y, w }) => {
				const foot = this.art({ x, y: y + 0.2 });

				return {
					from: { x: foot.x - 5, y: foot.y - SCREEN_RISE - 2 },
					to: { x: this.art({ x: x + w, y: 0 }).x + 5, y: foot.y + 5 },
					inset: 0,
				};
			});
	}

	// The bridge's islands as shown, gliding to where the layout puts them; before the first step, where it puts them
	islandsNow() {
		return this.islandsShown?.size
			? [...this.islandsShown.values()].map(({ x, y, w, rise, island }) => ({ ...island, x, y, w, rise }))
			: (this.bridge?.islands ?? []);
	}

	boxesOf(selected) {
		if (!selected) return [];

		const [kind, ...rest] = selected.split(':');
		const name = rest.join(':');
		const around = room =>
			room && { from: this.art(room), to: this.art({ x: room.x + room.w, y: room.y + room.d }), inset: 2 };
		const atSeat = seat => {
			const at = this.art(seat);

			return { from: { x: at.x - 19, y: at.y - 40 }, to: { x: at.x + 19, y: at.y + 3 }, inset: 0 };
		};
		const boxes = [];

		if (kind === 'bay') boxes.push(around(this.bays.find(bay => bay.name === name)));
		else if (kind === 'cargo') boxes.push(this.podBoxes.get(name));
		else if (kind === 'engine') {
			const reactor = this.engines.find(({ key }) => key === name)?.reactor;
			const at = reactor && this.art(reactor);

			boxes.push(
				at
					? { from: { x: at.x - 13, y: at.y - 25 }, to: { x: at.x + 13, y: at.y + 3 }, inset: 0 }
					: around(this.layout.engineering),
			);
		} else if (kind === 'room')
			boxes.push(
				around(
					{ bridge: this.bridge, lounge: this.lounge?.count ? this.lounge : null }[name] ?? this.layout.materializer,
				),
			);
		else if (kind === 'worker' || kind === 'group') {
			// A group, picked together: each of them bracketed
			for (const key of kind === 'group' ? name.split(GROUP_SEPARATOR) : [name]) {
				const worker = this.workers.get(key);

				if (worker?.seat && !worker.lounging)
					boxes.push(atSeat(this.walking(worker) ? worker : { x: worker.seat.x, y: worker.seat.y + 0.2 }));
				else if (worker?.lounging) {
					const at = this.art(this.placeOf(worker));

					boxes.push({ from: { x: at.x - 9, y: at.y - 24 }, to: { x: at.x + 9, y: at.y + 2 }, inset: 0 });
					if (worker.homeSeat) boxes.push(atSeat({ x: worker.homeSeat.x, y: worker.homeSeat.y + 0.2 }));
				}
			}
		}
		return boxes.filter(Boolean);
	}

	drawBrackets(ctx, box, { linked = false } = {}) {
		const grow = linked ? 1 : Math.floor(this.time * 3) % 2;
		const color = linked ? PALETTE.y : PALETTE.t;
		const arm = linked ? 3 : 5;
		const [left, top] = [box.from.x + box.inset - grow, box.from.y + box.inset - grow];
		const [right, bottom] = [box.to.x - box.inset + grow, box.to.y - box.inset + grow];

		for (const [x, y, across, down] of [
			[left, top, 1, 1],
			[right, top, -1, 1],
			[left, bottom, 1, -1],
			[right, bottom, -1, -1],
		]) {
			rect(ctx, across > 0 ? x : x - arm + 1, y, arm, 1, color);
			rect(ctx, x, down > 0 ? y : y - arm + 1, 1, arm, color);
		}
	}

	// Each project's section as its hull shows it: where it runs, its color, and whether it's at work, asking, or idle
	sectionsOfHull() {
		return (this.layout.bays ?? []).map(room => {
			const bay = this.bays.find(({ name }) => name === room.name);
			const sessions = (bay?.sessions ?? []).map(key => this.workers.get(key)?.session).filter(Boolean);

			const housings = room.parts.map(part => ({ ...housingOf(part), top: part.hull.top, bottom: part.hull.bottom }));
			const character = bay?.character ?? room.character ?? {};

			return {
				name: room.name,
				short: room.short,
				housings,
				from: room.x,
				to: room.x + room.w,
				side: (room.hull.top && 'top') || (room.hull.bottom && 'bottom') || 'inner',
				hue: bay?.hue ?? null,
				idle: !sessions.length,
				working: sessions.some(({ status }) => status === 'working'),
				asking: sessions.some(session => this.needs(session) === 'asking'),
				// What its machine is made of, for the machinery it shows outside
				folders: character.folders,
				form: FORMS[cksum(`form|${room.name}`) % FORMS.length],
				own: Boolean(bay?.own),
				history: character,
				seed: seeded(room.name),
			};
		});
	}

	// A project's section is no room: the dark of the ship's insides around its machine, girders at its ends, ribs of
	// the hull across its back
	drawBayOfMachine(ctx, bay) {
		for (const part of bay.parts) {
			const [from, to] = [this.art(part), this.art({ x: part.x + part.w, y: part.y + part.d })];

			rect(ctx, from.x, from.y, to.x - from.x, to.y - from.y, '#080b11');
			for (let x = from.x + 6; x < to.x - 2; x += 10) rect(ctx, x, from.y, 1, to.y - from.y, '#0e121a');
			for (let y = from.y + 7; y < to.y; y += 14) rect(ctx, from.x, y, to.x - from.x, 1, '#0e121a');
		}

		const [top, bottom] = [this.art({ x: 0, y: bay.y }).y, this.art({ x: 0, y: bay.y + bay.d }).y];

		for (const x of [this.art({ x: bay.x, y: 0 }).x, this.art({ x: bay.x + bay.w, y: 0 }).x - 3]) {
			rect(ctx, x, top, 3, bottom - top, PALETTE.k);
			rect(ctx, x + 1, top, 1, bottom - top, PALETTE.m);
			for (let y = top + 4; y < bottom; y += 8) rect(ctx, x, y, 3, 1, PALETTE.d);
		}
	}

	// A project's machine on its deck, sockets lit where its workers are jacked in; how it runs from how its sessions
	// are doing
	machineParts(ctx, bay) {
		const sessions = bay.sessions.map(key => this.workers.get(key)?.session).filter(Boolean);
		const state =
			(sessions.some(({ status }) => status === 'working') && 'working') || (sessions.length ? 'ready' : 'idle');
		const asking = sessions.some(session => this.needs(session) === 'asking');
		const form = FORMS[cksum(`form|${bay.name}`) % FORMS.length];
		const tested = Ship.worstVerdict(sessions);
		const verdict = VERDICT_COLORS[tested];
		const checkouts = this.repos.filter(({ project }) => project === bay.name);
		const pressure = checkouts.reduce((sum, { unpushed = 0 }) => sum + unpushed, 0);
		const changed = checkouts.reduce((sum, { changed: count = 0 }) => sum + count, 0);
		const pullRequest = checkouts.find(({ pullRequest: pr }) => pr?.state === 'OPEN')?.pullRequest;
		const character = this.bays.find(({ name }) => name === bay.name)?.character ?? bay.character ?? {};
		const own = this.bays.find(({ name }) => name === bay.name)?.own ?? bay.own;
		// A socket for each of its sessions, alternately down its left and its right, lit while that one's grey is at
		// its terminal on the bridge, wired in
		const count = bay.sessions.length;
		const decks = bay.parts.map(part => {
			const housing = housingOf(part);
			const sockets = {
				left: Array(Math.max(1, Math.ceil(count / 2))).fill(false),
				right: Array(Math.max(1, Math.floor(count / 2))).fill(false),
			};

			bay.sessions.forEach((key, index) => {
				if (this.wired(this.workers.get(key))) (index % 2 ? sockets.right : sockets.left)[Math.floor(index / 2)] = true;
			});

			return { part, housing, sockets, upper: part.hull.top };
		});

		// Where its sockets are, kept from the last frame for the cables drawn before it
		bay.built ??= [];

		return [
			...decks.map(({ part, housing, sockets, upper }, deck) => ({
				y: housing.floor + SPOT_LAYER.housing,
				draw: () => {
					// Its name over it: on a top deck, inside the hull under its ceiling, the machine lowered to clear it
					const ceiling = this.art({ x: 0, y: part.y + 0.3 }).y;

					if (deck === 0)
						this.labels.push({
							text: own ? `${bay.name} core` : bay.name,
							at: { x: this.art({ x: housing.middle, y: 0 }).x, y: upper ? ceiling + NAME_INSIDE : ceiling },
							color: bay.hue === null ? PALETTE.w : ink(bay.hue, 60, 74),
							align: 'center',
							size: 1,
							lift: upper ? 0 : 4,
							width: housing.w * UNIT.x + 8,
						});
					// The ship's own works its core, unlike any project's machine
					bay.built[deck] = (own ? drawCore : drawHousing)(ctx, point => this.art(point), housing, {
						top: upper ? ceiling + NAME_ROOM : ceiling,
						form,
						hue: bay.hue,
						state,
						asking,
						time: this.time,
						seed: seeded(bay.name),
						upper,
						folders: character.folders,
						history: character,
						changed,
						pullRequest,
						sockets,
						verdict,
						tested,
						smoke: smokeOf(failingFor(sessions, Date.now())),
						pressure,
						fed: this.fed?.get(bay.name) ?? [],
					});
					// On more than one engine, a light in each one's color by its name
					if (deck === 0 && bay.engines.length > 1) {
						const top = this.art({ x: housing.middle, y: part.y + 0.3 });

						bay.engines.forEach(({ hue }, index) => {
							const x = Math.round(top.x - bay.engines.length * 3.5 + index * 7);

							rect(ctx, x, top.y + 1, 6, 5, PALETTE.k);
							rect(ctx, x + 1, top.y + 2, 4, 3, hsl(hue ?? 215, 75, 66));
						});
					}
				},
			})),
		];
	}

	// The ship's core alive through its whole frame: the hull's inner rim, back and belly, lit softly in its color,
	// breathing, brighter while it's worked on; and while it is, now and then a small crackle on the rim
	drawCoreCharge(ctx) {
		const bay = this.bays.find(({ own }) => own);
		const { building } = this.layout;

		if (!bay || !building) return;

		const sessions = bay.sessions.map(key => this.workers.get(key)?.session).filter(Boolean);
		const state =
			(sessions.some(({ status }) => status === 'working') && 'working') || (sessions.length ? 'ready' : 'idle');
		const hue = bay.hue ?? 200;
		const [left, right] = [this.art({ x: building.left, y: 0 }).x + 2, this.art({ x: building.right, y: 0 }).x - 2];
		const [top, bottom] = [this.art({ x: 0, y: building.top }).y + 1, this.art({ x: 0, y: building.bottom }).y - 1];
		const strength = { working: 0.22, ready: 0.13, idle: 0.07 }[state] * (0.8 + 0.2 * Math.sin(this.time * 1.4));

		// Its glow off the rim, fading inward
		for (let depth = 0; depth < 4; depth++) {
			ctx.globalAlpha = strength * (1 - depth / 4);
			rect(ctx, left, top + depth, right - left, 1, hsl(hue, 85, 60));
			rect(ctx, left, bottom - depth, right - left, 1, hsl(hue, 85, 60));
		}
		ctx.globalAlpha = 1;
		if (state !== 'working') return;

		// A crackle, now and then: a few pixels flickering either side of the rim, where picked from the moment
		const moment = Math.floor(this.time * 10);
		const pick = what => seeded(`crackle|${moment}|${what}`);

		if (pick('on') > 0.08) return;

		const x = left + Math.round(pick('x') * (right - left));
		const rim = pick('rim') < 0.5 ? top : bottom;
		const inward = rim === top ? 1 : -1;

		for (let step = 0; step < 4; step++) {
			const y = rim + inward * (step % 2 ? 2 : 0);

			ctx.globalAlpha = 0.45;
			rect(ctx, x + step * 2 - 1, y - 1, 3, 3, hsl(hue, 90, 62));
			ctx.globalAlpha = 1;
			rect(ctx, x + step * 2, y, 1, 1, '#ffffff');
		}
	}

	// A grey at its terminal on the bridge, so wired into its project's machine
	wired(worker) {
		return Boolean(worker?.seat && worker.room === this.bridge && !worker.lounging && !this.walking(worker));
	}

	// Where each project's conduit runs, in art pixels: from its islands on the bridge out through the bridge's aft wall,
	// along its own lane under the spine to its machine, thicker the more of its sessions are at their desks (dark, and
	// as thin as it goes, with none); lanes far enough
	// apart that the heaviest don't touch, each with its own riser up the bridge's aft wall, so no two run over each
	// other
	conduitsOf() {
		const conduits = new Map();

		if (!this.layout.halls.length || !this.bridge) {
			this.conduits = null;

			return conduits;
		}

		const wall = this.art({ x: this.bridge.x, y: 0 }).x;
		const wired = this.bays
			.map(bay => ({
				bay,
				machine: bay.built?.[0],
				workers: bay.sessions.map(key => this.workers.get(key)).filter(worker => this.wired(worker)),
			}))
			// Every island stays wired to its project's machine, whether anyone's at it now or not; and its short-lived
			// spot, which has no island
			.filter(
				({ bay, machine }) =>
					machine &&
					[...(this.bridge.islands ?? []), ...(this.bridge.spots ?? [])].some(({ name }) => name === bay.name),
			);
		// The machine's own sessions at their islands and on their spot, by engine and place: a dataline from each
		// engine's reactor to each of its places with any of them there
		const homes = this.bridge.home ?? [];
		const floored = [...this.workers.values()].filter(worker => homeOf(worker) && this.wired(worker));
		const feeding = homes.flatMap(place =>
			this.engines
				.filter(({ key }) => floored.some(worker => worker.session.engine.key === key && homeOf(worker) === place.key))
				.map(engine => ({ engine, place })),
		);
		// The same as last frame's while the layout, the machines' places and who's wired in stand
		const key = [
			...wired.map(({ bay, machine: { from, to, top, floor, socket }, workers }) =>
				[bay.name, from, to, top, floor, socket(1, 0).y, ...workers.map(({ session }) => session.key)].join(':'),
			),
			...floored.map(worker => `floor:${homeOf(worker)}:${worker.session.key}`),
			...homes.map(({ x, y, w }) => `${x}:${y}:${w}`),
		].join('|');

		if (this.conduits?.layout === this.layout && this.conduits.key === key) return this.conduits.map;
		// Each its own lane along its level's spine, nearer the machines the nearer its machine is to the bridge: those
		// over the spine from the top lane down, those under it from the bottom up, so no conduit's drop into its
		// machine crosses a longer one running on past it
		const lanes = new Map();

		for (const hall of new Set(wired.map(({ bay }) => bay.lane))) {
			const spine = this.art({ x: 0, y: hall }).y;
			const inHall = wired.filter(({ bay }) => bay.lane === hall).sort((a, b) => b.machine.to - a.machine.to);
			const over = inHall.filter(({ machine }) => machine.floor <= spine);
			const under = inHall.filter(({ machine }) => machine.floor > spine);

			over.forEach(({ bay }, index) => lanes.set(bay.name, index));
			under.forEach(({ bay }, index) => lanes.set(bay.name, inHall.length - 1 - index));
		}

		// Each lane's height along its hall, in art pixels: from the hall's top down, a cable's width apart by their
		// thicknesses, and pressed closer when there are more than the hall is tall for, never out into the rooms either
		// side of it
		const trays = new Map();

		for (const room of this.layout.halls ?? []) {
			const inHall = wired
				.filter(({ bay }) => Math.abs(bay.lane - room.lane) < 1e-6)
				.sort((a, b) => lanes.get(a.bay.name) - lanes.get(b.bay.name));
			const weights = inHall.map(({ workers }) => cableWeight(workers.length));
			const steps = weights.slice(1).map((weight, index) => cableStep(weights[index], weight));
			const [top, bottom] = [
				this.art({ x: 0, y: room.y }).y + HALL_TRAY_IN,
				this.art({ x: 0, y: room.y + room.d }).y - HALL_TRAY_IN,
			];
			const first = top + Math.ceil((weights[0] ?? 1) / 2);
			const fits = Math.max(0, bottom - Math.floor((weights.at(-1) ?? 1) / 2) - first);
			const total = steps.reduce((sum, step) => sum + step, 0);
			const squeeze = total > fits ? fits / total : 1;
			let at = first;

			inHall.forEach(({ bay }, index) => {
				if (index) at += steps[index - 1] * squeeze;
				trays.set(bay.name, Math.round(at));
			});
		}

		const routes = wired.map(({ bay, machine, workers }) => {
			const lane = lanes.get(bay.name);
			const tray = trays.get(bay.name) ?? this.art({ x: 0, y: bay.lane }).y - 9 + lane * 8;
			// Into its sides at the end nearer the spine: by its foot when the spine runs under it, by its top socket
			// when over it, so nothing climbs the machine's whole height to reach it
			const height = tray > (machine.top + machine.floor) / 2 ? machine.floor - 3 : machine.socket(1, 0).y;
			const exit = { x: machine.to, y: height };

			return {
				bay,
				color: wireColor(bay.hue, workers.length > 0),
				working: workers.some(({ session }) => session.status === 'working'),
				weight: cableWeight(workers.length),
				seed: seeded(bay.name) * TAU,
				tray,
				entry: { x: machine.from - 1, y: height },
				exit,
				out: { x: exit.x + 4 + (lane % 3) * 2, y: exit.y },
				plates: [
					...(this.bridge.islands ?? [])
						.filter(({ name }) => name === bay.name)
						.map(island => ({ island, at: this.underIsland(island, 0.15) })),
					// Its short-lived spot's, along the floor before their laptops, as the machine's own dataline runs
					...(this.bridge.spots ?? [])
						.filter(({ name }) => name === bay.name)
						.map(spot => ({ island: spot, spot: true, at: this.beforeSpot(spot) })),
				],
			};
		});
		// Each dataline's plate: under an island's console as a conduit's is, or along the floor just before the spot's
		// laptops, from the place's aft end; each engine's a little below the last's
		const lines = feeding.map(({ engine, place }, index) => {
			const workers = floored.filter(
				worker => worker.session.engine.key === engine.key && homeOf(worker) === place.key,
			);
			const nth = feeding.filter(each => each.place === place).findIndex(each => each.engine === engine);
			const front = place.floor ? this.beforeSpot(place) : this.underIsland(place, 0.15);

			return {
				engine,
				place,
				index,
				workers,
				color: hsl(engine.hue ?? 215, 50, 58),
				working: workers.some(({ session }) => session.status === 'working'),
				weight: 1,
				seed: seeded(`floor:${engine.key}:${place.key}`) * TAU,
				plate: { island: place, spot: place.floor, at: { x: front.x, y: front.y + nth * 2 } },
			};
		});
		// Each island's run height first, which the risers' order is weighed with
		const plates = [
			...routes.flatMap(({ bay, plates: own, weight }) => own.map(plate => ({ plate, weight, group: bay.name }))),
			...lines.map(({ engine, place, plate, weight }) => ({
				plate,
				weight,
				group: `floor:${engine.key}:${place.key}`,
			})),
		];
		const runs = runsFor(plates.map(({ plate, weight, group }) => ({ ...plate.at, weight, group })));

		plates.forEach(({ plate }, index) => (plate.run = runs[index]));

		const order = this.riserOrder(routes, wall);
		const { lounge } = this;
		const risers = risersFor(wall, lounge?.count ? this.art({ x: lounge.x, y: 0 }).x : null, [
			...order.map(({ weight }) => weight),
			...lines.map(({ weight }) => weight),
		]);

		order.forEach((route, index) => conduits.set(route.bay.name, { ...route, riser: risers[index] }));

		// Out of the reactor's side, across to the engine bay's inner wall, down it to the bottom of the first hall, along
		// it to the line's own riser up the bridge's aft wall, and under its island or along the floor before its spot's
		// laptops
		const hall = this.layout.halls[0];
		const { gap } = this.trunk();

		this.conduits = {
			layout: this.layout,
			key,
			map: conduits,
			lines: lines.map(line => {
				const reactor = this.art(line.engine.reactor);
				const core = { x: reactor.x + REACTOR_SIDE, y: reactor.y - 11 };
				const trunk = gap.right - 2 - line.index * 2;
				const tray = this.art({ x: 0, y: hall.y + hall.d }).y - HALL_TRAY_IN - line.index * 3;
				const cable = { riser: risers[order.length + line.index], tray, plates: [line.plate] };
				const toSpot = [...this.conduitTo(cable, line.plate)].reverse();
				const end = this.plateEnd(line.plate).x;

				return {
					...line,
					...cable,
					points: [core, { x: trunk, y: core.y }, { x: trunk, y: tray }, ...toSpot, { x: end, y: line.plate.at.y }],
				};
			}),
		};

		return conduits;
	}

	// The order of the conduits' risers along the bridge's aft wall that crosses fewest of their runs: every order tried
	// while there are few, worked out again only when the conduits or where they go change
	riserOrder(routes, wall) {
		const key = routes
			.map(({ bay, weight, tray, out, plates }) =>
				[bay.name, weight, tray, out.x, out.y, ...plates.map(({ at }) => `${at.x},${at.y}`)].join(':'),
			)
			.join('|');

		if (this.risers?.key === key)
			return this.risers.names.map(name => routes.find(({ bay }) => bay.name === name)).filter(Boolean);

		// Its stretches' bounds, as far out as any two can be and still touch, so two far apart are passed over at once
		const boxed = laid => {
			const xs = [...laid.across.flatMap(({ from, to }) => [from, to]), ...laid.down.map(({ x }) => x)];
			const ys = [...laid.across.map(({ y }) => y), ...laid.down.flatMap(({ from, to }) => [from, to])];
			const reach = laid.weight / 2 + RISER_GAP + 1 + 5 / 2;

			return {
				...laid,
				box: {
					left: Math.min(...xs) - reach,
					right: Math.max(...xs) + reach,
					top: Math.min(...ys) - reach,
					bottom: Math.max(...ys) + reach,
				},
			};
		};
		const runs = (route, x) =>
			boxed({
				weight: route.weight,
				across: [
					...route.plates.map(({ at, run = at.y }) => ({ y: run, from: Math.min(x, at.x), to: Math.max(x, at.x) })),
					{ y: route.tray, from: Math.min(x, route.out.x), to: Math.max(x, route.out.x) },
				],
				down: [
					...route.plates.map(({ at }) => ({ x, from: Math.min(at.y, route.tray), to: Math.max(at.y, route.tray) })),
					{ x: route.out.x, from: Math.min(route.tray, route.exit.y), to: Math.max(route.tray, route.exit.y) },
				],
			});
		// What two conduits laid at their risers cost: each crossing of one's run by the other's riser, and each stretch
		// the two lie along one line, or near enough that their outlines meet, as three (worse than a crossing: one hides
		// the other)
		const between = (a, b) => {
			if (a.box.right < b.box.left || b.box.right < a.box.left || a.box.bottom < b.box.top || b.box.bottom < a.box.top)
				return 0;

			let count = 0;

			for (const [flats, uprights] of [
				[a.across, b.down],
				[b.across, a.down],
			])
				for (const flat of flats)
					for (const upright of uprights)
						if (flat.y > upright.from && flat.y < upright.to && upright.x > flat.from && upright.x < flat.to) count++;
			for (const flat of a.across)
				for (const also of b.across)
					if (
						Math.abs(flat.y - also.y) < (a.weight + b.weight) / 2 + RISER_GAP + 1 &&
						Math.min(flat.to, also.to) > Math.max(flat.from, also.from) + 2
					)
						count += 3;

			return count;
		};
		const crossings = ordered => {
			const at = risersFor(
				wall,
				null,
				ordered.map(({ weight }) => weight),
			);
			const laid = ordered.map((route, index) => runs(route, at[index]));
			let count = 0;

			for (let one = 0; one < laid.length; one++)
				for (let other = one + 1; other < laid.length; other++) count += between(laid[one], laid[other]);

			return count;
		};
		const permutations = list =>
			list.length <= 1
				? [list]
				: list.flatMap((first, index) =>
						permutations([...list.slice(0, index), ...list.slice(index + 1)]).map(rest => [first, ...rest]),
					);
		// Too many to try every order: the trays nearest the bridge's rows first, then any two swapped while that does
		// better, a few passes at most
		// Each laid at the risers' places as the first order has them (near enough, their weights alike), so a swap only
		// changes what the two swapped cost with the rest
		const swapped = start => {
			const ordered = [...start];
			const at = risersFor(
				wall,
				null,
				ordered.map(({ weight }) => weight),
			);
			const laid = new Map(ordered.map(route => [route, at.map(x => runs(route, x))]));
			const cost = (route, slot, also, alsoSlot) => between(laid.get(route)[slot], laid.get(also)[alsoSlot]);

			for (let pass = 0, better = true; better && pass < SWAP_PASSES; pass++) {
				better = false;
				for (let one = 0; one < ordered.length - 1; one++)
					for (let other = one + 1; other < ordered.length; other++) {
						const [a, b] = [ordered[one], ordered[other]];
						let change = cost(b, one, a, other) - cost(a, one, b, other);

						for (const [slot, route] of ordered.entries())
							if (slot !== one && slot !== other)
								change +=
									cost(b, one, route, slot) +
									cost(a, other, route, slot) -
									cost(a, one, route, slot) -
									cost(b, other, route, slot);
						if (change < 0) {
							[ordered[one], ordered[other]] = [b, a];
							better = true;
						}
					}
			}

			return ordered;
		};
		// Then each taken out and put back wherever does better, while one does: a swap moves two at once, and can't
		// carry one riser past several others to where it crosses nothing. Each laid at each riser's place once, and what
		// two cost where they are kept, so trying an order is only adding up
		const moved = start => {
			const at = risersFor(
				wall,
				null,
				start.map(({ weight }) => weight),
			);
			const size = start.length;
			const laid = start.map(route => at.map(x => runs(route, x)));
			const nth = new Map(start.map((route, index) => [route, index]));
			const pairs = new Map();
			const pair = (a, slot, b, other) => {
				const [one, two] = [nth.get(a), nth.get(b)];
				const key = ((one * size + slot) * size + two) * size + other;

				if (!pairs.has(key)) pairs.set(key, between(laid[one][slot], laid[two][other]));

				return pairs.get(key);
			};
			const cost = ordered => {
				let count = 0;

				for (let one = 0; one < ordered.length; one++)
					for (let other = one + 1; other < ordered.length; other++)
						count += pair(ordered[one], one, ordered[other], other);

				return count;
			};
			let ordered = start;
			let count = cost(ordered);

			for (let pass = 0, better = count > 0; better && pass < SWAP_PASSES; pass++) {
				better = false;
				for (let from = 0; from < ordered.length; from++)
					for (let to = 0; to < ordered.length; to++) {
						if (to === from) continue;

						const rest = ordered.filter((_, index) => index !== from);
						const tried = [...rest.slice(0, to), ordered[from], ...rest.slice(to)];
						const trying = cost(tried);

						if (trying < count) [ordered, count, better] = [tried, trying, true];
					}
			}

			return ordered;
		};
		const best =
			routes.length <= 6
				? permutations(routes).reduce(
						(found, ordered) => {
							const count = crossings(ordered);

							return count < found.count ? { ordered, count } : found;
						},
						{ ordered: routes, count: Infinity },
					).ordered
				: moved(swapped([...routes].sort((a, b) => a.tray - b.tray)));

		this.risers = { key, names: best.map(({ bay }) => bay.name) };

		return best;
	}

	// The projects' conduits, a pulse riding each while any of its sessions works: each drawn as one line from its
	// project's machine, along its lane, up its riser and along its row to its island, so its corners join and its color
	// holds the whole way. The selected project's is edged in white, which shows on any project's color, and laid over the rest
	drawTerminalCables(ctx) {
		// None for a frame while a changed layout's machines are first measured: the last drawn stay meanwhile, only that
		// long, so a ship left with none isn't left with conduits joined to nothing
		if (!this.cables.size && this.cablesDrawn?.size) {
			this.cablesGoneAt ??= this.time;
			if (this.time - this.cablesGoneAt < CABLE_HOLD_SECONDS) {
				this.drawWires(ctx, [...this.cablesDrawn.values()].flat());

				return;
			}
			this.cablesDrawn = new Map();
		}
		this.cablesGoneAt = null;

		const now = new Map();

		for (const [name, cable] of this.cables) {
			const { color, weight, working, seed, tray, exit, out, plates } = cable;
			const style = { color, weight, seed, lit: name === this.selectedProject };
			const machine = [{ x: out.x, y: tray }, out, exit];
			const busy = island =>
				working && (island?.keys ?? []).some(key => this.workers.get(key)?.session.status === 'working');

			// From the island, so its pulse runs toward the machine as it always has; only from an island where a session
			// is at work, so which of its islands is busy can be seen
			now.set(
				name,
				plates.map(plate => ({
					style: { ...style, working: busy(plate.island) },
					points: [this.plateEnd(plate), ...this.conduitTo(cable, plate), ...machine],
				})),
			);
		}

		// The layout changed: each conduit laid anew fades from where it ran to where it runs now, one gone fades out
		if (this.cablesDrawn && this.cablesDrawnFor !== this.cables) {
			this.cablesBefore = { drawn: this.cablesDrawn, at: this.time };
			this.cablesDrawnFor = this.cables;
		}
		this.cablesDrawnFor ??= this.cables;

		const fading = this.cablesBefore && (this.time - this.cablesBefore.at) / CABLE_FADE_SECONDS;
		const route = paths =>
			JSON.stringify(paths?.map(({ points }) => points.map(({ x, y }) => [Math.round(x), Math.round(y)])));
		const draw = (paths, alpha) => {
			ctx.globalAlpha = alpha;
			this.drawWires(ctx, paths);
			ctx.globalAlpha = 1;
		};

		const drawNow = (name, paths) => {
			const was = fading < 1 && this.cablesBefore.drawn.get(name);

			if (was && route(was) !== route(paths)) {
				draw(was, 1 - fading);
				draw(paths, fading);
			} else draw(paths, fading < 1 && !was ? fading : 1);
		};

		for (const [name, paths] of now) if (name !== this.selectedProject) drawNow(name, paths);
		if (fading < 1) for (const [name, was] of this.cablesBefore.drawn) if (!now.has(name)) draw(was, 1 - fading);
		this.cablesDrawn = now;
		this.drawWires(
			ctx,
			(this.datalines ?? []).map(({ points, color, weight, seed, working }) => ({
				points,
				style: { color, weight, seed, working },
			})),
		);
		if (now.has(this.selectedProject)) drawNow(this.selectedProject, now.get(this.selectedProject));
	}

	// Wires along axis-aligned points ({ points, style }), each with a pulse running it from its first point to its last
	// while `working`: every outline, then every wire's color, then every pulse, so where wires share a stretch they
	// merge into one, no outline cutting across another's join and no wire laid over another's pulse
	drawWires(ctx, paths) {
		for (const outline of [true, false])
			for (const { points, style } of paths) this.drawWireBody(ctx, points, style, outline);
		for (const { points, style } of paths) this.drawPulse(ctx, points, style);
	}

	drawWireBody(ctx, points, { color, weight = 1, lit = false }, outline) {
		const half = Math.floor(weight / 2);
		const [shade, grow] = outline ? [lit ? PALETTE.W : PALETTE.k, 1] : [color, 0];

		for (let at = 1; at < points.length; at++) {
			const [from, to] = [points[at - 1], points[at]];
			const [x, y] = [
				Math.round(Math.min(from.x, to.x)) - half - grow,
				Math.round(Math.min(from.y, to.y)) - half - grow,
			];

			rect(
				ctx,
				x,
				y,
				Math.round(Math.abs(to.x - from.x)) + weight + grow * 2,
				Math.round(Math.abs(to.y - from.y)) + weight + grow * 2,
				shade,
			);
		}
	}

	drawPulse(ctx, points, { working, seed, weight = 1 }) {
		if (!working) return;

		const half = Math.floor(weight / 2);
		let length = 0;

		for (let at = 1; at < points.length; at++)
			length += Math.abs(points[at].x - points[at - 1].x) + Math.abs(points[at].y - points[at - 1].y);

		let left = (((this.time * 60 + seed * 40) % length) + length) % length;

		for (let at = 1; at < points.length; at++) {
			const [from, to] = [points[at - 1], points[at]];
			const span = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);

			if (left <= span) {
				const t = span ? left / span : 0;

				rect(
					ctx,
					Math.round(from.x + (to.x - from.x) * t) - half,
					Math.round(from.y + (to.y - from.y) * t) - half,
					Math.max(2, weight),
					Math.max(2, weight),
					PALETTE.W,
				);
				return;
			}
			left -= span;
		}
	}

	bayHits(bay) {
		const middle = this.screen({ x: bay.x + bay.w / 2, y: bay.y + bay.d / 2 });

		this.hits.push({ ...middle, area: this.area(bay), kind: 'bay', bay });
	}

	// The worker at its seat, the console's front hiding its legs
	workerParts(ctx, worker) {
		const { session, seat } = worker;
		const facility = facilityOf(session.tool);
		const working = session.status === 'working';
		const screen = screenOf(session);

		// Walking, over everything; but behind what stands in front of it, sorted in among that by depth so it hides it,
		// and behind a console it's on its way to or from a seat at, as those sat there are
		const walkingDepth = () => {
			// One still sinking where it stood hides those stepping back from it as much as one standing
			const sinking = [...(this.islandsShown?.values() ?? [])].filter(({ moving, rise }) => moving && rise > 0);
			const island =
				this.bridge && islandAt({ ...this.bridge, islands: [...sinking, ...(this.bridge.islands ?? [])] }, worker);

			if (island) return island.y - BEHIND_CONSOLE;

			return this.behindFurniture(worker, this.furniture(), GREY_SIZE) ? worker.y : OVER_LAYER.greyWalking;
		};
		const walker = this.walking(worker) ? [{ y: walkingDepth(), draw: () => this.drawWorker(ctx, worker) }] : [];

		// Crumbled to dust, it holds its seat until its heap is sucked up: its terminal switched off, nothing else of it
		if (worker.ashedAt !== undefined) {
			if (worker.lounging) return this.homeSeatParts(ctx, worker);
			if (seat.floor) return [];

			const desk = this.deskOn(seat);

			if (desk.gone) return [];

			const dark = {
				screen: { ...screen, kind: 'off' },
				time: this.time,
				seed: worker.seed,
			};

			return [
				{
					y: desk.y + SEAT_LAYER.console,
					draw: () => this.drawRisingSeat(ctx, desk.at, dark, seat.island?.key, this.seatRise(worker)),
				},
			];
		}
		if (worker.lounging)
			return [...(walker.length ? walker : this.loungerParts(ctx, worker)), ...this.homeSeatParts(ctx, worker)];
		const desk = this.deskOn(seat, this.seatRise(worker));
		const { at } = desk;
		const floor = onSpot(worker) && !walker.length && this.art(this.placeOf(worker));
		const laptop = floor && { x: floor.x - LAPTOP_ASIDE, y: floor.y };
		// Its terminal says what it's at, or what needs you, in place of a badge over its head: news while there's
		// something new it hasn't been looked at for
		const status = !working && this.needs(session) === 'unread' ? { ...screen, kind: 'news' } : screen;

		this.hits.push({
			...this.toScreen(laptop ? { x: laptop.x, y: laptop.y - 5 } : { x: at.x - 7, y: at.y - 21 }),
			r: (laptop ? 6 : 8) * this.camera.zoom,
			kind: 'monitor',
			worker,
		});

		return [
			...walker,
			...(!walker.length && !floor
				? [{ y: seat.y + SEAT_LAYER.sitter, draw: () => this.drawSitter(ctx, worker, at) }]
				: []),
			// Sat cross-legged on the floor past the desk's end, its laptop between it and the desk, plugged by a cord along
			// the floor into a socket on the desk's end; the cord under whoever sits between
			...(floor
				? [
						{ y: seat.y + SEAT_LAYER.cord, draw: () => this.drawLaptopCord(ctx, worker, laptop) },
						{
							y: seat.y + SEAT_LAYER.onDesk,
							draw: () => {
								this.drawWorker(ctx, worker);
								drawLaptop(ctx, laptop, { screen: status, time: this.time, seed: worker.seed });
							},
						},
					]
				: []),
			// What stands on its desk or is pinned over it, once the desk stands
			...(desk.up ? this.smallGreyParts(ctx, worker) : []),
			...this.watcherParts(ctx, worker),
			...(desk.up && (drinkOf(session) || this.serving(worker)) && !walker.length
				? [{ y: seat.y + SEAT_LAYER.onDesk, draw: () => this.drawPick(ctx, worker, at) }]
				: []),
			...(desk.up && spentDrinkOf(session) && !this.serving(worker)
				? [
						{
							y: seat.y + SEAT_LAYER.onDesk,
							draw: () => this.drawSpentDrink(ctx, spentDrinkOf(session), at, paperOf(session)),
						},
					]
				: []),
			{
				y: seat.y + SEAT_LAYER.pins,
				draw: () => {
					const pins = desk.up ? Math.min(4, session.talk?.open ?? 0) : 0;

					for (let pin = 0; pin < pins; pin++) {
						rect(ctx, at.x - 15 + pin * 3, at.y - 30, 2, 2, PALETTE.r);
						rect(ctx, at.x - 15 + pin * 3, at.y - 28, 1, 1, PALETTE.w);
					}
					if (this.spoke(session, 'Claude'))
						this.drawSpeech(
							ctx,
							{ x: worker.headX ?? at.x, y: (worker.top ?? at.y) - 2 },
							session,
							this.needs(session) ? -1 : 1,
						);
				},
			},
			...(seat.floor || desk.gone
				? []
				: [
						{
							y: desk.y + SEAT_LAYER.console,
							draw: () => {
								this.drawRisingSeat(
									ctx,
									at,
									{
										screen: status,
										time: this.time,
										seed: worker.seed,
										todos: session.todos,
										pending: this.pendingOf(session),
										frost: cacheCold(session),
										antenna: this.antennaOf(session),
										antennaLit: this.litOf('antenna', session),
									},
									seat.island?.key,
									this.seatRise(worker),
								);
								if (!desk.up) return;
								if (session.arcade) drawJoystick(ctx, at, { working, time: this.time, seed: worker.seed });
								if (working && session.tool && worker.opacity >= 1) this.drawActivity(ctx, worker, facility, at);
								if (working && session.tool && !walker.length && worker.opacity >= 1) this.drawTyping(ctx, worker, at);
								if (worker.opacity >= 1) this.drawInstruments(ctx, worker, at);
							},
						},
					]),
		];
	}

	// A short-lived session's laptop cord: out of the laptop's side and down along the floor into its project's conduit,
	// or the machine's own into its engine's dataline, plugged in there in the line's color
	drawLaptopCord(ctx, worker, laptop) {
		const line = this.feedOf(worker);

		if (!line) return;

		const x = laptop.x - 6;
		const [top, bottom] = [laptop.y - 1, line.y];

		rect(ctx, x - 1, Math.min(top, bottom) - 1, 3, Math.abs(bottom - top) + 3, PALETTE.k);
		rect(ctx, x, Math.min(top, bottom), 1, Math.abs(bottom - top) + 1, PALETTE.m);
		rect(ctx, x - 1, bottom - 1, 3, 3, PALETTE.k);
		rect(ctx, x, bottom, 1, 1, Math.floor(this.time * 2 + (worker.seed ?? 0)) % 2 ? line.color : PALETTE.m);
	}

	// What a grey on a short-lived spot is plugged into, and the height it runs at before the laptops: its project's
	// conduit, or the machine's own its engine's dataline
	feedOf(worker) {
		const { spot } = worker.seat ?? {};

		if (!spot) return null;
		if (!spot.name) {
			const line = this.datalineOf(worker);

			return line && { color: line.color, y: line.plate.at.y };
		}

		const cable = this.cables?.get(spot.name);
		const plate = cable?.plates.find(({ island }) => island.key === spot.key);

		return plate && { color: cable.color, y: plate.at.y };
	}

	// The bridge: each project's island, its console striped in the project's color and pressable as the project; the
	// shipping bay's log and the materializer pressable
	bridgeParts(ctx, art, label) {
		const bridge = this.bridge;
		const islands = this.islandsNow().map(island => ({
			y: island.y + SEAT_LAYER.island,
			draw: () => {
				const from = this.art({ x: island.x, y: island.y + 0.2 });
				const to = this.art({ x: island.x + island.w, y: 0 });
				// Risen out of the floor as far as it has: sunk below it and cut off at it
				const sunk = Math.round((1 - Math.min(1, island.rise ?? 2)) * CONSOLE_TALL);

				if (sunk >= CONSOLE_TALL) return;
				ctx.save();
				ctx.beginPath();
				ctx.rect(from.x - 4, from.y - CONSOLE_TALL - 2, to.x - from.x + 8, CONSOLE_TALL + 6);
				ctx.clip();
				drawIsland(ctx, { from: from.x, to: to.x, y: from.y + sunk });
				ctx.restore();
				if (sunk > 0) return;

				const bay = this.bays.find(({ name }) => name === island.name);

				// Beneath anything on it, over the bridge itself
				if (bay)
					this.hits.push({
						area: this.area({ x: island.x, y: island.y - 0.8, w: island.w, d: 1 }),
						r: ISLAND_HIT,
						kind: 'bay',
						bay,
					});
			},
		}));

		if (this.layout.materializer) {
			const cloner = this.art(clonerAt(this.layout.materializer));

			this.hits.push({ ...this.toScreen({ x: cloner.x, y: cloner.y - 14 }), r: 12 * this.camera.zoom, kind: 'cloner' });
			if (this.camera.zoom >= 4) label('new session', cloner, { color: PALETTE.t, align: 'center', size: 1, gap: 6 });
		}

		// The airlock, where invites are made and revoked
		this.hits.push({
			...this.toScreen(this.art({ x: this.airlock.x, y: bridge.y + (bridge.face ?? FACE) / 2 })),
			r: 9 * this.camera.zoom,
			kind: 'airlock',
		});

		// Where one is in the floor, or on its way under it, and where it's to rise: its outline, lit in its project's color
		const outlines = [...(this.islandsShown?.values() ?? [])]
			.filter(({ rise, moving }) => rise < 1 || moving)
			.flatMap(({ x, y, w, moving, rise, island }) => [
				...(rise < 1 ? [{ x, y, w, island, alpha: 0.9 }] : []),
				...(moving ? [{ x: island.x, y: island.y, w: island.w, island, alpha: 0.4 }] : []),
			])
			.map(({ x, y, w, island, alpha }) => ({
				y: FLOOR_LAYER,
				draw: () => {
					const from = this.art({ x, y: y + 0.2 });

					drawIslandOutline(
						ctx,
						{ from: from.x, to: this.art({ x: x + w, y: 0 }).x, y: from.y },
						{ hue: island.hue, alpha },
					);
				},
			}));

		return [
			...outlines,
			...islands,
			...drawBridge(ctx, art, label, bridge, {
				time: this.time,
				plans: Boolean(this.systems.get('tower')?.active),
				airlockOpen: this.airlockOpen,
				ship: this.own && { name: this.own.name, hue: this.own.hue },
			}),
		];
	}

	// Where an engine's thruster sits on the stern, in art pixels down: the engines spread evenly down the hull and
	// centered on it, a lone one at its middle, wherever their reactors stand inside
	thrusterAt(index) {
		const { top, bottom } = this.layout.building;

		return this.art({ x: 0, y: top + ((bottom - top) * (index + 0.5)) / Math.max(1, this.engines.length) }).y;
	}

	// The system in a system's room, as its own engine has it
	systemOf(room) {
		return this.engineSystems.get(`${room.engine}/${room.key}`);
	}

	// Each shared system in use lights a pathway from its room to each grey using it, packets running in the system's
	// color, laid over everything so it can be followed end to end: from the engine bay through the project's machine and
	// conduit to the grey's island; the web from the bridge's dish, plans from the nav table, other tools from the hold.
	drawPathways(ctx) {
		const sourceOf = (key, engine) =>
			({ tower: this.bridge, outpost: this.layout.hold })[key] ?? this.layout.systems[`${engine}/${key}`];
		const lanes = STREAM_LANES;

		if (this.layout.halls[0]?.lane === undefined) return;

		const paths = [];

		for (const worker of this.workers.values()) {
			const { seat } = worker;
			const stream = this.streamOf(worker);

			if (!seat || !stream) continue;

			const { facility, fade } = stream;
			const key = facility.startsWith('mcp:') ? 'uplink' : facility;
			const room =
				key === 'uplink'
					? this.rackRoom(facility, worker.session.engine.key)
					: sourceOf(key, worker.session.engine.key);

			if (!room) continue;

			const hue = accentOf(facility);
			// Each system's packets a set step from the others', so streams sharing a conduit take turns along it rather
			// than landing on each other
			const phase = Math.round((lanes.indexOf(key) * PACKET_GAP) / lanes.length);
			const style = { dim: hsl(hue, 30, 22), bright: hsl(hue, 70, 62), phase };

			// One of the machine's own is fed by its engine's dataline, not through any project
			const home = homeOf(worker) !== undefined;
			const dataline = home && this.datalineOf(worker);
			const cable = !home && this.cables?.get(this.bayOf(worker)?.name);
			const conduit = room.within?.kind === 'engineering' && cable;
			// Routed again only when where it runs from or to moves
			const inputs = [this.layout, seat, worker.room, facility, conduit, cable, dataline];
			const last = this.streamPaths.get(worker);
			const fromReactor = dataline && room.kind === 'system' && room.within?.kind === 'engineering';
			const route = () =>
				fromReactor
					? this.datalineRoute(worker, room, lanes.indexOf(key), dataline)
					: this.streamRoute(worker, room, lanes, key, conduit, cable || undefined);
			const routed = last?.inputs.every((input, index) => input === inputs[index]) ? last.routed : route();

			this.streamPaths.set(worker, { inputs, routed });
			for (const { track, ports } of routed) paths.push({ track, style, fade, ports });
		}
		// Every stream's line before any of their packets, so where several share a conduit, one's line doesn't hide
		// another's packets and all their colors run along it together
		for (const part of ['line', 'packets'])
			for (const { track, style, fade } of paths) {
				ctx.globalAlpha = fade;
				this.drawPath(ctx, track, style, part);
			}
		for (const { ports, style, fade } of paths)
			for (const port of ports) {
				ctx.globalAlpha = fade;
				rect(ctx, port.x - 1, port.y - 1, 3, 3, PALETTE.k);
				rect(ctx, port.x, port.y, 1, 1, style.bright);
			}
		ctx.globalAlpha = 1;
	}

	// Where the systems' streams leave the engine bay: a lane each up its inner wall (`nth` of STREAM_LANES), in art
	// pixels across
	trunkLane(nth) {
		const { gap, nths } = this.trunk();
		const rank = nths.indexOf(nth);

		return gap.left + 2 + Math.max(0, rank) * Math.max(1, Math.floor((gap.right - gap.left - 3) / nths.length));
	}

	// The gap between the bay's units and its inner wall the trunk runs in, in art pixels across, and the lanes in it:
	// the systems the bay has, in STREAM_LANES order
	trunk() {
		const { engineering, systems = {} } = this.layout;

		if (this.trunkOf?.layout === this.layout) return this.trunkOf;

		const rooms = [
			...Object.values(systems),
			...(this.layout.uplinks ? [{ ...this.layout.uplinks, key: 'uplink' }] : []),
		];
		const right = this.art({ x: engineering.x + engineering.w, y: 0 }).x;
		const left = rooms.length ? Math.max(...rooms.map(room => this.art({ x: room.x + room.w, y: 0 }).x)) : right - 8;
		const nths = [...new Set(rooms.map(({ key }) => STREAM_LANES.indexOf(key)).filter(nth => nth >= 0))].sort(
			(a, b) => a - b,
		);

		this.trunkOf = { layout: this.layout, gap: { left: Math.min(left, right - 6), right }, nths };

		return this.trunkOf;
	}

	// The channel those lanes run in, set into the engine bay's inner wall from its highest unit to the hall's conduits,
	// behind the units standing before it: always there, so a stream is seen to take it
	drawTrunk(ctx) {
		const systems = Object.values(this.layout.systems ?? {});

		if (!systems.length) return;

		const { gap } = this.trunk();
		const trays = [...(this.cables?.values() ?? [])].map(({ tray }) => tray);
		const top = Math.min(...systems.map(room => this.art(systemFootOf(room)).y)) - 2;
		const bottom = trays.length ? Math.max(...trays) + 2 : this.art({ x: 0, y: this.layout.halls[0].lane }).y;
		const [left, right] = [gap.left + 1, gap.right - 1];

		rect(ctx, left, top, right - left + 1, bottom - top, '#0a0e16');
		rect(ctx, left, top, 1, bottom - top, PALETTE.m);
		rect(ctx, right, top, 1, bottom - top, PALETTE.d);
	}

	// A worker's stream from its system, in art pixels: by way of its project's machine when `conduit`, its two halves
	streamRoute(worker, room, sources, key, conduit, cable = conduit) {
		const tech = room.kind === 'system' ? this.throughSystem(room) : null;
		const fed = tech ? [{ track: trackOf(tech.feed), ports: [tech.feed.at(-1)] }] : [];

		if (conduit) {
			const [into, out] = this.throughProject(worker, room, conduit, sources.indexOf(key), tech?.outlet);

			// Into the machine at its intake, and out of its outlet: through it, it lights up rather than being drawn over
			return [
				...fed,
				{ track: trackOf(this.clearOfLounge(into)), ports: [...(tech ? [tech.outlet] : []), into.at(-1)] },
				{ track: trackOf(out), ports: [out[0]] },
			];
		}

		const lane = this.layout.halls[0].lane;
		const start = key === 'tower' ? navAt(room) : { x: room.door.x, y: room.door.y };
		const offset = (sources.indexOf(key) - (sources.length - 1) / 2) * 0.09;
		// Not walked in behind the consoles to the seat, through the screens: to where its project's conduit leaves the aft
		// wall for its island, and along that conduit from there, into the island and along under it to the seat
		const plate = cable && this.plateOf(worker, cable.plates);
		const along = plate && [...this.conduitTo(cable, plate).slice(0, -1)].reverse();
		const end = along
			? { x: along[0].x / UNIT.x, y: along[0].y / UNIT.y }
			: { x: worker.seat.x - 0.4, y: worker.seat.y - 0.1 };
		const tail = along ? [...along.slice(1), ...this.seatTail(worker, plate)] : [];

		// From an engine-bay unit: straight across into its lane of the trunk, down it to the hall, and on from there
		if (tech && room.within?.kind === 'engineering') {
			const along = this.trunkLane(sources.indexOf(key));
			const hall = { x: along / UNIT.x, y: lane + offset };
			const onward = this.clearOfLounge(
				[hall, ...this.laneRoute(hall, null, end, worker.room, lane + offset)].map(point => this.art(point)),
			);

			return [
				...fed,
				{
					track: trackOf([
						tech.outlet,
						{ x: along, y: tech.outlet.y },
						{ x: along, y: onward[0].y },
						...onward.slice(1),
						...tail,
					]),
					ports: [tech.outlet],
				},
			];
		}
		const points = this.clearOfLounge(
			[start, ...this.laneRoute(start, room, end, worker.room, lane + offset)].map(point => this.art(point)),
		);

		if (tech)
			return [
				...fed,
				{
					track: trackOf([tech.outlet, { x: points[0].x, y: tech.outlet.y }, ...points, ...tail]),
					ports: [tech.outlet],
				},
			];

		return [{ track: trackOf([...points, ...tail]), ports: [] }];
	}

	// A short-lived session's stream from an engine-bay system, in art pixels: through the system, across into its lane of
	// the trunk, down to the dataline's tray and along the dataline to under its laptop, up the laptop's cord
	// The dataline from a worker's engine to the machine's own place it's at
	datalineOf(worker) {
		return (this.datalines ?? []).find(
			({ engine, place }) => engine.key === worker.session.engine.key && place.key === homeOf(worker),
		);
	}

	datalineRoute(worker, room, nth, line) {
		const tech = this.throughSystem(room);
		const lane = this.trunkLane(nth);
		const along = line.points.slice(3, -1);
		const laptop = worker.seat.spot && this.art(this.placeOf(worker));
		const cord = laptop && laptop.x - LAPTOP_ASIDE - 6;
		// Up into its seat from under its island, as a project's stream does; or by its laptop's cord
		const tail = laptop
			? [
					{ x: cord, y: line.plate.at.y },
					{ x: cord, y: laptop.y - 1 },
				]
			: this.seatTail(worker, line.plate);

		return [
			{ track: trackOf(tech.feed), ports: [tech.feed.at(-1)] },
			{
				track: trackOf([tech.outlet, { x: lane, y: tech.outlet.y }, { x: lane, y: line.tray }, ...along, ...tail]),
				ports: [tech.outlet],
			},
		];
	}

	// The system a worker's stream runs from, and how strongly: while it uses one and for a few seconds after, fading, so
	// the gaps between one tool and the next don't blink it off and on
	streamOf(worker) {
		const { session } = worker;

		if (worker.lounging || worker.leaving || this.walking(worker)) return null;
		if (session.status === 'working' && session.tool) {
			worker.stream = { facility: facilityOf(session.tool), at: this.time };

			return { facility: worker.stream.facility, fade: 1 };
		}

		const since = this.time - (worker.stream?.at ?? -Infinity);

		return since < STREAM_LINGER ? { facility: worker.stream.facility, fade: 1 - since / STREAM_LINGER } : null;
	}

	bayOf(worker) {
		return this.bays.find(bay => bay.sessions.includes(worker.session.key));
	}

	// From an engine-bay system to a worker, in art pixels, by way of its project's machine and conduit (`conduit`), the
	// system's own riser up the engine bay's wall (the `nth` system): into the machine, and out of it
	// A stream's way through its engine's tech, in art pixels: from the reactor's side out along its bus, up or down the bus
	// to the system's main, along it and down its drop into the unit (`feed`), and out at the unit's foot (`outlet`),
	// which lights up between
	// An MCP server's rack in the uplink bank, as a stream from `engine` runs from it: a unit of the engine bay's as
	// the systems are, fed by that engine
	rackRoom(key, engine) {
		const bank = this.layout.uplinks;
		const rack = bank?.racks.find(rack => rack.key === key);

		return rack && { kind: 'system', key: 'uplink', rack, engine, within: bank.within, door: bank.door, y: bank.y };
	}

	// A stream's way to a rack: out along its engine's bus as a system's, up the bus to the tray along the bay's back
	// wall, along it over the bank and down the gap beside the rack's column to its top; out at its foot
	throughRack(room, engine) {
		const at = this.art(room.rack);
		const tray = this.art({ x: 0, y: room.within.y + room.within.face }).y + 3;
		const across = this.art({ x: busAt(room.within), y: 0 }).x;
		const reactor = engine ? this.art(engine.reactor) : null;
		const core = reactor ? reactor.y - 11 : tray;
		const [beside, top] = [at.x + 6, at.y - RACK_TALL - 2];

		return {
			feed: [
				...(reactor ? [{ x: reactor.x + REACTOR_SIDE, y: core }] : []),
				{ x: across, y: core },
				{ x: across, y: tray },
				{ x: beside, y: tray },
				{ x: beside, y: top },
				{ x: at.x, y: top },
				{ x: at.x, y: top + 2 },
			],
			outlet: { x: at.x, y: at.y + 2 },
		};
	}

	throughSystem(room) {
		const engine = this.engines.find(({ key }) => key === room.engine);

		if (room.rack) return this.throughRack(room, engine);

		const at = this.art(systemFootOf(room));
		const main = this.art({ x: 0, y: room.y }).y + 7;
		const across = this.art({ x: room.feed ?? room.x, y: 0 }).x;
		const reactor = engine ? this.art(engine.reactor) : null;
		const core = reactor ? reactor.y - 11 : main;

		return {
			feed: [
				...(reactor ? [{ x: reactor.x + REACTOR_SIDE, y: core }] : []),
				{ x: across, y: core },
				{ x: across, y: main },
				{ x: at.x, y: main },
				{ x: at.x, y: at.y - systemTallOf(room) },
			],
			outlet: { x: at.x, y: at.y + 2 },
		};
	}

	// The plate of the island a worker is at, of its project's: the one seating it, else (on the floor, say) the one whose
	// plate is nearest, with the height its cable runs at
	plateOf(worker, plates) {
		const seat = this.art({ x: worker.seat.x - 0.4, y: worker.seat.y - 0.1 });
		const seating = plates.find(({ island }) => island?.keys?.includes(worker.session.key));
		const away = ({ at }) => Math.hypot(at.x - seat.x, at.y - seat.y);

		return seating ?? [...plates].sort((a, b) => away(a) - away(b))[0];
	}

	// Along the floor just before a short-lived spot's laptops, from its aft end: where a conduit or dataline comes to it
	beforeSpot(spot) {
		const front = this.art({ x: spot.x, y: spot.y + 0.2 });

		return { x: front.x + 1, y: front.y + DATALINE_FRONT };
	}

	// Where a conduit's run under an island, or along the floor before a spot, ends: at its far end
	plateEnd({ island, spot, at }) {
		return spot
			? { x: this.art({ x: island.x + island.w, y: 0 }).x - 2, y: at.y }
			: this.underIsland(island, island.w - 0.15);
	}

	// Under an island's console, `along` it from its left end in world units: where its conduit runs
	underIsland(island, along) {
		const at = this.art({ x: island.x + along, y: island.y + 0.2 });

		return { x: at.x, y: at.y - 1 };
	}

	// A project's conduit from under an island (`plate`) to the foot of its riser in the hall, in art pixels, bent round
	// the lounge: what's drawn of it, and what every stream to that island runs along
	conduitTo({ riser, tray }, { at, run = at.y }) {
		return this.clearOfLounge(
			[at, ...(run === at.y ? [] : [{ x: at.x, y: run }]), { x: riser, y: run }, { x: riser, y: tray }],
			this.besideOf(riser),
		);
	}

	// From under the island, along under it to below the worker's seat and up into it
	seatTail(worker, { at }) {
		const seat = this.art({ x: worker.seat.x - 0.4, y: worker.seat.y - 0.1 });

		return [{ x: seat.x, y: at.y }, seat];
	}

	throughProject(worker, room, conduit, nth, outlet) {
		const door = this.art({ x: room.door.x, y: room.door.side === 'bottom' ? room.y + room.d : room.y + FACE });
		const wall = this.trunkLane(nth);
		const { tray, entry, exit, out, riser, plates } = conduit;
		const into = { x: entry.x - 4, y: entry.y };
		const plate = this.plateOf(worker, plates);

		return [
			[
				// From its unit's foot straight across into its lane of the trunk, or out of its room's door to it
				...(outlet ? [outlet, { x: wall, y: outlet.y }] : [door, { x: wall, y: door.y }]),
				{ x: wall, y: tray },
				{ x: into.x, y: tray },
				into,
				entry,
			],
			[
				exit,
				out,
				{ x: out.x, y: tray },
				// Along its conduit as drawn, every bend of it, into the island and under it to the seat
				...(plate
					? [...[...this.conduitTo(conduit, plate)].reverse(), ...this.seatTail(worker, plate)]
					: [{ x: riser, y: tray }]),
			],
		];
	}

	// How far out from the lounge a conduit bends round it, by its riser's place along the bridge's aft wall, so each
	// runs its own line as its riser does, and a stream along it with it
	besideOf(riser) {
		return riser - this.art({ x: this.bridge.x, y: 0 }).x - 4;
	}

	// A stream's or a conduit's points, in art pixels, bent round the lounge rather than under its couches; `apart` more
	// pixels out, so several bent round it run side by side, not on one line
	clearOfLounge(points, apart = 0) {
		const { lounge } = this;

		if (!lounge?.count) return points;

		const from = this.art({ x: lounge.x, y: lounge.y });
		const past = this.art({ x: lounge.x + lounge.w, y: lounge.y + lounge.d });

		return bendAround(
			points,
			{ left: from.x - 2, right: past.x + 2, top: from.y - 2, bottom: past.y + 2 },
			{
				walled: this.loungeWalled(),
				apart,
				step: 1,
				// Over it along the aisle before the islands above, clear of their consoles as of its couches
				over: this.art({ x: 0, y: this.loungeOver() }).y + 6,
			},
		);
	}

	// The way over the lounge: the aisle before the row of consoles above it, clear of its couches' backs
	loungeOver() {
		const { lounge, bridge } = this;
		const above = (bridge.islands ?? []).filter(({ y }) => y < lounge.y).map(({ y }) => y);

		return above.length ? standingOf(bridge, Math.max(...above)) : lounge.y - 0.15;
	}

	// Against the hull, the lounge's near side has no room to run along
	loungeWalled() {
		return this.lounge.y + this.lounge.d >= this.layout.building.bottom - 0.05;
	}

	// The colors of the systems' data running through each project's machine, by project: those its sessions at their
	// terminals are using in the engine bay
	feedsOf() {
		const fed = new Map();

		for (const worker of this.workers.values()) {
			const stream = this.wired(worker) && this.streamOf(worker);

			if (!stream) continue;

			const { facility } = stream;
			const fedFrom = facility.startsWith('mcp:')
				? this.rackRoom(facility, worker.session.engine.key)
				: this.layout.systems[`${worker.session.engine.key}/${facility}`];

			if (!fedFrom?.within) continue;

			const name = this.bayOf(worker)?.name;
			const color = hsl(accentOf(facility), 85, 68);

			if (name && !fed.get(name)?.includes(color)) fed.set(name, [...(fed.get(name) ?? []), color]);
		}

		return fed;
	}

	// A line along `track` (art pixels), and packets running along it from its start
	drawPath(ctx, { runs, legs }, { dim, bright, phase }, part) {
		if (part === 'line') {
			ctx.fillStyle = dim;
			for (const [x, y, w, h] of runs) ctx.fillRect(x, y, w, h);

			return;
		}

		const shift = (Math.floor(this.time * 30) + phase) % PACKET_GAP;

		// A pixel's packet now and then along a dark line, enough to read which way it runs without crowding the ship
		ctx.fillStyle = bright;
		for (const { from, to, length, first } of legs)
			for (let step = (((shift - first) % PACKET_GAP) + PACKET_GAP) % PACKET_GAP; step < length; step += PACKET_GAP)
				ctx.fillRect(
					Math.round(from.x + ((to.x - from.x) * step) / length),
					Math.round(from.y + ((to.y - from.y) * step) / length),
					1,
					1,
				);
	}

	// A small grey for each subagent its grey has out: one budded when a subagent starts, gone in a puff when it ends.
	// When calm (or first seen) they're simply there.
	tendSmallGreys(worker, calm) {
		// No more than are ever drawn (and the one past them that's counted): a count from another paude is its word
		const out = worker.lounging ? 0 : Math.min(MOST.smallGreys + 1, Math.max(0, Number(worker.session.agents) || 0));
		const smalls = (worker.smalls ??= []);
		const present = smalls.filter(({ goneAt }) => goneAt === undefined);

		for (let more = present.length; more < out; more++) smalls.push({ bornAt: calm ? -Infinity : this.time });
		present.slice(out).forEach(small => (small.goneAt = calm ? -Infinity : this.time));
		worker.smalls = smalls.filter(({ goneAt }) => goneAt === undefined || this.time - goneAt < SMALL_GREY_SECONDS);
	}

	// Where a grey's i-th small grey sits: at its own small terminal along the island to the right of its grey's seat,
	// in the room the island keeps there (plan's `smalls`), the first far enough out that its screen, which stands to
	// its left as its grey's does, is clear of its grey
	smallGreyAt(worker, index) {
		const { seat } = worker;

		return { x: seat.x + SMALL_GREY_ASIDE + index * SMALL_W, y: seat.y };
	}

	// The small greys at their terminals beside their grey's seat, budding in a spark and going in a puff; those past
	// what fits are counted
	smallGreyParts(ctx, worker) {
		const { session } = worker;
		const colors = smallGreyColors(session);
		const shown = (worker.smalls ?? []).slice(0, MOST.smallGreys);
		const parts = shown.map((small, index) => {
			const spot = this.smallGreyAt(worker, index);

			const terminal = {
				y: worker.seat.y + SEAT_LAYER.smallScreen,
				draw: () => {
					const at = this.art({ x: spot.x, y: worker.seat.y + 0.2 });

					// A grey's screen in little: its bezel and stand, and on it what a grey's shows at work, scrolling the
					// same way, in its own lines
					rect(ctx, at.x - 14, at.y - 22, 10, 8, PALETTE.k);
					rect(ctx, at.x - 13, at.y - 21, 8, 6, PALETTE.d);
					drawScreen(
						ctx,
						{ x: at.x - 13, y: at.y - 21, w: 8, h: 6 },
						{ kind: 'work', hue: screenOf(session).hue, time: this.time, seed: worker.seed + index + 1 },
					);
					rect(ctx, at.x - 10, at.y - 14, 2, 2, PALETTE.d);
				},
			};

			return [
				terminal,
				{
					y: spot.y,
					draw: () => {
						// Seated at its terminal, raised over the island's console as its grey is
						const at = this.art(spot);

						at.y -= 9;

						const born = Math.min(1, (this.time - small.bornAt) / SMALL_GREY_SECONDS);
						const gone = small.goneAt === undefined ? 0 : (this.time - small.goneAt) / SMALL_GREY_SECONDS;

						if (gone > 0) {
							ctx.fillStyle = `rgba(220, 225, 235, ${(0.6 * (1 - gone)).toFixed(2)})`;
							for (let puff = 0; puff < 4; puff++)
								ctx.fillRect(Math.round(at.x - 4 + puff * 2), Math.round(at.y - 6 - gone * 8 - (puff % 2) * 2), 2, 2);

							return;
						}
						if (born < 1) {
							ctx.save();
							ctx.beginPath();
							ctx.rect(at.x - 6, at.y - Math.round(11 * born), 12, Math.round(11 * born) + 1);
							ctx.clip();
						}

						const working = Math.floor(this.time * 4 + index) % 2;

						// Typing: its hands up at its keys and down, where it sits
						drawSprite(ctx, working ? 'smallGreyWork' : 'smallGrey', at.x, at.y, { colors });
						if (born < 1) {
							ctx.restore();
							rect(ctx, at.x - 4, at.y - Math.round(11 * born), 9, 1, PALETTE.W);
						}
						this.hits.push({
							...this.toScreen({ x: at.x, y: at.y - 5 }),
							r: 4 * this.camera.zoom,
							kind: 'subagent',
							session,
							task: session.subagents?.[index],
						});
					},
				},
			];
		});

		// Its background work after them: a terminal of its own, nobody at it, churning away until it's done
		const jobs = worker.lounging
			? []
			: (session.background ?? []).slice(0, Math.max(0, MOST.smallGreys - shown.length));

		jobs.forEach((job, index) => {
			const slot = shown.length + index;
			const spot = this.smallGreyAt(worker, slot);

			parts.push([
				{
					y: worker.seat.y + SEAT_LAYER.smallScreen,
					draw: () => {
						const at = this.art({ x: spot.x, y: worker.seat.y + 0.2 });
						const lamp = Math.floor(this.time * 3 + slot) % 2;

						rect(ctx, at.x - 14, at.y - 22, 10, 8, PALETTE.k);
						rect(ctx, at.x - 13, at.y - 21, 8, 6, PALETTE.d);
						drawScreen(
							ctx,
							{ x: at.x - 13, y: at.y - 21, w: 8, h: 6 },
							{ kind: 'terminal', time: this.time * 2.5, seed: worker.seed + slot + 7 },
						);
						rect(ctx, at.x - 10, at.y - 14, 2, 3, PALETTE.d);
						rect(ctx, at.x - 12, at.y - 11, 6, 1, PALETTE.k);
						// Its lamp, on the stand: busy
						rect(ctx, at.x - 6, at.y - 14, 1, 1, lamp ? PALETTE.t : PALETTE.d);
						this.hits.push({
							...this.toScreen({ x: at.x - 9, y: at.y - 18 }),
							r: 4 * this.camera.zoom,
							kind: 'background',
							session,
							job,
						});
					},
				},
			]);
		});

		const extra = outOf(session) - MOST.smallGreys;

		if (extra > 0 && this.camera.zoom >= 4) {
			const end = this.art(this.smallGreyAt(worker, MOST.smallGreys));

			this.labels.push({ text: `+${extra}`, at: { x: end.x, y: end.y - 4 }, color: PALETTE.w, size: 1 });
		}

		return parts.flat();
	}

	// A fabled session's monitor: a taller grey of another strain standing behind its grey's seat, a little to its side,
	// following the run; when the session stops to ask something, it points at the terminal. Not while its grey is away
	// from its seat, nor at a seat with no room behind it (a housing, the floor).
	watcherParts(ctx, worker) {
		const { session, seat, watcher } = worker;

		// On its way in from the airlock: drawn where it is, once it's out of its craft
		if (watcher?.path.length) return this.boarding(watcher) ? [] : [this.watcherWalkingPart(ctx, worker)];
		if (!this.watcherStands(worker)) return [];

		const spot = this.watcherAt(worker);

		return [
			{
				y: spot.y,
				draw: () => {
					const at = this.art(spot);
					const console = this.art({ x: seat.x, y: seat.y + 0.2 });

					// Where it stands this frame, for whoever walks behind it to be hidden by it
					worker.watcherDrawn = { x: at.x, y: at.y, consoleTop: console.y - CONSOLE_TALL, at: this.time };
					this.drawWatcher(ctx, worker, at);
					this.hits.push({
						...this.toScreen({ x: at.x, y: at.y - 22 }),
						r: 6 * this.camera.zoom,
						kind: 'watcher',
						session,
					});
				},
			},
		];
	}

	// Whether its monitor stands behind its seat: made and not on its way anywhere, its grey at a seat with room behind
	// it (not a housing, nor the floor), not lounging or walking
	watcherStands(worker) {
		const { watcher, seat, session } = worker;

		return Boolean(
			watcher &&
			!watcher.path.length &&
			keepingOf(session) === 'fabled' &&
			seat &&
			!seat.housing &&
			!worker.lounging &&
			!onSpot(worker) &&
			!this.walking(worker),
		);
	}

	// Whether its monitor is prompting it: the whole time the monitor has its reply, and the seconds after the monitor's
	// nudge was typed into it
	watcherPrompting(worker) {
		return (
			keepingOf(worker.session) === 'fabled' &&
			(this.reading(worker) || this.time - (worker.boostAt ?? -Infinity) < WATCHER_PROMPT)
		);
	}

	// The monitor with its feet at `at` (art pixels). The screen stands on the console's left; while the session asks, its
	// near arm reaches toward it, bobbing as its grey waves; while it prompts the session, its arm is out at the screen,
	// jabbing
	drawWatcher(ctx, worker, at) {
		const { session, seat, watcher } = worker;
		const console = this.art({ x: seat.x, y: seat.y + 0.2 });
		const asking = session.status === 'waiting';
		const prompting = !asking && this.watcherPrompting(worker);
		const colors = watcherColors(session);
		// Since the session stopped to ask: thinking it over first, then the arm rising, then pointing
		const since = asking ? this.time - (watcher?.askedAt ?? -Infinity) : 0;
		const thinking = asking && since < WATCHER_THINK;
		const jabbing = Math.floor(this.time * 5) % 2 === 1;
		const jab = prompting ? 0.7 + Number(jabbing) * 0.3 : 0;
		const raised = asking && !thinking ? Math.min(1, (since - WATCHER_THINK) / WATCHER_RAISE) : jab;

		drawSprite(ctx, (asking && !thinking) || prompting ? 'watcherPoint' : 'watcher', at.x, at.y, { colors });
		if (thinking)
			this.thoughts.push({
				x: at.x,
				top: at.y - WATCHER_TALL,
				w: 9,
				seed: worker.seed ?? 0,
				ceiling: this.ceilingOf(this.bridge),
			});
		if (raised > 0) {
			const bob = raised === 1 && !prompting && Math.floor(this.time * 3) % 2 ? 1 : 0;

			this.drawPointing(ctx, { x: at.x - 4, y: at.y - 13 + bob }, { x: console.x - 9, y: console.y - 24 }, raised);
		}
	}

	// Whoever's aboard is drawn over the whole scene, since the bridge's aisles are too narrow to sort them among the
	// consoles; but the aisle behind a seat row is where a monitor stands, so one with a person behind it is drawn again
	// over them, only where they overlap and only above the console that hides its legs
	drawWatchersOver(ctx, walker) {
		const foot = this.art(walker);

		for (const worker of this.workers.values()) {
			const drawn = worker.watcherDrawn;

			if (!drawn || drawn.at !== this.time) continue;
			if (foot.y >= drawn.y || foot.y <= drawn.y - WATCHER_TALL || Math.abs(foot.x - drawn.x) >= 12) continue;

			const top = Math.max(foot.y - SUIT_TALL, drawn.y - WATCHER_TALL);
			const bottom = Math.min(foot.y, drawn.consoleTop);

			if (bottom <= top) continue;
			ctx.save();
			ctx.beginPath();
			ctx.rect(foot.x - 7, top, 15, bottom - top);
			ctx.clip();
			this.drawWatcher(ctx, worker, drawn);
			ctx.restore();
		}
	}

	// A session turned fabled gets its monitor: brought to the airlock by a craft of its own and walked to its place (or
	// simply there, before this engine has answered once). One no longer fabled walks back to the airlock, where such a
	// craft comes for it.
	noteWatcher(worker, session) {
		const was = keepingOf(worker.session) === 'fabled';
		const now = keepingOf(session) === 'fabled';
		const gone = this.monitorsGone.find(({ key }) => key === worker.session.key);

		// Fabled again before its monitor had reached the airlock: it turns round, and its craft leaves without it
		if (now && !worker.watcher && gone?.watcher.path.length) {
			this.monitorsGone = this.monitorsGone.filter(each => each !== gone);
			Object.assign(gone.watcher.shuttle, { empty: true, climbAt: this.time });
			worker.watcher = { ...gone.watcher, shuttle: undefined, path: [] };
			worker.watcherDue = 'back';
		} else if (now && !was && !worker.watcher) worker.watcherDue = this.watcherDueFor(session);
		// The session just stopped to ask something: the monitor takes it in, then points
		if (worker.watcher && session.status === 'waiting' && worker.session.status !== 'waiting')
			worker.watcher.askedAt = this.time;
		if (!now && was && worker.watcher) this.departWatcher(worker);
		if (!now && !worker.watcher) worker.watcherDue = null;
	}

	// How a monitor arrives: by craft once its engine has answered before, simply there at first sight
	watcherDueFor(session) {
		return this.answered.has(session.engine.key) ? 'come' : 'there';
	}

	// Its monitor leaves: off to the airlock, where a craft of its own comes to take it; one not yet down its own
	// craft's tube goes back up in it
	departWatcher(worker) {
		const { watcher, session } = worker;
		const { airlock } = this;

		worker.watcher = undefined;
		worker.watcherDue = null;
		if (!watcher || !airlock) return;
		if (watcher.shuttle?.kind === 'in' && this.boarding(watcher)) {
			Object.assign(watcher.shuttle, { empty: true });

			return;
		}

		const shuttle = { key: `${session.key}|monitor`, hue: session.hue, kind: 'out', craft: 'monitor', at: this.time };

		this.shuttles.push(shuttle);
		this.monitorsGone.push({
			key: session.key,
			session,
			watcher: { ...watcher, shuttle, path: this.route(watcher, worker.room, airlock, this.bridge), step: 0 },
		});
	}

	// Monitors on their way off walk to the airlock; there, each one's craft takes it (tendShuttles)
	walkMonitorsGone(calm, seconds) {
		for (const { watcher } of this.monitorsGone)
			if (watcher.path.length) walk(watcher, calm ? Infinity : WORKER_SPEED * seconds, seconds);
	}

	// Its monitor set off or put in place, once the seat it stands behind is known
	sendWatcher(worker) {
		const { watcherDue: due } = worker;
		const spot = this.watcherAt(worker);

		const { airlock } = this;

		// The rooms moved round: one still in its craft walks out of the airlock from where it is now; one stood behind a
		// grey whose island moved walks over with it from where it stood (`from`); any other is put in place
		if (this.moved && worker.watcher) {
			const { from } = worker.watcher;

			worker.watcher.from = undefined;
			if (airlock && this.boarding(worker.watcher))
				Object.assign(worker.watcher, airlock, { path: this.route(airlock, this.bridge, spot, worker.room) });
			else if (from)
				Object.assign(worker.watcher, from, { path: this.route(from, worker.room, spot, worker.room), step: 0 });
			else Object.assign(worker.watcher, spot, { path: [] });
		}
		if (!due) return;
		worker.watcherDue = null;
		if (due === 'come' && airlock) {
			// Brought by a craft of its own, held at the airlock till it's come down the tube
			const shuttle = {
				key: `${worker.session.key}|monitor`,
				hue: worker.session.hue,
				kind: 'in',
				craft: 'monitor',
				at: this.arrived() ? this.time : undefined,
			};

			this.shuttles.push(shuttle);
			worker.watcher = {
				...airlock,
				path: this.route(airlock, this.bridge, spot, worker.room),
				shuttle,
				facing: 1,
				step: 0,
				askedAt: this.time,
			};
		} else if (due === 'back' && worker.watcher)
			Object.assign(worker.watcher, { path: this.route(worker.watcher, worker.room, spot, worker.room), step: 0 });
		else worker.watcher = { ...spot, path: [], facing: 1, step: 0, askedAt: -Infinity };
	}

	// Its monitor walks its path, once out of its craft
	walkWatcher(worker, calm, seconds) {
		const { watcher } = worker;

		if (!watcher?.path.length || this.boarding(watcher)) return;
		walk(watcher, calm ? Infinity : WORKER_SPEED * seconds, seconds);
	}

	// A monitor on its way (`holder` its worker, or its record among those gone), drawn where it is: over everything a
	// walker is drawn over, or behind what stands before it
	watcherWalkingPart(ctx, holder) {
		const { watcher } = holder;

		return {
			y: this.behindFurniture(watcher, this.furniture(), WATCHER_SIZE) ? watcher.y : OVER_LAYER.watcherWalking,
			draw: () => this.drawWatcherWalking(ctx, holder),
		};
	}

	// The monitor on its feet: stepping along as a grey does
	drawWatcherWalking(ctx, { watcher, session }) {
		const at = this.art(watcher);
		const colors = watcherColors(session);
		const stride = watcher.path.length ? STEPS[Math.floor(watcher.step) % STEPS.length] : '';

		drawSprite(ctx, `watcher${stride}`, at.x, at.y, { colors, flip: watcher.facing < 0 });
	}

	// Where a grey's monitor stands: behind the seat, a little to its right, before any small terminals
	watcherAt(worker) {
		const { seat } = worker;

		return { x: seat.x + WATCHER_ASIDE, y: seat.y + 0.2 - WATCHER_BEHIND };
	}

	// An arm out from `from` toward `to`, `reach` of the way (0 to 1): outlined, with a fingertip
	drawPointing(ctx, from, to, reach = 1) {
		const across = to.x - from.x;
		const down = to.y - from.y;
		const length = Math.hypot(across, down) || 1;
		const steps = Math.ceil((WATCHER_REACH * reach) / 2);
		const along = step => ({
			x: Math.round(from.x + (across / length) * step * 2),
			y: Math.round(from.y + (down / length) * step * 2),
		});

		for (let step = 0; step <= steps; step++) {
			const { x, y } = along(step);

			rect(ctx, x - 1, y - 1, 4, 4, PALETTE.k);
		}
		for (let step = 0; step <= steps; step++) {
			const { x, y } = along(step);

			rect(ctx, x, y, 2, 2, PALETTE.g);
		}

		const tip = along(steps + 1);

		rect(ctx, tip.x, tip.y, 1, 1, PALETTE.W);
	}

	// What happens at a session's seat as it changes from `was` to `now`, by sounds.js's cues: its terminal beeping as
	// it starts asking for you, its skull squeezed as its context is compacted, sparks from a tool failing or a file it
	// starts sharing with another
	soundsOf(was, now) {
		return [
			now.status === 'waiting' && was.status !== 'waiting' && 'beep',
			(was.context?.fill ?? 0) - (now.context?.fill ?? 1) >= COMPACTED && 'squeeze',
			(freshFault(was, now) || (!was.clashes?.length && now.clashes?.length)) && 'sparks',
		].filter(Boolean);
	}

	// A one-off sound made at `point` (in world units) this step
	cueAt(sound, point) {
		this.cues.push({ sound, at: this.art(point) });
	}

	// What's moving that makes a sound while it moves, each { key, sound, value, at }: `value` what changing means it's
	// moving (null while it's at rest whatever it does), `at` where in art pixels. The bay doors' rams; the crane's
	// motor while it carries a part or presses a commit (not as it idles along its rail); the tube, a cue as a part goes
	// in and as it comes out; the tug's thrusters; each shuttle's thrusters and its docking tube
	soundSources() {
		const { hold, hangar } = this.layout ?? {};
		const middle = room => this.art({ x: room.x + room.w / 2, y: room.y + room.d });
		const tubed = this.parcels.find(({ tube }) => tube);
		const tug = this.haulers[0] && this.tugFlight(this.haulers[0]);
		const sources = [];

		if (hold && this.bayDoors)
			sources.push({ key: 'door:hold', sound: 'door', value: this.bayDoors.hold, at: middle(hold) });
		if (hangar && this.bayDoors)
			sources.push({ key: 'door:hangar', sound: 'door', value: this.bayDoors.hangar, at: middle(hangar) });
		if (hold && this.craneX !== undefined)
			sources.push({
				key: 'crane',
				sound: 'crane',
				value: this.craneBusy ? this.craneX : null,
				at: { x: this.craneX, y: this.art({ x: 0, y: hold.y }).y },
			});
		sources.push({
			key: 'tube',
			sound: 'tube',
			value: tubed ? this.time : null,
			at: (tubed?.x !== undefined && this.art(tubed)) || (hold && middle(hold)) || { x: 0, y: 0 },
		});
		if (hangar)
			sources.push({
				key: 'tug',
				sound: 'thrusters',
				value: tug ? tug.x * 1000 + tug.y : null,
				at: this.art(tug ?? padAt(hangar)),
			});
		for (const shuttle of this.shuttles) {
			const state = this.shuttleAge(shuttle) === null ? null : this.shuttleState(shuttle);
			const at = this.airlock ? this.art(this.airlock) : { x: 0, y: 0 };

			sources.push(
				{ key: `shuttle:${shuttle.key}`, sound: 'thrusters', value: state?.away ?? null, at },
				{ key: `gangway:${shuttle.key}`, sound: 'gangway', value: state?.tube ?? null, at },
			);
		}

		return sources;
	}

	// Where something at `at` (art pixels) is heard from: across the screen left to right, and quieter off it
	whereHeard(at) {
		const { x, y } = this.toScreen(at);
		const inside = x >= 0 && x <= this.width && y >= 0 && y <= this.height;

		return { pan: this.width ? (x / this.width) * 2 - 1 : 0, level: inside ? 1 : 0.25 };
	}

	// Tells onSound what's heard this step: the cues made, and the loops of what's moving
	listen() {
		const { loops, cues, now } = hear(this.heardBefore, this.soundSources());

		if (this.airlock && this.hatchWas !== undefined && this.airlockOpen !== this.hatchWas)
			cues.push({ sound: 'hatch', at: this.art(this.airlock) });
		this.hatchWas = this.airlockOpen;
		this.heardBefore = now;
		this.onSound?.({
			cues: [...this.cues, ...cues].map(({ sound, at }) => ({ sound, where: this.whereHeard(at) })),
			loops: new Map([...loops].map(([key, { sound, at }]) => [key, { sound, ...this.whereHeard(at) }])),
		});
		this.cues = [];
	}

	// The verdict that matters most of several sessions' (whether what each changed was tested since), or null
	static worstVerdict(sessions) {
		return VERDICTS.find(state => sessions.some(({ tested }) => tested?.state === state)) ?? null;
	}

	// Each deck's QA bench: a gantry lit by the deck's worst verdict, its beam sweeping while anything there is still to
	// test; pressable for each session's verdict
	inspectionParts(ctx) {
		// A project's machine shows its own verdict on a gauge; only a project still in a room has the bench
		return this.bays
			.filter(bay => !this.layout.bays?.find(({ name }) => name === bay.name)?.parts)
			.map(bay => {
				const sessions = bay.sessions.map(key => this.workers.get(key)?.session).filter(Boolean);
				const verdict = Ship.worstVerdict(sessions);
				const spot = { x: bay.x + 0.6, y: bay.y + bay.d - 0.3 };

				return {
					y: spot.y,
					draw: () => {
						const at = this.art(spot);
						const color = VERDICT_COLORS[verdict] ?? PALETTE.d;

						rect(ctx, at.x - 8, at.y - 16, 2, 16, PALETTE.k);
						rect(ctx, at.x + 7, at.y - 16, 2, 16, PALETTE.k);
						rect(ctx, at.x - 7, at.y - 15, 1, 15, PALETTE.l);
						rect(ctx, at.x + 8, at.y - 15, 1, 15, PALETTE.l);
						rect(ctx, at.x - 8, at.y - 18, 17, 3, PALETTE.k);
						rect(ctx, at.x - 6, at.y - 17, 13, 1, color);
						if (verdict && verdict !== 'current') {
							const sweep = Math.floor(this.time * 10) % 14;

							rect(ctx, at.x - 6, at.y - 15 + sweep, 13, 1, `${color}66`);
						}
						rect(ctx, at.x - 9, at.y - 1, 19, 2, PALETTE.m);
						if (verdict === 'current') rect(ctx, at.x - 1, at.y - 8, 3, 3, color);
						if (verdict === 'failing')
							drawFailing(
								ctx,
								{ x: at.x, y: at.y - 18 },
								{
									smoke: smokeOf(failingFor(sessions, Date.now())),
									time: this.time,
									seed: seeded(bay.name),
								},
							);
						this.hits.push({
							...this.toScreen({ x: at.x, y: at.y - 9 }),
							r: 8 * this.camera.zoom,
							kind: 'inspection',
							bay,
							sessions,
						});
					},
				};
			});
	}

	// How many empties a lounger has on its pile: one each half hour since its session's prompt cache went cold (since it
	// stopped, where that isn't known)
	cansOf(worker) {
		const now = Math.min(MOST.cans, Math.floor(coldOf(worker.session) / CAN_MS));

		if (worker.cans !== undefined && now > worker.cans) {
			worker.tossedAt = this.time;
			this.cueAt('can', this.placeOf(worker));
		}
		worker.cans = now;

		return this.time - (worker.tossedAt ?? -Infinity) < TOSS_SECONDS ? now - 1 : now;
	}

	// How drunk a lounger is, 0 to 1: its empties go to its head, by the same clock as its pile, until it's had
	// PASS_OUT_CANS' worth and is passed out
	drunkOf(worker) {
		// On its feet it has had none: the cans are the couch's
		if (worker.standing || worker.playing) return 0;

		return Math.min(1, coldOf(worker.session) / (PASS_OUT_CANS * CAN_MS));
	}

	// How a lounger holds itself on the couch, by how drunk it is: its cheeks flushing (`flush`, 0 to 1) and its head
	// swaying more the more it's had, its whole body lurching with it past the half, its eyes shut longer and more
	// often, a hiccup now and then; passed out, its head slumped to the side, off to the couch's arm or now and then onto
	// the other on its couch (`lean`), eyes shut, face still showing, its can dropped, and nothing of the rest
	loungerPose(worker) {
		const drunk = this.drunkOf(worker);
		const out = drunk >= 1;
		const beat = this.time + worker.seed;

		if (out) {
			const key = worker.session.key;
			const index = this.lounge.sessions.indexOf(key);
			// Its couch holds two: the arm is on its own outer side
			const arm = index % 2 ? 1 : -1;
			const onto = this.lounge.sessions[index ^ 1] && seeded(`${key}|slump`) < 0.25;
			const side = onto ? -arm : arm;

			return { drunk, out, sway: 0, lurch: side, hiccup: 0, shut: true, sag: 0, lean: { x: side * 3, y: 2 }, flush: 1 };
		}

		const sway = Math.round(Math.sin(this.time * (0.7 + drunk) + worker.seed * 6) * drunk * 2.4);

		return {
			drunk,
			out,
			sway,
			lurch: drunk >= 0.5 ? Math.round(sway / 2) : 0,
			hiccup: drunk >= 0.35 && (this.time * 1.1 + worker.seed * 7) % 4 < 0.12 ? 1 : 0,
			shut: drunk > 0 && beat % 4 < 0.15 + drunk * 1.2,
			sag: drunk >= 0.5 && Math.floor(beat * 0.6) % 3 === 0 ? 1 : 0,
			lean: { x: 0, y: 0 },
			flush: Math.max(0, (drunk - 0.15) / 0.85),
		};
	}

	// A lounger's cheeks, pinker the more it has had (`flush`, 0 to 1), on its head drawn with its chin at (x, neck)
	drawFlush(ctx, size, x, neck, flush) {
		const { w, h } = spriteSize(`head-${size}`);
		const left = Math.round(x - w / 2);
		const top = Math.round(neck - h);

		ctx.globalAlpha = Math.min(1, flush) * 0.85;
		for (const cheek of cheeksOf(size)) rect(ctx, left + cheek.x, top + cheek.y, 2, 1, '#ff7a8c');
		ctx.globalAlpha = 1;
	}

	// The seat it left at its island while it rests: its chair empty, its terminal frosted over gone cold or switched off
	// stopped, pressed as ever to open it
	// Whether the terminal a grey left for the lounge stays lit: with a question open or a reply unread on it, its
	// session stopped or not. It's the one place either shows: nothing floats over a grey in the lounge to say so
	screenLit(worker) {
		return Boolean(this.needs(worker.session));
	}

	homeSeatParts(ctx, worker) {
		const { session, homeSeat } = worker;

		// A short-lived one's place on the floor holds nothing of its own
		if (!homeSeat || homeSeat.floor) return [];

		const desk = this.deskOn(homeSeat, this.seatRise(worker));
		const { at } = desk;
		const finished = spentDrinkOf(session);

		if (desk.gone) return [];

		this.hits.push({
			...this.toScreen({ x: at.x - 7, y: at.y - 21 }),
			r: 8 * this.camera.zoom,
			kind: 'monitor',
			worker,
		});

		return [
			{
				y: desk.y + SEAT_LAYER.console,
				draw: () =>
					this.drawRisingSeat(
						ctx,
						at,
						{
							// Lit as it would be with its grey at it while there's something on it for the person
							screen: (this.needs(session) === 'unread' && { ...screenOf(session), kind: 'news' }) ||
								(this.screenLit(worker) && screenOf(session)) || {
									...screenOf(session),
									kind: session.status === 'stopped' ? 'off' : 'idle',
								},
							time: this.time,
							seed: worker.seed,
							frost: cacheCold(session),
							antenna: this.antennaOf(session),
							antennaLit: this.litOf('antenna', session),
						},
						homeSeat.island?.key,
						this.seatRise(worker),
					),
			},
			// What it finished before it left is still on its desk
			...(finished && desk.up
				? [{ y: homeSeat.y + SEAT_LAYER.onDesk, draw: () => this.drawSpentDrink(ctx, finished, at, paperOf(session)) }]
				: []),
		];
	}

	// A stopped session lounging on a couch, eyes shut
	loungerParts(ctx, worker) {
		const { seat } = worker;
		const cans = this.cansOf(worker);

		// At a cabinet it stands and plays: no couch to dangle its legs from, its cans left on the couch
		// Drawn just over the cabinet, so the hand on its stick shows
		if (worker.playing) {
			const depth = cabinetAt(this.lounge, worker.playing.index).y;

			return [
				{ y: depth + CABINET_LAYER.stool, draw: () => this.drawStool(ctx, worker) },
				{ y: depth + CABINET_LAYER.player, draw: () => this.drawWorker(ctx, worker) },
			];
		}
		// On its feet by the TV: no couch under it either
		if (worker.standing) return [{ y: seat.y, draw: () => this.drawWorker(ctx, worker) }];

		return [
			{
				y: seat.y + LOUNGE_LAYER.cansBefore,
				draw: () => this.drawCans(ctx, worker, Math.min(cans, CANS_DROPPED), 0),
			},
			// Behind the couch's back, so the heap shows over it rather than lying on its front
			{ y: seat.y + LOUNGE_LAYER.cansBehind, draw: () => this.drawCans(ctx, worker, cans, CANS_DROPPED) },
			{
				y: seat.y + LOUNGE_LAYER.legs,
				draw: () => {
					const at = this.art(this.placeOf(worker));
					const swing = Math.floor(this.time * 1.5 + worker.seed) % 2;

					// Passed out, its legs go slack: splayed apart, the boots flopped out to either side, no swinging
					if (this.loungerPose(worker).out) {
						for (const side of [-1, 1]) {
							rect(ctx, at.x + side * 3 - 1, at.y - 6, 3, 4, PALETTE.k);
							rect(ctx, at.x + side * 3, at.y - 6, 1, 3, PALETTE.a);
							rect(ctx, at.x + side * 3 - 1 + (side > 0 ? 1 : -2), at.y - 3, 4, 2, PALETTE.k);
						}

						return;
					}

					for (const side of [-2, 1]) {
						rect(ctx, at.x + side - 1, at.y - 6, 3, 4, PALETTE.k);
						rect(ctx, at.x + side, at.y - 6, 1, 3, PALETTE.a);
						rect(ctx, at.x + side - 1 + (side > 0 ? swing : 0), at.y - 3, 3, 2, PALETTE.k);
					}
				},
			},
			{
				y: seat.y + LOUNGE_LAYER.lounger,
				draw: () => this.drawWorker(ctx, worker),
			},
		];
	}

	// The empties a lounger leaves behind when it's woken, or deleted where it sits: kept as they lay, for the tube to
	// take. With its dust (`heap`) when it left one, by the nozzle that comes for that; otherwise a nozzle comes down
	// over its seat for them alone
	leaveLitter(worker, heap) {
		const { lounge } = this;
		const count = worker.cans ?? 0;
		const index = lounge?.sessions.indexOf(worker.session.key) ?? -1;

		if (!count || !worker.seat || index < 0) return;

		const at = this.art(worker.seat);

		this.litter ??= [];
		this.litter.push({
			cans: this.canShapes(worker, count),
			color: hsl(worker.session.hue ?? 0, 65, 55),
			seat: worker.seat.y,
			// Its couch, which stays while they lie by it
			couch: this.couchIds?.[Math.floor(index / 2)],
			heap: heap ?? { x: at.x, y: at.y - 2, depth: worker.seat.y + SPOT_LAYER.heap, at: this.time },
			alone: !heap,
		});
	}

	// Empties left behind: lying where they were left for a while, then drawn up into the tube's nozzle, one after
	// another from the top of the pile, each flying to its mouth, the last gone as the nozzle goes back up
	litterParts(ctx) {
		const { lies, down, sucks } = ASH;

		return (this.litter ?? []).flatMap(({ cans, color, seat, heap, alone }) => {
			const since = this.time - heap.at;
			// How far each is on its way up, 0 where it lies to 1 gone: the last tossed first
			const lift = can =>
				Math.max(
					0,
					Math.min(1, (since - lies - down - ((cans.length - 1 - can) / cans.length) * sucks * 0.6) / (sucks * 0.4)),
				);
			const lying = dropped => () => {
				for (const shape of cans) if (shape.dropped === dropped && lift(shape.can) === 0) drawCan(ctx, shape, color);
			};

			return [
				{ y: seat + LOUNGE_LAYER.cansBefore, draw: lying(true) },
				// Behind the couch's back, as they lay
				{ y: seat + LOUNGE_LAYER.cansBehind, draw: lying(false) },
				{
					y: heap.depth + SPOT_LAYER.over,
					draw: () => {
						const { ceiling, mouth, reach } = this.ashNozzle(heap);

						for (const shape of cans) {
							const up = lift(shape.can);

							if (up <= 0 || up >= 1) continue;

							// Slow off the floor, then snatched up
							const x = Math.round(shape.x + (heap.x - shape.x) * up ** 0.7);
							const y = Math.round(shape.y + (mouth + 2 - shape.y) * up ** 2);

							rect(ctx, x - 1, y - 2, 3, 4, PALETTE.k);
							rect(ctx, x, y - 1, 1, 2, color);
						}
						// No dust to bring its nozzle: one of their own
						if (alone && reach > 0) this.drawNozzle(ctx, heap.x, ceiling, mouth);
					},
				},
			];
		});
	}

	// A player and its stool, once it's at its cabinet: how far bent down to the stool the grey is (`bend`, 0 to 1), how
	// far out from under the cabinet it has pulled it (`out`, 0 to 1), and how far up onto it it has stepped (`up`, 0
	// to 1). It bends, pulls the stool out, straightens, and steps up; all 0 while it's still walking over
	stoolOf(worker) {
		return this.stoolAfter(worker.playing && worker.stoolAt !== undefined ? this.time - worker.stoolAt : -1);
	}

	// The same of anyone, `since` seconds after they got to their cabinet (before then, anything below 0)
	stoolAfter(since) {
		const { reach, slide, rise, step } = STOOL;

		return {
			bend: Math.min(eased(since / reach), 1 - eased((since - reach - slide) / rise)),
			out: eased((since - reach) / slide),
			up: eased((since - reach - slide - rise) / step),
		};
	}

	// Where a player's stool is on the floor, in art pixels: from under its cabinet's front to under where the grey
	// stands, as far as it's been pulled
	stoolSpot(worker) {
		const foot = this.art(worker.seat);
		const cabinet = this.art(cabinetAt(this.lounge, worker.playing.index));

		return { x: Math.round(cabinet.x + (foot.x - cabinet.x) * this.stoolOf(worker).out), y: foot.y };
	}

	// A player's stool: a low step slid out along the floor from the foot of its cabinet to under where it stands
	drawStool(ctx, worker) {
		const { out } = this.stoolOf(worker);

		if (out <= 0 || this.walking(worker)) return;

		this.paintStool(ctx, this.stoolSpot(worker));
	}

	// The stools kicked back in by those done playing: each standing a moment where it was while its grey, down off it,
	// swings a foot at it, then shooting back under its cabinet
	kickedStools(ctx) {
		return [...this.workers.values()]
			.filter(({ kick }) => kick)
			.map(({ kick, x: standsAt }) => ({
				y: kick.depth + CABINET_LAYER.stool,
				draw: () => {
					const since = this.time - kick.at;
					const gone = Math.max(0, Math.min(1, (since - STOOL.windup) / STOOL.kicked));
					const toward = Math.sign(kick.home - kick.x) || 1;

					this.paintStool(ctx, { x: Math.round(mix(kick.x, kick.home, gone ** 0.6)), y: kick.y });
					if (standsAt === undefined) return;

					// Its foot, drawn back and then swung into the stool's near side
					const swing = Math.min(1, since / STOOL.windup);
					const foot = Math.round(this.art({ x: standsAt, y: 0 }).x + toward * (swing < 0.5 ? -2 : 2 + swing * 3));

					rect(ctx, foot - 1, kick.y - 3, 4, 3, PALETTE.k);
					rect(ctx, foot, kick.y - 2, 2, 1, PALETTE.a);
				},
			}));
	}

	paintStool(ctx, { x, y }) {
		rect(ctx, x - 6, y - STOOL.tall, 12, 3, PALETTE.k);
		rect(ctx, x - 5, y - STOOL.tall, 10, 2, PALETTE.l);
		rect(ctx, x - 5, y - STOOL.tall, 10, 1, PALETTE.w);
		for (const leg of [x - 5, x + 3]) {
			rect(ctx, leg - 1, y - STOOL.tall + 3, 4, STOOL.tall - 2, PALETTE.k);
			rect(ctx, leg, y - STOOL.tall + 3, 2, STOOL.tall - 3, PALETTE.m);
		}
		rect(ctx, x - 3, y - 3, 6, 1, PALETTE.d);
	}

	// A lounger's empties as they lie, the first `count` of them: where each is, in art pixels, whether it's one of
	// those crushed on the floor where they were dropped (the rest heaped on the backrest), and how it fell
	// Kept while they lie as they did, however many are asked for (the dropped ones and the heap are drawn apart): worked
	// out afresh each frame they were a tenth of the frame's drawing
	canShapes(worker, count) {
		const key = worker.session.key;
		const { lounge } = this;
		const where = [
			worker.seat.x,
			worker.seat.y,
			lounge.x,
			lounge.y,
			lounge.w,
			lounge.count,
			lounge.sessions.indexOf(key),
		].join();
		let kept = (this.cansKept ??= new Map()).get(key);

		if (kept?.where !== where) this.cansKept.set(key, (kept = { where, shapes: [] }));
		for (let can = kept.shapes.length; can < count; can++)
			kept.shapes.push({
				...this.canAt(worker, can),
				can,
				dropped: can < CANS_DROPPED,
				flip: seeded(`${key}|crush${can}`) < 0.5 ? 1 : -1,
				lie: seeded(`${key}|lie${can}`),
			});

		return kept.shapes.slice(0, count);
	}

	// A lounger's empties from the `from`th up to `count`
	drawCans(ctx, worker, count, from) {
		const color = hsl(worker.session.hue ?? 0, 65, 55);

		for (const shape of this.canShapes(worker, count).slice(from)) drawCan(ctx, shape, color);
	}

	// Where a lounger's nth empty goes, in art pixels: the first few crushed by the couch's nearer end, the rest heaped
	// on the backrest
	canAt(worker, can) {
		const seat = this.art({ x: worker.seat.x, y: worker.seat.y + 0.15 });
		// Behind the backrest, its bottom row tucked under the backrest's top edge
		const back = this.art(worker.seat).y - 20;
		const key = worker.session.key;

		if (can < CANS_DROPPED) {
			const { side, seat: end } = couchEndOf(this.lounge, this.lounge.sessions.indexOf(key));
			const at = this.art(end);
			const spread = seeded(`${key}|can${can}`) - 0.5;
			const down = seeded(`${key}|canDown${can}`);

			return {
				x: Math.round(at.x + side * (COUCH_SEAT * UNIT.x * 0.5 + 10 + down * 6) + spread * 10),
				y: Math.round(at.y - 2 + down * 8),
			};
		}

		const index = can - CANS_DROPPED;
		const along = seeded(`${key}|heap${index}`);
		const up = index < 3 ? 0 : Math.round(seeded(`${key}|heapUp${index}`) * 2 + (index - 2) * 1.5);

		return { x: Math.round(seat.x - 17 + along * 13), y: back - up + Math.round(seeded(`${key}|heapSag${index}`) * 2) };
	}

	// A grey sat at its console, `at` the desk's front: drawn over its screen and cut off at the desk's top, as far as the
	// desk has risen out of the floor, so the desk hides what's behind it
	drawSitter(ctx, worker, at) {
		const { island } = worker.seat;
		const rise = island?.key === undefined ? 2 : this.islandRise(island.key);
		const top = at.y - CONSOLE_TALL + Math.round((1 - Math.min(1, rise)) * CONSOLE_TALL);

		ctx.save();
		ctx.beginPath();
		ctx.rect(at.x - 40, top - 80, 80, 80);
		ctx.clip();
		this.drawWorker(ctx, worker);
		ctx.restore();
	}

	// Its arms out from its shoulders to its keyboard while it works, `seat` its desk's front: a key pressed now by one
	// hand, now the other, in no steady rhythm and now and then none, the key lit under the finger while it's down
	drawTyping(ctx, worker, seat) {
		const keys = { x: seat.x - 6, y: seat.y - 12, w: 10 };
		const body = this.standingAt(worker);
		// Where its arms hang from in its body's sprite: either side, two rows under its shoulders' top
		const shoulder = body.y - (worker.lift ?? 0) - 4;
		const beat = Math.floor((this.time + worker.seed) * TYPING_RATE);
		const press = noise(`${worker.seed}|${beat}`);
		// Which hand is down this beat: 0 left, 1 right, or neither
		const pressing = press >= TYPING_PAUSE && Number(press >= (1 + TYPING_PAUSE) / 2);

		const arms = [0, 1].map(side => {
			const down = pressing !== false && pressing === side;
			const out = side ? 1 : -1;
			// Before it on the keys, a finger's width this way or that for the key it's at
			const reach = down ? Math.floor(noise(`${beat}|${side}`) * 3) * out : 0;
			// Down on the far row of keys or the near one
			const row = down ? Math.floor(noise(`${side}|${beat}`) * 2) : 0;
			// Its own half of the keys, whichever way its body leans over them
			const x = Math.max(keys.x, Math.min(keys.x + keys.w - 2, keys.x + (side ? 6 : 1) + reach));
			const hand = keys.y + row - (down ? 1 : 2);
			const from = { x: body.x + 4 * out, y: shoulder };
			const to = { x: x + (side ? 0 : 1), y: hand };
			const steps = Math.max(1, Math.abs(to.y - from.y), Math.abs(to.x - from.x));
			const path = Array.from({ length: steps + 1 }, (_, step) => ({
				x: Math.round(from.x + ((to.x - from.x) * step) / steps),
				y: Math.round(from.y + ((to.y - from.y) * step) / steps),
			}));

			return { down, out, x, hand, row, path };
		});

		// Outlines first, the skin over them, so neither arm's outline cuts into itself or the other
		for (const { down, out, x, hand, path } of arms) {
			for (const along of path) rect(ctx, along.x + out, along.y, 1, 1, PALETTE.k);
			rect(ctx, x - 1, hand - 1, 4, down ? 2 : 3, PALETTE.k);
		}
		for (const { down, x, hand, row, path } of arms) {
			for (const along of path) rect(ctx, along.x, along.y, 1, 1, PALETTE.a);
			if (down) rect(ctx, x, keys.y + row, 2, 1, PALETTE.W);
			rect(ctx, x, hand, 2, down ? 1 : 2, PALETTE.a);
		}
	}

	// What the worker's tool is doing, at its seat: reading turns pages over the monitor, the shell throws sparks, the
	// web sends out waves, a plan ticks itself off
	drawActivity(ctx, worker, facility, seat) {
		const time = this.time + worker.seed;
		const color = hsl(accentOf(facility), 70, 66);
		const monitor = { x: seat.x - 8, y: seat.y - 27 };

		if (facility === 'library') {
			const along = (time / 0.8) % 1;

			rect(ctx, monitor.x - 2 + Math.round(along * 4), monitor.y - Math.round(along * 8), 3, 4, PALETTE.w);
			rect(ctx, monitor.x - 1 + Math.round(along * 4), monitor.y + 1 - Math.round(along * 8), 1, 1, PALETTE.l);
		}
		if (facility === 'reactor')
			for (let spark = 0; spark < 3; spark++) {
				const along = (time * 3 + spark / 3) % 1;

				rect(
					ctx,
					monitor.x + Math.round((noise(`${spark}|${Math.floor(time * 3)}`) - 0.5) * 12),
					monitor.y - Math.round(along * 6),
					1,
					1,
					along < 0.5 ? PALETTE.y : PALETTE.o,
				);
			}
		if (facility === 'dish')
			for (const offset of [0, 0.5]) {
				const reach = 3 + ((time * 1.5 + offset) % 1) * 9;

				ctx.fillStyle = color;
				for (let step = 0; step <= 8; step++) {
					const angle = Math.PI + (step / 8) * Math.PI;

					ctx.fillRect(
						Math.round(monitor.x + Math.cos(angle) * reach),
						Math.round(monitor.y - 2 + Math.sin(angle) * reach * 0.6),
						1,
						1,
					);
				}
			}
		if (facility === 'tower') {
			const ticked = Math.floor(time * 1.5) % 4;

			for (let row = 0; row < 3; row++) {
				rect(ctx, monitor.x - 6, monitor.y - 9 + row * 3, 2, 2, row < ticked ? color : PALETTE.l);
				rect(ctx, monitor.x - 3, monitor.y - 9 + row * 3, 6 + ((row * 3) % 4), 1, PALETTE.l);
			}
		}
	}

	// What the session's hooks say, as instruments about its seat: sparks and then smoke from a tool that failed, its
	// permission mode (a beacon turning when nothing is asked first, a blueprint while it plans, a green lamp while edits
	// go ahead), steam from a turn running long, and a cube of its context going out once compacted
	drawInstruments(ctx, worker, seat) {
		const { session } = worker;
		const time = this.time + worker.seed;
		const monitor = { x: seat.x - 8, y: seat.y - 27 };

		const sinceFault = worker.faultAt === null || worker.faultAt === undefined ? Infinity : this.time - worker.faultAt;

		if (sinceFault < SPARK_SECONDS)
			for (let spark = 0; spark < 6; spark++) {
				const along = (sinceFault * 2 + spark / 6) % 1;
				const angle = Math.PI * (1.1 + seeded(`${worker.session.key}|spark${spark}`) * 0.8);

				rect(
					ctx,
					monitor.x + 4 + Math.cos(angle) * along * 14,
					monitor.y + 6 + Math.sin(angle) * along * 10 + along * along * 8,
					1,
					1,
					along < 0.4 ? PALETTE.W : PALETTE.y,
				);
			}
		if (sinceFault < SMOKE_SECONDS) {
			const thick = 1 - sinceFault / SMOKE_SECONDS;

			for (let puff = 0; puff < Math.min(4, session.faults || 1); puff++) {
				const rise = (time * 0.35 + puff / 4) % 1;
				const size = 1 + Math.round(rise * 3);

				ctx.fillStyle = `rgba(150, 150, 160, ${(0.55 * thick * (1 - rise)).toFixed(2)})`;
				ctx.fillRect(
					Math.round(monitor.x - 4 + Math.sin(time + puff) * 3 - size / 2),
					Math.round(monitor.y + 2 - rise * 20),
					size,
					size,
				);
			}
		}

		if (session.mode === 'bypassPermissions') {
			const sweep = Math.floor(time * 4) % 4;

			rect(ctx, monitor.x - 1, monitor.y - 2, 3, 2, PALETTE.k);
			rect(ctx, monitor.x, monitor.y - 3, 1, 1, sweep % 2 ? PALETTE.r : PALETTE.y);
			ctx.fillStyle = 'rgba(240, 180, 60, 0.18)';
			ctx.fillRect(monitor.x + (sweep < 2 ? 1 : -9), monitor.y - 4, 8, 3);
		}
		if (session.mode === 'acceptEdits') {
			rect(ctx, monitor.x - 1, monitor.y - 2, 3, 2, PALETTE.k);
			rect(ctx, monitor.x, monitor.y - 2, 1, 1, PALETTE.t);
		}
		if (session.mode === 'plan') {
			// Up and out to the monitor's side, between seats, clear of the row behind
			const sheet = { x: seat.x - 28, y: seat.y - 36, w: 12, h: 6 };

			ctx.fillStyle = 'rgba(80, 160, 255, 0.12)';
			ctx.beginPath();
			ctx.moveTo(monitor.x - 7, monitor.y + 1);
			ctx.lineTo(sheet.x, sheet.y + sheet.h);
			ctx.lineTo(sheet.x + sheet.w, sheet.y + sheet.h);
			ctx.lineTo(monitor.x - 4, monitor.y + 1);
			ctx.closePath();
			ctx.fill();
			ctx.fillStyle = 'rgba(120, 190, 255, 0.6)';
			for (let x = 0; x <= sheet.w; x += 4) ctx.fillRect(sheet.x + x, sheet.y, 1, sheet.h + 1);
			for (let y = 0; y <= sheet.h; y += 3) ctx.fillRect(sheet.x, sheet.y + y, sheet.w + 1, 1);
			rect(
				ctx,
				sheet.x + 1 + (Math.floor(time * 3) % 3) * 4,
				sheet.y + 1 + (Math.floor(time * 2) % 2) * 3,
				3,
				2,
				PALETTE.W,
			);
		}

		const turn = worker.turnAt === null || worker.turnAt === undefined ? 0 : this.time - worker.turnAt;

		if (session.status === 'working' && turn > STEAM_SECONDS)
			for (let wisp = 0; wisp < (turn > HOT_SECONDS ? 4 : 2); wisp++) {
				const rise = (time * 0.6 + wisp / 4) % 1;

				ctx.fillStyle = `rgba(220, 225, 235, ${(0.4 * (1 - rise)).toFixed(2)})`;
				ctx.fillRect(
					Math.round(seat.x + 6 + wisp * 3 + Math.sin(time * 2 + wisp) * 2),
					Math.round(seat.y - 14 - rise * 14),
					1,
					2,
				);
			}
		if (session.status === 'working' && turn > HOT_SECONDS && Math.floor(time * 2) % 2)
			rect(ctx, seat.x - 13, seat.y - 5, 26, 1, PALETTE.r);

		const compacted = this.time - (worker.compactedAt ?? -Infinity);

		if (compacted < COMPACT_SECONDS) this.drawCube(ctx, worker, seat, compacted / COMPACT_SECONDS);
	}

	// The head a session's grey wears: as big as its context is full, bursting past the biggest when it's about to
	// compact itself; given its grey, while it's compacting, squeezed down from the size it was through those between
	headOf(session, worker) {
		const now = greyLook(session).head;
		const along = (this.time - (worker?.compactedAt ?? -Infinity)) / COMPACT_SECONDS;

		if (!worker?.compactedFrom || along >= SQUEEZED) return now;

		const from = HEAD_SIZES.indexOf(worker.compactedFrom);
		const to = HEAD_SIZES.indexOf(now);

		return HEAD_SIZES[Math.min(to, from + Math.floor((to - from + 1) * (along / SQUEEZED) ** 2))];
	}

	// Compacted context: squeezed out of its grey's skull, a cube pops onto the floor and is carted to the recycler in
	// engineering, along the spine
	drawCube(ctx, worker, seat, along) {
		if (along < SQUEEZED) return;

		const floor = { x: worker.seat.x - 0.5, y: worker.seat.y + 0.15 };
		const points = [
			floor,
			...this.route(floor, worker.room, recyclerAt(this.layout.engineering), this.layout.engineering),
		].map(point => this.art(point));
		const lengths = points
			.slice(1)
			.map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
		const total = lengths.reduce((sum, length) => sum + length, 0);
		const crown = worker.crown ?? { x: seat.x - 10, y: seat.y - 16 };
		const popped = Math.min(1, (along - SQUEEZED) / (POPPED - SQUEEZED));
		let at = {
			x: crown.x + (points[0].x - crown.x) * popped,
			y: crown.y + (points[0].y - crown.y) * popped - Math.sin(popped * Math.PI) * 12,
		};

		if (popped < 1) {
			ctx.globalAlpha = 1 - popped;
			for (const [dx, dy] of [
				[-3, -1],
				[3, -2],
				[0, -4],
			])
				rect(ctx, crown.x + dx, crown.y + dy - popped * 4, 2, 1, PALETTE.W);
			ctx.globalAlpha = 1;
		}
		if (along >= POPPED) {
			let left = ((along - POPPED) / (1 - POPPED)) * total;
			let index = 0;

			while (index < lengths.length - 1 && left > lengths[index]) left -= lengths[index++];

			const [from, to] = [points[index], points[index + 1] ?? points[index]];
			const part = lengths[index] ? left / lengths[index] : 1;

			at = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
		}
		rect(ctx, at.x - 3, at.y - 5, 6, 5, PALETTE.k);
		rect(ctx, at.x - 2, at.y - 4, 4, 3, PALETTE.l);
		rect(ctx, at.x - 2, at.y - 3, 4, 1, PALETTE.w);
	}

	// Power from each engine's reactor along the hall to the bays where its sessions are at work, pulses running from its
	// door to theirs
	// At each answer: when its cache's countdown and its keeping's were read, to run them down smoothly between answers, and when the latest
	// ping or nudge was typed into it, for the drink it takes
	noteKeeping(worker, session) {
		if (session.context?.cache) worker.cacheAt = this.time;
		if (session.warmth) worker.warmAt = this.time;
		// Its keeper reading its reply: from when it began, till the nudge is typed or it's left to wait
		worker.readAt = session.reading ? this.time - session.reading.ago / 1000 : undefined;

		const boost = session.boost;

		if (!boost) return;

		const at = this.time - boost.ago / 1000;

		if (worker.boostAt === undefined || Math.abs(at - worker.boostAt) > 2) worker.boostAt = at;
	}

	// How far a grey waiting at its seat has nodded off, 0 to 1: how much of its cache's life has run out. Asking, at
	// work, or not known, it's wide awake.
	drowseOf(worker) {
		const { session } = worker;
		const cache = session.context?.cache;

		// Waiting on its own background work it's woken by that, not by anyone
		if (session.status !== 'ready' || session.background?.length || !cache?.life || this.drinking(worker)) return 0;

		const left = cache.left - (this.time - (worker.cacheAt ?? this.time)) * 1000;

		return Math.max(0, Math.min(1, 1 - left / cache.life));
	}

	// Its keeper is reading its reply to decide what next
	reading(worker) {
		return worker.readAt !== undefined;
	}

	// Taking a drink: the whole time its keeper has its reply, and for a few seconds after a ping or a nudge was typed
	// into it; then the cup is set back
	drinking(worker) {
		return worker.sipAt !== undefined;
	}

	// A drink begins when there's cause (the cup lifted) and ends a lift after the cause has passed (the cup set back)
	tendSip(worker) {
		const thirsty =
			(this.reading(worker) && Boolean(drinkOf(worker.session))) ||
			this.time - (worker.boostAt ?? -Infinity) < DRINK_SECONDS;

		if (thirsty) {
			worker.sipAt ??= this.time;
			worker.sipEndAt = undefined;

			return;
		}
		if (worker.sipAt === undefined) return;
		worker.sipEndAt ??= this.time;
		if (this.time - worker.sipEndAt >= LIFT_SECONDS) worker.sipAt = worker.sipEndAt = undefined;
	}

	// How far the cup is lifted to its mouth, 0 to 1: up over a lift at the drink's start, held, down over one at its end
	sipLift(worker) {
		const up = Math.min(1, (this.time - worker.sipAt) / LIFT_SECONDS);
		const down = worker.sipEndAt === undefined ? 1 : Math.max(0, 1 - (this.time - worker.sipEndAt) / LIFT_SECONDS);

		return Math.min(up, down);
	}

	drawSip(ctx, worker, at, neck) {
		const spot = { x: at.x + 2, y: neck - 1 };

		if (drinkOf(worker.session) === 'warm' && paperOf(worker.session)) {
			// Tipped up to its mouth, lid first, its sleeve round the middle
			for (let step = 0; step < 3; step++)
				rect(ctx, spot.x + step, spot.y - step, 3, 3, [PAPER.cup, PAPER.sleeve, PALETTE.k][step]);

			return;
		}
		if (drinkOf(worker.session) === 'warm') {
			for (let step = 0; step < 3; step++)
				rect(ctx, spot.x + step, spot.y - step, 3, 3, step === 1 ? '#e8e2d6' : PALETTE.k);
			rect(ctx, spot.x + 3, spot.y + 2, 1, 3, PALETTE.a);

			return;
		}
		// The giant cup lifted off the desk to its mouth, its straw between its lips, a long pull on it, and set back
		const lift = this.sipLift(worker);
		// Held beside its head on the side it stands, above the desk it sits behind, the straw bent across to its mouth
		const held = { x: at.x + 10, y: neck + 1 };
		const desk = { x: at.x + 7, y: at.y + 2 };
		const slurp = lift === 1 ? Math.floor(this.time * 3) % 2 : 0;
		const cup = {
			x: Math.round(desk.x + (held.x - desk.x) * lift),
			y: Math.round(desk.y + (held.y - desk.y) * lift) - slurp,
		};

		this.drawCup(ctx, cup, { straw: lift < 1 });
		if (lift < 1) return;
		// The straw straight out of its lid down to its lips; its hand round the cup
		const reach = cup.x - at.x - 4;

		for (let step = 0; step <= reach; step++)
			rect(ctx, cup.x - step, cup.y - 10 + Math.round((step * 6) / Math.max(1, reach)), 1, 1, CUP.straw);
		rect(ctx, cup.x - 4, cup.y - 5, 2, 3, PALETTE.a);
	}

	// A giant fountain cup of something caffeinated, `spot` its foot: wider at the rim, white at its top and its foot and
	// red between with a white and yellow mark on it, a domed lid and a straight orange straw
	drawCup(ctx, spot, { straw = true } = {}) {
		const { x, y } = spot;
		// Its body from the rim down, narrowing toward its foot
		const rows = [
			[-3, 7],
			[-3, 7],
			[-3, 7],
			[-3, 6],
			[-2, 5],
			[-2, 5],
			[-2, 5],
			[-2, 4],
		];

		rows.forEach(([from, w], row) => {
			const at = y - rows.length + 1 + row;
			const red = row >= 2 && row <= 5;

			rect(ctx, x + from - 1, at, w + 2, 1, PALETTE.k);
			rect(ctx, x + from, at, w, 1, red ? CUP.red : CUP.white);
			rect(ctx, x + from, at, 1, 1, red ? CUP.lit : CUP.white);
			rect(ctx, x + from + w - 1, at, 1, 1, red ? CUP.shade : CUP.whiteShade);
		});
		rect(ctx, x - 2, y + 1, 4, 1, PALETTE.k);
		// Its mark on the red: a yellow bolt with a white flash beside it
		rect(ctx, x, y - 5, 1, 1, CUP.zap);
		rect(ctx, x - 1, y - 4, 2, 1, CUP.zap);
		rect(ctx, x - 1, y - 3, 1, 1, CUP.zap);
		rect(ctx, x + 1, y - 5, 1, 2, CUP.white);
		rect(ctx, x - 2, y - 2, 1, 1, CUP.white);
		// The lid, clear plastic domed over the rim and wider than it, and the straw straight up out of it
		const lid = y - rows.length;

		rect(ctx, x - 5, lid - 1, 11, 2, PALETTE.k);
		rect(ctx, x - 4, lid, 9, 1, CUP.lid);
		rect(ctx, x - 3, lid - 2, 7, 1, PALETTE.k);
		rect(ctx, x - 2, lid - 1, 5, 1, CUP.lid);
		rect(ctx, x - 1, lid - 1, 1, 1, CUP.white);
		if (!straw) return;
		rect(ctx, x + 1, lid - 5, 1, 4, CUP.straw);
		rect(ctx, x + 1, lid - 5, 1, 1, CUP.strawLit);
	}

	// Its coffee or giant cup on its way down the tube to it, or back up, while that's going on
	serving(worker) {
		const { serving } = worker;

		return serving && this.time - serving.at < SERVE_SECONDS && this.pipeFrom(worker.seat) ? serving : null;
	}

	// What keeps it going on the console beside it, `at` the console's front (art pixels): a mug of coffee kept warm, a
	// giant cup of something caffeinated kept going. Off the console while it's drinking; brought down the tube by its
	// nozzle when it's given, and taken back up it when it's taken away.
	drawPick(ctx, worker, at) {
		if (this.drinking(worker)) return;

		const serving = this.serving(worker);
		const kind = serving ? (serving.give ?? serving.take) : drinkOf(worker.session);
		const paper = serving ? serving.paper : paperOf(worker.session);
		const spot = drinkSpot(at);
		// The cup stands back on the desk's top, behind the mug's place at its front edge; each one's top, where the
		// nozzle holds it: the paper cup's is its lid
		const drink = kind === 'warm' ? { x: spot.x, top: spot.y - (paper ? 9 : 6) } : { x: spot.x + 1, top: spot.y - 15 };

		if (!serving) {
			if (kind === 'warm' && !paper) this.drawPot(ctx, spot.x + POT_ASIDE, spot.y, { hot: true });

			return this.drawDrink(ctx, worker, kind, spot, 0, paper);
		}

		const ceiling = this.pipeFrom(worker.seat)[0].y;
		const t = (this.time - serving.at) / SERVE_SECONDS;
		const down = (t < 0.3 && t / 0.3) || (t < 0.7 && 1) || Math.max(0, 1 - (t - 0.7) / 0.3);
		const mouth = Math.round(ceiling + (drink.top - 1 - ceiling) * down);
		const held = serving.give ? t < 0.5 : t >= 0.5;

		// Held in the nozzle, out of the ceiling and back into it
		ctx.save();
		ctx.beginPath();
		ctx.rect(drink.x - 20, ceiling, 40, at.y - ceiling + 4);
		ctx.clip();
		this.drawDrink(ctx, worker, kind, spot, held ? mouth + 1 - drink.top : 0, paper);
		ctx.restore();
		this.drawNozzle(ctx, drink.x, ceiling, mouth);
	}

	// A mug of coffee, steaming while it sits on the desk, or a giant cup of something caffeinated, `spot` the mug's place at the
	// desk's front edge, `lift` art pixels up from it (negative)
	// What a session kept until its time ran out leaves on its console, `at` its seat's desk: kept warm, its mug drained,
	// a ring of coffee dried in the bottom and no steam off it; kept going, its giant cup tipped over on its side, the
	// lid come off beside it and the last of it spilt
	drawSpentDrink(ctx, kind, at, paper = false) {
		const spot = drinkSpot(at);
		const { x, y } = spot;

		// Kept warm to go: the paper cup drained, its lid off and dropped on the desk beside it
		if (kind === 'warm' && paper) {
			this.drawPaperCup(ctx, x, y);
			rect(ctx, x - 2, y - 6, 5, 1, PAPER.dregs);
			rect(ctx, x + 4, y - 1, 6, 2, PALETTE.k);
			rect(ctx, x + 5, y - 1, 4, 1, PAPER.cup);

			return;
		}
		if (kind === 'warm') {
			this.drawPot(ctx, x + POT_ASIDE, y, { hot: false });
			rect(ctx, x - 3, y - 6, 7, 7, PALETTE.k);
			rect(ctx, x - 2, y - 5, 5, 5, '#e8e2d6');
			// Empty: the dark of its inside at the rim, a stain round it
			rect(ctx, x - 2, y - 5, 5, 1, '#1c1611');
			rect(ctx, x - 2, y - 4, 1, 1, '#8a6a4a');
			rect(ctx, x + 2, y - 4, 1, 1, '#8a6a4a');
			rect(ctx, x + 4, y - 4, 2, 3, PALETTE.k);
			rect(ctx, x + 4, y - 3, 1, 1, '#e8e2d6');

			return;
		}

		// On its side along the desk's top, its foot toward the grey's place and its mouth away
		const floor = y - 5;
		const left = x - 4;

		// The spill, out from its mouth along the desk
		rect(ctx, left + 11, floor, 6, 1, '#7a2416');
		rect(ctx, left + 13, floor + 1, 3, 1, '#7a2416');
		// Its body lying, narrow at the foot and widening to the rim
		rect(ctx, left - 1, floor - 5, 13, 6, PALETTE.k);
		rect(ctx, left, floor - 4, 3, 3, CUP.white);
		rect(ctx, left + 3, floor - 4, 5, 4, CUP.red);
		rect(ctx, left + 3, floor - 4, 5, 1, CUP.lit);
		rect(ctx, left + 3, floor - 1, 5, 1, CUP.shade);
		rect(ctx, left + 8, floor - 4, 3, 4, CUP.white);
		rect(ctx, left + 8, floor - 1, 3, 1, CUP.whiteShade);
		rect(ctx, left, floor - 1, 3, 1, PALETTE.k);
		// Its mark, on its side with it
		rect(ctx, left + 4, floor - 3, 2, 1, CUP.zap);
		rect(ctx, left + 5, floor - 2, 2, 1, CUP.zap);
		// Its open mouth, dark
		rect(ctx, left + 11, floor - 4, 1, 4, '#2a0f0a');
		// The lid come off, flat on the desk past the spill, and the straw lying by it
		rect(ctx, left + 17, floor - 1, 7, 2, PALETTE.k);
		rect(ctx, left + 18, floor - 1, 5, 1, CUP.lid);
		rect(ctx, left + 13, floor - 2, 5, 1, CUP.straw);
	}

	// Kept warm the long way, the coffee pot it's poured from, on a warmer, `x` its left and `y` the desk under it: full
	// and on a hot plate while it's kept; drained, a ring dried in its bottom and the plate gone cold once that ran out
	drawPot(ctx, x, y, { hot }) {
		rect(ctx, x - 1, y - 1, 9, 2, PALETTE.k);
		rect(ctx, x, y - 1, 7, 1, hot ? POT.hot : POT.cold);
		rect(ctx, x, y - 8, 7, 7, PALETTE.k);
		rect(ctx, x + 1, y - 10, 5, 3, PALETTE.k);
		rect(ctx, x + 2, y - 9, 3, 1, POT.lid);
		rect(ctx, x + 6, y - 7, 2, 1, PALETTE.k);
		rect(ctx, x + 7, y - 7, 1, 4, PALETTE.k);
		if (hot) {
			rect(ctx, x + 1, y - 7, 5, 1, POT.glass);
			rect(ctx, x + 1, y - 6, 5, 4, POT.coffee);
			rect(ctx, x + 1, y - 6, 1, 2, POT.lit);

			return;
		}
		rect(ctx, x + 1, y - 7, 5, 5, POT.glass);
		rect(ctx, x + 1, y - 3, 5, 1, POT.lit);
	}

	// A paper cup of coffee, `x, y` the middle of its foot: narrowing to the foot, a sleeve round it, no lid
	drawPaperCup(ctx, x, y) {
		rect(ctx, x - 3, y - 6, 7, 3, PALETTE.k);
		rect(ctx, x - 2, y - 3, 5, 4, PALETTE.k);
		rect(ctx, x - 2, y - 6, 5, 2, PAPER.cup);
		rect(ctx, x - 1, y - 3, 3, 3, PAPER.cup);
		rect(ctx, x - 2, y - 4, 5, 1, PAPER.sleeve);
		rect(ctx, x - 1, y - 3, 3, 1, PAPER.sleeve);
	}

	drawDrink(ctx, worker, kind, spot, lift, paper = false) {
		const { x } = spot;
		const y = spot.y + lift;

		// The giant cup stands at the desk's front, too tall to stand back at the monitor's foot
		if (kind !== 'warm') return this.drawCup(ctx, { x: x + 1, y: y - 5 }, { straw: !lift });
		if (paper) {
			this.drawPaperCup(ctx, x, y);
			// Its lid, a sip hole to one side, where the steam comes off
			rect(ctx, x - 4, y - 8, 9, 2, PALETTE.k);
			rect(ctx, x - 3, y - 9, 7, 1, PALETTE.k);
			rect(ctx, x - 3, y - 8, 7, 1, PAPER.cup);
			rect(ctx, x + 1, y - 8, 1, 1, PAPER.hole);
			if (lift) return;
			this.drawSteam(ctx, worker, x + 1, y - 10);

			return;
		}

		rect(ctx, x - 3, y - 6, 7, 7, PALETTE.k);
		rect(ctx, x - 2, y - 5, 5, 5, '#e8e2d6');
		rect(ctx, x - 2, y - 5, 5, 1, '#5a3a22');
		rect(ctx, x + 4, y - 4, 2, 3, PALETTE.k);
		rect(ctx, x + 4, y - 3, 1, 1, '#e8e2d6');
		if (lift) return;

		this.drawSteam(ctx, worker, x, y - 8);
	}

	// A wisp rising off a hot drink from `x, y`, fading as it goes
	drawSteam(ctx, worker, x, y) {
		const rise = (this.time * 0.9 + worker.seed) % 1;

		ctx.globalAlpha = 0.7 * (1 - rise);
		rect(ctx, x + (Math.floor(rise * 3) % 2), y - Math.round(rise * 6), 1, 2, PALETTE.W);
		ctx.globalAlpha = 1;
	}

	// Where a worker's feet are in art pixels: where it walks, or at its place, raised off a seat's mark unless it sits
	// in a housing
	standingAt(worker) {
		const walking = this.walking(worker);
		const at = this.art(walking ? worker : this.placeOf(worker));

		// At a cabinet: up on its stool, once that's out
		if (!walking && worker.playing) at.y -= Math.round(STOOL.tall * this.stoolOf(worker).up);
		// Standing by the TV: on the floor, as walking; on a couch a little up; at a console up on its chair
		if (!walking && !worker.playing && !worker.standing && !worker.seat?.housing && !onSpot(worker))
			at.y -= worker.lounging ? 4 : 10;

		return at;
	}

	// The worker: its body, and over it a head sized by its context. Its state shows in how it carries on: typing at
	// work, a thought bubble between tools, waving when asking, blinking when idle, dozing when stopped or waiting out a
	// usage limit; on its feet walking somewhere.
	drawWorker(ctx, worker) {
		const { session } = worker;
		const walking = this.walking(worker);
		const at = this.standingAt(worker);

		worker.headX = at.x;

		// Deleted: whole while the emitter comes down, then crumbling from the top down under its beam, its dust falling
		// to a heap where it was
		if (worker.vaporizedAt !== undefined && !worker.crumbling) {
			const gone = Math.max(0, Math.min(1, (this.time - worker.vaporizedAt - GREY_ZAP.down) / VAPOR_SECONDS));

			worker.crumbling = true;
			const top = at.y - 26;

			worker.crumble = { x: at.x, line: Math.round(top + (worker.dustAt.y - top) * gone), gone };
			ctx.save();
			ctx.beginPath();
			ctx.rect(at.x - 24, worker.crumble.line, 48, 60);
			ctx.clip();
			this.drawWorker(ctx, worker);
			ctx.restore();
			worker.crumbling = false;

			return;
		}

		const making = (this.time - (worker.madeAt ?? -Infinity)) / MAKE_SECONDS;

		if (worker.leaving && worker.vaporizedAt === undefined) this.drawBeam(ctx, at, 1 - worker.opacity);
		if (worker.leaving && worker.vaporizedAt === undefined && worker.opacity < 0.5) return;
		if (making < 1) {
			this.drawBeam(ctx, at, 1 - making / 2);
			ctx.save();
			ctx.beginPath();
			ctx.rect(at.x - 20, at.y - Math.round(34 * making), 40, Math.round(34 * making) + 1);
			ctx.clip();
		}

		const typing = session.status === 'working' && session.tool;
		const thinking = session.status === 'working' && !session.tool;
		// Its hands do the typing (drawTyping); its body bobs along, faster the more caffeine it's on
		const bobRate = BOB_RATE[caffeineOf(session)];
		const bob = typing && bobRate && Math.floor(this.time * bobRate + worker.seed) % 2 ? 1 : 0;
		const waving = session.status === 'waiting' && Math.floor(this.time * 3) % 2;
		// Waiting at its seat as its cache runs down it nods off, and once its cache is gone, sleeps; a drink when it's
		// pinged or nudged wakes it again
		const drowse = !walking && !worker.lounging ? this.drowseOf(worker) : 0;
		const asleep = drowse >= 1;
		const blinking =
			session.status === 'ready' &&
			(drowse >= 0.85 || (this.time + worker.seed) % 4 < 0.15 + Math.max(0, drowse - 0.5) * 3);
		// On the lounge's couch it faces the viewer as at its seat, watching the TV on the near wall, a beer in hand; its
		// empties going to its head the longer it's there
		// At a cabinet it stands and plays instead
		const watching = worker.lounging && !walking && !worker.playing;
		const pose = watching ? this.loungerPose(worker) : null;
		const dozing =
			(!watching && (asleep || session.status === 'stopped' || (session.limit && session.status !== 'working'))) ||
			Boolean(pose?.out);
		const shut = dozing || blinking || Boolean(pose?.shut);
		const size = this.headOf(session, worker);
		const squeezing = size !== this.headOf(session);
		const { colors, worn } = greyLook(session);
		const head = `head-${size}${worn}${shut ? '-shut' : ''}`;
		const drowsing =
			(drowse >= 0.85 && 2) || (drowse >= 0.6 && Math.floor((this.time + worker.seed) * 0.8) % 3 === 0 ? 1 : 0);
		const sag = pose ? pose.sag + pose.lean.y : drowsing;
		const lift = bob + (pose?.hiccup ?? 0);

		// For its arms at the keyboard, drawn with its desk, to rise and fall with it
		worker.lift = lift;
		// Walking: standing, a step, standing, the other step; a short-lived one sits cross-legged on the floor
		const stride = walking && making >= 1 ? STEPS[Math.floor(worker.step) % STEPS.length] : '';
		const sitting = !walking && onSpot(worker);
		const body = (waving && (sitting ? 'bodySitWave' : 'bodyWave')) || (sitting ? 'bodySit' : `body${stride}`);
		// Bent down to pull its stool out from under a cabinet: its head down and forward over it
		const stoop = worker.playing && !walking ? this.stoolOf(worker).bend : 0;
		const neck = at.y - lift - (sitting ? 6 : 5) + sag + Math.round(stoop * 7);

		drawSprite(ctx, body, at.x + (pose?.lurch ?? 0), at.y - lift, {
			colors,
			flip: (walking && worker.facing < 0) || (!walking && worker.seat?.side < 0),
		});
		if (burstingOf(session)) {
			const { h: tall } = spriteSize(head);
			const beat = 0.5 + 0.5 * Math.sin(this.time * GLOW_RATE * 2 * Math.PI);
			const glow = ctx.createRadialGradient(at.x, neck - tall / 2, 2, at.x, neck - tall / 2, 14 + beat * 4);

			glow.addColorStop(0, `rgba(255, 70, 50, ${0.1 + beat * 0.2})`);
			glow.addColorStop(1, 'rgba(255, 70, 50, 0)');
			ctx.fillStyle = glow;
			ctx.fillRect(at.x - 20, neck - tall / 2 - 20, 40, 40);
		}
		const aside =
			(squeezing ? (Math.floor(this.time * 20) % 2) * 2 - 1 : 0) +
			(pose ? pose.sway + pose.lean.x : 0) +
			Math.round(stoop * 4) * (worker.seat?.side ?? 1);

		const comm = worn && this.litOf('comm', session);

		drawSprite(ctx, head, at.x + aside, neck, {
			colors: {
				...colors,
				...(size === 'bursting' && { r: '#ff4a3a' }),
				...(comm && { h: hsl(comm.hue, 80, 72) }),
			},
		});
		if (comm) {
			const { w, h } = spriteSize(head);
			const tip = commTipOf(head);

			drawBeacon(
				ctx,
				{ x: Math.round(at.x + aside - w / 2) + tip.x, y: Math.round(neck - h) + tip.y },
				comm.hue,
				comm.beat,
			);
		}
		if (worker.playing && !walking) this.drawPlaying(ctx, worker, at);
		if (pose?.flush) this.drawFlush(ctx, size, at.x + aside, neck, pose.flush);
		ctx.globalAlpha = 1;
		if (making < 1) ctx.restore();

		const { w, h } = spriteSize(head);
		const top = neck - h;

		if (pose?.out) {
			// Passed out: its can dropped, on its side by its feet
			const beer = hsl(worker.session.hue ?? 0, 65, 55);

			rect(ctx, at.x + 7, at.y - 2, 5, 3, PALETTE.k);
			rect(ctx, at.x + 8, at.y - 1, 3, 1, beer);
		} else if (watching) {
			// A sip now and then, oftener the more it's had, the can up at its mouth; otherwise resting on the couch's arm;
			// and each half hour, the can done, a toss onto its pile before it opens another
			const beer = hsl(worker.session.hue ?? 0, 65, 55);
			const sipping = (this.time + worker.seed * 3) % (6 - pose.drunk * 2.5) < 1.6;
			const toss = this.time - (worker.tossedAt ?? -Infinity);
			const can = sipping ? { x: at.x + pose.sway, y: neck - 2 } : { x: at.x + 6, y: at.y - 6 };

			if (toss < TOSS_SECONDS) {
				const t = toss / TOSS_SECONDS;
				const pile = this.canAt(worker, worker.cans - 1);
				const flying = {
					x: Math.round(at.x + 6 + (pile.x - at.x - 6) * t),
					y: Math.round(at.y - 6 + (pile.y - 4 - (at.y - 6)) * t - Math.sin(t * Math.PI) * 12),
				};

				rect(ctx, flying.x - 1, flying.y - 1, Math.floor(t * 6) % 2 ? 5 : 3, Math.floor(t * 6) % 2 ? 3 : 5, PALETTE.k);
				rect(ctx, flying.x, flying.y, 1, 1, beer);
			} else if (sipping) {
				for (let step = 0; step < 3; step++) rect(ctx, can.x + step, can.y - step, 2, 2, step === 1 ? beer : '#d4dae4');
				rect(ctx, can.x + 3, can.y - 2, 1, 1, PALETTE.W);
				rect(ctx, can.x + 3, can.y + 1, 1, 3, PALETTE.a);
			} else {
				rect(ctx, can.x - 1, can.y - 1, 3, 5, PALETTE.k);
				rect(ctx, can.x, can.y, 1, 3, beer);
				rect(ctx, can.x, can.y, 1, 1, PALETTE.g);
			}
		}
		if (!watching && !walking && worker.seat && drinkOf(session) && this.drinking(worker))
			this.drawSip(ctx, worker, at, neck);
		if (thinking) this.thoughts.push({ x: at.x, top, w, seed: worker.seed, ceiling: this.ceilingOf(worker.room) });
		if (dozing) {
			// One slow z at a time, drifting up and fading as it goes
			const rise = (this.time * 0.25 + worker.seed) % 1;

			ctx.globalAlpha = Math.min(1, rise * 4, (1 - rise) * 2) * 0.8;
			pixelText(ctx, 'z', at.x + w / 2 + 1 + Math.round(rise * 3), top + 4 - Math.round(rise * 8), {
				color: session.status === 'stopped' ? PALETTE.l : PALETTE.r,
			});
			ctx.globalAlpha = 1;
		}
		if (this.time - (worker.finishedAt ?? -Infinity) < SPARKLE_SECONDS)
			this.drawSparkle(ctx, at.x, top + h / 2, (this.time - worker.finishedAt) / SPARKLE_SECONDS);

		worker.top = top;
		worker.crown = { x: at.x, y: top };
		worker.screen = this.toScreen({ x: at.x, y: neck - h / 2 });
		this.hits.push({
			...this.toScreen({ x: at.x, y: neck - 2 }),
			r: (h / 2 + 3) * this.camera.zoom,
			kind: 'worker',
			worker,
		});
	}

	// A deleted grey's (or its monitor's) dust as it crumbles, `gone` 0 to 1: specks breaking off at the line eating down
	// it and falling, and the heap they make growing at `dustAt`; `seedKey` names it, so its specks fall their own way
	drawCrumbling(ctx, { x: middle, line, gone }, dustAt, seedKey) {
		const floor = dustAt.y;

		for (let speck = 0; speck < 26; speck++) {
			const seed = seeded(`${seedKey}|dust${speck}`);
			const start = (speck / 26) * 0.9;
			const fall = (gone - start) / 0.35;

			if (fall <= 0 || fall >= 1) continue;

			const from = Math.min(line, floor - 2);
			const x = middle - 7 + Math.round(seed * 14) + Math.round(Math.sin(seed * 20 + fall * 3) * 2);
			const y = Math.round(from + (floor - from) * fall * fall);

			rect(ctx, x, y, 1, 1, speck % 3 ? DUST.light : DUST.dark);
		}
		this.drawDustHeap(ctx, dustAt, gone);
	}

	// Playing a cabinet: an arm up on its stick, working it, now and then both hands slapping the buttons
	drawPlaying(ctx, worker, at) {
		const toward = worker.seat?.side ?? 1;
		const beat = Math.floor(this.time * 3 + worker.seed);
		const wiggle = beat % 2;
		const mashing = Math.floor((this.time + worker.seed * 5) / 4) % 3 === 0;
		// The stick stays where it is on the cabinet as the grey steps up to it: from the floor its arm reaches up for
		// it, from the stool straight out
		const { bend, up } = this.stoolOf(worker);
		const stick = at.y - 14 + Math.round(STOOL.tall * up);
		const playing = { x: at.x + toward * (8 + wiggle), y: stick - (mashing ? wiggle : 0) };
		// Bent down for its stool, its hand is on that instead: on its near edge, going out with it
		const stool = this.stoolSpot(worker);
		const hand = {
			x: Math.round(mix(playing.x, stool.x + toward * -5, bend)),
			y: Math.round(mix(playing.y, stool.y - STOOL.tall, bend)),
		};
		const shoulder = { x: at.x + toward * 3, y: at.y - 5 + Math.round(bend * 5) };

		drawLimb(ctx, shoulder, hand, PALETTE.a);
	}

	// A heap of dust, `size` 0 to 1 of its full size
	// Who rests where: `resting` each in a seat of the lounge's couches, two to a couch, as `lounging`, a seat nobody
	// is in null. Each keeps its seat while it stays (one deleted there until its dust has gone), and nobody is moved
	// to fill a seat left empty, so a couch can be left with one on it; a newcomer takes the first empty seat, or a new
	// couch dropped out of the tube after the rest. A couch goes only once both its seats are empty: zapped to ash
	// where it stands by the emitter let down from the ceiling, the lounge its size until the ash is sucked up, and
	// only then taken out, those after it sliding up to close the gap (slideCouches). One couch always stays, waiting.
	seatLoungers(resting) {
		const held = new Set(this.dust.map(({ key }) => key).filter(Boolean));
		const slots = (this.lounging ?? []).map(key => (key && (resting.includes(key) || held.has(key)) ? key : null));

		this.couchIds ??= [];
		this.couchDrops ??= [];
		this.couchZaps ??= [];
		this.couchesDoomed ??= new Set();

		const doomed = this.couchesDoomed;

		// In whole couches while it's worked out
		if (slots.length % 2) slots.push(null);

		// Zapped, and their ash gone: taken out together, so nothing still falling or burning is moved under
		if (
			doomed.size &&
			!this.couchZaps.length &&
			!this.couchDrops.length &&
			!this.dust.some(({ couch }) => couch !== undefined)
		) {
			for (const couch of [...doomed].sort((a, b) => b - a)) {
				slots.splice(couch * 2, 2);
				this.couchIds.splice(couch, 1);
			}
			doomed.clear();
		}

		const seated = new Set(slots.filter(Boolean));

		for (const key of resting) {
			if (seated.has(key)) continue;

			const free = slots.findIndex((slot, index) => slot === null && !doomed.has(Math.floor(index / 2)));
			const at = free < 0 ? slots.length : free;

			if (free < 0) {
				slots.push(null, null);
				// Past those there were: dropped in. The first ever laid are simply there, as is the one that waits
				if (this.couches !== undefined && at / 2 >= this.couches)
					this.couchDrops.push({ index: at / 2, at: this.time });
			}
			slots[at] = key;
		}

		const empty = couch => !slots[couch * 2] && !slots[couch * 2 + 1];
		const couches = Array.from({ length: slots.length / 2 }, (_, couch) => couch);
		let standing = couches.filter(couch => !doomed.has(couch)).length;

		// A couch with empties still lying by it stays until the tube has had them
		const littered = new Set((this.litter ?? []).map(({ couch }) => couch));

		for (const couch of couches.reverse()) {
			if (doomed.has(couch) || !empty(couch) || standing <= 1 || !this.lounge) continue;
			if (littered.has(this.couchIds[couch])) continue;
			doomed.add(couch);
			standing--;
			this.couchDrops = this.couchDrops.filter(({ index }) => index !== couch);
			this.couchZaps.push({ index: couch, at: this.time });
		}
		// Nobody resting and nothing on its way out: the one couch left waits, the lounge laid as for nobody
		if (!slots.some(Boolean) && !doomed.size) slots.length = 0;
		this.couches = Math.max(1, slots.length / 2);
		// The last couch's second seat, empty, isn't counted: the lounge is laid for those seats up to the last taken
		if (slots.at(-1) === null && slots.at(-2)) slots.pop();
		for (let couch = 0; couch < this.couches; couch++)
			this.couchIds[couch] ??= this.couchesMade = (this.couchesMade ?? 0) + 1;
		this.couchIds.length = this.couches;
		this.lounging = slots;

		return slots;
	}

	// Each step: every couch a little nearer its place among the lounge's, from where it was last shown (kept by where
	// it stands from the lounge's middle, so it goes with the lounge when the rooms move round), and whoever sits on
	// it carried along. How far each still is from its place, by its index, for the lounge to draw it there.
	slideCouches(seconds) {
		const { lounge } = this;

		if (!lounge) return;

		const near = 1 - Math.exp(-seconds * COUCH_SLIDE);
		const toward = (from, to) => (Math.abs(to - from) < 0.01 ? to : from + (to - from) * near);
		const shown = new Map();

		this.couchShifts = (this.couchIds ?? []).map((id, couch) => {
			const seat = loungeSeatAt(lounge, couch * 2);
			const goal = { x: seat.x - lounge.x - lounge.w / 2, y: seat.y - lounge.y };
			const was = this.couchShown?.get(id) ?? goal;
			const now = { x: toward(was.x, goal.x), y: toward(was.y, goal.y) };

			shown.set(id, now);

			return now.x === goal.x && now.y === goal.y ? null : { x: now.x - goal.x, y: now.y - goal.y };
		});
		this.couchShown = shown;
		(this.lounging ?? []).forEach((key, index) => {
			const worker = key && this.workers.get(key);
			const shift = this.couchShifts[Math.floor(index / 2)];

			if (!worker?.lounging || worker.playing || !worker.seat || worker.room !== lounge) return;

			const seat = loungeSeatAt(lounge, index);

			Object.assign(worker.seat, { x: seat.x + (shift?.x ?? 0), y: seat.y + (shift?.y ?? 0) });
		});
	}

	// How many couches the lounge must keep room for beyond those needed: up to the last still being zapped or lying in
	// ash; none while nothing is
	couchesHeld() {
		return Math.max(
			0,
			...(this.couchZaps ?? []).map(({ index }) => index + 1),
			...this.dust.map(({ couch }) => (couch === undefined ? 0 : couch + 1)),
		);
	}

	// Which couches the lounge mustn't draw: those being zapped, each drawn crumbling by its zap, those gone to ash, and
	// any past those needed: its ash sucked up, the lounge is still laid with it until it's laid again
	couchesGone() {
		const laid = Math.ceil(Math.max(this.lounge?.count ?? 0, 1) / 2);
		const needed = this.couches ?? laid;

		return new Set([
			...(this.couchesDoomed ?? []),
			...(this.couchZaps ?? []).map(({ index }) => index),
			...this.dust.map(({ couch }) => couch).filter(couch => couch !== undefined),
			...Array.from({ length: Math.max(0, laid - needed) }, (_, past) => needed + past),
		]);
	}

	// How high a couch hangs from the tube's nozzle before it drops, in art pixels: its top at the nozzle's mouth, let
	// down just under the lounge's ceiling
	couchHang(index) {
		const seat = loungeSeatAt(this.lounge, index * 2);
		const foot = this.art(seat).y;
		const ceiling = this.art({ x: 0, y: this.lounge.y }).y + 2;

		return Math.max(0, Math.min(40, foot - 19 - (ceiling + 10)));
	}

	// How far up each couch dropping out of the tube still is, in art pixels, by its index
	couchesLifted() {
		const lifted = [];
		const { down, fall, settle } = COUCH_DROP;

		for (const { index, at } of this.couchDrops ?? []) {
			const since = this.time - at;
			const hang = this.lounge ? this.couchHang(index) : 0;

			if (since < down) lifted[index] = hang;
			else if (since < down + fall) lifted[index] = hang * (1 - ((since - down) / fall) ** 2);
			else if (since < down + fall + settle)
				lifted[index] = Math.round(Math.sin(((since - down - fall) / settle) * Math.PI) * 2);
		}

		return lifted;
	}

	// The nozzle bringing a couch, and the emitter zapping couches to ash
	couchParts(ctx) {
		const { lounge } = this;

		if (!lounge) return [];

		const ceiling = this.art({ x: 0, y: lounge.y }).y + 2;
		const { down, fall, settle, up } = COUCH_DROP;

		this.couchDrops = (this.couchDrops ?? []).filter(({ at }) => this.time - at < down + fall + settle + up);

		return [
			...this.couchDrops.map(({ index, at }) => {
				const seat = loungeSeatAt(lounge, index * 2);
				const middle = this.art({ x: seat.x + COUCH_SEAT / 2, y: seat.y });
				const since = this.time - at;
				const over = middle.y - 19 - this.couchHang(index) - 1;
				const reach = (() => {
					if (since < down) return since / down;
					if (since < down + fall + settle) return 1;

					return Math.max(0, 1 - (since - down - fall - settle) / up);
				})();

				return {
					y: seat.y + LOUNGE_LAYER.legs,
					draw: () => this.drawNozzle(ctx, middle.x, ceiling, Math.round(ceiling + (over - ceiling) * reach)),
				};
			}),
			...this.couchZaps.map(zap => {
				const seat = loungeSeatAt(lounge, zap.index * 2);

				return { y: seat.y + LOUNGE_LAYER.legs, draw: () => this.drawCouchZap(ctx, zap, seat, ceiling) };
			}),
		];
	}

	// A couch no longer needed: the emitter let down from the ceiling over it on the tube's nozzle, its beam crackling
	// down at the couch while it crumbles away from its top, then drawn back up, the ash left for the tube
	drawCouchZap(ctx, zap, seat, ceiling) {
		const since = this.time - zap.at;
		const at = this.art(seat);
		const width = Math.round(COUCH_SEAT * UNIT.x * 2);
		const left = at.x - Math.round(COUCH_SEAT * UNIT.x) / 2;
		const middle = left + Math.floor(width / 2);
		const { down, fire } = COUCH_ZAP;
		const burnt = Math.max(0, Math.min(1, (since - down) / fire));
		const fabric = `hsl(14 ${Math.round(38 * (1 - burnt))}% ${Math.round(42 - 12 * burnt)}%)`;
		const tall = Math.round(19 * (1 - burnt));

		// The couch, its back, cushions and arms, crumbling away from its top once hit
		if (tall > 0) {
			ctx.save();
			ctx.beginPath();
			ctx.rect(left - 6, at.y - tall, width + 12, tall + 6);
			ctx.clip();
			rect(ctx, left - 3, at.y - 19, width + 6, 14, PALETTE.k);
			rect(ctx, left - 2, at.y - 18, width + 4, 12, fabric);
			rect(ctx, left + width / 2, at.y - 17, 1, 11, PALETTE.k);
			rect(ctx, left - 3, at.y - 6, width + 6, 9, PALETTE.k);
			rect(ctx, left - 2, at.y - 5, width + 4, 7, fabric);
			for (const arm of [left - 4, left + width]) {
				rect(ctx, arm, at.y - 9, 4, 12, PALETTE.k);
				rect(ctx, arm + 1, at.y - 8, 2, 10, fabric);
			}
			ctx.restore();
		}
		if (burnt > 0)
			for (let fleck = 0; fleck < 6; fleck++) {
				const drift = (since - down) * 14;

				rect(
					ctx,
					left + ((fleck * 7) % width),
					at.y - tall - 2 - Math.round(drift * (0.4 + (fleck % 3) * 0.3)),
					1,
					1,
					DUST.light,
				);
			}
		this.drawEmitter(ctx, { middle, ceiling, over: at.y - 19 - 14, to: at.y - tall - 1, since, phases: COUCH_ZAP });
	}

	// The emitter let down over a deleted session's grey, wherever it stood: over its head while it crumbles under the
	// beam, which follows the crumbling down to the heap
	drawGreyZap(ctx, zap) {
		const since = this.time - zap.at;
		const room = this.roomAt({ x: zap.x / UNIT.x, y: zap.depth });
		const ceiling = room ? this.art({ x: 0, y: room.y }).y + 2 : zap.top - 30;
		const gone = Math.max(0, Math.min(1, (since - GREY_ZAP.down) / GREY_ZAP.fire));

		this.drawEmitter(ctx, {
			middle: zap.x,
			ceiling,
			over: zap.top - 14,
			to: Math.round(zap.top + (zap.floor - zap.top) * gone) - 1,
			since,
			phases: GREY_ZAP,
		});
	}

	// The emitter on the tube's nozzle, let down from `ceiling` to `over` (kept clear of the ceiling) in `phases.down`
	// seconds: a squat head, its lens lit while it fires for `phases.fire`, its beam crackling down to `to`, then drawn
	// back up over `phases.up`
	drawEmitter(ctx, { middle, ceiling, over, to, since, phases: { down, fire, up } }) {
		const firing = since >= down && since < down + fire;
		// How far down it hangs, 0 to 1
		const reach = (() => {
			if (since < down) return since / down;
			if (since < down + fire) return 1;

			return Math.max(0, 1 - (since - down - fire) / up);
		})();

		if (reach <= 0) return;

		const mouth = Math.round(ceiling + (Math.max(ceiling + 6, over) - ceiling) * reach);

		this.drawNozzle(ctx, middle, ceiling, mouth - 3);
		rect(ctx, middle - 5, mouth - 3, 11, 5, PALETTE.k);
		rect(ctx, middle - 4, mouth - 2, 9, 3, PALETTE.m);
		rect(ctx, middle - 4, mouth - 2, 9, 1, PALETTE.l);
		rect(ctx, middle - 1, mouth + 1, 3, 1, firing ? '#ff6bf0' : '#5a1a16');
		if (!firing) return;
		for (let y = mouth + 2; y <= to; y++) {
			const x = middle + (Math.floor(this.time * 30 + y) % 3) - 1;

			rect(ctx, x, y, 1, 1, y % 2 ? '#ffd0ff' : '#ff6bf0');
		}
		rect(ctx, middle - 2, to, 5, 1, Math.floor(this.time * 20) % 2 ? '#ffffff' : '#ff6bf0');
	}

	// A zapped couch gone to ash: its heap left on the floor where it stood, for the tube to suck up; the zap over once
	// the emitter is back up
	ashCouches() {
		this.couchZaps = (this.couchZaps ?? []).filter(
			({ at }) => this.time - at < COUCH_ZAP.down + COUCH_ZAP.fire + COUCH_ZAP.up,
		);
		for (const zap of this.couchZaps) {
			if (zap.ashed || !this.lounge || this.time - zap.at < COUCH_ZAP.down + COUCH_ZAP.fire - 0.05) continue;

			const seat = loungeSeatAt(this.lounge, zap.index * 2);
			const at = this.art(seat);

			zap.ashed = true;
			this.dust.push({
				x: at.x + Math.round(COUCH_SEAT * UNIT.x) / 2,
				y: at.y + 2,
				depth: seat.y + SPOT_LAYER.heap,
				at: this.time,
				couch: zap.index,
			});
		}
	}

	// The tube's nozzle over a heap of ash at this point of taking it: the ceiling it comes down from and where its
	// mouth is, in art pixels, how far down it reaches (0 to 1) and how much of the heap it has sucked up (0 to 1)
	ashNozzle(heap) {
		const since = this.time - heap.at;
		const room = this.roomAt({ x: heap.x / UNIT.x, y: heap.depth });
		const ceiling = room ? this.art({ x: 0, y: room.y }).y + 2 : heap.y - 40;
		const over = heap.y - 6;
		const { lies, down, sucks, up } = ASH;
		const reach = (() => {
			if (since < lies) return 0;
			if (since < lies + down) return (since - lies) / down;
			if (since < lies + down + sucks) return 1;

			return Math.max(0, 1 - (since - lies - down - sucks) / up);
		})();

		return {
			ceiling,
			mouth: Math.round(ceiling + (over - ceiling) * reach),
			reach,
			sucked: Math.max(0, Math.min(1, (since - lies - down) / sucks)),
		};
	}

	// A heap of ash, lying a moment, then sucked up into the tube: its nozzle let down from the ceiling of the room it
	// lies in to just over it, the heap dwindling as flecks of it rise into the nozzle, and the nozzle drawn back up
	drawAshSucked(ctx, heap) {
		const { ceiling, mouth, reach, sucked } = this.ashNozzle(heap);

		if (sucked < 1) this.drawDustHeap(ctx, heap, 1 - sucked);
		if (reach <= 0) return;

		// Flecks of it rising into the nozzle while it sucks
		if (sucked > 0 && sucked < 1)
			for (let fleck = 0; fleck < 4; fleck++) {
				const rise = (this.time * 2.2 + fleck / 4) % 1;

				rect(
					ctx,
					heap.x + Math.round((1 - rise) * (fleck - 1.5) * 3),
					Math.round(heap.y - 1 + (mouth + 1 - heap.y) * rise),
					1,
					1,
					fleck % 2 ? DUST.light : DUST.dark,
				);
			}
		this.drawNozzle(ctx, heap.x, ceiling, mouth);
	}

	drawDustHeap(ctx, { x, y }, size) {
		const w = Math.round(2 + size * 10);
		const h = Math.max(1, Math.round(size * 3));

		for (let row = 0; row < h; row++) {
			const across = Math.max(1, w - row * 4);

			rect(ctx, x - Math.floor(across / 2), y - row, across, 1, row ? DUST.light : DUST.dark);
		}
	}

	// A column of light, every other pixel lit so the worker shows through it, fading as `strength` goes to nothing
	drawBeam(ctx, at, strength) {
		// Round a person in their suit, and over their helmet
		const height = SUIT_TALL + 8;
		const width = 17;

		ctx.fillStyle = PALETTE.t;
		for (let row = 0; row < Math.round(height * strength); row++)
			for (let column = row % 2; column < width; column += 2)
				ctx.fillRect(at.x - Math.floor(width / 2) + column, at.y - row, 1, 1);
	}

	// Thinking hard, on a head `w` by `h` with its top at `top` and its middle at `x`: its brow knit over its eyes, and
	// its skull glowing softly, brightening and dimming slowly as it mulls it over
	// Thinking: a thought bubble up and to the right of its head (`top` its crown, `w` its width), two small bubbles
	// leading to a cloud in which three dots come one after another, the whole drifting up and down a pixel
	// Two greys over a file they're both changing, their crowns at `from` and `to`, an arc between them as `state` has
	// it. Glaring: an anger mark on each, toward the other, and a spark crackling along the arc, a new jag each moment.
	// Talking: the anger gone, the arc a calm dotted line with a word travelling each way along it. Stuck: the anger
	// blinking, the spark thick and red, and a warning sign at its top. The arc is `target` to the pointer along its
	// middle, away from either grey.
	drawClash(ctx, from, to, state, target) {
		if (!from || !to) return;

		const flicker = Math.floor(this.time * 12);
		const angry = state === 'glaring' || (state === 'stuck' && Math.floor(this.time * 3) % 2 === 0);

		for (const [at, toward] of angry
			? [
					[from, Math.sign(to.x - from.x) || 1],
					[to, Math.sign(from.x - to.x) || -1],
				]
			: []) {
			const mark = { x: at.x + toward * 5, y: at.y + 1 };

			rect(ctx, mark.x - 1, mark.y - 2, 1, 2, PALETTE.r);
			rect(ctx, mark.x + 1, mark.y - 2, 1, 2, PALETTE.r);
			rect(ctx, mark.x - 2, mark.y - 1, 2, 1, PALETTE.r);
			rect(ctx, mark.x + 1, mark.y - 1, 2, 1, PALETTE.r);
		}

		const steps = Math.max(4, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 4));
		const lift = Math.min(24, 6 + Math.abs(to.x - from.x) / 8);
		const arcAt = (along, jag = 0) => ({
			x: Math.round(from.x + (to.x - from.x) * along),
			y: Math.round(from.y - 4 + (to.y - from.y) * along - Math.sin(along * Math.PI) * lift + jag),
		});

		for (let step = 0; step <= steps; step++) {
			const along = step / steps;
			const jag = state === 'talking' ? 0 : ((step * 7 + flicker * 3) % 5) - 2;
			const { x, y } = arcAt(along, jag);

			if (state === 'talking') {
				if (step % 2 === 0) rect(ctx, x, y, 1, 1, PALETTE.t);
			} else if (state === 'stuck') rect(ctx, x, y, 1, 2, (step + flicker) % 4 ? PALETTE.r : PALETTE.y);
			else rect(ctx, x, y, 1, 1, (step + flicker) % 3 ? PALETTE.y : PALETTE.r);
			if (target && along >= 0.2 && along <= 0.8 && step % 2 === 0)
				this.hits.push({ ...this.toScreen(arcAt(along)), r: 4 * this.camera.zoom, ...target });
		}

		// A word each way, passing in the middle
		if (state === 'talking') {
			const travel = (this.time / 2.4) % 1;

			for (const along of [travel, 1 - travel]) {
				const { x, y } = arcAt(along);

				rect(ctx, x - 1, y - 1, 3, 3, PALETTE.T);
				rect(ctx, x, y, 1, 1, PALETTE.W);
			}
		}
		// A warning sign at the top of the arc: it's the person's to settle
		if (state === 'stuck') {
			const { x, y } = arcAt(0.5);

			rect(ctx, x - 3, y - 11, 7, 7, PALETTE.k);
			rect(ctx, x - 2, y - 10, 5, 5, PALETTE.y);
			rect(ctx, x, y - 9, 1, 2, PALETTE.k);
			rect(ctx, x, y - 6, 1, 1, PALETTE.k);
		}
	}

	// The top of a room in art pixels, under which what's drawn in it stays lit; nothing, for one not in a room
	ceilingOf(room) {
		return room?.y === undefined ? undefined : this.art({ x: 0, y: room.y }).y;
	}

	// A thought bubble up and to the right of a head whose crown is at (x, top): two small bubbles leading to a cloud in
	// which three dots come one after another. Where the cloud would rise past `ceiling` (the room's top, beyond which
	// it's dark), it sits beside the head instead, as high as it may. Drawn over the whole scene, after the lighting, so
	// it reads the same in every room.
	drawConcentrating(ctx, { x, top, w, seed, ceiling }) {
		const drift = Math.round(Math.sin((this.time / THINK_DRIFT + seed) * TAU));
		const temple = x + Math.ceil(w / 2);
		const cloud = { x: temple + 1, y: top - 14 + drift, w: 11, h: 7 };
		const dots = Math.floor(this.time * 2.5 + seed * 3) % 3;

		if (ceiling !== undefined && cloud.y < ceiling + 1) {
			cloud.x += Math.min(10, ceiling + 1 - cloud.y);
			cloud.y = ceiling + 1;
		}

		// The small bubbles, from the temple toward the cloud's near corner
		const foot = { x: temple, y: top - 1 + drift };
		const span = { x: cloud.x + 1 - foot.x, y: foot.y - (cloud.y + cloud.h) };

		rect(ctx, foot.x + Math.round(span.x * 0.2), foot.y - 1 - Math.round(span.y * 0.2), 1, 1, PALETTE.W);
		rect(ctx, foot.x + Math.round(span.x * 0.55), foot.y - 3 - Math.round(span.y * 0.55), 2, 2, PALETTE.W);
		// The cloud: a box with its corners off, rimmed in grey so it reads against a white screen too
		rect(ctx, cloud.x + 1, cloud.y, cloud.w - 2, cloud.h, PALETTE.l);
		rect(ctx, cloud.x, cloud.y + 1, cloud.w, cloud.h - 2, PALETTE.l);
		rect(ctx, cloud.x + 1, cloud.y + 1, cloud.w - 2, cloud.h - 2, PALETTE.W);
		rect(ctx, cloud.x + 2, cloud.y, cloud.w - 4, 1, PALETTE.W);
		rect(ctx, cloud.x + 2, cloud.y + cloud.h - 1, cloud.w - 4, 1, PALETTE.W);
		for (let dot = 0; dot < 3; dot++)
			rect(ctx, cloud.x + 2 + dot * 3, cloud.y + 3, 2, 2, dot <= dots ? PALETTE.k : '#d8dde6');
	}

	// Eight points flying out and fading, `time` from 0 to 1
	drawSparkle(ctx, x, y, time) {
		const reach = 3 + Math.round(time * 9);

		ctx.fillStyle = time < 0.5 ? PALETTE.W : PALETTE.y;
		for (let point = 0; point < 8; point++) {
			const angle = (point / 8) * TAU;

			ctx.fillRect(Math.round(x + Math.cos(angle) * reach), Math.round(y + Math.sin(angle) * reach * 0.7), 1, 1);
		}
	}

	// What a session runs beside Claude, as units humming behind its seat, one for each process, their lights as busy as
	// its CPU has been; a shared port puts an antenna on them, its beacon lit
	// A rack for each project's island (or its machine, for those jacked into it), out at its aft end, on its left,
	// where its conduit comes in and nobody stands in front of it: a sled in it for each process its sessions run beside Claude, as many as it holds, and a
	// beacon atop it while any of them serves something. Pressed, it opens the processes of the one that runs some, or
	// offers each that does.
	racks() {
		const racks = new Map();

		for (const worker of this.workers.values()) {
			const { seat, session, lounging, leaving } = worker;
			const { processes = [], services = [] } = session;

			if (!seat || lounging || leaving || (!processes.length && !services.length)) continue;

			const key = seat.island?.key ?? `${session.project}|${seat.housing ? 'machine' : seat.y}`;
			const rack = racks.get(key) ?? { seat, island: seat.island, processes: [], services: [], workers: [] };

			rack.workers.push(worker);
			rack.processes.push(...processes);
			rack.services.push(...services);
			racks.set(key, rack);
		}

		return [...racks.values()].map(rack => ({ ...rack, spot: rackSpotOf(rack) }));
	}

	rackParts(ctx) {
		return this.racks().map(rack => ({ y: rack.spot.y, draw: () => this.drawRack(ctx, this.art(rack.spot), rack) }));
	}

	drawRack(ctx, at, { processes, services, workers }) {
		const count = Math.max(1, Math.min(RACK_SLEDS, processes.length));
		const tall = count * 3 + 2;

		rect(ctx, at.x - 4, at.y - tall, 9, tall, PALETTE.k);
		rect(ctx, at.x - 4, at.y - tall, 1, tall, PALETTE.d);
		for (let unit = 0; unit < count; unit++) {
			const y = at.y - 3 - unit * 3;
			const busy = (processes[unit]?.cpuSeconds ?? 0) > 1;

			rect(ctx, at.x - 2, y, 6, 2, PALETTE.m);
			rect(ctx, at.x - 1, y, 1, 1, busy && Math.floor(this.time * 6 + unit) % 2 ? PALETTE.t : PALETTE.T);
			rect(ctx, at.x + 2, y, 1, 1, Math.floor(this.time * 2 + unit) % 3 ? PALETTE.y : PALETTE.Y);
		}
		if (services.length) {
			rect(ctx, at.x, at.y - tall - 6, 1, 6, PALETTE.l);
			rect(ctx, at.x - 1, at.y - tall - 8, 3, 2, Math.floor(this.time * 2) % 2 ? PALETTE.t : PALETTE.W);
		}
		this.hits.push({
			...this.toScreen({ x: at.x, y: at.y - tall / 2 }),
			r: 6 * this.camera.zoom,
			kind: 'processes',
			worker: workers[0],
			workers,
		});
	}

	// Each open pull request waits in the hangar as a delivery pod for sign-off, its number over it, lit by its checks:
	// green all passing, red one failing, amber still running, gray a draft
	deliveryParts(ctx) {
		const hangar = this.layout.hangar;

		if (!hangar) return [];

		return (this.deliveries ?? []).map((checkout, index) => {
			const { index: cradle, lift } = this.cradleOf('hangar', checkout.key, index);
			const spot = deliverySpotAt(hangar, cradle);
			const { checks, draft } = checkout.pullRequest;

			return {
				y: spot.y,
				draw: () => {
					const at = this.art(spot);

					at.y -= Math.round(lift * SLIDE_PIXELS);
					const light =
						(draft && PALETTE.l) ||
						(checks.failing && PALETTE.r) ||
						(checks.pending && (Math.floor(this.time * 2) % 2 ? PALETTE.y : PALETTE.Y)) ||
						PALETTE.t;

					rect(ctx, at.x - 5, at.y - 10, 11, 10, PALETTE.k);
					rect(ctx, at.x - 4, at.y - 9, 9, 8, PALETTE.l);
					rect(ctx, at.x - 4, at.y - 6, 9, 1, PALETTE.m);
					rect(ctx, at.x - 1, at.y - 12, 3, 2, light);
					rect(ctx, at.x - 6, at.y, 13, 1, PALETTE.Y);
					if (this.camera.zoom >= 4)
						this.labels.push({
							text: `#${checkout.pullRequest.number}`,
							at: { x: at.x, y: at.y - 12 },
							color: light,
							align: 'center',
							size: 1,
							gap: -6,
						});
					// The whole pod, light to deck
					const [corner, across] = [
						this.toScreen({ x: at.x - 6, y: at.y - 12 }),
						this.toScreen({ x: at.x + 7, y: at.y + 1 }),
					];

					this.hits.push({
						...this.toScreen({ x: at.x, y: at.y - 5 }),
						area: { left: corner.x, top: corner.y, right: across.x, bottom: across.y },
						kind: 'delivery',
						checkout,
					});
				},
			};
		});
	}

	// Where each of paude's own jobs is done: a tour told and what's asked aside answered on the bridge, a prompt placed
	// at the materializer, commits and decisions filed in the hold, a pull request drafted in the hangar, a session kept
	// warm in the lounge
	placeOfJob(job) {
		const { materializer, hangar } = this.layout;
		const bridge = this.bridge;
		const lounge = this.lounge;
		const place = {
			'telling a tour': bridge && { room: bridge, at: { x: navAt(bridge).x - 0.9, y: navAt(bridge).y + 0.3 } },
			'describing what came up': bridge && {
				room: bridge,
				at: { x: navAt(bridge).x + 0.9, y: navAt(bridge).y + 0.3 },
			},
			'finding what to open': bridge && { room: bridge, at: { x: navAt(bridge).x, y: navAt(bridge).y + 0.6 } },
			'placing a prompt': materializer && {
				room: materializer,
				at: { x: clonerAt(materializer).x - 0.6, y: clonerAt(materializer).y + 0.6 },
			},
			// Clear of the hold's stacks and the pad's ring: round the pad on the shipping floor
			'filing decisions': hangar && { room: hangar, at: { x: padAt(hangar).x - 1, y: padAt(hangar).y - 0.5 } },
			'writing a commit message': hangar && {
				room: hangar,
				at: { x: padAt(hangar).x + 1.3, y: padAt(hangar).y + 0.5 },
			},
			'drafting a pull request': hangar && {
				room: hangar,
				at: { x: padAt(hangar).x - 1.1, y: padAt(hangar).y + 0.5 },
			},
			'deciding to keep going': bridge && {
				room: bridge,
				at: { x: navAt(bridge).x - 0.6, y: navAt(bridge).y + 0.9 },
			},
			'keeping a session going': bridge && {
				room: bridge,
				at: { x: navAt(bridge).x + 0.6, y: navAt(bridge).y + 0.9 },
			},
			'keeping a session warm': lounge && {
				room: lounge,
				at: { x: lounge.x + 0.6, y: lounge.y + lounge.d - 0.5 },
			},
		}[job];

		return place || null;
	}

	// Where a bot of the service crew waits in engineering: lined up in the trunk below its door, the one way in clear of
	// its units
	berthOf(index) {
		const engineering = this.layout.engineering;
		const x = engineering.aisle ?? engineering.x + engineering.w - 0.2;
		const floor = engineering.y + engineering.d - BERTH_GAP;

		return { x, y: Math.min(floor, engineering.door.y + BERTH_GAP * (index + 1)) };
	}

	// A bot sets off from engineering for each job that starts, works where the job is done while it runs, and walks
	// back when it's over, however short it was
	tendCrew(seconds) {
		const engineering = this.layout.engineering;

		if (!engineering) return;

		const busy = this.crew?.busy ?? [];

		for (const job of new Set(busy)) {
			if (this.bots.has(job) || this.bots.size >= MOST.bots) continue;

			const index = [...Array(MOST.bots).keys()].find(slot => ![...this.bots.values()].some(bot => bot.index === slot));
			const home = this.berthOf(index);
			const place = this.placeOfJob(job);

			this.bots.set(job, {
				job,
				index,
				// Setting off one behind another, so those sent together trail along rather than ride on each other
				wait: [...this.bots.values()].filter(bot => !bot.back && bot.path.length).length * BOT_GAP,
				...home,
				path: place ? this.route(home, engineering, place.at, place.room) : [],
				room: place?.room ?? engineering,
			});
		}
		for (const [job, bot] of this.bots) {
			if (!busy.includes(job) && !bot.back) {
				const home = this.berthOf(bot.index);
				const room = this.roomAt(bot) ?? bot.room;

				Object.assign(bot, {
					back: true,
					path: room === engineering ? [home] : this.route(bot, room, home, engineering),
				});
			}
			if (bot.wait > 0) {
				bot.wait -= seconds;
				continue;
			}

			let left = seconds * BOT_SPEED;

			while (left > 0 && bot.path.length) {
				const [goal] = bot.path;
				const away = Math.hypot(goal.x - bot.x, goal.y - bot.y);

				if (Math.abs(goal.x - bot.x) > 0.01) bot.facing = Math.sign(goal.x - bot.x);
				if (away <= left) {
					Object.assign(bot, { x: goal.x, y: goal.y });
					bot.path.shift();
					left -= away;
				} else {
					bot.x += ((goal.x - bot.x) / away) * left;
					bot.y += ((goal.y - bot.y) / away) * left;
					left = 0;
				}
			}
			if (bot.back && !bot.path.length) this.bots.delete(job);
		}
	}

	roomAt({ x, y }) {
		return this.layout.rooms?.find(room => x >= room.x && x <= room.x + room.w && y >= room.y && y <= room.y + room.d);
	}

	// paude's own helpers, a little service crew: a bot for each job running, out where the job is done, and one docked
	// in engineering when there's none
	crewParts(ctx) {
		const engineering = this.layout.engineering;
		const crew = this.crew ?? { busy: [], lately: {} };

		if (!engineering) return [];

		const bots = this.bots.size ? [...this.bots.values()] : [{ ...this.berthOf(0), index: 0, docked: true, path: [] }];
		const furniture = this.furniture();

		// Over everything; but behind what stands in front of them (an
		// island, a ship's terminal, the lounge's couches and screen), sorted in among it by depth, so it hides them
		return bots.map(bot => ({
			y: this.behindFurniture(bot, furniture) ? bot.y : OVER_LAYER.droid,
			draw: () => {
				const at = this.art(bot);
				const working = !bot.docked && !bot.back && !bot.path.length;
				const walking = bot.path.length > 0;
				const bob = (working || walking) && Math.floor(this.time * (walking ? 8 : 4) + bot.index) % 2;
				this.drawDroid(ctx, at, { facing: bot.facing ?? 1, lit: !bot.docked, bob, working, seed: bot.index });
				this.hits.push({
					...this.toScreen({ x: at.x, y: at.y - 4 }),
					r: 5 * this.camera.zoom,
					kind: 'crew',
					crew,
				});
			},
		}));
	}

	// What stands that something on the floor can pass behind, in art pixels, its foot the front of it: the bridge's
	// islands with their screens, the other ships' terminals, the lounge's couches and screen, and the materializer's
	// and transporter's tubes
	furniture() {
		const { lounge } = this;
		const box = (from, to, rise) => {
			const [a, b] = [this.art(from), this.art(to)];

			return { left: a.x, right: b.x, top: a.y - rise, bottom: b.y };
		};

		return [
			...(this.bridge?.islands ?? []).map(island =>
				box({ x: island.x, y: island.y }, { x: island.x + island.w, y: island.y + 0.25 }, SCREEN_RISE),
			),
			...(this.bridge ? this.fleetSpots() : []).map(({ x, y }) => {
				const at = this.art({ x, y });

				return { left: at.x - 18, right: at.x + 15, top: at.y - SCREEN_RISE, bottom: at.y + 1 };
			}),
			...(lounge?.count
				? [box({ x: lounge.x, y: lounge.y + LOUNGE_FURNISHED }, { x: lounge.x + lounge.w, y: lounge.y + lounge.d }, 0)]
				: []),
			// The materializer's cloner and the transporter's pad, tall tubes standing at the bridge's foot
			...[this.layout.materializer, this.layout.transporter].filter(Boolean).map(room => {
				const at = this.art(clonerAt(room));

				return { left: at.x - 8, right: at.x + 8, top: at.y - 20, bottom: at.y + 3 };
			}),
		];
	}

	// Whether something on the floor at `at` stands behind any of `furniture`, overlapping it: as big as a droid unless
	// `half` its width and `tall`, in art pixels, say otherwise
	behindFurniture(at, furniture, { half = 5, tall = 7 } = {}) {
		const foot = this.art(at);
		const { left, right, top, bottom } = {
			left: foot.x - half,
			right: foot.x + half,
			top: foot.y - tall,
			bottom: foot.y,
		};

		return furniture.some(
			thing =>
				bottom < thing.bottom &&
				Math.min(right, thing.right) - Math.max(left, thing.left) > 0 &&
				Math.min(bottom, thing.bottom) - Math.max(top, thing.top) > 0,
		);
	}

	// A little droid of the crew, `at` its foot: a low black box on wheels scooting about, its front sloped toward where
	// it's going (`facing`), a sensor eye lit while it's on a job and a stripe of paude's color down its side
	drawDroid(ctx, at, { facing, lit, bob, working, seed }) {
		const { x } = at;
		const y = at.y - bob;
		const front = x + facing * 4;

		// Its wheels, turning while it goes
		for (const wheel of [-3, 2]) {
			rect(ctx, x + wheel, at.y - 1, 2, 1, PALETTE.k);
			if (bob) rect(ctx, x + wheel, at.y - 1, 1, 1, PALETTE.d);
		}
		// The box, its top lit and its front sloped
		rect(ctx, x - 5, y - 6, 10, 5, PALETTE.k);
		rect(ctx, x - 4, y - 5, 8, 3, '#2a2f38');
		rect(ctx, x - 4, y - 5, 8, 1, '#4a5160');
		rect(ctx, front - (facing > 0 ? 1 : 0), y - 5, 1, 1, PALETTE.k);
		rect(ctx, x - 4, y - 3, 8, 1, PALETTE.o);
		// The grille at its back, its eye at its front
		rect(ctx, x - facing * 3, y - 4, 1, 1, '#4a5160');
		const blink = Math.floor(this.time * 4 + seed) % 4 === 0;

		rect(ctx, front - facing * 2, y - 4, 1, 1, (!lit && PALETTE.d) || (blink && PALETTE.W) || PALETTE.r);
		if (working && Math.floor(this.time * 3 + seed) % 2) rect(ctx, x - facing, y - 7, 1, 1, PALETTE.y);
	}

	// Hazard tape round a seat whose session asks nothing before it acts
	drawMats(ctx) {
		for (const { seat, session, lounging } of this.workers.values()) {
			if (!seat || lounging || seat.housing || session.mode !== 'bypassPermissions') continue;

			const from = this.art({ x: seat.x - DESK_PITCH / 2 + 0.1, y: seat.y - DESK_ROW + 0.6 });
			const to = this.art({ x: seat.x + DESK_PITCH / 2 - 0.1, y: seat.y + 0.45 });

			ctx.drawImage(tapeOf(from, to), from.x, from.y);
		}
	}

	// The hold's cargo: for each checkout a stack of sheets for its changed files, and beside it the crates of its
	// commits waiting to go
	cargoParts(ctx) {
		const hold = this.layout.hold;

		if (!hold) return [];

		// A pod on its way out has left its cradle; an empty one is back once it's gone. One gone from the manifest took its
		// cradle with it, and whatever slid into its place stays
		const launching = new Set(this.haulers.filter(({ gone }) => !gone).map(({ pod }) => pod));
		// The gantry along the hold's ceiling, its crane's trolley over the pod it's working or wandering the rail
		const gantry = {
			y: hold.y + ROOM_LAYER.gantry,
			draw: () => {
				const { left, right, rail } = this.gantryOf(hold);
				const trolley = Math.round(this.craneX ?? (left + right) / 2);

				rect(ctx, left, rail - 1, right - left, 3, PALETTE.k);
				rect(ctx, left, rail, right - left, 1, PALETTE.m);
				for (let bolt = left + 4; bolt < right; bolt += 12) rect(ctx, bolt, rail, 1, 1, PALETTE.l);
				rect(ctx, trolley - 5, rail + 1, 11, 5, PALETTE.k);
				rect(ctx, trolley - 4, rail + 2, 9, 3, PALETTE.d);
				rect(ctx, trolley - 4, rail + 2, 9, 1, PALETTE.l);
				rect(ctx, trolley, rail + 3, 2, 1, Math.floor(this.time * 2) % 2 ? PALETTE.y : PALETTE.o);
			},
		};

		return [
			gantry,
			...this.cargo.map((checkout, index) => {
				const { index: cradle, lift } = this.cradleOf('hold', checkout.key, index);
				const spot = holdSpotAt(hold, cradle);
				const bay = this.bays.find(({ name }) => name === checkout.project);

				return {
					y: spot.y,
					draw: () => {
						const at = this.art(spot);

						at.y -= Math.round(lift * SLIDE_PIXELS);
						if (launching.has(index)) return;
						this.drawPod(ctx, at, {
							hue: bay?.hue,
							crates: checkout.unpushed,
							sheets: checkout.changed,
							age: podAge(checkout.since, Date.now()),
						});
						this.drawPacking(ctx, at, checkout);
						const stamp =
							VERDICT_COLORS[
								Ship.worstVerdict(
									this.sessions.filter(({ checkout: root, engine }) => `${engine.key}:${root}` === checkout.key),
								)
							];

						if (stamp && (checkout.changed || checkout.unpushed)) {
							rect(ctx, at.x - 9, at.y + 1, 5, 4, PALETTE.k);
							rect(ctx, at.x - 8, at.y + 2, 3, 2, stamp);
						}
						// Off the trunk, its branch's plate on the cradle in the branch's color and, close enough, its name
						if (!checkout.trunk && (checkout.changed || checkout.unpushed)) {
							const hue = checkout.branch ? branchHue(checkout.branch) : null;
							const color = hue === null ? PALETTE.l : hsl(hue, 60, 74);

							rect(ctx, at.x + 1, at.y + 1, 13, 4, PALETTE.k);
							rect(ctx, at.x + 2, at.y + 2, 11, 2, hue === null ? PALETTE.m : hsl(hue, 50, 45));
							if (this.camera.zoom >= 4)
								this.labels.push({
									text: checkout.branch ?? 'detached',
									at: { x: at.x + 7, y: at.y + 5 },
									color,
									align: 'center',
									gap: 8,
									width: 2.4 * UNIT.x,
								});
						}
						this.podBoxes.set(checkout.key, {
							from: { x: at.x - 13, y: at.y - 25 },
							to: { x: at.x + 20, y: at.y + 1 },
							inset: 0,
						});
						// The whole pod, lamp to cradle, so no gap inside it falls through to the hold
						const [corner, across] = [
							this.toScreen({ x: at.x - 12, y: at.y - 24 }),
							this.toScreen({ x: at.x + 19, y: at.y }),
						];

						this.hits.push({
							...this.toScreen({ x: at.x + 4, y: at.y - 12 }),
							area: { left: corner.x, top: corner.y, right: across.x, bottom: across.y },
							kind: 'cargo',
							bay,
							checkout,
						});
					},
				};
			}),
		];
	}

	// A push leaving: its checkout's pod lets go of the dock and drops out through the doors in the belly under it with
	// its crates aboard
	// The hold's gantry, in art pixels: its rail's ends and height along the ceiling
	gantryOf(hold) {
		return {
			left: this.art({ x: hold.x + 0.15, y: 0 }).x,
			right: this.art({ x: hold.x + hold.w - 0.15, y: 0 }).x,
			rail: this.art({ x: 0, y: hold.y + 0.3 }).y,
		};
	}

	// The crane's trolley along the gantry: to the pod whose commit it's pressing, else wandering the rail slowly
	tendCrane(seconds) {
		const hold = this.layout?.hold;

		if (!hold) return;

		const { left, right } = this.gantryOf(hold);
		// Carrying a part out of the hopper to its pod, over it; else pressing a commit, over that pod; else wandering
		const carrying = this.parcels.find(({ craned, path }) => craned && path.length);
		const pressing = this.cargo.findIndex(
			({ key }) => this.time - (this.packings.get(key) ?? -Infinity) < PACK_SECONDS,
		);
		const goal =
			(carrying && this.art(carrying).x) ||
			(pressing >= 0 &&
				this.art(holdSpotAt(hold, this.cradleOf('hold', this.cargo[pressing].key, pressing).index)).x + 3) ||
			left + 8 + (right - left - 16) * (0.5 + 0.5 * Math.sin(this.time * CRANE_WANDER));

		this.craneBusy = Boolean(carrying) || pressing >= 0;
		this.craneX ??= goal;
		// Carrying, right over its load; else easing there
		this.craneX = carrying
			? goal
			: this.craneX + (goal - this.craneX) * Math.min(1, seconds * (pressing >= 0 ? 12 : 2));
	}

	// A commit made: over its pod, a press coming down on the sheets of changes, which flash as they're pressed, and the
	// new crate popping into its place with a spark; up again after
	drawPacking(ctx, at, checkout) {
		const since = this.time - (this.packings.get(checkout.key) ?? -Infinity);

		if (since < 0 || since > PACK_SECONDS) return;

		const t = since / PACK_SECONDS;
		const down = Math.round(Math.sin(Math.min(1, t / 0.6) * Math.PI) * 4);

		// The crane's arm let down from its trolley to the pod's top, and its plate pressing; the sheets flashing under it
		const { rail } = this.gantryOf(this.layout.hold);
		const arm = Math.round(this.craneX ?? at.x + 3);
		const plate = at.y - 29 + down;

		rect(ctx, arm - 1, rail + 6, 3, plate - rail - 6, PALETTE.k);
		rect(ctx, arm, rail + 6, 1, plate - rail - 6, PALETTE.l);
		rect(ctx, arm - 5, plate, 11, 3, PALETTE.k);
		rect(ctx, arm - 4, plate + 1, 9, 1, PALETTE.y);
		if (t < 0.6 && down > 2) rect(ctx, at.x - 7, at.y - 17, 6, 10, 'rgba(255, 255, 255, 0.55)');

		// The crate it made, popped into its slot
		if (t >= 0.55) {
			const slot = this.crateAt(at, Math.max(0, Math.min(MOST.crates, checkout.unpushed) - 1));

			this.drawSparkle(ctx, slot.x + 1, slot.y, (t - 0.55) / 0.45);
		}
	}

	// Where a push's pod is at `time` of it, in world units, and how small it's gone: lifted off its cradle, then dropped
	// out through the hatch in the belly and falling away under and aft of the ship faster and faster as it's left behind
	podFlight({ pod, wave = [pod] }, time) {
		const { hold, building } = this.layout;
		const cradleOf = index => holdSpotAt(hold, Math.max(0, index ?? 0));
		const from = cradleOf(pod);

		if (time < HAUL_LIFT) return { x: from.x, y: from.y - Math.sin((time / HAUL_LIFT) * Math.PI) * 0.12, scale: 1 };

		const falling = (time - HAUL_LIFT) / (1 - HAUL_LIFT);
		const scale = 1 - JETTISON.shrink * falling ** 2;
		const fallen = ({ x, y }) => ({ x: x - JETTISON.aft * falling ** 3, y: y + JETTISON.down * falling ** 2 });
		const alone = fallen(from);

		if (wave.length < 2) return { ...alone, scale, falling };

		const cradles = wave.map(cradleOf);
		const places = wedgeOf(cradles);
		const place = places[wave.indexOf(pod)];
		const mean = of => cradles.reduce((sum, cradle) => sum + cradle[of], 0) / cradles.length;
		const lead = fallen({ x: mean('x') - Math.max(...places.map(({ x }) => x)) / 2, y: mean('y') });
		// Out from under the hull first, every one of them, the one from the top tier last
		const out = Math.sqrt((building.bottom + WEDGE.under - Math.min(...cradles.map(({ y }) => y))) / JETTISON.down);
		const t = Math.max(0, Math.min(1, (falling - out) / WEDGE.gather));
		const gathered = t * t * (3 - 2 * t);
		const toward = (own, wedged) => own + (wedged - own) * gathered;

		return {
			x: toward(alone.x, lead.x + place.x * scale),
			y: toward(alone.y, lead.y + place.y * scale),
			scale,
			falling,
		};
	}

	// Whether a pod is all the way out through the doors under the hold
	podOut(hauler) {
		const { hold, building } = this.layout;

		return !hold || this.podFlight(hauler, hauler.time).y > building.bottom + WEDGE.under;
	}

	// Where the hangar's tug is through a push's `time`, in world units, which way it faces and how small it's gone; null
	// while it's on its pad, or away out of sight
	tugFlight(hauler) {
		const { hangar } = this.layout;

		if (!hangar || !this.layout.hold) return null;

		const pad = padAt(hangar);
		const under = this.layout.building.bottom + TUG_UNDER;
		const { time } = hauler;
		const { lifted, below, escorting, gone, home } = TUG_FLIGHT;
		const ease = t => t * t * (3 - 2 * t);

		if (time < lifted) return { x: pad.x, y: pad.y - TUG_HOVER * ease(time / lifted), scale: 1 };
		if (time < below) {
			const t = (time - lifted) / (below - lifted);

			return { x: pad.x, y: pad.y - TUG_HOVER + (under - pad.y + TUG_HOVER) * t * t, scale: 1, diving: true };
		}
		if (time < gone) {
			// Swung round after the pod, or the last of several, closing to just off its nose and keeping there as all are
			// left behind
			const { wave = [hauler.pod] } = hauler;
			const pods = wave.map(pod => this.podFlight({ pod, wave }, time));
			const { scale } = pods[0];
			const pod = {
				x: Math.max(...pods.map(({ x }) => x)),
				y: pods.reduce((sum, { y }) => sum + y, 0) / pods.length,
				scale,
			};
			const closing = ease(Math.min(1, (time - below) / (escorting - below)));
			const beside = { x: pod.x + 1.6 * pod.scale, y: pod.y - 0.4 * pod.scale };

			return {
				x: pad.x + (beside.x - pad.x) * closing,
				y: under + (beside.y - under) * closing,
				scale: 1 + (pod.scale - 1) * closing,
				aft: true,
			};
		}

		const t = (time - gone) / (home - gone);

		if (t < 0.15) return null;

		const back = (t - 0.15) / 0.85;

		return { x: pad.x, y: under + 3 - (under + 3 - pad.y) * (1 - (1 - back) ** 2), scale: 1 };
	}

	// Draws `draw` around `at` as much smaller as `scale` says, as something far off
	scaledAbout(ctx, at, scale, draw) {
		ctx.save();
		ctx.translate(at.x, at.y);
		ctx.scale(scale, scale);
		ctx.translate(-at.x, -at.y);
		draw();
		ctx.restore();
	}

	// Who's looking, their key aboard. Told only once the ship has heard who's aboard, by which time they've been found
	// in place with the rest: while it's still sealed, they're taken back out to come aboard by shuttle as it opens.
	get viewer() {
		return this.viewing;
	}

	set viewer(key) {
		const was = this.viewing;

		this.viewing = key;
		if (key && key !== was) this.comeAboard(key);
	}

	comeAboard(key) {
		const walker = this.walkers.get(key);
		const { airlock } = this;

		if (!this.sealed || !walker || walker.shuttle || !airlock) return;
		Object.assign(walker, airlock, {
			path: walker.spot ? this.route(airlock, this.bridge, walker.spot, walker.room) : [],
			room: this.bridge,
		});
		this.ride(walker, this.shuttleFor('in', key, walker.person?.hue, this.arrived() ? this.time : undefined));
	}

	// The shuttle for `key` coming aboard or going, flown in at `at`: one already on its way in for someone else, still
	// in flight, takes them too, so people arriving or leaving together share a shuttle rather than overlapping over
	// the airlock; otherwise a new one
	shuttleFor(kind, key, hue, at) {
		const shared = this.shuttles.find(
			shuttle =>
				shuttle.kind === kind &&
				!shuttle.craft &&
				!shuttle.join &&
				!shuttle.empty &&
				shuttle.at !== undefined &&
				at !== undefined &&
				at - shuttle.at < SHUTTLE.fly,
		);

		if (shared) {
			shared.riders.push({ key, hue });

			return shared;
		}

		const shuttle = { key, hue, kind, at, riders: [{ key, hue }] };

		this.shuttles.push(shuttle);

		return shuttle;
	}

	// Someone on a shuttle in, held at the airlock till their turn down its tube
	ride(walker, shuttle) {
		walker.shuttle = shuttle;
		walker.ride = Math.max(0, ridersOf(shuttle).length - 1);
	}

	// When someone coming aboard by `shuttle` is down its tube, into the airlock: the `ride`th rider after those before
	downAt(shuttle, ride = 0) {
		return this.approachOf(shuttle) + SHUTTLE.tube + SHUTTLE.walk * (ride + 1);
	}

	// How long into its visit a shuttle is, in seconds; null while it waits for the ship to come in
	shuttleAge(shuttle) {
		return shuttle.at === undefined ? null : this.time - shuttle.at;
	}

	// How long a shuttle takes to come in and settle over the airlock: flown in, or come in with the ship
	approachOf(shuttle) {
		return shuttle.join ? JOIN.warp + ENTER_SECONDS + JOIN.settle : SHUTTLE.fly;
	}

	// Whether someone is still on their way aboard by shuttle, held at the airlock out of sight
	boarding(walker) {
		const { shuttle } = walker;
		const age = shuttle && this.shuttleAge(shuttle);

		return Boolean(shuttle) && (age === null || age < this.downAt(shuttle, walker.ride));
	}

	// Whether the view of it is on the move: the ship coming in, or the view flying somewhere
	gliding() {
		return (this.enteredAt !== undefined && !this.arrived()) || Boolean(this.joinGoal()) || Boolean(this.flying);
	}

	// Whether it's come in and opened with the one looking aboard: its plating gone and nobody still on their way in to
	// open it; always, for one that was never sealed
	settled() {
		return !this.sealed && !this.joining() && this.coverOf() === 0 && !this.walkingIn();
	}

	// Whether the one looking, just come aboard by shuttle, is still walking from the airlock to where they belong (as
	// long as that takes, up to a while after they stepped out)
	walkingIn() {
		const walker = this.viewer && this.walkers.get(this.viewer);
		const shuttle = walker?.shuttle;

		if (!shuttle?.join || !walker.path.length) return false;

		return this.time - shuttle.at - this.downAt(shuttle, walker.ride) < WALK_IN_MOST;
	}

	// Whether someone just down a shuttle's tube is still in the airlock's doorway, its door opening on them, before
	// they step onto the bridge
	inDoorway(walker) {
		const { shuttle } = walker;
		const age = shuttle && this.shuttleAge(shuttle);

		return (
			Boolean(shuttle) &&
			shuttle.kind === 'in' &&
			age !== null &&
			age < this.downAt(shuttle, walker.ride) + DOORWAY_SECONDS
		);
	}

	// Whether the one looking is still coming aboard as the ship opens, its plating held shut till they're in
	joining() {
		const walker = this.viewer && this.walkers.get(this.viewer);

		return Boolean(walker && this.boarding(walker));
	}

	// Shuttles on their way: one waiting on the ship sets off once it's come in out of warp; one come to take someone
	// off takes them once they're at the airlock and its tube is down (or once it's waited long enough), and each goes
	// once it's flown off again
	tendShuttles() {
		const { fly, tube, walk: down, retract } = SHUTTLE;

		for (const shuttle of this.shuttles) if (shuttle.at === undefined && this.arrived()) shuttle.at = this.time;
		// Whether the craft come for `key`, at the airlock, takes them now: its tube is down and nobody else is still
		// climbing it, or it's waited long enough
		const taken = key => {
			const shuttle = this.shuttles.find(
				shuttle =>
					shuttle.kind === 'out' &&
					ridersOf(shuttle).some(rider => rider.key === key) &&
					!climbsOf(shuttle).some(climb => climb.key === key),
			);
			const age = shuttle ? this.shuttleAge(shuttle) : Infinity;
			const last = shuttle && climbsOf(shuttle).at(-1);

			if (age < SHUTTLE_WAITS && (age < fly + tube || (last && this.time < last.at + down))) return false;
			if (shuttle) this.climb(shuttle, key);

			return true;
		};

		for (const [name, walker] of this.walkers)
			if (walker.leaving && !walker.path.length && taken(name)) this.walkers.delete(name);
		this.monitorsGone = this.monitorsGone.filter(({ key, watcher }) => watcher.path.length || !taken(`${key}|monitor`));
		// Waited long enough: it goes without whoever hasn't come
		for (const shuttle of this.shuttles)
			if (shuttle.kind === 'out' && this.shuttleAge(shuttle) > SHUTTLE_WAITS)
				for (const rider of ridersOf(shuttle))
					if (!climbsOf(shuttle).some(climb => climb.key === rider.key)) this.climb(shuttle, rider.key);
		this.shuttles = this.shuttles.filter(shuttle => {
			const age = this.shuttleAge(shuttle);

			if (age === null) return true;
			if (shuttle.kind === 'in') return age < this.downAt(shuttle, ridersOf(shuttle).length - 1) + retract + fly;

			const lastUp = this.lastUp(shuttle);

			return lastUp === null || this.time - lastUp < retract + fly;
		});
	}

	// `key` climbs a shuttle's tube now, after whoever climbed before
	climb(shuttle, key) {
		const rider = ridersOf(shuttle).find(rider => rider.key === key) ?? { key, hue: shuttle.hue };

		shuttle.climbs = [...climbsOf(shuttle), { ...rider, at: this.time }];
		shuttle.climbAt ??= this.time;
	}

	// When the last of those a shuttle came for is up its tube; null while any is still to come or climbing
	lastUp(shuttle) {
		const climbs = climbsOf(shuttle);
		const last = climbs.at(-1);

		if (!last || climbs.length < ridersOf(shuttle).length) return null;

		return this.time < last.at + SHUTTLE.walk ? null : last.at + SHUTTLE.walk;
	}

	// Where the shuttles dock: over the airlock on the hull's back, in art pixels
	shuttleDock() {
		return { x: this.art(this.airlock).x, y: hullEdges(this.layout.building).top };
	}

	// A shuttle at this point of its visit: how far off its dock it is (`away`, 0 to 1), how far down its tube is, and
	// how far down it someone is (null for nobody) and their color (`rider`): where it's flown in, its tube let down,
	// each aboard walking it in turn, drawn back, flown off
	shuttleState(shuttle) {
		const age = this.shuttleAge(shuttle);
		const { fly, tube, walk: down, retract } = SHUTTLE;
		const ease = u => Math.max(0, Math.min(1, u)) ** 2 * (3 - 2 * Math.max(0, Math.min(1, u)));

		if (shuttle.kind === 'in') {
			const approach = this.approachOf(shuttle);
			const riders = ridersOf(shuttle);
			const walked = age - approach - tube;
			const left = walked - down * riders.length;
			const turn = Math.floor(walked / down);
			// Come in with the ship: held far off in warp, drawn near as the ship pulls in under it, settled as it shimmers
			const coming = shuttle.join
				? 1 -
					0.65 * ease((age - JOIN.warp) / ENTER_SECONDS) -
					0.35 * ease((age - JOIN.warp - ENTER_SECONDS) / JOIN.settle)
				: 1 - ease(age / fly);

			return {
				away: coming + ease((left - retract) / fly),
				tube: Math.min(ease((age - approach) / tube), 1 - ease(left / retract)),
				walker: !shuttle.empty && walked >= 0 && left < 0 ? (walked - turn * down) / down : null,
				rider: riders[turn]?.hue,
			};
		}

		const climbing = climbsOf(shuttle).find(climb => this.time >= climb.at && this.time < climb.at + down);
		const lastUp = this.lastUp(shuttle);
		const after = lastUp === null ? -Infinity : this.time - lastUp;

		return {
			away: 1 - ease(age / fly) + ease((after - retract) / fly),
			tube: Math.min(ease((age - fly) / tube), 1 - ease(after / retract)),
			walker: !shuttle.empty && climbing ? 1 - (this.time - climbing.at) / down : null,
			rider: climbing?.hue,
		};
	}

	// A shuttle as it is at this point of its visit, docked over the airlock on the hull's back
	drawShuttleOf(ctx, shuttle) {
		if (this.shuttleAge(shuttle) === null || !this.layout.building || !this.airlock) return;

		const dock = this.shuttleDock();

		// Come in with the ship, it holds its place on screen as the ship slides in under it
		if (shuttle.join) dock.x -= this.entryShift() / this.camera.zoom;
		drawShuttle(ctx, dock, {
			...this.shuttleState(shuttle),
			hue: shuttle.hue,
			time: this.time,
			craft: shuttle.craft,
			accent: rankOf('fable'),
		});
	}

	// The bay doors in the belly, each eased open while something's passing through it and shut again after: the
	// hold's while a pod drops out of it, the hangar's while the tug dives out through it or climbs back in
	tendBayDoors(seconds) {
		const tug = this.haulers[0] && this.tugFlight(this.haulers[0]);
		const time = this.haulers[0]?.time ?? 0;
		const wanted = {
			hold: this.haulers.some(hauler => hauler.time > HAUL_LIFT * 0.5 && !this.podOut(hauler)) ? 1 : 0,
			hangar:
				tug && ((time > TUG_FLIGHT.lifted * 0.6 && time < TUG_FLIGHT.below + 0.05) || time > TUG_FLIGHT.gone + 0.03)
					? 1
					: 0,
		};

		this.bayDoors ??= { hold: 0, hangar: 0 };
		for (const door of ['hold', 'hangar']) {
			const step = Math.min(1, seconds * BAY_DOOR_RATE);

			this.bayDoors[door] += Math.max(-step, Math.min(step, wanted[door] - this.bayDoors[door]));
		}
	}

	// Where the tanks stand in the engine bay, in world units: against its back wall, over the reactors' column
	tankSpot() {
		const { engineering } = this.layout;
		const reactor = this.engines[0]?.reactor ?? { x: engineering.x + 1.5 };

		return { x: reactor.x, y: engineering.y + (engineering.face ?? FACE) + 0.35 };
	}

	// The `index`th tank's foot, in art pixels: each on the rack over the last
	tankAt(index) {
		const at = this.art(this.tankSpot());

		return { x: at.x, y: at.y - index * TANK_RACK };
	}

	// The tanks as they read now, each that reads fuller than it did (a limit's window rolled over) sent a refuel ship
	// to fill it from where it was; none on first sight
	refuelled(tanks) {
		const keyOf = tank => tank.account ?? 'unknown';

		tanks.forEach((tank, index) => {
			const was = this.lastTanks?.get(keyOf(tank));

			if (was?.level != null && tank.level != null && tank.level > was.level + REFUELLED)
				this.refuels.push({ key: keyOf(tank), index, from: was, time: 0 });
		});
		this.lastTanks = new Map(tanks.map(tank => [keyOf(tank), { level: tank.level, gauges: tank.gauges }]));

		return tanks;
	}

	// A tank as its gauge shows it: while a refuel ship fills it, rising from where it was to where it is as it pumps
	tankShown(tank) {
		const refuel = this.refuels.find(({ key }) => key === (tank.account ?? 'unknown'));

		if (!refuel) return tank;

		const pumped = Math.max(0, Math.min(1, (refuel.time - 0.3) / 0.45));
		const toward = (from, to) => (from ?? to) + (to - (from ?? to)) * pumped;

		return {
			...tank,
			level: toward(refuel.from.level, tank.level),
			gauges: tank.gauges && {
				session: toward(refuel.from.gauges?.session, tank.gauges.session),
				week: toward(refuel.from.gauges?.week, tank.gauges.week),
			},
			flow: Math.max(tank.flow, pumped > 0 && pumped < 1 ? 1 : 0),
		};
	}

	// A refuel ship on its visit, settled on the hull over the tank it fills, forward of the stern's fin
	drawRefuel(ctx, { index, time }) {
		if (!this.layout.building) return;

		const { top } = hullEdges(this.layout.building);

		drawTanker(ctx, { x: this.tankAt(index).x + REFUEL_FORWARD, y: top }, time, {
			color: TANK_COLORS[index % TANK_COLORS.length],
			time: this.time,
		});
	}

	// A push: the pod lifted off its cradle, its clamps blinking, then dropped out through the hatch in the belly and
	// falling away aft, its thruster firing as it goes and its trail behind it; the tug seeing it off
	drawHauler(ctx, hauler) {
		if (!this.layout.hold) return;

		const { crates, time, project } = hauler;
		const hue = this.bays.find(({ name }) => name === project)?.hue;
		const flight = this.podFlight(hauler, time);
		const at = this.art(flight);

		if (time < HAUL_LIFT && Math.floor(this.time * 10) % 2)
			for (const side of [-14, 19]) rect(ctx, at.x + side - 1, at.y - 12, 2, 2, PALETTE.y);
		if (flight.falling > 0) {
			// Its trail: where it was a moment ago, fading the further back
			for (let back = 1; back <= 6; back++) {
				const was = this.podFlight(hauler, Math.max(HAUL_LIFT, time - back * 0.012));
				const dot = this.art(was);

				ctx.globalAlpha = 0.4 * (1 - back / 7) * (1 - flight.falling);
				rect(ctx, dot.x + 1, dot.y - 22 * was.scale, Math.max(1, Math.round(4 * was.scale)), 3, '#9fd8ff');
			}
			ctx.globalAlpha = 1;
		}
		this.scaledAbout(ctx, at, flight.scale, () => {
			if (flight.falling > 0) {
				// Its thruster, atop it, pushing it down and away
				const flame = 3 + (Math.floor(this.time * 20) % 3);

				rect(ctx, at.x - 1, at.y - 20 - flame, 4, flame, PALETTE.Y);
				rect(ctx, at.x, at.y - 20 - flame + 1, 2, flame - 1, PALETTE.W);
			}
			this.drawPod(ctx, at, { hue, crates, sheets: 0, docked: false });
		});
	}

	// The tug off its pad seeing the first push out, as `tugFlight` puts it
	drawTugFlight(ctx) {
		const tug = this.haulers[0] && this.tugFlight(this.haulers[0]);

		if (!tug) return;

		const at = this.art(tug);

		this.scaledAbout(ctx, at, tug.scale, () => drawTug(ctx, at, this.time, { flying: true, aft: tug.aft }));
	}

	// Where a pod's `index`th crate of commits sits in its window, `at` the pod's foot, in art pixels: two rows of three
	crateAt(at, index) {
		return { x: at.x + 1 + (index % 3) * 5, y: at.y - 12 - Math.floor(index / 3) * 5 };
	}

	// A checkout's pod, `at` its foot: a cargo capsule in its project's color, a rounded nose and an engine bell, ribs down
	// its hull and a window in its side showing its changes as sheets and its commits stacked as crates; a lamp on top
	// blinking amber while changes are loading, steady green with commits to push, dark when empty. Docked, it stands on
	// a cradle.
	drawPod(ctx, at, { hue, crates, sheets, docked = true, age = null }) {
		const tint = (s, l) => (hue === null || hue === undefined ? `hsl(220 10% ${l}%)` : hsl(hue, s, l));
		const [color, light, dark] = [tint(45, 46), tint(55, 66), tint(40, 27)];
		const { x, y } = at;
		const [top, bottom] = [y - 22, y - 4];

		if (docked) {
			rect(ctx, x - 10, y - 3, 27, 3, PALETTE.k);
			rect(ctx, x - 9, y - 2, 25, 1, PALETTE.m);
			for (const strut of [x - 7, x + 12]) rect(ctx, strut, y - 5, 2, 3, PALETTE.k);
		}
		// Its hull: outlined, the nose rounded off, the bell narrower, lit along its top and shaded along its keel
		rect(ctx, x - 11, top, 28, bottom - top + 1, PALETTE.k);
		rect(ctx, x - 12, top + 2, 1, bottom - top - 3, PALETTE.k);
		rect(ctx, x + 17, top + 3, 2, bottom - top - 5, PALETTE.k);
		rect(ctx, x - 10, top + 1, 26, bottom - top - 1, color);
		rect(ctx, x - 11, top + 3, 1, bottom - top - 5, color);
		rect(ctx, x + 17, top + 4, 1, bottom - top - 7, dark);
		rect(ctx, x - 10, top + 1, 26, 1, light);
		rect(ctx, x - 10, bottom - 1, 26, 1, dark);
		for (let rib = x - 5; rib < x + 16; rib += 7) rect(ctx, rib, top + 1, 1, bottom - top - 1, dark);
		// Its window, the sheets of changes to its left and the crates of commits stacked beside them
		rect(ctx, x - 8, top + 4, 25, 12, PALETTE.k);
		rect(ctx, x - 7, top + 5, 23, 10, '#0d1118');
		for (let sheet = 0; sheet < Math.min(4, sheets); sheet++) rect(ctx, x - 6, top + 13 - sheet * 2, 5, 1, PALETTE.W);
		for (let crate = 0; crate < Math.min(MOST.crates, crates); crate++) {
			const box = this.crateAt(at, crate);

			rect(ctx, box.x, box.y, 4, 4, '#a8702e');
			rect(ctx, box.x, box.y, 4, 1, '#f2c66d');
			rect(ctx, box.x + 1, box.y + 2, 2, 1, '#6e4a1e');
		}
		// Its lamp
		const loading = sheets > 0;
		const lamp =
			(loading && (Math.floor(this.time * 3) % 2 ? '#f2c14e' : '#5a4416')) || (crates > 0 && '#5cff8a') || '#2a3040';

		rect(ctx, x + 2, top - 2, 4, 2, PALETTE.k);
		rect(ctx, x + 3, top - 2, 2, 1, lamp);
		if (age) this.drawNeglect(ctx, { x, top, bottom }, age);
	}

	// What's settled on a pod left waiting, each age bringing what the ones before it did: dust along its top, then
	// cobwebs across its window's corners, then rust eating at its hull
	drawNeglect(ctx, { x, top, bottom }, age) {
		const dust = 'rgba(190, 180, 160, 0.55)';

		for (let speck = 0; speck < 26; speck += ((speck * 7) % 3) + 2) rect(ctx, x - 10 + speck, top, 1, 1, dust);
		rect(ctx, x - 9, top + 1, 5, 1, dust);
		rect(ctx, x + 9, top + 1, 4, 1, dust);
		if (age === 'dust') return;

		const web = 'rgba(225, 225, 235, 0.6)';

		for (const [corner, toward] of [
			[x - 7, 1],
			[x + 15, -1],
		]) {
			for (let step = 0; step < 5; step++) {
				rect(ctx, corner + toward * step, top + 5, 1, 1, web);
				rect(ctx, corner, top + 5 + step, 1, 1, web);
			}
			for (let step = 0; step < 4; step++) rect(ctx, corner + toward * step, top + 8 - step, 1, 1, web);
		}
		if (age === 'cobwebs') return;

		for (const [dx, dy, w, h] of [
			[-9, bottom - top - 4, 4, 2],
			[3, bottom - top - 3, 5, 2],
			[12, 2, 3, 3],
			[-3, 1, 2, 2],
		]) {
			rect(ctx, x + dx, top + dy, w, h, '#7a3e1c');
			rect(ctx, x + dx + 1, top + dy, Math.max(1, w - 2), 1, '#a8582a');
		}
	}

	// Whether `who` said something in a session's chat in the last minute and a half ('Claude' for its answers there)
	spoke(session, who) {
		const latest = session.talk?.lately?.at(-1);

		return Boolean(latest && latest.ago < SPOKE_MS && (who === 'Claude' ? latest.fromClaude : latest.author === who));
	}

	// A speech bubble over someone's head, pressable for what was said
	drawSpeech(ctx, { x, y }, session, side = 1) {
		const left = side > 0 ? x + 2 : x - 13;
		const tail = side > 0 ? x + 3 : x - 5;

		rect(ctx, left, y - 9, 11, 7, PALETTE.k);
		rect(ctx, left + 1, y - 8, 9, 5, PALETTE.w);
		rect(ctx, left + 2, y - 6, 2 + (Math.floor(this.time * 3) % 3) * 2, 1, PALETTE.m);
		rect(ctx, tail, y - 2, 2, 2, PALETTE.k);
		rect(ctx, tail + (side > 0 ? 0 : 1), y - 3, 1, 1, PALETTE.w);
		this.hits.push({ ...this.toScreen({ x: left + 5, y: y - 6 }), r: 5 * this.camera.zoom, kind: 'talk', session });
	}

	// Where each other ship's unmanned terminal stands, along the bridge's near wall from the transporter forward:
	// [{ ship, x, y }]
	fleetSpots() {
		const { bridge } = this;

		const unseen = this.unseenFleet();

		if (!bridge || !unseen.length) return [];

		const y = bridge.y + bridge.d - FLEET_FROM_WALL;
		const half = FLEET_PITCH / 2;
		const spots = [];

		const pad = this.layout.transporter?.within && this.layout.transporter;

		// Butted up to the transporter's forward side, one after another toward the bow, where it stands on the bridge
		for (
			let x = pad ? pad.x + pad.w + half : Infinity;
			spots.length < unseen.length && x + half <= bridge.x + bridge.w;
			x += FLEET_PITCH
		)
			spots.push({ x, y });

		return spots.map((spot, index) => ({ ...spot, ship: unseen[index] }));
	}

	// Each other ship kept an eye on from the bridge: an unmanned terminal of its own, its screen saying what's on it as
	// a grey's does (a question while one of its sessions asks, news, work, or at rest), how many need you beside it, and
	// its name under it once close enough to read
	fleetParts(ctx) {
		return this.fleetSpots().map(({ ship, x, y }) => {
			const at = this.art({ x, y });
			const screen = (ship.needs && { kind: 'ask', hue: 45 }) ||
				(ship.news && { kind: 'news', hue: 210 }) ||
				(ship.working && { kind: 'work', hue: 170 }) || { kind: 'idle', hue: 210 };
			const count = ship.needs || ship.news;

			this.hits.push({ ...this.toScreen({ x: at.x - 7, y: at.y - 21 }), r: 9 * this.camera.zoom, kind: 'fleet', ship });

			return {
				y,
				draw: () => {
					// A small desk of its own under its screen
					rect(ctx, at.x - 18, at.y - 11, 33, 12, PALETTE.k);
					rect(ctx, at.x - 17, at.y - 10, 31, 10, PALETTE.m);
					rect(ctx, at.x - 17, at.y - 10, 31, 1, PALETTE.l);
					rect(ctx, at.x - 17, at.y - 2, 31, 2, PALETTE.d);
					drawSeat(ctx, at, { screen, time: this.time, seed: seeded(ship.key) });
					if (count)
						this.labels.push({
							text: String(count),
							at: { x: at.x + 6, y: at.y - 25 },
							color: ship.needs ? PALETTE.y : PALETTE.b,
							size: 1,
							align: 'left',
						});
					if (this.camera.zoom >= 3)
						this.labels.push({
							text: ship.name,
							at: { x: at.x - 4, y: at.y + 4 },
							color: 'hsl(265 50% 78%)',
							align: 'center',
							size: 1,
							width: FLEET_PITCH * UNIT.x,
						});
				},
			};
		});
	}

	// The tube's runs in art pixels, worked out once a layout: a pipe in the ceiling over each row of islands, from its
	// far end to the aft wall; the trunk down that wall; the rail along the near wall to over the hold; the drop into it
	tubeNet() {
		const { tube } = this.layout;

		if (!tube || !this.bridge) return null;
		if (this.tubeNetOf?.layout === this.layout) return this.tubeNetOf;

		const trunk = this.art({ x: tube.trunk, y: 0 }).x;
		const rail = this.art({ x: 0, y: tube.rail, z: TUBE_Z }).y;
		const drop = this.art({ x: tube.drop, y: 0 }).x;
		const hopper = this.art({ x: 0, y: tube.hopper, z: TUBE_Z }).y;
		const holdTop = this.art({ x: 0, y: this.layout.hold.y }).y;
		const rows = new Map();

		for (const island of [...(this.bridge.islands ?? []), ...(this.bridge.spots ?? [])]) {
			const y = this.art({ x: 0, y: island.y + 0.2 }).y - CEILING;
			const end = this.art({ x: island.x + island.w, y: 0 }).x - 4;

			rows.set(island.y, { y, end: Math.max(end, rows.get(island.y)?.end ?? trunk) });
		}

		this.tubeNetOf = { layout: this.layout, rows, trunk, rail, drop, hopper, holdTop };

		return this.tubeNetOf;
	}

	// The way a part takes from the ceiling over a seat to the hopper, in art pixels; null where there's no tube over it
	pipeFrom(seat) {
		const net = this.tubeNet();
		const under = seat?.island ?? seat?.spot;
		const row = under && net?.rows.get(under.y);

		if (!row) return null;

		const over = this.deskOf(seat).x;

		return [
			...this.clearOfLounge([
				{ x: over, y: row.y },
				{ x: net.trunk, y: row.y },
			]),
			{ x: net.trunk, y: net.rail },
			{ x: net.drop, y: net.rail },
			{ x: net.drop, y: net.hopper },
		];
	}

	// A part in the tube: a nozzle drops from the ceiling to its desk and draws it up, then it shoots along the pipe;
	// out at the hopper, it falls onto its stack
	tendTube(parcel, seconds) {
		const { tube } = parcel;

		tube.age = (tube.age ?? 0) + seconds;
		if (tube.age < POP_SECONDS) return;

		const length = pathLength(tube.pipe);

		tube.along = Math.min(length, tube.along + TUBE_PX * seconds);
		if (tube.along >= length) parcel.tube = null;
	}

	// The tube runs inside the ceiling and the walls, out of sight: only where it comes out over the hold's stacks shows,
	// down from the hold's ceiling to its hopper
	tubeParts(ctx) {
		const net = this.tubeNet();

		if (!net) return [];

		return [
			{
				y: OVER_LAYER.droid,
				draw: () => {
					this.drawPipe(ctx, [
						{ x: net.drop, y: net.holdTop },
						{ x: net.drop, y: net.hopper },
					]);

					const { drop: x, hopper: y } = net;

					rect(ctx, x - 4, y, 9, 4, PALETTE.k);
					rect(ctx, x - 3, y, 7, 3, PALETTE.l);
					rect(ctx, x - 2, y + 3, 5, 1, PALETTE.m);
				},
			},
		];
	}

	drawPipe(ctx, points) {
		for (const [index, from] of points.slice(0, -1).entries()) {
			const to = points[index + 1];
			const [x, y] = [Math.min(from.x, to.x), Math.min(from.y, to.y)];
			const [w, h] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
			const across = w >= h;

			rect(ctx, x - (across ? 0 : 2), y - (across ? 2 : 0), w + (across ? 1 : 5), h + (across ? 5 : 1), PALETTE.k);
			rect(
				ctx,
				x - (across ? 0 : 1),
				y - (across ? 1 : 0),
				w + (across ? 1 : 3),
				h + (across ? 3 : 1),
				TUBE_GLASS.body,
			);
			if (across) rect(ctx, x, y - 1, w + 1, 1, TUBE_GLASS.shine);
			else rect(ctx, x - 1, y, 1, h + 1, TUBE_GLASS.shine);
			for (let along = 6; along < Math.max(w, h); along += 14)
				if (across) rect(ctx, x + along, y - 2, 2, 5, PALETTE.m);
				else rect(ctx, x - 2, y + along, 5, 2, PALETTE.l);
		}
	}

	// The tube's nozzle let down from the ceiling at `x` to `mouth`, its top fading into the ceiling as if it came down
	// through it
	drawNozzle(ctx, x, ceiling, mouth) {
		for (let y = ceiling; y < mouth; y++) {
			ctx.globalAlpha = Math.min(1, (y - ceiling) / FADE_IN);
			rect(ctx, x - 2, y, 5, 1, PALETTE.k);
			rect(ctx, x - 1, y, 3, 1, TUBE_GLASS.body);
			rect(ctx, x - 1, y, 1, 1, TUBE_GLASS.shine);
		}
		ctx.globalAlpha = 1;
		rect(ctx, x - 3, mouth - 1, 7, 2, PALETTE.l);
	}

	// A part being drawn up into the ceiling: the nozzle coming down over its desk, the sheet rising into it, the two
	// going back up together
	drawPop(ctx, parcel) {
		const { pipe, desk, age = 0 } = parcel.tube;
		const ceiling = pipe[0].y;
		const reach = desk.y - 14;
		const t = age / POP_SECONDS;
		const down = (t < 0.3 && t / 0.3) || (t < 0.75 && 1) || Math.max(0, 1 - (t - 0.75) / 0.25);
		const mouth = Math.round(ceiling + (reach - ceiling) * down);
		const x = pipe[0].x;

		this.drawNozzle(ctx, x, ceiling, mouth);
		if (t >= 0.3 && t < 0.75) {
			const rise = (t - 0.3) / 0.45;

			drawSprite(
				ctx,
				'paper',
				Math.round(desk.x + (x - desk.x) * rise),
				Math.round(desk.y + (mouth + 4 - desk.y) * rise),
			);
		}
	}

	drawParcel(ctx, parcel) {
		const color = hsl(parcel.hue ?? 200, 75, 66);

		// On the crane's hook: its line down from the trolley
		if (parcel.craned && this.layout.hold) {
			const { rail } = this.gantryOf(this.layout.hold);
			const at = this.art(parcel);

			rect(ctx, Math.round(at.x), rail + 6, 1, Math.max(0, Math.round(at.y) - rail - 9), PALETTE.l);
		}

		// Drawn up from its desk, then a capsule shooting through the tube, its band in its session's color
		if (parcel.tube) {
			if ((parcel.tube.age ?? 0) < POP_SECONDS) return this.drawPop(ctx, parcel);

			const at = pointAlong(parcel.tube.pipe, parcel.tube.along);
			const net = this.tubeNet();

			// Out of sight in the walls till it comes out over the hold
			if (at.x !== net.drop || at.y < net.holdTop) return;
			rect(ctx, at.x - 2, at.y - 1, 5, 3, '#d8e2ee');
			rect(ctx, at.x, at.y - 1, 1, 3, color);

			return;
		}

		const at = this.art({ ...parcel, z: 0.5 });

		rect(ctx, at.x - 2, Math.round(at.y + 0.5 * UNIT.z) - 1, 5, 1, 'rgba(0, 0, 0, 0.3)');
		if (parcel.kind === 'reply') {
			rect(ctx, at.x - 3, at.y - 2, 7, 4, PALETTE.k);
			rect(ctx, at.x - 2, at.y - 1, 5, 2, color);
			rect(ctx, at.x - 1, at.y - 1, 1, 1, PALETTE.W);
			rect(ctx, at.x - 5 * (parcel.facing ?? 1), at.y, 2, 1, color);
		} else drawSprite(ctx, 'paper', at.x, at.y + 2);
	}

	// A person at an arcade cabinet, playing: tall enough to reach it from the floor, with no stool; the arm on the
	// cabinet's side out to it, working the stick and coming off it onto the buttons in bursts. They stand still at
	// it: the arm is the play.
	drawPersonPlaying(ctx, walker, at, colors) {
		const toward = walker.stand < 0 ? -1 : 1;
		const seed = seeded(walker.name) * 7;
		// The sleeve is two thick, from this row down: its top on the stick's
		const stick = at.y - 17;
		const mashing = Math.floor((this.time + seed * 5) / 4) % 3 === 0;
		const hand = mashing
			? { x: at.x + toward * 9, y: stick + 1 + (Math.floor(this.time * 6) % 2) }
			: { x: at.x + toward * (10 + (Math.floor(this.time * 3 + seed) % 2)), y: stick };

		rect(ctx, at.x - 5, at.y, 11, 1, PALETTE.k);
		drawSprite(ctx, 'suitPlay', at.x, at.y, { colors, flip: toward < 0 });
		drawLimb(ctx, { x: at.x + toward * 6, y: at.y - SUIT_TALL + 13 }, hand, PALETTE.w, 2);
	}

	// Walking, seen from the front; at their place by their pose
	drawWalker(ctx, walker) {
		const at = this.art(walker);
		const key = walker.person?.key;
		const { departing, arriving } = this;
		// Beaming out on the transporter's pad, or just beamed in on it: fading inside a column of light
		const out =
			key && departing?.key === key && departing.beamAt !== undefined
				? (this.time - departing.beamAt) / BEAM_SECONDS
				: null;
		const into = key && arriving?.key === key ? (this.time - arriving.at) / BEAM_SECONDS : null;
		const beam = out ?? (into !== null && into < 1 ? 1 - into : null);

		if (beam !== null) ctx.globalAlpha = Math.max(0, 1 - beam);
		const stride =
			walker.path.length && beam === null ? SUIT_STEPS[Math.floor(walker.step * 1.5) % SUIT_STEPS.length] : '';
		const colors = suitColors(walker.person.hue);
		const there = !walker.path.length && !walker.leaving && walker.spot;

		if (there && walker.pose === 'copilot') {
			// Sat on a stool beside their grey: its seat wide enough for the suit, behind their knees, on one leg with a
			// foot; their boots on the floor before it
			rect(ctx, at.x - 6, at.y - 7, 13, 3, PALETTE.k);
			rect(ctx, at.x - 5, at.y - 7, 11, 2, PALETTE.m);
			rect(ctx, at.x - 1, at.y - 4, 3, 4, PALETTE.k);
			rect(ctx, at.x - 5, at.y, 11, 1, PALETTE.k);
			drawSprite(ctx, 'suitSit', at.x, at.y, { colors });
		} else if (there && walker.pose === 'player') {
			this.drawPersonPlaying(ctx, walker, at, colors);
		} else if (there && walker.pose === 'overseer') {
			// Stood watching: the light crosses their visor now and then, as they look about
			const looking = (this.time + seeded(walker.name) * 9) % 6 < 0.35;

			rect(ctx, at.x - 5, at.y, 11, 1, PALETTE.k);
			drawSprite(ctx, looking ? 'suitGlint' : 'suit', at.x, at.y, { colors, flip: walker.stand < 0 });
		} else if (there && walker.pose === 'tourist') {
			rect(ctx, at.x - 5, at.y, 11, 1, PALETTE.k);
			drawSprite(ctx, 'suitBack', at.x, at.y, { colors });
			// Their camera's flash, up by the helmet
			if ((this.time + seeded(walker.name) * 7) % 7 < 0.12) {
				rect(ctx, at.x - 9, at.y - SUIT_TALL + 3, 3, 3, PALETTE.W);
				rect(ctx, at.x - 10, at.y - SUIT_TALL + 4, 5, 1, PALETTE.W);
			}
		} else {
			// Walking: level, the stride in the legs and the arms alone (lifted on each stride too, the whole of them
			// bounced)
			rect(ctx, at.x - 5, at.y, 11, 1, PALETTE.k);
			drawSprite(ctx, `suit${stride}`, at.x, at.y, { colors, flip: walker.facing < 0 });
		}
		ctx.globalAlpha = 1;
		if (beam !== null) this.drawBeam(ctx, at, Math.min(1, 0.4 + beam));
		this.hits.push({
			...this.toScreen({ x: at.x, y: at.y - SUIT_TALL / 2 }),
			r: 11 * this.camera.zoom,
			kind: 'person',
			person: walker.person,
		});
		const talking = walker.person.sessions
			.map(key => this.workers.get(key)?.session)
			.find(session => session && this.spoke(session, walker.name));

		if (talking && there) this.drawSpeech(ctx, { x: at.x, y: at.y - SUIT_TALL + 3 }, talking);
	}

	// Every word in the scene, last and on top, at the same size on the screen whatever the zoom: `at` in art pixels,
	// `lift` art pixels up from it, then `gap` screen pixels more; each with a dark shadow to read over anything. Words
	// too long for their `width` take their `short` word if it fits, then drop to the smallest size, before they're cut
	// short.
	drawLabels(ctx, ratio) {
		const sizing = label => {
			const { size: wanted = TEXT, width = Infinity, text, short } = label;
			const key = `${wanted}|${width}|${this.camera.zoom}|${text}|${short}`;
			const held = this.fitted.get(key);

			if (held) return held;
			if (this.fitted.size > 400) this.fitted.clear();

			const found = sized(label);

			this.fitted.set(key, found);

			return found;
		};
		const sized = label => {
			const { size: wanted = TEXT, width = Infinity, text, short } = label;
			const room = width * this.camera.zoom;
			const fits = (words, size) => textWidth(String(words), size) <= room;

			// Too long for its place: its short word at its size, else the smallest size, and past that its head and tail
			// with the middle left out, since cutting off its end can leave another name (product-worktree-rescue read as
			// product)
			if (fits(text, wanted)) return { text, size: wanted };
			if (short && fits(short, wanted)) return { text: short, size: wanted };

			const small = short && !fits(text, 1) ? short : text;

			if (fits(small, 1)) return { text: small, size: 1 };
			for (let keep = small.length - 3; keep >= 2; keep--) {
				const elided = `${small.slice(0, Math.ceil(keep / 2))}..${small.slice(small.length - Math.floor(keep / 2))}`;

				if (fits(elided, 1)) return { text: elided, size: 1 };
			}

			return { text: small, size: 1 };
		};
		// The rooms' signs all at one size, the size the tightest needs, so none stands out beside its neighbors
		const signs = this.labels.filter(({ sign }) => sign);
		const signSize = Math.min(...signs.map(label => sizing(label).size));

		// One with a least zoom (`least`) only once that close: too small to read further out, it would run into those by it
		for (const label of this.labels) {
			if (label.least && this.camera.zoom < label.least) continue;

			const { at, color, align, lift = 0, gap = 0, size: wanted = TEXT, width = Infinity } = label;
			const { text, size } = sizing(label.sign && signSize < wanted ? { ...label, size: signSize } : label);
			const point = this.toScreen({ x: at.x, y: at.y - lift });
			const [x, y] = [point.x / size, (point.y + (gap * size) / wanted) / size];
			const fit = (width * this.camera.zoom) / size;

			ctx.setTransform(ratio * size, 0, 0, ratio * size, 0, 0);
			pixelText(ctx, text, x + 1, y + 1, { color: PALETTE.k, align, max: fit });
			pixelText(ctx, text, x, y, { color, align, max: fit });
		}
	}

	// Each cabinet in the lounge as what's hit to press it: as tall as it's drawn (36 art pixels up from its foot),
	// which is taller than the rows of a column stand apart. So one behind another is hit only where it shows over the
	// top of the one in front: no two overlap, and what's pressed is what's seen there. (Left overlapping, the smaller
	// of two is the one hit, and a pixel's rounding decides which that is.)
	cabinetHits() {
		const stood = (this.lounge?.cabinets ?? []).map((cabinet, index) => {
			const foot = cabinetAt(this.lounge, index);

			return {
				...this.screen({ x: foot.x, y: foot.y - 1.3 }),
				area: this.area({ x: foot.x - CABINET_W / 2, y: foot.y - 2.6, w: CABINET_W, d: 2.6 }),
				kind: 'cabinet',
				cabinet,
				room: this.lounge,
			};
		});

		return stood.map(hit => {
			const { left, right, bottom } = hit.area;
			const inFront = stood
				.filter(({ area }) => area.bottom > bottom && area.left < right && area.right > left)
				.map(({ area }) => area.top);

			return { ...hit, area: { ...hit.area, bottom: Math.min(bottom, ...inFront) } };
		});
	}

	// A room's floor on the screen, for what's hit there
	area({ x, y, w, d }) {
		const [from, to] = [this.screen({ x, y }), this.screen({ x: x + w, y: y + d })];

		return { left: from.x, top: from.y, right: to.x, bottom: to.y };
	}

	// What's under the point, once the ship's plating has opened: a figure or fitting (round, by how near its middle
	// is) before any room it stands in, the smaller of two before the larger; among rooms, the smallest, so one within
	// another (the lounge on the bridge) is its own; and of two alike, the one that took its place later
	hit(x, y) {
		// Nothing, while it's still sealed in its plating: what's aboard isn't seen yet, and isn't there to be pointed at
		if (this.sealed) return undefined;

		const inside = ({ left, top, right, bottom }) => x >= left && x <= right && y >= top && y <= bottom;
		const size = ({ area }) => (area ? (area.right - area.left) * (area.bottom - area.top) : 0);

		return this.hits
			.map((target, order) => ({ ...target, order, distance: Math.hypot(target.x - x, target.y - y) }))
			.filter(({ distance, r, area }) => (area ? inside(area) : distance <= r))
			.sort((a, b) => (a.r ?? Infinity) - (b.r ?? Infinity) || size(a) - size(b) || b.order - a.order)[0];
	}
}
