import { cleanPublicUrl } from './publicOrigin';
import { serverSettings } from './serverSettings';

// How soon a publicUrl written by another process (paude tailscale) is answered to
const REREAD_MS = 5000;

// The public names this paude is served under, for serve's `hosts`: its addresses and private names pass without
// them, a public name in front of it (a tailnet's *.ts.net) only as one of these. One array, kept current in place,
// because serve checks the array it was given on every request.
export const publicHosts = [];

// The name server.json's publicUrl is at, without its port, or null
export const publicHostOf = settings => {
	const url = cleanPublicUrl(settings.publicUrl);

	return url ? new URL(url).hostname : null;
};

export const refreshPublicHosts = async () => {
	const host = publicHostOf(await serverSettings());

	publicHosts.splice(0, publicHosts.length, ...(host ? [host] : []));
};

export const keepPublicHostsCurrent = async () => {
	await refreshPublicHosts();
	setInterval(refreshPublicHosts, REREAD_MS).unref();
};
