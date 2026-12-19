# Who can do what

This page covers who can come into a paude and what each can do there: the owner, invites and the **People** panel, roles, what guests see in the universe, other servers, names, and signing out.

## The owner

The password belongs to the owner, and the owner can type into any session, which means running commands as the server's user. Give it only to someone you'd give that shell.

## Invites and the People panel

Everyone else comes in by invite, from a session's **People** panel: the person-plus button in its bar, or the session's dock in the universe. The panel shows, in order:

1. **Who's in the session now:** each page, terminal or game reading it, under their name, where from and on what role, and whose screen the terminal is sized for.
2. **Who's invited:** each invite's role and expiry change right on its row, and it says when they last came in.
   - **New link** gives someone who lost theirs another. The old one stops working; whoever already came in on it stays in.
   - **Revoke** signs them out at once.
3. **Inviting someone:** their name, what they get, and for how long (an hour, a day, a week, a month, a year), then the link to send them.

![A session's People panel: Alex, the owner, and Sam, on Review, here now; Sam's and Priya's invites with their roles and when they end; and the form to invite someone](people.png)

The link opens in a browser, or with `paude login <link>`.

## Roles

What they get comes in two kinds. One thing and nothing else:

| Role   | Opens                                                                                             |
| ------ | ------------------------------------------------------------------------------------------------- |
| Try it | the app the session serves, live, the whole page; no terminal, no files, no ship                  |
| Play   | the arcade: the game, and talking with Claude in big type, read aloud; nothing else it can act in |

Or a way into the session, each holding the one before it:

| Role    | Opens                                                                                 |
| ------- | ------------------------------------------------------------------------------------- |
| Look in | the terminal live, read only, and the session aboard its ship in the universe         |
| Review  | and chat and comment, and read its files, git, what it made, its record and its tasks |
| Pair    | and type to Claude, use a shell, edit files, commit and push, run tasks and share     |

Pair runs commands as the server's user, Claude's and the shell's both: give it to someone you'd give that shell, as with the password.

Changing someone's role signs them in again under it, their open pages reloading.

## What guests see in the universe

Any role but Try it can open the universe from their page, and see a ship with that session's grey and its project's machine alone:

- no other session or project
- none of the ship's fuel, usage, log or crew
- the checkout's changes only with Review or Pair

The verbs that start, list or add things aboard are the owner's.

The ship's airlock lists who's come aboard by invite, by the session each came in to, each session's **People** a press away.

## Other servers

Other servers this machine is logged into (with `paude login`) show on the home page only for this machine's own logins: the paude command and `paude web`.

- A password login from elsewhere doesn't get them, so one server's password doesn't open the rest.
- On a machine only your own network reaches (a laptop serving your phone), `{ "shareRemotes": true }` in `~/.config/paude/server.json` lists them for the password too.
- Invites never get them.

Where they show, a pill beside paude in the breadcrumbs names the server you're on, and its menu goes to another's home page, logged in.

## Names

In chat and comments:

| Who | Goes by |
| --- | --- |
| The owner | this machine's user name, or `ownerName` in `~/.config/paude/server.json` (`{ "ownerName": "Alice" }`) where the user is a service account |
| The paude command | your own user name, or `PAUDE_NAME` |
| A guest | the name on their invite |

## Signing out

Revoking an invite, or changing the password with `bun run set-password` (a running server picks it up), signs those people out everywhere at once.
