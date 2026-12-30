import { stat } from 'fs/promises';
import path from 'path';

import { requestMatch } from '@vanilla-bean/components/app';
import Log from '@vanilla-bean/log';

import { credentialOf, identityOf } from '../auth';
import { isSecret } from '../files';
import { may, ownsSession } from '../permissions';
import { newVersionReady } from '../preview';
import { previewOrigin as previewOriginOf } from '../publicOrigin';
import { serverSettings } from '../serverSettings';
import { sessionRecord } from '../sessions/record';
import { ShareError, addShare, removeShare, renameShare, sharesOf } from '../shares';
import { allCabinets, cabinetShare, inLounge } from '../cabinets';
import { FRAME_TICKET, issueFrameTicket } from '../frameTickets';
import { nameShares, namingOf, titleOf } from '../shareTitles';

const log = new Log({ tag: 'shares' });

let previewPort;

export const setPreviewPort = port => {
	previewPort = port;
};

const previewOrigin = async request =>
	previewOriginOf(request, { listenerPort: previewPort, settings: await serverSettings() });

// A found service keeps its process's pid, which ties it to the task run that started it in the Tasks panel
const withLinks = (shares, origin) =>
	shares.map(share => ({
		...share,
		title: titleOf(share),
		naming: namingOf(share),
		url: `${origin}/s/${encodeURIComponent(share.name)}/`,
		// A newer version of its app is ready, not yet loaded (the preview holds an arcade game's reloads for that)
		newVersion: newVersionReady(share.name),
	}));

// A path in the session's folder, the kind of thing the share is: a file, or a folder (to zip or serve)
const checkedPath = async (cwd, kind, wanted) => {
	if (kind === 'port') return undefined;
	if (typeof wanted !== 'string' || !wanted.trim()) throw new ShareError('Name a file or folder in the project');

	const relative = path.normalize(wanted.trim()).replace(/^(\.\/)+|\/+$/g, '') || '.';
	const info = await stat(path.resolve(cwd, relative)).catch(() => null);

	if (relative.startsWith('..') || path.isAbsolute(relative) || isSecret(relative))
		throw new ShareError("That's not in the project");
	if (!info) throw new ShareError(`There's nothing at ${relative}`);
	if (kind === 'file' && !info.isFile())
		throw new ShareError(`${relative} is a folder; share it as a folder or a site`);
	if (kind !== 'file' && !info.isDirectory()) throw new ShareError(`${relative} is a file`);

	return relative;
};

const downloadKind = async (cwd, wanted) =>
	typeof wanted === 'string' && (await stat(path.resolve(cwd, wanted.trim())).catch(() => null))?.isDirectory()
		? 'folder'
		: 'file';

// A session's shares: anyone who can see the session sees the list (each is theirs to open); sharing something
// puts it in front of everyone who can see the session, so it takes the role that may type into Claude
const sharesRoutes = async request => {
	// Where a cabinet's game is played inside paude's page: its share on the preview listener, over paude's own https
	const playing = requestMatch('GET', '/api/cabinets/:id/play', request);

	if (playing) {
		await allCabinets();

		if (!identityOf(credentialOf(request))?.owner && !inLounge(playing.id))
			return new Response('That game is not in the lounge', { status: 404 });

		const share = cabinetShare(`game-${playing.id}`);

		if (!share) return new Response('That game has no port this paude can reach', { status: 404 });

		return Response.json({ url: `${await previewOrigin(request)}/s/${encodeURIComponent(share.name)}/` });
	}

	// The same, for a frame on another paude's page, which brings none of this paude's cookies: its address with a
	// ticket for one use, as a session's share is framed there (see frameTickets). Asked by that paude, on its login here.
	const framingCabinet = requestMatch('POST', '/api/cabinets/:id/frame', request);

	if (framingCabinet) {
		await allCabinets();

		const credential = credentialOf(request);
		const identity = identityOf(credential);

		if (!identity) return new Response('Log in first', { status: 401 });
		if (!identity.owner && !inLounge(framingCabinet.id))
			return new Response('That game is not in the lounge', { status: 404 });

		const share = cabinetShare(`game-${framingCabinet.id}`);

		if (!share) return new Response('That game has no port this paude can reach', { status: 404 });

		const ticket = issueFrameTicket(share.name, credential);

		return Response.json({
			url: `${await previewOrigin(request)}/s/${encodeURIComponent(share.name)}/?${FRAME_TICKET}=${encodeURIComponent(ticket)}`,
		});
	}

	// A share opened from another paude's page, in a frame or a tab of its own, which brings none of this paude's
	// cookies: its address with a ticket for one use, asked for by someone who can see the session (that paude, on its
	// login here). See frameTickets.
	const framing = requestMatch('POST', '/api/sessions/:id/shares/:share/frame', request);

	if (framing) {
		const credential = credentialOf(request);

		if (!ownsSession(identityOf(credential), framing.id))
			return new Response('Not part of your invite', { status: 403 });

		const share = sharesOf(framing.id).find(found => found.name === framing.share);

		if (!share) return new Response('No such share', { status: 404 });

		const ticket = issueFrameTicket(share.name, credential);
		const [shown] = withLinks([share], await previewOrigin(request));

		return Response.json({ url: `${shown.url}?${FRAME_TICKET}=${encodeURIComponent(ticket)}` });
	}

	const listing = requestMatch('GET', '/api/sessions/:id/shares', request);
	const adding = requestMatch('POST', '/api/sessions/:id/shares', request);
	const removing = requestMatch('DELETE', '/api/sessions/:id/shares/:share', request);
	const renaming = requestMatch('PATCH', '/api/sessions/:id/shares/:share', request);
	const match = listing || adding || removing || renaming;

	if (!match) return null;

	const identity = identityOf(credentialOf(request));

	if (!ownsSession(identity, match.id)) return new Response('Not part of your invite', { status: 403 });
	if (!listing && !may(identity, 'type', match.id))
		return new Response('Your invite does not include sharing', { status: 403 });

	const record = await sessionRecord(match.id);

	if (!record) return new Response('Session not found', { status: 404 });

	const origin = await previewOrigin(request);

	if (listing) {
		const shares = sharesOf(match.id);

		nameShares(shares).catch(error => log.warn('Naming shares failed:', error.message));

		return Response.json({ shares: withLinks(shares, origin), origin });
	}
	if (removing)
		return (await removeShare(match.id, match.share))
			? new Response(null, { status: 204 })
			: new Response('No such share', { status: 404 });

	try {
		if (renaming) {
			const renamed = await renameShare(match.id, match.share, (await request.json()).name);

			return Response.json(withLinks([renamed], origin)[0]);
		}

		const { kind: asked, port, path: wanted } = await request.json();
		// A download is the file itself, or a folder zipped
		const kind = asked === 'download' ? await downloadKind(record.cwd, wanted) : asked;
		const share = await addShare(match.id, { kind, port, path: await checkedPath(record.cwd, kind, wanted) });

		return Response.json(withLinks([share], origin)[0]);
	} catch (error) {
		if (error instanceof ShareError) return new Response(error.message, { status: 400 });
		throw error;
	}
};

export default sharesRoutes;
