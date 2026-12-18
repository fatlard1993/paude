# Worktrees

Starting a session in a git project asks where it should go. It shows how many sessions run here and in which checkout, then offers the main checkout, a worktree to join, or a new one. In the browser that's under the prompt on the project page; in the terminal, a step after **＋ New session**.

A new worktree goes in `.paude/worktrees/<name>` inside the project, on a branch of the same name. Left unnamed, it's named after the first words of the prompt. Paude adds `.paude/` to the repo's local exclude file, so the main checkout never lists it as untracked. Every worktree of the repo can be joined, wherever it lives; once joined, it counts as part of the project rather than a project of its own.

**A new worktree from a branch or PR** starts where someone else's work is, to review it or try it: a branch (here or on origin, fetched first, and tracked), a tag, a commit, or a pull request (`#123`, `123`, or its link). A pull request is checked out the way `gh pr checkout` does it, a fork's branch included; without `gh`, from GitHub's own ref on origin. The folder is named for it (`pr-123`, `alice-fix-auth`). If there's nothing by that name, the worktree isn't left behind (one made by the repository's own tool goes by its remove command). A branch another checkout already has, such as `main`, starts detached at its commit. A pull request that adds or changes files Claude Code reads and can run on start (anything in a `.claude` folder, `.mcp.json`, `CLAUDE.md` or `CLAUDE.local.md`, at any depth) is checked out, but Claude isn't started: the page and the terminal name the files and ask. **Start anyway** starts it; **Don't start** leaves the worktree to look over and says where it is.

Deleting a session also removes the worktree paude made for it, once no other session, running or saved, is in it. A worktree with uncommitted changes is kept, and the page says so. The branch stays.

A repo with its own way of making worktrees (a workspace tool that installs dependencies, say) gets an entry in `~/.config/paude/worktrees.json`. The key is the repo's remote, so one entry works on every machine, or the main checkout's path:

```json
{
	"github.com/org/repo": {
		"create": "yarn tool workspace create {name}",
		"remove": "yarn tool workspace remove {name}"
	}
}
```

The commands run in the main checkout. `{name}` and `{path}` are filled in already quoted, so don't put quotes around them; they're also in `$PAUDE_WORKTREE_NAME` and `$PAUDE_WORKTREE_PATH`. The new worktree is whichever one appears, so the tool can name and place it as it likes. Its output shows on the page, or in the terminal, while it runs. Without `remove`, it's `git worktree remove`.
