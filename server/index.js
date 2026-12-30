#!/usr/bin/env bun

import os from 'os';
import path from 'path';

import { devConsole, handleExit } from '@vanilla-bean/components/app';
import Argi from 'argi-cli';
import Log from '@vanilla-bean/log';

// Before paude's other modules, so what the image before this one left is known before this one spawns anything
import { reapInherited } from './inheritedChildren';
import { ensureLocalToken, initAuth, initServerId, passwordIsSet } from './auth';
import { initActivity } from './activity';
import { initClashSettle } from './clashSettle';
import { askClaude, initClaudeInbox } from './claudeInbox';
import { curlMissing, loadHookSecret, setHookAddress } from './hookSettings';
import { initNames } from './names';
import { initSessionStarts } from './sessionStarts';
import { initNotes } from './notes';
import { initReviews } from './reviews';
import { initPush } from './push';
import { initProjects, setProjectsRoot } from './projects';
import { initMotherHub } from './motherHub';
import { sweepCredentials } from './sessions/attachSocket';
import { sweepSideShells } from './sessions/sideShell';
import { setHolderFolder } from './sessions/holder';
import { adoptHeldSessions, allRunning, runningSession, setClaudePath } from './sessions/running';
import { startPreview } from './preview';
import { initShares, onSharesChange, watchShares } from './shares';
import { initSounds } from './sounds';
import { initGameSpeech } from './gameSpeech';
import { initSpeech } from './speech';
import { initTasks, onRunsChange } from './tasks';
import { initLinks } from './links';
import { initLinkDescriptions } from './linkDescriptions';
import { initShareTitles } from './shareTitles';
import { initArtifactDescriptions } from './artifactDescriptions';
import { initDecisions, readTurnsNow } from './decisions';
import { initLookBack } from './lookBack';
import { initAttachments } from './attachments';
import { initTrash } from './fileOperations';
import { initArchive } from './archive';
import { initUniverse, isChanging } from './universe';
import { initFuel } from './fuel';
import { initSessionSignals } from './sessionSignals';
import { initFabled } from './fabled';
import { initKeepWarm, stewardWith } from './keepWarm';
import { stewardPass } from './steward';
import { resumeKeepingGoing } from './keepGoing';
import { initCommandEdits } from './commandEdits';
import { initLifetime } from './lifetime';
import { initArcadeMode } from './arcadeMode';
import { initCabinets } from './cabinets';
import { initSessionModels } from './sessionModels';
import { initUsageLimits, onLimitChange } from './usageLimit';
import { initBriefSessions } from './briefSessions';
import { initSweep, sweep, SWEEP_READ_WITHIN_MS } from './sweep';
import { initWatches } from './watch';
import { initDefinedWatches } from './definedWatches';
import { initFollowedSessions } from './followedSessions';
import { openWorkOf } from './openWork';
import { listAllSessions, toSummary } from './sessions/stored';
import { meterOf } from './cacheMeter';
import removeSession from './removeSession';
import { sessionRecord } from './sessions/record';
import { initSelfUpdate } from './selfUpdate';
import { setPreviewPort } from './router/shares';
import server from './server';

const log = new Log({ tag: 'paude' });

// Every live session is a child of this process, so a stray error is logged rather than taking them all down
handleExit({ survive: true });
reapInherited();

// Under --hot this file runs again with every module fresh; what the last run left ticking stops, or both would act
// on (and save) their own copy of the state
const lastRun = (globalThis[Symbol.for('paude/lastRun')] ??= { stops: [] });

for (const stop of lastRun.stops.splice(0)) stop();

const { options } = new Argi({
	options: {
		projects: {
			type: 'string',
			defaultValue: path.join(os.homedir(), 'Projects'),
			description: 'Folder whose subfolders are the projects sessions can run in',
		},
		host: {
			type: 'string',
			alias: 'h',
			defaultValue: '127.0.0.1',
			description: 'Address to listen on; put HTTPS (e.g. Caddy) in front rather than exposing this directly',
		},
		claude: {
			type: 'string',
			defaultValue: 'claude',
			description: 'Claude Code executable each session runs',
		},
		data: {
			type: 'string',
			defaultValue: path.join(os.homedir(), '.paude'),
			description: 'Where logins and collaborator notes are kept',
		},
		port: {
			type: 'number',
			alias: 'p',
			defaultValue: 8044,
		},
		'preview-port': {
			type: 'number',
			description: 'Where shared services and files are served, a separate origin from paude (default: --port + 1)',
		},
	},
});

if (process.env.NODE_ENV === 'development') console.log('Options', options);

setProjectsRoot(options.projects);
lastRun.stops.push(await initAuth(options.data, { watchForChanges: true }));
await initNotes(options.data);
initReviews(options.data);
await initNames(options.data);
await initSessionStarts(options.data);
await initActivity(options.data);
await initUniverse(options.data);
await initFuel(options.data);
initSessionSignals(options.data);
await initProjects(options.data);
await initMotherHub(options.data);
// Arcade games the mother hub doesn't host yet go to it, in the background
import('./arcade').then(({ hostUnhosted }) => hostUnhosted()).catch(error => log.warn(error.message));
await initSpeech(options.data);
await initSounds(options.data);
await initGameSpeech(options.data);
await ensureLocalToken(options.data);
await initServerId(options.data);
initSelfUpdate({ data: options.data, projects: options.projects, port: options.port });
await Bun.write(path.join(options.data, 'server.pid'), `${process.pid}\n`);
// Where set-password finds this server, to change the password through it rather than behind its back
await Bun.write(path.join(options.data, 'server-url'), `http://${options.host}:${options.port}\n`);
await loadHookSecret(options.data);
setHookAddress({ host: options.host, port: options.port });
if (curlMissing()) log.warn("curl isn't installed, so sessions can't report working, needs you or ready.");

if (!passwordIsSet()) {
	log.warn(
		'No password set: only this machine logs in (the paude command, and paude web for a browser). For logins from elsewhere, run: bun run set-password',
	);
}
setClaudePath(options.claude);
setHolderFolder(path.join(options.data, 'held'));
await adoptHeldSessions();
await initClaudeInbox(options.data);
lastRun.stops.push(
	await initClashSettle(options.data, {
		isRunning: id => Boolean(runningSession(id)),
		exists: async id => Boolean(await sessionRecord(id)),
		isChanging,
		ask: askClaude,
	}),
);
await initFabled(options.data);
stewardWith(stewardPass);
lastRun.stops.push(await initKeepWarm(options.data, runningSession));
resumeKeepingGoing().catch(error => log.error('Keeping going after a restart failed:', error));
lastRun.stops.push(await initWatches(options.data));
lastRun.stops.push(await initDefinedWatches(options.data));
lastRun.stops.push(initFollowedSessions());
await initLifetime(options.data);
await initSessionModels(options.data);
await initArcadeMode(options.data);
await initCabinets(options.data);
await initCommandEdits(options.data);
lastRun.stops.push(await initUsageLimits(options.data, runningSession));
onLimitChange(sessionId => runningSession(sessionId)?.broadcastPresence());
lastRun.stops.push(
	await initBriefSessions(options.data, {
		sessionOf: runningSession,
		meterOf: async id => {
			const record = await sessionRecord(id);

			return record ? meterOf(id, record.cwd) : null;
		},
		remove: id => removeSession(id, { by: 'brief' }),
	}),
);
lastRun.stops.push(
	await initPush(options.data, {
		summary: async id => {
			const record = await sessionRecord(id);

			return record && toSummary({ owner: true })({ sessionId: id, ...record.stored, cwd: record.cwd });
		},
		running: [...allRunning()].map(({ id }) => id),
	}),
);
lastRun.stops.push(
	await initSweep(options.data, async () => {
		const result = await sweep({
			sessions: await listAllSessions({ owner: true }),
			readFirst: async session => {
				const record = await sessionRecord(session.id);

				if (record) await readTurnsNow(session.id, record.cwd, { within: SWEEP_READ_WITHIN_MS });
			},
			openOf: async session => {
				const record = await sessionRecord(session.id);

				return record ? openWorkOf(session.id, record.cwd) : null;
			},
			remove: id => removeSession(id, { by: 'sweep' }),
		});

		log(
			`Swept old sessions: ${result.deleted.length} deleted, ${Object.keys(result.held).length} held for what they left open`,
		);
	}),
);

server.init({ host: options.host, port: options.port });

const previewPort = options['preview-port'] ?? options.port + 1;

await initShares(options.data, { reserved: [options.port, previewPort] });
await initTasks(options.data);
await initLinks(options.data);
await initLinkDescriptions(options.data);
await initShareTitles(options.data);
await initArtifactDescriptions(options.data);
await initDecisions(options.data);
await initLookBack(options.data);
initAttachments(options.data);
initTrash(options.data);
await initArchive(options.data);
onRunsChange((sessionId, runs) => runningSession(sessionId)?.broadcast({ type: 'runs', runs }));
setPreviewPort(previewPort);
startPreview({ host: options.host, port: previewPort });
lastRun.stops.push(watchShares());
// A session's shares changing reaches whoever has it open
onSharesChange((sessionId, shares) => runningSession(sessionId)?.broadcast({ type: 'shares', shares }));
const sweeping = setInterval(() => {
	sweepCredentials();
	sweepSideShells();
}, 30_000).unref();

lastRun.stops.push(() => clearInterval(sweeping));

devConsole();
