import { ProtoVersion } from '@generated/proto/common';
import { readMessageOption } from '@protobuf-ts/runtime';

export enum Phase {
	Phase1 = 1,
	Phase2,
	Phase3,
	Phase4,
	Phase5,
}

export const CURRENT_PHASE = Phase.Phase3;

export enum LaunchStatus {
	Unlaunched,
	// Gear, gems, enchants, talents and the gem optimizer work. No simulation, and none planned.
	GearPlanner,
	Alpha,
	Beta,
	Launched,
}

export const CURRENT_API_VERSION: number = readMessageOption(ProtoVersion, 'proto.current_version_number')! as number;

// Github pages serves our site under the /tbc directory (the repo itself is tbc-new)
export const REPO_NAME = 'tbc';
export const REPO_URL = `https://github.com/wowsims/${REPO_NAME}-new`;
export const REPO_RELEASES_URL = `${REPO_URL}/releases`;
export const REPO_NEW_ISSUE_URL = `${REPO_URL}/issues/new`;
export const REPO_CHOOSE_NEW_ISSUE_URL = `${REPO_NEW_ISSUE_URL}/choose`;
export const DISCORD_URL = 'https://discord.gg/p3DgvmnDCS';
export const ADDON_URL = 'https://www.curseforge.com/wow/addons/wowsimsexporter';
export const GITHUB_ORG_URL = 'https://github.com/wowsims/';
export const PATREON_URL = 'https://www.patreon.com/wowsims';

export const WOWSIMS_URL = 'https://www.wowsims.com/';
// The site list and footer content every WoWSims site shares, published by wowsims/wowsims.github.io
export const VERSIONS_MANIFEST_URL = `${WOWSIMS_URL}versions.json`;

export const SOCIALS = [
	{ key: 'discord', href: DISCORD_URL, className: 'ui-social-link', icon: 'discord', tooltip: 'info.discord' },
	{ key: 'github', href: REPO_URL, className: 'ui-social-link', icon: 'github', tooltip: 'info.github' },
	{
		key: 'patreon',
		href: PATREON_URL,
		className: 'ui-social-link',
		icon: 'patreon',
		tooltip: 'info.patreon',
		label: ' Patreon',
	},
] as const;

export type Social = (typeof SOCIALS)[number];

// Root-relative path of the individual sim page for the given spec. Resolve it
// against the page origin at the point of use (see SimTitleDropdown) — this
// layer has no `window`. Lives here rather than in proto/utils so that
// player/specs/<class>.ts (which calls it at module scope) does not import the
// proto <-> player/specs cycle; the evaluation order of that cycle decides
// whether PlayerSpecs' lookup table is populated.
export function getSpecSitePath(classString: string, specString: string): string {
	return `/${REPO_NAME}/${classString}/${specString}/`;
}

export const LOCAL_STORAGE_PREFIX = '__tbc_new';

export enum SortDirection {
	ASC,
	DESC,
}
