import type { IconName } from '@ui-kit/Icon/types';

// A kit glyph, or a site's own logo by its root-absolute path, which keeps its colours.
export type ImportExportIconSpec = { name: IconName } | { image: string };

// A source's own logo where it has one. The formats get a kit glyph. The menus and the dialogs' titles show the same
// one.
export const IMPORT_EXPORT_ICONS = {
	siml: { name: 'file-lines' },
	json: { name: 'file-code' },
	link: { name: 'link' },
	cli: { name: 'terminal' },
	pawn: { name: 'chess-pawn' },
	addon: { image: '/tbc/assets/img/WoW-Simulator-Icon.png' },
	wowhead: { image: '/tbc/assets/img/wowhead_logo.png' },
	sixtyUpgrades: { image: '/tbc/assets/img/sixty_upgrades_logo.png' },
} as const satisfies Record<string, ImportExportIconSpec>;
