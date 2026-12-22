// The ship's sounds: what its machinery makes as it's seen moving (the tube's rush, the crane's motor, the bay doors,
// the tug's and shuttles' thrusters), and the few things it does at once (a terminal's beep, a press coming down).
// Made on the spot with Web Audio rather than played from files, off until turned on, and quiet. A browser lets a
// page make sound only once a press on it has asked, so turning them on (a press) starts them.

const STORED = 'paude-universe-sounds';
const VOLUME = 0.16;
// A loop eases in and out over this long, in seconds, so a machine starting or stopping doesn't click
const EASE = 0.12;
// The same cue again this soon after is left out, so a burst makes one
const AGAIN_MS = 250;

// Each sound: a few notes, each { wave, from, to, at, for, level }, `from` to `to` in Hz over `for` seconds starting
// `at` seconds in; a `noise` note is hiss through a band from `from` to `to`. A loop's (LOOPS) notes hold their pitch
// for as long as it runs, `from` its pitch and `wobble` how far it wavers.
export const CUES = {
	// A terminal asking for you: two short beeps from its speaker
	beep: [
		{ wave: 'square', from: 1320, to: 1320, at: 0, for: 0.06, level: 0.35 },
		{ wave: 'square', from: 1320, to: 1320, at: 0.12, for: 0.06, level: 0.35 },
	],
	// The tube drawing something in from a desk, and spitting it out of the hopper
	'tube-start': [{ noise: true, from: 400, to: 1600, at: 0, for: 0.18, level: 0.8 }],
	'tube-stop': [
		{ wave: 'sine', from: 260, to: 520, at: 0, for: 0.05, level: 0.6 },
		{ noise: true, from: 1200, to: 600, at: 0, for: 0.08, level: 0.4 },
	],
	// The crane's trolley braking on its rail
	'crane-stop': [{ wave: 'triangle', from: 520, to: 480, at: 0, for: 0.07, level: 0.4 }],
	// A press coming down on a pod's sheets, and the crate it makes
	press: [
		{ noise: true, from: 600, to: 200, at: 0, for: 0.12, level: 0.6 },
		{ wave: 'sine', from: 140, to: 60, at: 0.1, for: 0.14, level: 1 },
	],
	// A bay door unlatching, and coming to rest open or shut
	'door-start': [{ wave: 'square', from: 180, to: 160, at: 0, for: 0.05, level: 0.35 }],
	'door-stop': [
		{ wave: 'sine', from: 90, to: 50, at: 0, for: 0.2, level: 1 },
		{ noise: true, from: 400, to: 150, at: 0, for: 0.12, level: 0.5 },
	],
	// Thrusters lighting
	'thrusters-start': [{ noise: true, from: 200, to: 900, at: 0, for: 0.25, level: 0.7 }],
	// The airlock's hatch cycling
	hatch: [
		{ noise: true, from: 2000, to: 500, at: 0, for: 0.3, level: 0.5 },
		{ wave: 'sine', from: 110, to: 70, at: 0.25, for: 0.15, level: 0.7 },
	],
	// A context squeezed down and the cube popping out of a skull
	squeeze: [{ wave: 'square', from: 320, to: 110, at: 0, for: 0.16, level: 0.3 }],
	// A failed tool's sparks; two greys' crackle
	sparks: [
		{ noise: true, from: 3000, to: 5000, at: 0, for: 0.04, level: 0.7 },
		{ noise: true, from: 2500, to: 4500, at: 0.07, for: 0.03, level: 0.5 },
		{ noise: true, from: 3500, to: 5500, at: 0.12, for: 0.04, level: 0.6 },
	],
	// A lounger's can tossed onto its pile
	can: [
		{ wave: 'triangle', from: 1900, to: 1700, at: 0, for: 0.05, level: 0.4 },
		{ wave: 'triangle', from: 1500, to: 1400, at: 0.09, for: 0.04, level: 0.25 },
	],
};

export const LOOPS = {
	// Something rushing through the tube
	tube: [{ noise: true, from: 900, level: 0.35 }],
	// The crane's motor along its rail
	crane: [{ wave: 'sawtooth', from: 96, wobble: 4, level: 0.18 }],
	// A bay door's rams
	door: [
		{ noise: true, from: 300, level: 0.25 },
		{ wave: 'sawtooth', from: 55, wobble: 2, level: 0.15 },
	],
	// A craft's thrusters
	thrusters: [
		{ noise: true, from: 140, level: 0.55 },
		{ noise: true, from: 1800, level: 0.12 },
	],
	// A shuttle's docking tube reaching out or drawing in
	gangway: [{ wave: 'triangle', from: 220, wobble: 6, level: 0.15 }],
};

let on = false;
let audio = null;
const last = new Map();
const playing = new Map();

try {
	on = localStorage.getItem(STORED) === '1';
} catch {
	on = false;
}

export const soundsOn = () => on;

// Turned on or off, and kept so; turning them on is a press, which is what lets the page start its sound
export const setSounds = value => {
	on = value;
	try {
		localStorage.setItem(STORED, value ? '1' : '0');
	} catch {
		// Only for this page, then
	}
	if (!on) return heard(new Map());
	audio ??= new AudioContext();
	audio.resume();
};

// Whether a cue sounds now, at `now` ms: not if it sounded less than AGAIN_MS ago
export const due = (name, now, sounded = last) => {
	if (now - (sounded.get(name) ?? -Infinity) < AGAIN_MS) return false;
	sounded.set(name, now);

	return true;
};

// Whether the page may make sound now: turned on, and let by a press
const ready = () => {
	if (!on) return false;
	audio ??= new AudioContext();
	if (audio.state === 'running') return true;
	audio.resume();

	return false;
};

const noiseOf = seconds => {
	const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * seconds), audio.sampleRate);
	const data = buffer.getChannelData(0);

	for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;

	return buffer;
};

// Where a sound comes from, as a stereo position and a level: `pan` -1 to 1, `level` 0 to 1
const placed = ({ pan = 0, level = 1 } = {}) => {
	const out = audio.createStereoPanner();
	const gain = audio.createGain();

	out.pan.value = Math.max(-1, Math.min(1, pan));
	gain.gain.value = level;
	gain.connect(out).connect(audio.destination);

	return Object.assign(gain, { panner: out });
};

// A one-off sound, from where `where` says
export const cue = (name, where) => {
	if (!CUES[name] || !ready() || !due(name, performance.now())) return;

	const into = placed(where);
	const start = audio.currentTime + 0.01;

	for (const note of CUES[name]) {
		const gain = audio.createGain();
		const begin = start + note.at;
		const end = begin + note.for;

		gain.gain.setValueAtTime(0.0001, begin);
		gain.gain.exponentialRampToValueAtTime(VOLUME * note.level, begin + Math.min(0.02, note.for / 4));
		gain.gain.exponentialRampToValueAtTime(0.0001, end);
		gain.connect(into);

		if (note.noise) {
			const source = audio.createBufferSource();
			const band = audio.createBiquadFilter();

			source.buffer = noiseOf(note.for);
			band.type = 'bandpass';
			band.frequency.setValueAtTime(note.from, begin);
			band.frequency.exponentialRampToValueAtTime(note.to, end);
			source.connect(band).connect(gain);
			source.start(begin);
			source.stop(end);
			continue;
		}

		const tone = audio.createOscillator();

		tone.type = note.wave;
		tone.frequency.setValueAtTime(note.from, begin);
		tone.frequency.exponentialRampToValueAtTime(note.to, end);
		tone.connect(gain);
		tone.start(begin);
		tone.stop(end + 0.02);
	}
};

const startLoop = (name, where) => {
	const into = placed(where);
	const level = audio.createGain();
	const sources = [];

	level.gain.setValueAtTime(0.0001, audio.currentTime);
	level.gain.exponentialRampToValueAtTime(VOLUME, audio.currentTime + EASE);
	level.connect(into);
	for (const note of LOOPS[name]) {
		const gain = audio.createGain();

		gain.gain.value = note.level;
		gain.connect(level);
		if (note.noise) {
			const source = audio.createBufferSource();
			const band = audio.createBiquadFilter();

			source.buffer = noiseOf(1);
			source.loop = true;
			band.type = 'bandpass';
			band.frequency.value = note.from;
			source.connect(band).connect(gain);
			source.start();
			sources.push(source);
			continue;
		}

		const tone = audio.createOscillator();
		const wobble = audio.createOscillator();
		const depth = audio.createGain();

		tone.type = note.wave;
		tone.frequency.value = note.from;
		wobble.frequency.value = 5;
		depth.gain.value = note.wobble ?? 0;
		wobble.connect(depth).connect(tone.frequency);
		tone.connect(gain);
		tone.start();
		wobble.start();
		sources.push(tone, wobble);
	}

	return { into, level, sources };
};

const stopLoop = voice => {
	const now = audio.currentTime;

	voice.level.gain.cancelScheduledValues(now);
	voice.level.gain.setValueAtTime(Math.max(0.0001, voice.level.gain.value), now);
	voice.level.gain.exponentialRampToValueAtTime(0.0001, now + EASE);
	for (const source of voice.sources) source.stop(now + EASE + 0.02);
};

// The loops running now: `loops` a Map of each moving thing's key to { sound, pan, level }. Those new start, those
// gone ease out, and those still running follow where their thing has moved to
export const heard = loops => {
	if (audio)
		for (const [key, voice] of playing)
			if (!loops.has(key)) {
				stopLoop(voice);
				playing.delete(key);
			}
	if (!loops.size || !ready()) return;
	for (const [key, { sound, pan = 0, level = 1 }] of loops) {
		if (!LOOPS[sound]) continue;

		const voice = playing.get(key) ?? startLoop(sound, { pan, level });

		playing.set(key, voice);
		voice.into.gain.setTargetAtTime(level, audio.currentTime, 0.05);
		voice.into.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), audio.currentTime, 0.05);
	}
};
