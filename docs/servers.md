# On a server

The same server, kept running as a service and reachable from elsewhere. This page covers installing and updating it, its options, putting it behind HTTPS, logging in to it from other machines, and keeping sessions running through a restart.

## Installing the service

On Linux with a systemd user session, or macOS:

```sh
curl -fsSL https://raw.githubusercontent.com/fatlard1993/paude/main/scripts/install.sh | sh
cd ~/.paude-server && bun run set-password
```

That installs to `~/.paude-server` and runs a user service on `127.0.0.1:8044`, serving the folders in `~/Projects`. On macOS the service is a launchd agent, which also links the `paude` command.

Elsewhere, run it yourself:

1. `bun install`
2. `NODE_ENV=production bun run build`
3. `bun run set-password`
4. `bun start -- --projects ~/Projects`

## Updating

- **The installer:** running it again updates it.
- **The universe:** **Update** on its reactor (**u**), for this paude or any other you're logged into. It lists the commits it would pull, runs the installer there, and says how it went once that paude is back. When it can't reach its remote to see what's new (no network, a full disk), it says so with git's reason, rather than calling itself up to date; `paude update` names it and exits nonzero.
- **A terminal:** `paude update` does the same for this machine's paude and every server you're logged into at once, or only those named (`paude update vps htpc`, by a login's name, the name a paude goes by, or its address).

## Options

| Option             | Default              |                                            |
| ------------------ | -------------------- | ------------------------------------------ |
| `--projects`       | `~/Projects`         | each subfolder is a project                |
| `--host`, `--port` | `127.0.0.1`, `8044`  | where paude listens                        |
| `--data`           | `~/.paude`           | logins, chat, comments, added folders      |
| `--claude`         | `claude` on the PATH | the Claude Code executable                 |
| `--preview-port`   | `--port` + 1         | where shared services and files are served |

## HTTPS

Logins need HTTPS: the login cookie is `Secure`, which browsers accept only over https or on localhost. Don't expose the port; put something in front that does the TLS. Three ways follow:

- on a Tailscale tailnet
- with Caddy and a public IP address
- with Caddy on your own network, for phones

### On a Tailscale tailnet

On a [Tailscale](https://tailscale.com) tailnet, that's one command:

```sh
paude tailscale
```

The tailnet needs:

- HTTPS certificates turned on (in the admin console, under DNS)
- on Linux, your user allowed to run `tailscale serve`: `sudo tailscale set --operator=$USER`

Tailscale Serve then fronts this paude at `https://<machine>.<tailnet>.ts.net` and its shares at the same name on port 8444, with a certificate every device on the tailnet trusts already, phones included.

Invite links carry that address whichever address you made them from (it's kept as `publicUrl` in `~/.config/paude/server.json`), so a guest on the tailnet can open them from anywhere.

- `paude doctor` shows the address, and `paude tailscale off` takes it down.
- A tailnet whose policy allows another port for shares takes it as `paude tailscale --preview-port 8443`. Which port makes no difference, only that there is a second one, since a shared app has to live on an origin of its own.
- A Caddy on the same machine can't share ports 443 and 8444 with Serve: give its sites ports of their own (`workbook.local:9443`, with shares on the next port, `:9444`).

From another machine on the tailnet, `paude login https://<machine>.<tailnet>.ts.net`.

### With Caddy and a public IP address

Without a tailnet, put a TLS proxy in front. With Caddy and no domain name, Let's Encrypt can certify the server's IP address:

```
203.0.113.7 {
	tls {
		issuer acme {
			profile shortlived
		}
	}
	reverse_proxy 127.0.0.1:8044
}

203.0.113.7:8444 {
	tls {
		issuer acme {
			profile shortlived
		}
	}
	reverse_proxy 127.0.0.1:8045
}
```

The second site is where sessions share their services and files (see [Sharing](sharing.md)): port 8444 in front of paude's preview port. It's a separate origin on purpose, so an app shown there can't act as you on paude.

Another port in front of it goes in `~/.config/paude/server.json` as `{ "previewPort": 9444 }`.

### With Caddy on your own network, for phones

For a phone on the same network instead, Caddy can sign for the machine's own name with its own certificate authority, which the phone then trusts once.

**Getting the certificate to the phone.** Caddy keeps that authority's certificate in its data folder as `pki/authorities/local/root.crt`, and paude hands it to the phone itself, from:

- the login page, which links to `/certificate.crt`
- **Certificate** on this machine's menu in the universe

Both are fetched from Caddy's admin API (`CADDY_ADMIN`, by default `localhost:2019`).

**Trusting it on an iPhone:**

1. Install the profile.
2. Turn it on under **Settings → General → About → Certificate Trust Settings**.

Until it's trusted, the phone can only bookmark paude to its home screen, not install it as an app.

**The `/trust` page.** Over HTTPS the phone meets a warning before any of that, so the Caddyfile below also gives plain HTTP one job: `http://workbook.local` is paude's `/trust` page, the certificate and the steps for that phone, with nothing that needs a login. Any other address there goes on to HTTPS.

```
{
	skip_install_trust
}

workbook.local {
	tls internal
	reverse_proxy 127.0.0.1:8044
}

workbook.local:8444 {
	tls internal
	reverse_proxy 127.0.0.1:8045
}

http://workbook.local {
	handle /certificate.crt {
		reverse_proxy 127.0.0.1:8044
	}

	handle / {
		rewrite * /trust
		reverse_proxy 127.0.0.1:8044
	}

	handle {
		redir https://{host}{uri} 308
	}
}
```

**Links meant for a phone.** Once Caddy serves that, they go through it:

- **Open on phone** (in a session's menu, and on this machine's in the universe) shows a QR code that logs the phone in, within 10 minutes and once, at that session.
- Invite links (with a QR code of their own beside **Copy**) start there too.

A device that already trusts the certificate goes straight on; one that doesn't is shown how, and goes on by itself once it does. The link rides in the page's fragment, so an invite's token never crosses the network over plain HTTP.

## Logging in from other machines

From any machine:

```sh
paude login https://203.0.113.7 --name vps
```

The name is how the picker shows it. `paude name <url> <name>` renames a login you have.

A server can name itself too: `paude name vps` on the server puts the name in its browser tab title, and is what other machines show it as, unless they gave it a name of their own.

## Sessions through a restart

A session nobody is attached to exits after an hour (later if Claude is still working, or if it hasn't come to its first prompt, as when it asks whether to trust the folder). Opening it again resumes it.

With [dtach](https://github.com/crigler/dtach) installed (`paude doctor` checks), sessions keep running through a server restart or update, and the new server takes them back, even one whose folder has since been deleted. One it can't take back is named in the server's log, and the rest carry on.

Attaching to a held session with `dtach` directly resizes it for everyone, and its screen in paude is garbled from then on. Opening the session in paude again (or reloading its page) gives it back its size. To look at one from another session, use [`paude screen`](starting-sessions.md#paude-screen).

## Trusting a local certificate authority on another machine

A paude on your own network behind Caddy's `tls internal` has a certificate from that Caddy's own authority, which nothing trusts yet. On the machine logging in:

1. Take the authority's root certificate (`root.crt`, under Caddy's `pki/authorities/local`).
2. Put it in `~/.config/paude/certificates.pem`. That file can hold several, one after another.

The paude command and this machine's server then trust them. A browser needs the same certificate trusted on its own.
