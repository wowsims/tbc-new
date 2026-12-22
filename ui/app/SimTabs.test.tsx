import { useActivateTab } from '@features/hooks/useActivateTab';
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SimTabDef } from './SimTabDef';
import { SimTabs, SimTabsPanels, SimTabsStrip } from './SimTabs';

const trackPageView = vi.hoisted(() => vi.fn());
vi.mock('../tracking/utils', () => ({ trackPageView }));
// The Upgrades side's strip reads the player's batch mode. These tests cover only which tab and side are open.
vi.mock('@features/bulk/components/BulkModeTabs', () => ({ BulkModeTabs: () => null }));

// How the bulk results renderer returns to the gear tab: a button inside one pane opening another.
const Activators = ({ ids }: { ids: string[] }) => {
	const activate = useActivateTab();
	return (
		<>
			{ids.map(id => (
				<button key={id} className={`go-${id}`} onClick={() => activate(id)} />
			))}
		</>
	);
};

// The pane is whatever the declaration wraps. The tab and the panel are React's.
const makeTab = (id: string, index: number, ids: string[]) => (
	<SimTabDef key={id} id={id} title={id}>
		<div id={id} data-testid="sim-tab">
			{index === 0 && <Activators ids={ids} />}
		</div>
	</SimTabDef>
);

let strip: HTMLElement;
let panes: HTMLElement;

// The first pane gets a button per tab, plus one for an id no tab carries.
const declare = (ids: string[]) => ids.map((id, index) => makeTab(id, index, [...ids, 'nope']));

// The strip and the panes are ordinary children of one `SimTabs`, in the header and `main` the shell renders them into.
const layout = (defs: ReactNode) => (
	<SimTabs defs={defs}>
		<header>
			<SimTabsStrip />
		</header>
		<main>
			<SimTabsPanels />
		</main>
	</SimTabs>
);

const renderTabs = (ids: string[], extra?: ReactNode) => {
	const view = render(
		layout(
			<>
				{declare(ids)}
				{extra}
			</>,
		),
	);
	strip = view.container.querySelector('header')!;
	panes = view.container.querySelector('main')!;
	return view;
};

// Awaited: Base UI settles a panel's `hidden` on the microtask after the value changes.
const activate = (id: string) =>
	act(async () => {
		panes.querySelector<HTMLElement>(`.go-${id}`)?.click();
	});

beforeEach(() => {
	trackPageView.mockClear();
});

const tabs = () => [...strip.querySelectorAll<HTMLElement>('[role="tab"]')];
const tab = (id: string) => strip.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
const panels = () => [...panes.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
/** The pane inside the one panel that is not hidden. */
const openId = () => panels().find(panel => !panel.hasAttribute('hidden'))?.firstElementChild?.id ?? null;
const selectedIds = () =>
	tabs()
		.filter(el => el.hasAttribute('data-active'))
		.map(el => el.getAttribute('data-testid')!);

describe('SimTabs', () => {
	it('renders one tab and one panel per declared tab, in declaration order', () => {
		renderTabs(['gear-tab', 'settings-tab', 'talents-tab']);
		expect(tabs().map(el => el.textContent)).toEqual(['gear-tab', 'settings-tab', 'talents-tab']);
		// Each panel wraps its pane, so the id the stylesheets select on sits one level down.
		expect(panels().map(panel => panel.firstElementChild!.id)).toEqual(['gear-tab', 'settings-tab', 'talents-tab']);
	});

	it('keeps every panel mounted, because a pane is built once and may read the document', () => {
		renderTabs(['gear-tab', 'settings-tab', 'talents-tab']);
		expect(panels()).toHaveLength(3);
		expect(panes.querySelectorAll('[data-testid="sim-tab"]')).toHaveLength(3);
		// Hidden rather than removed — `[hidden]` is what stops them showing.
		expect(panels().filter(panel => panel.hasAttribute('hidden'))).toHaveLength(2);
	});

	it('opens the first declared tab, which is what decides the tab open on load', () => {
		renderTabs(['gear-tab', 'settings-tab']);
		expect(openId()).toBe('gear-tab');
		expect(selectedIds()).toEqual(['gear-tab']);
	});

	// Arrow/Home/End navigation is Base UI's composite, and it does not drive under happy-dom, so this
	// file cannot assert the sequence.

	it('activates by identifier, which is how the bulk results renderer returns to the gear tab', async () => {
		renderTabs(['gear-tab', 'settings-tab']);
		await activate('settings-tab');
		expect(openId()).toBe('settings-tab');

		await activate('gear-tab');
		expect(openId()).toBe('gear-tab');
	});

	it('places a tab declared after mount without disturbing the active one', () => {
		const { rerender } = renderTabs(['gear-tab', 'settings-tab']);
		rerender(layout(<>{declare(['gear-tab', 'settings-tab', 'bulk-tab'])}</>));
		expect(panels().map(panel => panel.firstElementChild!.id)).toEqual(['gear-tab', 'settings-tab', 'bulk-tab']);
		expect(openId()).toBe('gear-tab');
	});

	it('ignores activation of an unknown tab, rather than hiding every panel', async () => {
		renderTabs(['gear-tab', 'settings-tab']);
		await activate('nope');
		expect(openId()).toBe('gear-tab');
	});

	it('reports a page view for a programmatic activation, not only for a click on the strip', async () => {
		renderTabs(['gear-tab', 'settings-tab']);

		await act(async () => {
			tab('settings-tab').click();
		});
		expect(trackPageView).toHaveBeenLastCalledWith('settings-tab', 'settings-tab');

		await activate('gear-tab');
		expect(trackPageView).toHaveBeenLastCalledWith('gear-tab', 'gear-tab');
		expect(trackPageView).toHaveBeenCalledTimes(2);
	});

	it('reads declarations out of a conditional group, so an entry list can be gated', () => {
		renderTabs(['gear-tab'], <>{makeTab('talents-tab', 1, [])}</>);
		expect(tabs().map(el => el.textContent)).toEqual(['gear-tab', 'talents-tab']);
	});
});
