import { requestMatch } from '@vanilla-bean/components/app';

import { watchIfNew } from '../activity';
import { mayListRemotes, ownerName, serverName, serverSettings } from '../serverSettings';
import {
	checkPassword,
	createHandoff,
	PHONE_HANDOFF_MS,
	getServerId,
	createInvite,
	createLogin,
	createMakerInvite,
	createToken,
	credentialOf,
	endLogin,
	identityOf,
	inviteFromToken,
	listInvites,
	listMakers,
	loginCookie,
	passwordIsSet,
	redeemHandoff,
	revokeInvite,
	revokeToken,
	setPassword,
	changeInvite,
	renewInviteLink,
} from '../auth';
import { READING } from '../../shared/arcade';
import { caddyRoot } from '../caddyRoot';
import { ROLES, guestMayRequest } from '../permissions';
import { publicOrigin } from '../publicOrigin';
import { phoneOrigin, throughTrust } from '../trustSite';
import { signInAgain } from '../sessions/attachSocket';

const OPEN_ROUTES = new Set(['/api/auth', '/api/login', '/api/tokens', '/api/join', '/api/handoff/redeem']);
// An hour, a day, a week, a month, a year: the last for someone's own machine, revoked from the People tab like any
const INVITE_HOURS = [1, 24, 24 * 7, 24 * 30, 24 * 365];
// Pages a guest can be sent to instead of the session's own
const INVITE_VIEWS = ['arcade'];

const refused = outcome =>
	typeof outcome === 'number'
		? new Response('Too many tries', { status: 429, headers: { 'Retry-After': String(outcome) } })
		: new Response('Wrong password', { status: 401 });

const deadInvite = () => new Response('That invite has expired or was revoked', { status: 410 });

export const guard = request => {
	const { pathname } = new URL(request.url);

	if (!pathname.startsWith('/api/') || OPEN_ROUTES.has(pathname)) return null;

	const identity = identityOf(credentialOf(request));

	if (!identity) return new Response('Login required', { status: 401 });
	if (!identity.owner && !guestMayRequest(identity, request.method, pathname)) {
		return new Response('Not part of your invite', { status: 403 });
	}

	return null;
};

const authRoutes = async request => {
	let match;

	if (requestMatch('GET', '/api/auth', request)) {
		const identity = identityOf(credentialOf(request));

		return Response.json({
			authenticated: Boolean(identity),
			passwordSet: passwordIsSet(),
			identity: identity && {
				...identity,
				...(identity.owner && { name: await ownerName() }),
				...((await mayListRemotes(identity)) && { remotes: true }),
			},
			serverId: getServerId(),
			name: await serverName(),
			// Behind Caddy's own authority, a phone needs its root installed before it trusts (and installs) this page
			...((await caddyRoot()) && { certificate: '/certificate.crt' }),
		});
	}

	if (requestMatch('POST', '/api/login', request)) {
		const { password } = await request.json();
		const outcome = await checkPassword(request, password);

		if (outcome !== true) return refused(outcome);

		return new Response(null, { status: 204, headers: { 'Set-Cookie': loginCookie(await createLogin()) } });
	}

	if (requestMatch('POST', '/api/join', request)) {
		const invite = inviteFromToken((await request.json()).token);

		if (!invite) return deadInvite();

		if (invite.sessionId) await watchIfNew({ owner: false, inviteId: invite.id }, invite.sessionId);

		return Response.json(
			{ sessionId: invite.sessionId, ...(invite.maker && { maker: true }) },
			{
				headers: {
					'Set-Cookie': loginCookie(await createLogin({ invite }), {
						until: invite.maker ? invite.expires : undefined,
					}),
				},
			},
		);
	}

	// A one-time code a logged-in client trades for a browser login: paude web, or another paude opening a session here
	if (requestMatch('POST', '/api/handoff', request)) {
		return Response.json({ code: createHandoff(identityOf(credentialOf(request))) });
	}

	// This page opened on a phone, by a QR code: logged in as whoever asks (never as this machine's own login), at the
	// page asked for, by way of paude's certificate when the phone has yet to trust it
	if (requestMatch('POST', '/api/phone-link', request)) {
		const identity = identityOf(credentialOf(request));
		const origin = await phoneOrigin(request, await serverSettings());

		if (!identity.owner) return new Response('Only the owner opens paude on a phone', { status: 403 });
		if (!origin) return new Response('No address a phone can reach paude at: see the README on HTTPS', { status: 409 });

		const code = createHandoff(identity, { lifetime: PHONE_HANDOFF_MS, phone: true });
		const { to = '' } = await request.json();
		const page = /^\/(sessions|arcade|projects)\/[^/]+$/.test(to) ? to : '';

		return Response.json({ link: await throughTrust(`${origin}/#/handoff/${code}${page}`) });
	}

	if (requestMatch('POST', '/api/handoff/redeem', request)) {
		const login = await redeemHandoff((await request.json()).code);

		if (!login) return new Response('That link has expired', { status: 410 });

		return new Response(null, { status: 204, headers: { 'Set-Cookie': loginCookie(login) } });
	}

	// set-password, while this server runs: from this machine's own token only
	if (requestMatch('PUT', '/api/password', request)) {
		if (!identityOf(credentialOf(request))?.local) return new Response('Only from this machine', { status: 403 });

		await setPassword((await request.json()).password);

		return new Response(null, { status: 204 });
	}

	if (requestMatch('POST', '/api/logout', request)) {
		await endLogin(request);

		return new Response(null, { status: 204, headers: { 'Set-Cookie': loginCookie('', { clear: true }) } });
	}

	// The terminal client trades the password, or an invite's token, for a long-lived token it sends as a bearer
	if (requestMatch('POST', '/api/tokens', request)) {
		const { password, invite: inviteToken, name } = await request.json();
		const device = String(name || 'terminal').slice(0, 60);

		if (inviteToken !== undefined) {
			const invite = inviteFromToken(inviteToken);

			if (!invite) return deadInvite();

			await watchIfNew({ owner: false, inviteId: invite.id }, invite.sessionId);

			return Response.json({ token: await createToken(device, { invite }) });
		}

		const outcome = await checkPassword(request, password);

		if (outcome !== true) return refused(outcome);

		return Response.json({ token: await createToken(device) });
	}

	if (requestMatch('DELETE', '/api/tokens/current', request)) {
		return new Response(null, { status: (await revokeToken(request)) ? 204 : 404 });
	}

	match = requestMatch('GET', '/api/sessions/:id/invites', request);
	if (match) return Response.json(listInvites(match.id));

	match = requestMatch('POST', '/api/sessions/:id/invites', request);
	if (match) {
		const { name, role, hours, view } = await request.json();
		const cleanName = String(name ?? '')
			.trim()
			.slice(0, 40);

		if (!cleanName) return new Response('An invite needs a name', { status: 400 });
		if (!ROLES.includes(role)) return new Response(`Role must be one of ${ROLES.join(', ')}`, { status: 400 });
		if (!INVITE_HOURS.includes(hours))
			return new Response(`Expiry must be ${INVITE_HOURS.join(', ')} hours`, { status: 400 });
		if (view !== undefined && !INVITE_VIEWS.includes(view))
			return new Response(`The page must be one of ${INVITE_VIEWS.join(', ')}`, { status: 400 });

		// An older page asks for the arcade as a page on a Pair invite: that's Play
		const given = view === 'arcade' && role === 'drive' ? 'play' : role;
		const { invite, token } = await createInvite({
			sessionId: match.id,
			name: cleanName,
			role: given,
			hours,
			view: given === 'play' ? 'arcade' : view,
		});

		// The link carries the server's public address, not this tab's: an invite made from a .local tab has to open from
		// wherever the guest is
		return Response.json({
			id: invite.id,
			name: invite.name,
			role: given,
			expires: invite.expires,
			token,
			link: await throughTrust(`${publicOrigin(request, await serverSettings())}/#/join/${token}`),
		});
	}

	// Game makers: someone given their own arcade, to make games and come back to them (the owner's to give)
	if (requestMatch('GET', '/api/makers', request)) return Response.json(listMakers());

	if (requestMatch('POST', '/api/makers', request)) {
		const { name, reading } = await request.json();
		const cleanName = String(name ?? '')
			.trim()
			.slice(0, 40);

		if (!cleanName) return new Response('A game maker needs a name', { status: 400 });
		if (!(reading in READING))
			return new Response(`Pick how Claude writes to them: ${Object.keys(READING).join(', ')}`, { status: 400 });

		const { invite, token } = await createMakerInvite({ name: cleanName, reading });

		return Response.json({
			id: invite.id,
			name: invite.name,
			reading,
			link: await throughTrust(`${publicOrigin(request, await serverSettings())}/#/join/${token}`),
		});
	}

	// One of a session's invites, by a path under the session so another paude's is reached through this one: given
	// another role or a new expiry (whoever came in on it signed in again under it at once), a new link, or revoked
	match = requestMatch('PATCH', '/api/sessions/:session/invites/:id', request);
	if (match && !listInvites(match.session).some(({ id }) => id === match.id))
		return new Response('No such invite', { status: 404 });
	if (match) {
		const { role, hours } = await request.json();

		if (role !== undefined && !ROLES.includes(role))
			return new Response(`Role must be one of ${ROLES.join(', ')}`, { status: 400 });
		if (hours !== undefined && !INVITE_HOURS.includes(hours))
			return new Response(`Expiry must be ${INVITE_HOURS.join(', ')} hours`, { status: 400 });

		const invite = await changeInvite(match.id, { role, hours });

		if (!invite) return new Response('No such invite', { status: 404 });
		if (role !== undefined) signInAgain(match.id);

		return Response.json(listInvites(invite.sessionId).find(({ id }) => id === invite.id));
	}

	match = requestMatch('POST', '/api/sessions/:session/invites/:id/link', request);
	if (match && !listInvites(match.session).some(({ id }) => id === match.id))
		return new Response('No such invite', { status: 404 });
	if (match) {
		const token = await renewInviteLink(match.id);

		if (!token) return new Response('No such invite', { status: 404 });

		return Response.json({
			link: await throughTrust(`${publicOrigin(request, await serverSettings())}/#/join/${token}`),
		});
	}

	match = requestMatch('DELETE', '/api/sessions/:session/invites/:id', request);
	if (match && !listInvites(match.session).some(({ id }) => id === match.id))
		return new Response('No such invite', { status: 404 });
	if (match) return new Response(null, { status: (await revokeInvite(match.id)) ? 204 : 404 });

	// The same, from a page older than the path above
	match = requestMatch('DELETE', '/api/invites/:id', request);
	if (match) return new Response(null, { status: (await revokeInvite(match.id)) ? 204 : 404 });

	return null;
};

export default authRoutes;
