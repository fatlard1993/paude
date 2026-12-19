import { dlopen, FFIType } from 'bun:ffi';

// `bun --watch` restarts with an exec in place: the pid stays, and every child the run before it spawned (a session's
// Claude on its terminal, a Haiku mid-answer) is still this process's child. Bun reaps only the children it spawned
// in this image, so those would sit as zombies once they exit. These are reaped here, by pid, never with waitpid(-1),
// which would take the exit of a child Bun is waiting on.
const REAP_EVERY_MS = 5000;
const WNOHANG = 1;

const libc = () =>
	dlopen(process.platform === 'darwin' ? 'libSystem.B.dylib' : 'libc.so.6', {
		waitpid: { args: [FFIType.i32, FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
	}).symbols;

// This process's children now, other than the ps asked
export const childrenNow = () => {
	const ps = Bun.spawnSync(['ps', '-A', '-o', 'pid=,ppid='], { stdout: 'pipe', stderr: 'ignore' });

	return ps.stdout
		.toString()
		.split('\n')
		.map(line => line.trim().split(/\s+/).map(Number))
		.filter(([pid, ppid]) => ppid === process.pid && pid !== ps.pid)
		.map(([pid]) => pid);
};

// Taken once per image, as this module loads, before anything spawns: under --hot it loads again in the same image,
// among children Bun spawned and is waiting on, and those are not inherited
const state = (globalThis[Symbol.for('paude/inheritedChildren')] ??= { pids: new Set(childrenNow()), timer: null });

// Reaps each inherited child that has exited, and forgets it; a live one is left (waitpid with WNOHANG gives 0)
export const reapInherited = ({ everyMs = REAP_EVERY_MS } = {}) => {
	if (state.timer || !state.pids.size) return state.pids;

	const { waitpid } = libc();
	const reap = () => {
		for (const pid of state.pids) if (waitpid(pid, null, WNOHANG) !== 0) state.pids.delete(pid);
		if (!state.pids.size) {
			clearInterval(state.timer);
			state.timer = null;
		}
	};

	reap();
	if (state.pids.size) state.timer = setInterval(reap, everyMs).unref();

	return state.pids;
};
