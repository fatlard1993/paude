import olderPaude from './olderPaude';

// How long another paude's crew stays aboard as last seen once it stops answering, in ms: through a restart or a blip,
// not a paude that's gone
export const REMOTE_GRACE_MS = 3 * 60_000;

// What another paude has aboard: what it `answered`, else what it was last `heard` to have ({ body, at }) for a while,
// else what this paude's list of it says (`remote`). Out of reach (`error`) only once there's none of those: an engine
// with an error is taken off the ship
export const aboardFrom = ({ remote, answered, heard, now = Date.now() }) => {
	const kept = heard && now - heard.at < REMOTE_GRACE_MS ? heard.body : null;

	return answered ?? kept ?? (remote.error ? { error: remote.error } : olderPaude(remote));
};

// This paude's key among the engines
export const LOCAL = 'here';

// The answers grouped a ship to a subscription, this paude's ship first; one that doesn't say which Claude account it's
// on shares this paude's. An engine whose answer leaves its account out for once (`known`, kept by the caller, has each
// engine's last) stays on its ship rather than turning up on this paude's. { [ship key]: answers }
export const shipsOf = (answers, known = new Map()) => {
	const local = answers.find(({ key }) => key === LOCAL);
	const home = local?.fuel?.account ? `account:${local.fuel.account}` : `own:${LOCAL}`;
	const ships = new Map();

	for (const answer of [...answers].sort((a, b) => (a.key === LOCAL ? -1 : 0) - (b.key === LOCAL ? -1 : 0))) {
		if (answer.fuel?.account) known.set(answer.key, answer.fuel.account);

		const account = answer.fuel?.account ?? known.get(answer.key);
		const key = account ? `account:${account}` : home;

		ships.set(key, [...(ships.get(key) ?? []), answer]);
	}

	return ships;
};

// The stretch of the stage that takes in every ship shown on it, in art pixels, for the view to open on: each ship
// by its own extent ({ left, right, top, height }) and where it stands from the one aboard (`at`). null for fewer
// than two: one ship alone is framed as it always is.
export const fleetBox = placed => {
	if (placed.length < 2) return null;

	const boxes = placed.map(({ extent: { left, right, top, height }, at }) => ({
		left: left + at.x,
		right: right + at.x,
		top: top + at.y,
		bottom: top + height + at.y,
	}));

	return {
		left: Math.min(...boxes.map(box => box.left)),
		right: Math.max(...boxes.map(box => box.right)),
		top: Math.min(...boxes.map(box => box.top)),
		bottom: Math.max(...boxes.map(box => box.bottom)),
	};
};

// The space left between ships shown together, in art pixels
export const FLEET_GAP = 60;

const eased = t => t * t * (3 - 2 * t);
// A ship coming alongside is fast at first and slows to match speed; one leaving pulls away from rest
const slowing = t => 1 - (1 - t) ** 3;
const quickening = t => t ** 3;

// Where each ship on the stage stands from the one aboard, in art pixels: stacked down the screen in the order given,
// their bows in line. `ships`: [{ key, extent: { right, top, height }, aboard, shown (chosen to be shown beside), in
// (how far in it is, 0 away to 1 in place) }]; `reach` how far off the screen's edge is. One coming in comes up from
// astern, past the edge, slowing to hold its place alongside; one going pulls away ahead; each takes its room, or
// gives it back, as it goes. `settled`: where they'll stand once all that's done, those on their way out left out
// (for what the view should take in, which isn't where a ship just shown happens to be).
export const placeShips = (ships, { reach = 0, settled = false } = {}) => {
	const here = ships.filter(ship => ship.aboard || ship.shown || (!settled && ship.in > 0));
	let down = 0;
	const placed = here.map(ship => {
		const { right, top, height } = ship.extent;
		const was = ship.aboard || settled ? 1 : (ship.in ?? 1);
		const slide = ship.shown ? -(1 - slowing(was)) * reach : quickening(1 - was) * reach;
		const at = { x: -right + slide, y: down - top };

		down += (height + FLEET_GAP) * eased(was);

		return { ...ship, at };
	});
	const home = placed.find(({ aboard }) => aboard)?.at ?? { x: 0, y: 0 };

	return placed.map(placing => ({ ...placing, at: { x: placing.at.x - home.x, y: placing.at.y - home.y } }));
};

// How far a room's panel stands from what it's beside, and from the stage's edges, in pixels
const PANEL_GAP = 12;

// Where a room's panel goes across the stage (its left edge): beside the room, past its right edge; the bridge's past
// the ship's nose, which is beyond the bridge's right wall and has the cockpit's window in it, so that's seen. Kept
// inside the stage either way, which is the one case it may lie over what it's beside: when there's no room past it.
// `room` the room's right edge on the screen, `nose` the nose's tip there (or null), `stage` and `panel` their widths
export const panelLeft = ({ bridge, room, nose, stage, panel }) =>
	Math.min(stage - panel - PANEL_GAP, Math.max(PANEL_GAP, (bridge ? Math.max(room, nose ?? 0) : room) + PANEL_GAP));

const TIP_GAP = 14;

// How long the pointer rests on something before its card opens, in ms: from none open, so passing over things on the
// way somewhere opens nothing; and from one open or just closed, so moving along a row of them still reads each in turn
export const TIP_REST_MS = 400;
export const TIP_SWITCH_MS = 150;
// How long after a card closes the next still opens as quickly as from one open, in ms
export const TIP_WARM_MS = 600;
// How far the pointer can wander on one thing and still be resting there, in pixels: a hand held still isn't
export const TIP_STILL_PX = 6;

// When the card follows what the pointer is on (`key`, or nothing), in ms: 0 for now (it's on the one open, which
// follows the pointer, or on nothing with nothing open), else after a rest. Off the open card onto nothing waits as long
// as onto another, so the gap between two things doesn't close one card to open the next
export const tipDelay = ({ key, shown, warm = false }) => {
	if (key === shown) return 0;
	if (shown || warm) return TIP_SWITCH_MS;

	return key ? TIP_REST_MS : 0;
};

const besidePointer = (at, size, room, margin) => {
	const after = at + TIP_GAP;
	const start = after + size <= room - margin ? after : at - TIP_GAP - size;

	return Math.max(margin, Math.min(room - size - margin, start));
};

// Where a hover card goes beside the pointer ({ left, top } on the stage): below and right of it, or across to its
// other side on whichever axis the stage runs out, then kept inside the stage
// `point` the pointer on the stage, `tip` and `stage` their { width, height }
export const tipBeside = ({ point, tip, stage }) => ({
	left: besidePointer(point.x, tip.width, stage.width, 16),
	top: besidePointer(point.y, tip.height, stage.height, 8),
});

// Where a card goes beside the point it came from ({ left, top } on the stage): above it, else below, centered across
// it; kept inside the stage either way, even when the point is off it
// `point` on the stage, `card` and `stage` their { width, height }
export const cardBeside = ({ point, card, stage }) => {
	const above = point.y - card.height - 16;
	const top = above >= 8 ? above : point.y + 24;

	return {
		left: Math.max(16, Math.min(stage.width - card.width - 16, point.x - card.width / 2)),
		top: Math.max(8, Math.min(stage.height - card.height - 8, top)),
	};
};
