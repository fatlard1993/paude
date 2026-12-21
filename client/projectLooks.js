import { huesApart, ink, isHue } from '../shared/hues';
import { getProjects, getRemotes } from './api';
import { element } from './dom';
import { identity } from './identity';

let looked = null;

// Every project here: Map(name → { hue, icon }), asked for once a page load. Its hue is spaced apart from every other
// project's, here and on the servers reachable, as the universe and home space them, so it reads the same in each
const looks = () => {
	looked ??= Promise.all([getProjects(), identity()?.remotes ? getRemotes() : { body: [] }]).then(
		([{ body: projects = [] }, { body: remotes = [] }]) => {
			const reachable = (remotes ?? []).filter(remote => !remote.error).flatMap(remote => remote.projects ?? []);
			const hues = huesApart([...(projects ?? []), ...reachable]);

			return new Map(
				(projects ?? []).map(project => [project.name, { hue: hues.get(project.name), icon: project.icon }]),
			);
		},
		() => new Map(),
	);

	return looked;
};

// Something naming a project here (a crumb, a card's label), in its color and with its icon where its folder keeps one
export const markProject = async (label, name) => {
	const look = (await looks()).get(name);

	if (!look || !label.isConnected) return;
	label.querySelector(':scope > img.project-icon')?.remove();
	if (look.icon) {
		const icon = Object.assign(element('img', 'project-icon'), { src: look.icon, alt: '' });

		Object.assign(icon.style, {
			width: '1em',
			height: '1em',
			marginRight: '0.35em',
			objectFit: 'contain',
			verticalAlign: '-0.15em',
			flex: 'none',
		});
		label.prepend(icon);
	}
	if (isHue(look.hue)) label.style.color = ink(look.hue, 60, 68);
};
