import { listProjects, projectPath } from './projects';
import { listAllSessions } from './sessions/stored';
import { originOf } from './worktrees';

// Who works on a pull request's branch here: the sessions on that branch in a project whose origin is the pull
// request's repository, running ones first, then the latest; failing those, the projects that are that repository.

// owner/name of a GitHub repository as originOf gives it ("github.com/org/repo"), lowercased as GitHub matches it, or
// null for one elsewhere
export const slugOf = origin => (/^github\.com\/[^/]+\/[^/]+$/i.test(origin) ? origin.slice('github.com/'.length).toLowerCase() : null);

// { sessions, projects } for one pull request, from the sessions as listed and each project's repository
export const ownersOf = ({ repo, branch }, sessions, repoOfProject) => {
	const wanted = repo.toLowerCase();
	const projects = Object.keys(repoOfProject).filter(project => repoOfProject[project] === wanted);
	const owning = sessions
		.filter(session => session.gitBranch === branch && projects.includes(session.project))
		.sort((one, other) => Number(other.live) - Number(one.live) || (other.lastModified ?? 0) - (one.lastModified ?? 0));

	return {
		sessions: owning.map(({ id, title, project, worktree, live, status }) => ({ id, title, project, worktree, live, status })),
		projects,
	};
};

// Each project's repository, read from its origin; a project that isn't a GitHub checkout is left out
export const projectRepos = async () =>
	Object.fromEntries(
		(
			await Promise.all(
				(await listProjects()).map(async project => [
					project,
					slugOf(await originOf(projectPath(project)).catch(() => '')),
				]),
			)
		).filter(([, repo]) => repo),
	);

// Owners for each of `changes`, keyed by the pull request's key, read once for all of them
export const ownersFor = async changes => {
	const [sessions, repos] = await Promise.all([listAllSessions({ owner: true }), projectRepos()]);

	return Object.fromEntries(changes.map(change => [change.key, ownersOf(change, sessions, repos)]));
};
