import { cleanPublicUrl } from './publicOrigin';
import { serverSettings } from './serverSettings';

// How soon a publicUrl written by another process (paude tailscale) is answered to
const REREAD_MS = 5000;

let names = [];

// The public names this paude is served under, for serve's `hosts`, which asks on every request: its addresses and
// private names pass without them, a public name in front of it (a tailnet's *.ts.net) only as one of these
export const publicHosts = () => names;

// The name server.json's publicUrl is at, without its port, or null
export const publicHostOf = settings => {
	const url = cleanPublicUrl(settings.publicUrl);

	return url ? new URL(url).hostname : null;
};

export const refreshPublicHosts = async () => {
	const host = publicHostOf(await serverSettings());

	names = host ? [host] : [];
};

export const keepPublicHostsCurrent = async () => {
	await refreshPublicHosts();
	setInterval(refreshPublicHosts, REREAD_MS).unref();
};
