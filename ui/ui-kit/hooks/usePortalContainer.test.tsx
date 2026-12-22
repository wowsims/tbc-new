import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Dialog } from '../Dialog/Dialog';
import { Menu } from '../Menu/Menu';
import { MenuItem } from '../Menu/MenuItem';
import { PortalContainerContext } from './usePortalContainer';

describe('usePortalContainer', () => {
	it('portals into the context container when no explicit container is given', () => {
		const host = document.createElement('div');
		document.body.appendChild(host);

		render(
			<PortalContainerContext value={host}>
				<Dialog open onOpenChange={() => {}} title="Options">
					body
				</Dialog>
			</PortalContainerContext>,
		);
		expect(host.contains(screen.getByRole('dialog'))).toBe(true);

		host.remove();
	});

	it('lets an explicit container win over the context', () => {
		const contextHost = document.createElement('div');
		const explicitHost = document.createElement('div');
		document.body.appendChild(contextHost);
		document.body.appendChild(explicitHost);

		render(
			<PortalContainerContext value={contextHost}>
				<Menu trigger="Open" surface="menu" container={explicitHost} open>
					<MenuItem layout="block">Export</MenuItem>
				</Menu>
			</PortalContainerContext>,
		);
		expect(explicitHost.contains(screen.getByRole('menu'))).toBe(true);
		expect(contextHost.contains(screen.getByRole('menu'))).toBe(false);

		contextHost.remove();
		explicitHost.remove();
	});
});

const here = path.dirname(fileURLToPath(import.meta.url));
const uiKitRoot = path.resolve(here, '..');
const appRoot = path.resolve(here, '../../app');
const featuresRoot = path.resolve(here, '../../features');

const walk = (dir: string): Array<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return walk(full);
		return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [full] : [];
	});

const relative = (file: string) => path.relative(path.resolve(here, '../../..'), file).replaceAll('\\', '/');

const IMPORTS_HOOK = /usePortalContainer/;

const PORTAL_EXCEPTIONS: Record<string, string> = {
	'app/landing/LandingClassMenu.tsx':
		"keepMounted, one per class (34 on the page): each class's spec links sit in the document at rest, directly after that class's trigger, for a crawler or screen reader reading the page top to bottom. Moving all 34 to the shared root would detach every list from its heading and append it at the document end, changing that reading order. The landing page carries no sidebar/z-1 stacking context, so the sidebar-clipping bug this unit fixes elsewhere does not apply here. Kept local to its own wrapper div.",
};

const OVERLAY_PORTAL_EXCEPTIONS: Record<string, string> = {
	'app/SimTabs.tsx': 'a layout slot for the tab panes, not an overlay',
	'app/tabs/BulkTabBody.tsx':
		"portals the Upgrades run panel into UpgradesRunSlot's element, the sidebar's slot or the dock's bar, a layout slot, not an overlay",
	'features/results/components/LogRunner/LogRunner.tsx':
		"portals its sticky header into DrStickySlotContext's dr-sticky-slot, a layout slot in DetailedResults.tsx, not an overlay",
	'features/results/components/Timeline/rotation/RotationTrack.tsx':
		"portals its sticky header into DrStickySlotContext's dr-sticky-slot, a layout slot in DetailedResults.tsx, not an overlay",
};

describe('portal root guard', () => {
	it.each([
		['Base UI .Portal', (contents: string) => /\.Portal\b/.test(contents), PORTAL_EXCEPTIONS],
		['createPortal for an overlay', (contents: string) => contents.includes('createPortal('), OVERLAY_PORTAL_EXCEPTIONS],
	])('every %s in ui-kit, app and features goes through usePortalContainer, or is a documented exception', (_, portals, exceptions) => {
		const offenders: Array<string> = [];
		for (const file of [...walk(uiKitRoot), ...walk(appRoot), ...walk(featuresRoot)]) {
			const contents = readFileSync(file, 'utf-8');
			if (!portals(contents)) continue;
			const key = relative(file).replace(/^ui\//, '');
			if (IMPORTS_HOOK.test(contents)) continue;
			if (key in exceptions) continue;
			offenders.push(key);
		}
		expect(offenders).toEqual([]);
	});
});
