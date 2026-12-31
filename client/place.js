// The machine a place is on, by its relay: this paude's (''), or another's through this one
const machineBase = remote => (remote ? `/api/remotes/at/${encodeURIComponent(remote)}` : '');

// Where the files, Git and Tasks panels and the side terminal work: a session, by its id, a project's page, as
// { project, checkout } (the path of a repository in it or a worktree, or none for the project folder; with
// `remote`, on another paude), or a machine's home folder, as
// { machine: true, remote } (another paude's address, or none for this one). Answers a request's url and options.
export const placed = (place, rest, { urlParameters, searchParameters: search, ...options } = {}) => {
	if (place?.machine)
		return [
			`${machineBase(place.remote)}/api/machine${rest}`,
			{ ...options, urlParameters, ...(search && Object.keys(search).length && { searchParameters: search }) },
		];

	const project = typeof place === 'object';
	const query = { ...search, ...(project && place.checkout && { checkout: place.checkout }) };

	return [
		project ? `${machineBase(place.remote)}/api/projects/:project${rest}` : `/api/sessions/:id${rest}`,
		{
			...options,
			urlParameters: { ...urlParameters, ...(project ? { project: place.project } : { id: place }) },
			...(Object.keys(query).length && { searchParameters: query }),
		},
	];
};

// Where a project's checkout is: the project, the checkout by its path unless it's known to be the project's own folder
// (`path` from it empty), and the paude it's on when that's another
export const checkoutPlace = ({ project, root, path, remote }) => ({
	project,
	...(path !== '' && { checkout: root }),
	...(remote && { remote: remote.url }),
});
