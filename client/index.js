import { Page, Router, appendStyles, fitToKeyboard, theme } from '@vanilla-bean/components';

import { getAuth, joinInvite, redeemHandoff } from './api';
import Home from './Home';
import { setCertificate, setIdentity, setServerName } from './identity';
import Login from './Login';
import { recall, remember } from './storage';
import { registerNotificationWorker } from './notify';
import Project from './Project';
import Signals from './Signals';
import Watches from './Watches';
import { keepDraft } from './PromptHome';
import TerminalView from './Terminal/TerminalView';
import TryView from './TryView';
import Arcade from './Arcade/Arcade';
import MakerHome from './Arcade/MakerHome';
import Universe from './Universe/Universe';
import { updateTabTitle } from './tabTitle';
import { startWatchAlerts } from './watchAlerts';
import { offerNewVersions } from './newVersion';

// A development build is offered to the page, not loaded under it
if (process.env.NODE_ENV === 'development') offerNewVersions();

// A login that expires mid-visit (30 days, a sign-out elsewhere, a new password) sends every API call a 401;
// reloading lands on the login page instead of a screen that looks empty
const nativeFetch = window.fetch.bind(window);
const LOGIN_ROUTES = ['/api/auth', '/api/login', '/api/tokens', '/api/join'];

window.fetch = async (input, init) => {
	const response = await nativeFetch(input, init);
	const { pathname } = new URL(typeof input === 'string' ? input : input.url, window.location.href);

	if (response.status === 401 && pathname.startsWith('/api/') && !LOGIN_ROUTES.includes(pathname))
		window.location.reload();

	return response;
};

// An invite link (#/join/<token>) logs its guest in and opens the session it was made for
const joinToken = window.location.hash.match(/^#\/join\/(.+)$/)?.[1];
let joinFailed = false;
const GUEST_KEY = 'paude.guest';

if (joinToken) {
	const { response, body } = await joinInvite(joinToken);

	if (response?.ok) {
		remember(GUEST_KEY, 'yes');
		// A game maker has no one session: their arcade, their games in it
		window.location.replace(body.maker ? '#/arcade' : `#/sessions/${body.sessionId}`);
	} else joinFailed = true;
}

// A handoff from another server: a code to log in with, where to go (a session, its arcade, a project), and for a project page a prompt to start with
// and how long its session should last
const [, handoffCode, handoffTo, handoffProject, handoffLifetime, handoffDraft] =
	window.location.hash.match(
		/^#\/handoff\/([^/]+)(\/sessions\/[^/]+|\/arcade\/[^/]+|\/projects\/([^/]+))?(?:\/lifetime\/(\w+))?(?:\/draft\/(.+))?$/,
	) ?? [];

if (handoffCode) {
	// An expired code leaves the login page showing
	await redeemHandoff(handoffCode);

	if (handoffProject && handoffDraft)
		keepDraft(decodeURIComponent(handoffProject), decodeURIComponent(handoffDraft), handoffLifetime);
	window.location.replace(`#${handoffTo ?? '/'}`);
}

const {
	body: { authenticated, passwordSet, identity, name, certificate },
} = await getAuth();

setIdentity(identity);
setServerName(name);
setCertificate(certificate);
updateTabTitle();

if (authenticated) {
	registerNotificationWorker();
	// A guest playing or trying it has one thing, in front of them: no alerts about it over their page
	if (identity.owner || !['play', 'try'].includes(identity.role)) startWatchAlerts(identity);
}

const content = () => {
	// A browser that came in by invite and is now logged out had its invite end, not a password to type
	if (!authenticated)
		return new Login({ passwordSet, certificate, inviteEnded: joinFailed || recall(GUEST_KEY) === 'yes' });
	if (identity.owner) remember(GUEST_KEY, '');

	// A guest has exactly one session, and the universe with that session's grey and its project's machine alone
	// A game maker gets their own arcade: their games, each one session to come back to, and making new ones; each
	// game's arcade page as its guest would; nothing else
	if (identity.maker) {
		if (!/^#\/arcade\b/.test(window.location.hash)) window.location.replace('#/arcade');

		return new Router({ views: { '/arcade': MakerHome, '/arcade/:id': Arcade }, defaultPath: '/arcade' });
	}

	if (!identity.owner) {
		class GuestTerminal extends TerminalView {
			constructor(options) {
				super({ ...options, id: identity.sessionId });
			}
		}
		class GuestArcade extends Arcade {
			constructor(options) {
				super({ ...options, id: identity.sessionId });
			}
		}

		// Handed only what the session serves, the guest gets that page and nothing else, whatever page the link named
		if (identity.role === 'try') {
			class GuestTry extends TryView {
				constructor(options) {
					super({ ...options, id: identity.sessionId });
				}
			}

			if (!window.location.hash.startsWith('#/try/')) window.location.replace(`#/try/${identity.sessionId}`);

			return new Router({ views: { '/try/:id': GuestTry }, defaultPath: `/try/${identity.sessionId}` });
		}

		// Invited to play, the guest gets the arcade and the ship (with the arcade's panels on their session's dock),
		// never the session's own page, whatever page the link or an old bookmark named
		if (identity.role === 'play' || identity.view === 'arcade') {
			if (!/^#\/(arcade|universe)\b/.test(window.location.hash))
				window.location.replace(`#/arcade/${identity.sessionId}`);

			return new Router({
				views: { '/arcade/:id': GuestArcade, '/universe': Universe, '/universe/sessions/:session': Universe },
				defaultPath: `/arcade/${identity.sessionId}`,
			});
		}

		return new Router({
			views: { '/sessions/:id': GuestTerminal, '/universe': Universe, '/universe/sessions/:session': Universe },
			defaultPath: `/sessions/${identity.sessionId}`,
		});
	}

	return new Router({
		views: {
			'/': Home,
			'/projects/:project': Project,
			'/signals': Signals,
			'/watches': Watches,
			'/sessions/:id': TerminalView,
			'/arcade/:id': Arcade,
			'/universe': Universe,
			// Still reached from a session's page and a project's, and opened on the bridge like any other way in
			'/universe/sessions/:session': Universe,
			'/universe/projects/:project': Universe,
		},
		defaultPath: '/',
	});
};

fitToKeyboard();
// A phone zooms in on a field smaller than 16px as it's focused, and stays zoomed, the page no longer fitted above its
// keyboard: on a touch screen no field is smaller
appendStyles(
	`@media ${theme.media.touch} { input, textarea, select { font-size: max(16px, 1em) !important; } }`,
	'touch-fields',
);
// paude styles its own elements; its buttons and fields take the library's look through dom.js
new Page({ themeElements: false, appendTo: document.body, append: content() });
