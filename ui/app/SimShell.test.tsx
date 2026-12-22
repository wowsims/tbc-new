import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { stubMatchMedia } from '@testing/media';
import { render } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimHostObject } from './individual_sim_ui';
import { SimShell } from './SimShell';
import type { ShellDom } from './types/shell_dom';

vi.mock('./SimRunCard', () => ({ SimRunCard: () => <section data-testid="sim-run-card" />, SimRunActions: () => null }));
const open = vi.hoisted(() => ({ side: 'single' as 'single' | 'upgrades' }));
vi.mock('./SimTabsSection', async () => {
	const { SimSideProvider } = await import('./SimSide');
	return {
		SimTabsSection: ({ children }: { children: ReactNode }) => (
			<SimSideProvider side={open.side} singleTabId="gear-tab">
				<div data-testid="tabs-root">{children}</div>
			</SimSideProvider>
		),
	};
});
vi.mock('./SimImportExport', () => ({ SimImportExport: ({ upgrades }: { upgrades?: boolean }) => <div data-testid="menus" data-upgrades={upgrades} /> }));
vi.mock('./SimDock', () => ({ SimDock: () => <div data-testid="sim-dock" /> }));
vi.mock('@features/character-stats', () => ({ CharacterStats: () => <div data-testid="character-stats" /> }));
vi.mock('@features/results/components/SimResultsPanel', () => ({ SimWarnings: () => <div data-testid="warning-zone" /> }));
vi.mock('@sim/hooks/useSimStatus', () => ({ useSimStatus: () => ({ status: 'ready', error: null }) }));
vi.mock('./header/SimTitleDropdown', () => ({
	SimTitleDropdown: ({ compact }: { compact?: boolean }) => <div data-testid="sim-title" data-compact={compact ? '' : undefined} />,
}));
vi.mock('./header/SimToolbar', () => ({ SimToolbar: () => <div /> }));
vi.mock('@ui-kit/SocialLink', () => ({ SocialLink: () => <a /> }));
vi.mock('@ui-kit/Toast', () => ({ ToastArea: () => <div data-testid="sim-toast-portal" />, toastManager: {} }));
vi.mock('@sim/hooks/useDisplayMetrics', () => ({ useDisplayMetrics: () => ({}) }));
vi.mock('@sim/hooks/useShowExperimental', () => ({ useShowExperimental: () => false }));

const renderShell = (host: SimHostObject<any> | null) =>
	render(
		<SimShell
			domRef={createRef<ShellDom | null>()}
			host={host}
			sim={{} as never}
			className="warrior"
			spec={{ launch: 0, simLink: '/tbc/warrior/dps/' } as never}
			knownIssues={[]}
			onOpenSettings={() => {}}
		/>,
	);

describe('SimShell sidebar', () => {
	beforeEach(() => {
		stubMatchMedia(true);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('renders the sidebar inside the tab root, so the run card can open a tab', () => {
		const { getByTestId } = renderShell(null);

		expect(getByTestId('tabs-root').contains(getByTestId('sim-sidebar'))).toBe(true);
		expect(getByTestId('tabs-root').contains(getByTestId('sim-main'))).toBe(true);
	});
});

describe('SimShell header', () => {
	afterEach(() => {
		open.side = 'single';
		vi.unstubAllGlobals();
	});

	it.each(['single', 'upgrades'] as const)('tells the import and export menus that the %s side is open', side => {
		stubMatchMedia(true);
		open.side = side;
		const { getByTestId } = renderShell({
			sidebar: { subscribe: () => () => {}, getEntries: () => [] },
			resultsPanel: {},
			warnings: {},
			linkImport: new LinkImportPrompt(),
		} as never);

		expect(getByTestId('import-export').contains(getByTestId('menus'))).toBe(true);
		expect(getByTestId('menus').dataset.upgrades).toBe(String(side === 'upgrades'));
	});
});

describe('SimShell below lg', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('renders the dock inside the tab root in place of the sidebar, and the compact spec title in the header', () => {
		stubMatchMedia(false);
		const { getByTestId, queryByTestId } = renderShell({ warnings: {}, linkImport: new LinkImportPrompt() } as SimHostObject<any>);

		expect(queryByTestId('sim-sidebar')).toBeNull();
		expect(getByTestId('tabs-root').contains(getByTestId('sim-dock'))).toBe(true);
		expect(getByTestId('sim-header').contains(getByTestId('sim-title'))).toBe(true);
		expect(getByTestId('sim-title').hasAttribute('data-compact')).toBe(true);
	});
});
