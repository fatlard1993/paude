# Sharing

What a session runs and makes can be opened from any device logged in to paude, at its own address. This page covers those addresses, the three kinds of thing you can share, and who can open them.

## Addresses

Each shared thing gets its own address on the preview port:

- `https://<host>:8444/s/<name>/` behind Tailscale or a Caddy on 443
- the next port up behind a proxy on a port of its own: `https://workbook.local:9444/s/<name>/` for a paude reached at `workbook.local:9443`

The links are for the address you reached paude at, so they open where you are.

The **Tasks** button in a session's bar lists them under **Shared**, with links to open or copy, and buttons to rename (its address) or stop each. A service is named for its project and port (`shop-5173`) until it's renamed.

## What can be shared

| Kind         | What it is                                                                     |
| ------------ | ------------------------------------------------------------------------------ |
| **Services** | A server the session starts, or another port on the machine forwarded by hand. |
| **Files**    | A file in the project to download, or a folder as a zip.                       |
| **Sites**    | A folder served as a website, a built `dist/` say, with no server running.     |

### Services

A server the session starts (a dev server Claude runs, or one from its terminal) is found once it listens and shared while it does. Any other port on the machine can be forwarded by hand.

An app's own absolute paths (`/assets/app.js`) and WebSockets (a dev server's live reload) work without telling it about the `/s/<name>/` prefix.

## Who can open them

Only people logged in who can see the session open them: the owner, and that session's invitees. Sharing something new takes Pair.

The preview port is another origin, so a shared app's code can't reach paude's API as whoever is looking at it, and paude's login cookie is never passed on to the app.
