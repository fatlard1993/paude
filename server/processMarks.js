import path from 'path';

import readJsonFile from '../shared/readJsonFile';
import writeJsonFile from '../shared/writeJsonFile';

// The processes paude starts for a session (a task's run, a side terminal, Claude without a holder), by pid: where
// a process's environment can't be read (macOS hides it from every other process), what they start is found under
// them instead. Kept in paude's data, so a run started before a restart is still found by the next paude.
// { [pid]: { session, task } }
let file = null;
let marks = {};

const alive = pid => {
	try {
		process.kill(Number(pid), 0);

		return true;
	} catch (error) {
		return error.code === 'EPERM';
	}
};

const save = () => file && writeJsonFile(file, () => marks).catch(() => {});

export const initProcessMarks = async dataDir => {
	file = path.join(dataDir, 'process-marks.json');
	marks = await readJsonFile(file, {});
	processMarks();
	await save();
};

export const markProcess = (pid, session, task = null) => {
	if (!pid || !session) return;
	marks[pid] = { session, task };
	save();
};

// The marks of processes still running, as Map(pid → { session, task }); a pid gone is forgotten
export const processMarks = () => {
	const gone = Object.keys(marks).filter(pid => !alive(pid));

	for (const pid of gone) delete marks[pid];
	if (gone.length) save();

	return new Map(Object.entries(marks).map(([pid, mark]) => [Number(pid), mark]));
};

export const forgetProcessMarks = () => {
	marks = {};
	file = null;
};
