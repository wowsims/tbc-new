import { ArmorType, ItemSlot, Profession, Race } from '@generated/proto/common';
import { DatabaseFilters } from '@generated/proto/ui';
import { translateBulkSlotName } from '@i18n/localization';
import { BulkSimItemSlot } from '@sim/bulk/utils';
import { SimHostProvider } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { Gear } from '@sim/proto/gear';
import { bulkState, loadStoredBulkDropsSettings, patchBulkState } from '@sim/settings/bulk_settings';
import { patchKeyed, patchSlice, type SimStore } from '@sim/state/sim_store';
import { stubMatchMedia } from '@testing/media';
import { makeDropsPlayer } from '@testing/sim/bulk_player';
import {
	ALLIANCE_ITEM_ID,
	BLACKBLADE,
	BOTANICA,
	DEATH_GRIPS,
	DRACORIAN,
	dropsDbFixture,
	dropsItemsFixture,
	FELSTRIKER,
	FREYWINN,
	IRON_HAND,
	KARAZHAN,
	MALCHEZAAR,
	MARK,
	MECHANAR,
	PATHALEON,
	SARANNIS,
	WARP_SPLINTER,
	WEARABLE_ITEM_ID,
	WORN_ITEM_ID,
} from '@testing/storybook/fixtures/bulk-drops';
import { makeEquippedItem } from '@testing/storybook/fixtures/gear';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DropsSetupProvider } from '../../context/DropsSetupContext';
import { dropsDefaultFilters } from '../../model/drops/filters';
import { setDropsFilters } from '../../model/drops/settings';
import { DropsSetup } from './DropsSetup';

// Appends the values a string takes to its key, so a test reads the numbers in the text.
vi.mock('@i18n/config', () => ({
	default: {
		t: (key: string, values: Record<string, unknown> = {}) => {
			const shown = Object.entries(values).filter(([name]) => name !== 'ns');
			return shown.length ? `${key} ${shown.map(([name, value]) => `${name}=${value}`).join(' ')}` : key;
		},
	},
}));
vi.mock('@sim/hooks/useSimReady', () => ({ useSimReady: () => true }));
vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: 'icon.jpg', name: '', href: '', ready: true }) }));
// Every row, so the assertions are about what the dialog shows rather than what it windowed.
vi.mock('@ui-kit/VirtualList', () => ({
	VirtualList: ({ count, renderRow }: { count: number; renderRow: (index: number) => ReactNode }) => (
		<div data-testid="virtual-list">
			{Array.from({ length: count }, (_unused, index) => (
				<div key={index}>{renderRow(index)}</div>
			))}
		</div>
	),
}));

const SETUP = 'bulk_tab.drops.setup';
const key = (zoneId: number, npcId: number) => `drop:${zoneId}:${npcId}`;
const BOTANICA_LEAVES = [WARP_SPLINTER, SARANNIS, FREYWINN].map(npc => key(BOTANICA, npc)).sort();
const WORLD_DROP = 'drop:0:other:World Drop';
const DUNGEONS = 'bulk_tab.drops.sources.categories.drop_dungeon';
const WORLD_DROPS = 'bulk_tab.drops.sources.categories.drop_world';

const WORN_SLOTS = [ItemSlot.ItemSlotMainHand, ItemSlot.ItemSlotHands];
let player: Player<any>;
let worn: number[];

const mount = () => {
	worn = [WORN_ITEM_ID];
	const items = dropsItemsFixture();
	player = makeDropsPlayer({
		db: dropsDbFixture(items),
		slice: { profession1: Profession.Blacksmithing, profession2: Profession.ProfessionUnknown },
		getGear: () =>
			new Gear(Object.fromEntries(worn.map((id, index) => [WORN_SLOTS[index], makeEquippedItem({ item: items.find(item => item.id === id)! })]))),
		sim: {
			getFilters(this: { store: SimStore }) {
				return DatabaseFilters.clone(this.store.getState().sim.filters);
			},
		},
	});
	render(
		<SimHostProvider host={{ player, sim: player.sim } as never}>
			<DropsSetupProvider>
				<DropsSetup />
			</DropsSetupProvider>
		</SimHostProvider>,
	);
};

const box = (name: string) => screen.getByRole('checkbox', { name });
const LIONHEART = ALLIANCE_ITEM_ID;
const NON_WORN = [FELSTRIKER, BLACKBLADE, DRACORIAN, WEARABLE_ITEM_ID, MARK, DEATH_GRIPS, LIONHEART].sort((a, b) => a - b);
const HANDS = [DRACORIAN, WEARABLE_ITEM_ID, DEATH_GRIPS, LIONHEART].sort((a, b) => a - b);
const slotName = (slot: BulkSimItemSlot) => translateBulkSlotName(slot);

const quickPick = (pick: string) => screen.queryByRole('button', { name: `${SETUP}.quick_picks.${pick}` });
const selectDungeons = () => fireEvent.click(quickPick('all_dungeons')!);
const chips = () => screen.queryAllByTestId('drops-source-chip').map(chip => chip.textContent);
const removeChip = (name: string) => fireEvent.click(screen.getByRole('button', { name: `${SETUP}.remove name=${name}` }));
const searchBox = () => screen.getByRole('combobox', { name: `${SETUP}.search_sources` });
// Typed, since Base UI opens the list only on an input that names its type.
const searchSources = (value: string) => fireEvent.input(searchBox(), { target: { value }, inputType: 'insertText' });
const hits = () => screen.queryAllByRole('option').map(option => option.textContent);
const hit = (label: string) => screen.getAllByRole('option').find(option => option.textContent!.startsWith(label))!;
const browse = () => fireEvent.click(screen.getByRole('button', { name: `${SETUP}.browse_all` }));
const sourcesDialog = () => screen.getByTestId('drops-sources-dialog');
const tabs = () =>
	within(sourcesDialog())
		.getAllByRole('tab')
		.map(tab => tab.textContent);
const shownTab = () =>
	within(sourcesDialog())
		.getAllByRole('tab')
		.find(tab => tab.getAttribute('aria-selected') === 'true')?.textContent;
const showButton = (name: string) => screen.getByRole('button', { name: `${SETUP}.show_source name=${name}` });
const closeSources = () => fireEvent.click(within(sourcesDialog()).getByRole('button', { name: 'common.close' }));
const BOTANICA_TILE = 'The Botanica';
const BOTANICA_CHIP = `The Botanica, ${SETUP}.sources_of selected=2 total=3`;
const selectBotanicaButFreywinn = () =>
	act(() => patchBulkState(player, { dropsSources: [...BOTANICA_LEAVES.filter(leaf => leaf !== key(BOTANICA, FREYWINN)), WORLD_DROP] }, ['settings']));

const missingItemsNote = () => within(screen.getByTestId('drops-missing-items-note')).findByTestId('sim-toast');
const chooseButton = () => screen.getByRole('button', { name: `${SETUP}.choose_items` });
const openDialog = () => fireEvent.click(chooseButton());
const dialog = () => screen.getByTestId('drops-items-dialog');
const closeItems = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'common.close' }));
const rows = () => screen.queryAllByTestId('drops-item-row');
const ITEMS = dropsItemsFixture();
// A row's item, by the name it shows.
const rowId = (shown: HTMLElement) => ITEMS.find(item => within(shown).queryByText(item.name))!.id;
const rowIds = () => rows().map(rowId);
const row = (id: number) => rows().find(shown => rowId(shown) === id);
// `hidden`, since the filters menu over the dialog hides the dialog from the accessibility tree.
const railEntries = () => within(screen.getByTestId('drops-items-rail')).getAllByRole('button', { hidden: true });
const rail = () => railEntries().map(entry => entry.textContent);
const openEntry = () => railEntries().find(entry => entry.getAttribute('aria-current') === 'true')?.textContent;
const pressRail = (title: string) => fireEvent.click(railEntries().find(entry => entry.textContent!.startsWith(title))!);
const press = (name: string) => fireEvent.click(within(dialog()).getByRole('button', { name: `${SETUP}.${name}` }));
const search = (value: string) => fireEvent.input(within(dialog()).getByTestId('drops-items-search'), { target: { value } });
const group = (grouping: 'by_slot' | 'by_source') => fireEvent.click(within(dialog()).getByRole('button', { name: `${SETUP}.${grouping}` }));
const text = (testId: string) => screen.queryByTestId(testId)?.textContent;
const sorted = (ids: number[]) => [...ids].sort((a, b) => a - b);
const tiles = () => screen.getAllByTestId('drops-items-slot').map(tile => `${tile.getAttribute('aria-label')} ${tile.getAttribute('data-state')}`);
const slotTile = (slot: BulkSimItemSlot) =>
	screen.getAllByTestId('drops-items-slot').find(shown => shown.getAttribute('aria-label')!.startsWith(slotName(slot)))!;
const searchValue = () => (within(dialog()).getByTestId('drops-items-search') as HTMLInputElement).value;
// Stores the dialog's filters after an edit, as its filters menu does.
const hide = (edit: (filters: DatabaseFilters) => void) =>
	act(() => {
		const filters = DatabaseFilters.clone(bulkState(player).dropsFilters ?? dropsDefaultFilters(player.getPlayerClass()));
		edit(filters);
		setDropsFilters(player, filters);
	});
const HIDDEN_BAR = (total: number, selected: number) =>
	`${SETUP}.hidden_bar total=${total}${SETUP}.hidden_still_simmed selected=${selected}${SETUP}.clear_hidden`;
const hiddenToggle = (total: number) => within(dialog()).getByRole('button', { name: `${SETUP}.hidden_bar total=${total}` });
const hiddenRowIds = () => {
	const sheet = within(dialog()).queryByRole('region', { name: /hidden_bar/ });
	return sheet ? sorted(within(sheet).getAllByTestId('drops-item-row').map(rowId)) : [];
};
const listRows = () => within(screen.getByTestId('drops-item-list')).getAllByTestId('drops-item-row');

// The md breakpoint query matches until `atWidth('phone')`.
const MD_QUERY = '(min-width: 768px)';
let media: ReturnType<typeof stubMatchMedia>;
const atWidth = (next: 'phone' | 'desktop') => act(() => media.set(next === 'desktop'));
const railBox = (name: string) => within(screen.getByTestId('drops-items-rail')).getByRole('checkbox', { name, hidden: true });
const subrail = () =>
	within(screen.getByTestId('drops-items-subrail'))
		.getAllByRole('button')
		.map(entry => entry.textContent);

beforeEach(() => {
	media = stubMatchMedia(true, MD_QUERY);
	mount();
});

afterEach(() => {
	vi.unstubAllGlobals();
	window.localStorage.clear();
});

describe('DropsSetup', () => {
	it('selects nothing on fresh storage and lists no item', () => {
		expect(chips()).toEqual([]);
		expect(screen.getByText(`${SETUP}.sources_empty`)).toBeTruthy();
		expect(screen.getByText(`${SETUP}.empty`)).toBeTruthy();
		expect(chooseButton().hasAttribute('disabled') || chooseButton().getAttribute('aria-disabled') === 'true').toBe(true);
	});

	it('opens on a warning ahead of the sources and the items, on items with no known source', async () => {
		const note = await missingItemsNote();
		expect(note.getAttribute('data-variant')).toBe('warning');
		expect(within(note).getByTestId('sim-toast-title').textContent).toBe(`${SETUP}.missing_items_title`);
		expect(within(note).getByTestId('sim-toast-body').textContent).toBe(`${SETUP}.missing_items_note`);
		for (const column of [searchBox(), chooseButton()]) {
			expect(note.compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		}
	});

	it('closes the warning for good, so a later visit opens without it', async () => {
		fireEvent.click(within(await missingItemsNote()).getByTestId('sim-toast-close'));
		await waitFor(() => expect(screen.queryByTestId('drops-missing-items-note')).toBeNull());

		cleanup();
		mount();
		expect(screen.queryByTestId('drops-missing-items-note')).toBeNull();
		expect(chooseButton()).toBeTruthy();
	});

	it('selects the dungeons from the quick pick, shows the fully selected Dungeons as one chip, and clears them', () => {
		selectDungeons();

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([...BOTANICA_LEAVES, key(MECHANAR, IRON_HAND), key(MECHANAR, PATHALEON)].sort());
		expect(chips()).toEqual([`${DUNGEONS}8`]);

		fireEvent.click(screen.getByTestId('drops-sources-clear'));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([]);
		expect(screen.getByText(`${SETUP}.sources_empty`)).toBeTruthy();
	});

	it('offers the picks the tree has a source for, adds to the selection, and leaves out My professions with no crafted source', () => {
		expect(
			within(screen.getByRole('group', { name: `${SETUP}.quick_picks_title` }))
				.getAllByRole('button')
				.map(button => button.textContent),
		).toEqual(['Karazhan', `${SETUP}.quick_picks.all_dungeons`, `${SETUP}.quick_picks.world_drops`]);
		expect(quickPick('my_professions')).toBeNull();
		expect(quickPick('reputation')).toBeNull();

		fireEvent.click(quickPick('world_drops')!);
		fireEvent.click(quickPick('all_dungeons')!);

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual(
			[...BOTANICA_LEAVES, key(MECHANAR, IRON_HAND), key(MECHANAR, PATHALEON), WORLD_DROP].sort(),
		);
	});

	it('names a raid’s quick pick after the raid and selects that raid’s sources from it', () => {
		fireEvent.click(within(screen.getByRole('group', { name: `${SETUP}.quick_picks_title` })).getByRole('button', { name: 'Karazhan' }));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([key(KARAZHAN, MALCHEZAAR)]);
	});

	it('finds sources by name, grouped by category with a boss’s zone, and selects a zone from its hit', () => {
		searchSources('b');
		expect(screen.queryByRole('listbox')).toBeNull();

		searchSources('bot');

		expect(hits()).toEqual([`The Botanica${SETUP}.item_count count=6`, `High Botanist Freywinn · The Botanica${SETUP}.item_count count=2`]);
		expect(within(hit('High Botanist Freywinn')).getByText('Bot', { selector: 'strong' })).toBeTruthy();
		expect(screen.getByRole('group', { name: DUNGEONS })).toBeTruthy();

		fireEvent.click(hit('The Botanica'));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual(BOTANICA_LEAVES);
		expect(hit('The Botanica').getAttribute('aria-selected')).toBe('true');
		expect(chips()).toEqual(['The Botanica6']);

		fireEvent.click(hit('The Botanica'));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([]);
	});

	it('keeps the query when it falls below two letters and the list closes', async () => {
		searchSources('bo');
		searchSources('b');
		// Base UI clears the input after the closed list unmounts, a step later.
		await act(() => new Promise(resolve => setTimeout(resolve, 100)));

		expect((searchBox() as HTMLInputElement).value).toBe('b');
	});

	it('selects the highlighted hit with Enter and keeps the list open', () => {
		searchSources('iron-hand');
		fireEvent.keyDown(searchBox(), { key: 'Enter' });

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([key(MECHANAR, IRON_HAND)]);
		expect(chips()).toEqual(['The Mechanar1/22']);

		searchSources('mech');
		fireEvent.keyDown(searchBox(), { key: 'ArrowDown' });
		fireEvent.keyDown(searchBox(), { key: 'Enter' });

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([key(MECHANAR, IRON_HAND), key(MECHANAR, PATHALEON)].sort());

		expect(searchBox().getAttribute('aria-expanded')).toBe('true');
	});

	it('shows a partly selected zone as one chip with its selected bosses and their items, and deselects them all from it', () => {
		selectBotanicaButFreywinn();

		expect(chips()).toEqual(['The Botanica2/34', `${WORLD_DROPS}1`]);

		removeChip(BOTANICA_CHIP);

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([WORLD_DROP]);
		expect(document.activeElement).toBe(searchBox());
	});

	it('opens the source list from a chip on its category’s tab, over the tab it showed last, with a zone’s sources folded out', () => {
		selectBotanicaButFreywinn();
		browse();
		fireEvent.click(within(sourcesDialog()).getAllByRole('tab')[2]);
		expect(shownTab()).toBe(`${WORLD_DROPS}1/1`);
		closeSources();

		fireEvent.click(showButton(BOTANICA_CHIP));

		expect(shownTab()).toBe(`${DUNGEONS}1/2`);
		expect(screen.getByRole('button', { name: /^High Botanist Freywinn/ }).getAttribute('aria-pressed')).toBe('false');

		closeSources();
		fireEvent.click(showButton(WORLD_DROPS));

		expect(shownTab()).toBe(`${WORLD_DROPS}1/1`);
	});

	it('focuses the box of the tile a chip opens the source list on', async () => {
		selectBotanicaButFreywinn();

		fireEvent.click(showButton(BOTANICA_CHIP));

		await waitFor(() => expect(document.activeElement).toBe(box(BOTANICA_TILE)));
	});

	it('returns focus to the search when the chip that opened the source list is gone at its close', async () => {
		selectBotanicaButFreywinn();
		showButton(BOTANICA_CHIP).focus();
		fireEvent.click(showButton(BOTANICA_CHIP));
		fireEvent.click(box(BOTANICA_TILE));
		fireEvent.click(box(BOTANICA_TILE));
		expect(chips()).toEqual([`${WORLD_DROPS}1`]);

		closeSources();

		await waitFor(() => expect(document.activeElement).toBe(searchBox()));
	});

	it('describes a zone chip by its selected and deselected sources, and a category chip not at all', () => {
		selectBotanicaButFreywinn();

		const botanica = showButton(BOTANICA_CHIP);
		expect(document.getElementById(botanica.getAttribute('aria-describedby')!)!.textContent).toBe(
			`${SETUP}.sources_selected names=Commander Sarannis, Warp Splinter. ${SETUP}.sources_not_selected names=High Botanist Freywinn`,
		);
		expect(showButton(WORLD_DROPS).hasAttribute('aria-describedby')).toBe(false);
	});

	it('counts the selected sources’ items in the Sources header as the Items card does, the worn one left out, and nothing with no selection', () => {
		expect(text('drops-sources-items')).toBe('');

		selectDungeons();

		expect(text('drops-sources-items')).toBe(`${SETUP}.item_count count=7`);
		expect(text('drops-items-selected')).toBe(`${SETUP}.items_selected selected=7 total=7`);
	});

	it('browses every category as tabs of tiles, selects a zone from its tile and one boss from inside it', () => {
		browse();

		expect(tabs()).toEqual(['bulk_tab.drops.sources.categories.drop_raid0/1', `${DUNGEONS}0/2`, `${WORLD_DROPS}0/1`]);
		fireEvent.click(within(sourcesDialog()).getAllByRole('tab')[1]);

		fireEvent.click(box(BOTANICA_TILE));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual(BOTANICA_LEAVES);
		expect(box(BOTANICA_TILE).getAttribute('aria-checked')).toBe('true');
		expect(tabs()[1]).toBe(`${DUNGEONS}1/2`);
		expect(screen.queryByRole('button', { name: /^High Botanist Freywinn/ })).toBeNull();

		const bosses = screen.getByRole('button', { name: `${SETUP}.show_sources name=The Botanica` });
		fireEvent.click(bosses);
		expect(bosses.getAttribute('aria-expanded')).toBe('true');
		const freywinn = () => screen.getByRole('button', { name: /^High Botanist Freywinn/ });
		expect(freywinn().getAttribute('aria-pressed')).toBe('true');
		fireEvent.click(freywinn());

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual(BOTANICA_LEAVES.filter(leaf => leaf !== key(BOTANICA, FREYWINN)));
		expect(box(BOTANICA_TILE).getAttribute('aria-checked')).toBe('mixed');
		expect(freywinn().getAttribute('aria-pressed')).toBe('false');

		fireEvent.click(box(BOTANICA_TILE));

		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual(BOTANICA_LEAVES);
	});

	it('selects every source of a tab from its Select all box, whose row counts the items without the worn one, and deselects them once all are selected', () => {
		selectBotanicaButFreywinn();
		browse();
		fireEvent.click(within(sourcesDialog()).getAllByRole('tab')[1]);
		const panel = () => within(document.getElementById('drops-sources-drop_dungeon')!);
		const selectAll = () => within(panel().getByTestId('drops-sources-select-all')).getByRole('checkbox');
		const count = () => panel().getByText(/sources_selected_of/).textContent;
		const dungeonLeaves = [...BOTANICA_LEAVES, key(MECHANAR, IRON_HAND), key(MECHANAR, PATHALEON)].sort();
		expect(selectAll().getAttribute('aria-checked')).toBe('mixed');
		expect(count()).toBe(`${SETUP}.sources_selected_of selected=2 total=5 · ${SETUP}.item_count count=3`);

		fireEvent.click(selectAll());

		expect(selectAll().getAttribute('aria-checked')).toBe('true');
		expect(count()).toBe(`${SETUP}.sources_selected_of selected=5 total=5 · ${SETUP}.item_count count=7`);
		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([...dungeonLeaves, WORLD_DROP].sort());

		fireEvent.click(selectAll());

		expect(selectAll().getAttribute('aria-checked')).toBe('false');
		expect(loadStoredBulkDropsSettings(player)?.dropsSources).toEqual([WORLD_DROP]);
	});

	it('counts the selected items on the card, the worn one left out, with a tile for each slot the list reaches', () => {
		selectDungeons();

		expect(text('drops-items-selected')).toBe(`${SETUP}.items_selected selected=7 total=7`);
		expect(screen.queryByTestId('drops-items-hidden')).toBeNull();
		expect(tiles()).toEqual([
			`${slotName(BulkSimItemSlot.ItemSlotHands)} 4/4 checked`,
			`${slotName(BulkSimItemSlot.ItemSlotFinger)} 1/1 checked`,
			`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)} 2/2 checked`,
		]);

		act(() => patchBulkState(player, { dropsExcluded: [MARK, DEATH_GRIPS] }, ['settings']));

		expect(text('drops-items-selected')).toBe(`${SETUP}.items_selected selected=5 total=7`);
		expect(tiles()).toEqual([
			`${slotName(BulkSimItemSlot.ItemSlotHands)} 3/4 mixed`,
			`${slotName(BulkSimItemSlot.ItemSlotFinger)} 0/1 unchecked`,
			`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)} 2/2 checked`,
		]);
	});

	it('deselects every listed item from the card’s Clear, the worn one left alone, and turns Clear off with nothing selected', () => {
		const clear = () => screen.getByRole('button', { name: `${SETUP}.clear_items` }) as HTMLButtonElement;
		expect(clear().disabled).toBe(true);
		selectDungeons();

		fireEvent.click(clear());

		expect(text('drops-items-selected')).toBe(`${SETUP}.items_selected selected=0 total=7`);
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(NON_WORN);
		expect(clear().disabled).toBe(true);
	});

	it('opens the dialog from the card on All, with every listed item once and each group’s selected and listed counts', () => {
		selectDungeons();
		expect(screen.queryByTestId('drops-items-dialog')).toBeNull();

		openDialog();

		expect(openEntry()).toBe(`${SETUP}.all7/7`);
		expect(sorted(rowIds())).toEqual(sorted([...NON_WORN, WORN_ITEM_ID]));
		expect(rail()).toEqual([
			`${SETUP}.all7/7`,
			`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`,
			`${slotName(BulkSimItemSlot.ItemSlotFinger)}1/1`,
			`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)}2/2`,
		]);

		fireEvent.click(box('Reiver Claws'));

		expect(rail().slice(0, 2)).toEqual([`${SETUP}.all6/7`, `${slotName(BulkSimItemSlot.ItemSlotHands)}3/4`]);
	});

	it('lists each item once under All by source, a dungeon opening to its bosses, and under a boss only that boss’s rows', () => {
		selectDungeons();
		openDialog();
		group('by_source');

		expect(rail()).toEqual([`${SETUP}.all7/7`, 'The Botanica5/5', 'The Mechanar3/3']);
		expect(rowIds().filter(id => id === FELSTRIKER)).toHaveLength(1);
		expect(sorted(rowIds())).toEqual(sorted([...NON_WORN, WORN_ITEM_ID]));

		pressRail('The Mechanar');

		expect(rail()).toEqual([`${SETUP}.all7/7`, 'The Botanica5/5', 'The Mechanar3/3', 'Gatewatcher Iron-Hand2/2', 'Pathaleon the Calculator1/1']);
		expect(openEntry()).toBe(`${SETUP}.all7/7`);

		pressRail('Gatewatcher Iron-Hand');

		expect(sorted(rowIds())).toEqual([FELSTRIKER, DRACORIAN]);

		pressRail('The Mechanar');

		expect(rail()).toEqual([`${SETUP}.all7/7`, 'The Botanica5/5', 'The Mechanar3/3']);
	});

	it('selects or deselects every item of a dungeon from its box in the source rail', () => {
		selectDungeons();
		openDialog();
		group('by_source');
		const mechanar = () => railBox('The Mechanar');

		fireEvent.click(mechanar());

		expect(rail()).toEqual([`${SETUP}.all4/7`, 'The Botanica4/5', 'The Mechanar0/3']);
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(expect.arrayContaining([FELSTRIKER, DRACORIAN, DEATH_GRIPS]));

		fireEvent.click(mechanar());

		expect(rail()).toEqual([`${SETUP}.all7/7`, 'The Botanica5/5', 'The Mechanar3/3']);
	});

	it('names an item’s first source with a count of the rest, and under a boss only the other sources', () => {
		selectDungeons();
		openDialog();

		expect(within(row(FELSTRIKER)!).getByText('Warp Splinter')).toBeTruthy();
		expect(within(row(FELSTRIKER)!).getByTestId('drops-source-more').textContent).toBe('+1');
		expect(
			within(row(FELSTRIKER)!)
				.getAllByTestId('drops-item-tag')
				.map(tag => tag.textContent),
		).toEqual(['bulk_tab.drops.items.tags.mh', 'bulk_tab.drops.items.tags.oh']);

		group('by_source');
		pressRail('The Botanica');
		pressRail('The Mechanar');
		pressRail('Warp Splinter');
		expect(within(row(FELSTRIKER)!).queryByText('Warp Splinter')).toBeNull();
		expect(within(row(FELSTRIKER)!).getByText('Gatewatcher Iron-Hand')).toBeTruthy();

		pressRail('Gatewatcher Iron-Hand');
		expect(within(row(FELSTRIKER)!).getByText('Warp Splinter')).toBeTruthy();
		expect(within(row(FELSTRIKER)!).queryByTestId('drops-source-more')).toBeNull();
	});

	it('opens the dialog from a slot tile by slot on that slot, and from Choose items again on the entry it closed on', () => {
		selectDungeons();
		openDialog();
		group('by_source');
		closeItems();

		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotHands));

		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`);
		expect(sorted(rowIds())).toEqual(HANDS);

		pressRail(slotName(BulkSimItemSlot.ItemSlotFinger));
		closeItems();
		openDialog();

		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotFinger)}1/1`);

		closeItems();
		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotHands));

		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`);
	});

	it('clears the dialog’s search when a slot tile opens it, and keeps it when Choose items does', () => {
		selectDungeons();
		openDialog();
		search('claws');
		closeItems();

		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotFinger));

		expect(searchValue()).toBe('');
		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotFinger)}1/1`);

		search('claws');
		closeItems();
		openDialog();

		expect(searchValue()).toBe('claws');
	});

	it('scrolls the rail to the entry the dialog opens on', async () => {
		selectDungeons();
		const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
		const scrolledTo = () => scrolled.mock.contexts.map(element => (element as Element).textContent);

		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotHandWeapon));

		expect(scrolledTo()).toEqual([`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)}2/2`]);

		pressRail(slotName(BulkSimItemSlot.ItemSlotFinger));
		closeItems();
		await waitFor(() => expect(screen.queryByTestId('drops-items-dialog')).toBeNull());
		scrolled.mockClear();
		openDialog();

		expect(scrolledTo()).toEqual([`${slotName(BulkSimItemSlot.ItemSlotFinger)}1/1`]);
		scrolled.mockRestore();
	});

	it('lists the items across as many columns as the list’s width holds', () => {
		cleanup();
		// Only the list's pane reports a width. Every other observer hears nothing, as in happy-dom.
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(readonly report: ResizeObserverCallback) {}
				observe(element: Element) {
					if (element.querySelector(':scope > [data-testid="drops-item-list"]'))
						this.report([{ contentRect: { width: 1000 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
				}
				unobserve() {}
				disconnect() {}
			},
		);
		mount();
		selectDungeons();
		openDialog();

		expect([...screen.getByTestId('virtual-list').children].map(shown => within(shown as HTMLElement).queryAllByTestId('drops-item-row').length)).toEqual([
			2, 2, 2, 2,
		]);
	});

	it('goes back to All when the grouping changes', () => {
		selectDungeons();
		openDialog();
		pressRail(slotName(BulkSimItemSlot.ItemSlotHands));
		expect(sorted(rowIds())).toEqual(HANDS);

		group('by_source');

		expect(openEntry()).toBe(`${SETUP}.all7/7`);
	});

	it('moves the open entry down and up the rail with the arrow keys, wrapping at the ends', () => {
		selectDungeons();
		openDialog();

		fireEvent.keyDown(dialog(), { key: 'ArrowDown' });
		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`);
		expect(sorted(rowIds())).toEqual(HANDS);

		fireEvent.keyDown(dialog(), { key: 'ArrowUp' });
		fireEvent.keyDown(dialog(), { key: 'ArrowUp' });
		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)}2/2`);
		expect(sorted(rowIds())).toEqual([FELSTRIKER, BLACKBLADE, WORN_ITEM_ID]);
	});

	it('steps on from an open boss once its dungeon is collapsed', () => {
		selectDungeons();
		openDialog();
		group('by_source');
		pressRail('The Mechanar');
		pressRail('Gatewatcher Iron-Hand');
		pressRail('The Mechanar');

		fireEvent.keyDown(dialog(), { key: 'ArrowDown' });

		expect(openEntry()).toBe(`${SETUP}.all7/7`);
	});

	it('narrows the rows and the rail to the search', () => {
		selectDungeons();
		openDialog();

		search('claws');
		expect(rowIds()).toEqual([WEARABLE_ITEM_ID]);
		expect(rail()).toEqual([`${SETUP}.all1/1`, `${slotName(BulkSimItemSlot.ItemSlotHands)}1/1`]);

		search('iron-hand gauntlets');
		expect(rowIds()).toEqual([DRACORIAN]);

		search('');
		expect(rows()).toHaveLength(8);
		expect(rail()[0]).toBe(`${SETUP}.all7/7`);
	});

	it('leaves the arrow keys to the focused list, and steps the rail from a row’s box', () => {
		selectDungeons();
		openDialog();
		const before = openEntry();

		fireEvent.keyDown(screen.getByTestId('drops-item-list'), { key: 'ArrowDown' });
		expect(openEntry()).toBe(before);

		fireEvent.keyDown(within(listRows()[0]).getByRole('checkbox'), { key: 'ArrowDown' });
		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`);
	});

	it('shows a dual wielder one weapon speed pair, as one list holds both hands', () => {
		selectDungeons();
		openDialog();
		fireEvent.click(within(dialog()).getByTestId('drops-items-filters-button'));

		expect(document.getElementById('filters-min-weapon-speed')).not.toBeNull();
		expect(document.getElementById('filters-min-oh-weapon-speed')).toBeNull();
	});

	it('takes the items the filters hide out of the list, counts them in the bar under it and in the rail’s counts, and stores the filters per spec', () => {
		selectDungeons();
		openDialog();
		const settingsBefore = bulkState(player).v.settings;
		const filtersButton = () => within(dialog()).getByTestId('drops-items-filters-button');
		expect(filtersButton().textContent).toBe('gear_tab.gear_picker.filters_button');
		expect(screen.queryByTestId('drops-items-hidden-bar')).toBeNull();

		fireEvent.click(filtersButton());
		fireEvent.click(document.getElementById(`filters-armor-type-${ArmorType.ArmorTypePlate}`)!);

		expect(sorted(rowIds())).toEqual([FELSTRIKER, BLACKBLADE, WORN_ITEM_ID, MARK]);
		expect(loadStoredBulkDropsSettings(player)!.dropsFilters!.armorTypes).not.toContain(ArmorType.ArmorTypePlate);
		expect(filtersButton().textContent).toBe('gear_tab.gear_picker.filters_button_active active=1');
		expect(text('drops-items-hidden-bar')).toBe(HIDDEN_BAR(4, 4));
		expect(text('drops-items-hidden')).toBe(`${SETUP}.hidden_items count=4 · ${SETUP}.hidden_still_simmed selected=4${SETUP}.show_hidden`);
		expect(text('drops-items-selected')).toBe(`${SETUP}.items_selected selected=7 total=7`);
		expect(rail().slice(0, 2)).toEqual([`${SETUP}.all7/7`, `${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`]);
		expect(bulkState(player).dropsExcluded).toEqual([]);
		expect(bulkState(player).v.settings).toBe(settingsBefore);

		fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
		pressRail(slotName(BulkSimItemSlot.ItemSlotHands));

		expect(rows()).toHaveLength(0);
		expect(screen.queryByText(`${SETUP}.no_match`)).toBeNull();
		expect(screen.getByText(`${SETUP}.hidden_all`)).toBeTruthy();
	});

	it('opens the hidden sheet from the bar, closes it from the bar or the backdrop, and deselects its items from Clear selected with the sheet left open', () => {
		selectDungeons();
		act(() => patchBulkState(player, { dropsExcluded: [DEATH_GRIPS] }, ['settings']));
		hide(filters => (filters.armorTypes = filters.armorTypes.filter(type => type !== ArmorType.ArmorTypePlate)));
		openDialog();
		const clear = () => within(dialog()).getByRole('button', { name: `${SETUP}.clear_hidden` }) as HTMLButtonElement;

		expect(text('drops-items-hidden-bar')).toBe(HIDDEN_BAR(4, 3));
		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('false');
		expect(hiddenRowIds()).toEqual([]);

		fireEvent.click(hiddenToggle(4));

		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('true');
		expect(hiddenRowIds()).toEqual(HANDS);
		expect(listRows()).toHaveLength(4);
		expect(screen.getByTestId('drops-item-list').hasAttribute('inert')).toBe(true);

		fireEvent.click(hiddenToggle(4));
		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('false');
		expect(hiddenRowIds()).toEqual([]);
		expect(screen.getByTestId('drops-item-list').hasAttribute('inert')).toBe(false);
		fireEvent.click(hiddenToggle(4));
		expect(hiddenRowIds()).toEqual(HANDS);
		fireEvent.click(screen.getByTestId('drops-items-hidden-backdrop'));
		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('false');
		expect(hiddenRowIds()).toEqual([]);
		fireEvent.click(hiddenToggle(4));

		fireEvent.click(clear());

		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('true');
		expect(hiddenRowIds()).toEqual(HANDS);
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(HANDS);
		expect(text('drops-items-hidden-bar')).toBe(`${SETUP}.hidden_bar total=4${SETUP}.hidden_none_selected${SETUP}.clear_hidden`);
		expect(clear().disabled).toBe(true);
		expect(rail()[0]).toBe(`${SETUP}.all3/7`);
		expect(text('drops-items-hidden')).toBe(`${SETUP}.hidden_items count=4${SETUP}.show_hidden`);
	});

	it('keeps a worn item the filters do not pass in the list, out of the sheet and out of every hidden count', () => {
		selectDungeons();
		hide(filters => (filters.weaponTypes = []));

		expect(text('drops-items-hidden')).toBe(`${SETUP}.hidden_items count=2 · ${SETUP}.hidden_still_simmed selected=2${SETUP}.show_hidden`);
		expect(tiles()[2]).toBe(`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)} 2/2 · ${SETUP}.hidden_items count=2 checked`);

		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotHandWeapon));

		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHandWeapon)}2/2`);
		expect(rowIds()).toEqual([WORN_ITEM_ID]);
		expect(text('drops-items-hidden-bar')).toBe(HIDDEN_BAR(2, 2));

		fireEvent.click(hiddenToggle(2));
		expect(hiddenRowIds()).toEqual([FELSTRIKER, BLACKBLADE]);

		press('clear_hidden');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([FELSTRIKER, BLACKBLADE]);
	});

	it('opens the dialog from the card’s Show them on All, with the search cleared and the hidden sheet open', () => {
		selectDungeons();
		hide(filters => (filters.armorTypes = filters.armorTypes.filter(type => type !== ArmorType.ArmorTypePlate)));
		openDialog();
		pressRail(slotName(BulkSimItemSlot.ItemSlotFinger));
		search('mark');
		closeItems();

		fireEvent.click(screen.getByRole('button', { name: `${SETUP}.show_hidden` }));

		expect(openEntry()).toBe(`${SETUP}.all7/7`);
		expect(searchValue()).toBe('');
		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('true');
		expect(hiddenRowIds()).toEqual(HANDS);
	});

	it('closes the hidden sheet on an entry with no hidden item, and opens the dialog from a slot tile with it closed', () => {
		selectDungeons();
		hide(filters => (filters.armorTypes = filters.armorTypes.filter(type => type !== ArmorType.ArmorTypePlate)));
		fireEvent.click(screen.getByRole('button', { name: `${SETUP}.show_hidden` }));
		expect(hiddenRowIds()).toEqual(HANDS);

		pressRail(slotName(BulkSimItemSlot.ItemSlotFinger));
		pressRail(slotName(BulkSimItemSlot.ItemSlotHands));

		expect(hiddenToggle(4).getAttribute('aria-expanded')).toBe('false');
		expect(hiddenRowIds()).toEqual([]);

		fireEvent.click(hiddenToggle(4));
		closeItems();
		fireEvent.click(slotTile(BulkSimItemSlot.ItemSlotHands));

		expect(openEntry()).toBe(`${slotName(BulkSimItemSlot.ItemSlotHands)}4/4`);
		expect(hiddenRowIds()).toEqual([]);
	});

	it('selects or deselects a slot’s found rows that are not worn from its box in the rail, with no buttons over the list', () => {
		selectDungeons();
		openDialog();

		expect(within(dialog()).queryByRole('button', { name: `${SETUP}.clear_selection` })).toBeNull();

		fireEvent.click(railBox(slotName(BulkSimItemSlot.ItemSlotHands)));
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(HANDS);

		search('claws');
		fireEvent.click(railBox(slotName(BulkSimItemSlot.ItemSlotHands)));
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(HANDS.filter(id => id !== WEARABLE_ITEM_ID));
	});

	it('leaves the items the filters hide out of the rail’s boxes and below md out of Select all and Clear selection', () => {
		selectDungeons();
		act(() => patchBulkState(player, { dropsExcluded: [DEATH_GRIPS] }, ['settings']));
		hide(filters => (filters.armorTypes = filters.armorTypes.filter(type => type !== ArmorType.ArmorTypePlate)));
		openDialog();
		const hands = slotName(BulkSimItemSlot.ItemSlotHands);

		expect(railBox(`${SETUP}.all`).getAttribute('aria-checked')).toBe('true');
		fireEvent.click(railBox(`${SETUP}.all`));
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(sorted([FELSTRIKER, BLACKBLADE, MARK, DEATH_GRIPS]));
		expect(railBox(`${SETUP}.all`).getAttribute('aria-checked')).toBe('false');
		expect(railBox(hands).getAttribute('aria-disabled')).toBe('true');
		fireEvent.click(railBox(`${SETUP}.all`));
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([DEATH_GRIPS]);

		atWidth('phone');
		press('clear_selection');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(sorted([FELSTRIKER, BLACKBLADE, MARK, DEATH_GRIPS]));
		press('select_all');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([DEATH_GRIPS]);
		pressRail(hands);
		expect(rows()).toHaveLength(0);
		expect((within(dialog()).getByRole('button', { name: `${SETUP}.clear_selection` }) as HTMLButtonElement).disabled).toBe(true);
	});

	it('selects all or clears the found rows that are not worn below md', () => {
		selectDungeons();
		openDialog();
		atWidth('phone');

		pressRail(slotName(BulkSimItemSlot.ItemSlotHands));
		press('clear_selection');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(HANDS);

		search('claws');
		press('select_all');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(HANDS.filter(id => id !== WEARABLE_ITEM_ID));

		search('');
		pressRail(slotName(BulkSimItemSlot.ItemSlotHandWeapon));
		press('clear_selection');
		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual(sorted([FELSTRIKER, BLACKBLADE, DRACORIAN, DEATH_GRIPS, LIONHEART]));
	});

	it('lists a worn item greyed out and deselected items unchecked', () => {
		selectDungeons();
		act(() => patchBulkState(player, { dropsExcluded: [MARK] }, ['settings']));
		openDialog();

		const worn = row(WORN_ITEM_ID)!;
		expect(within(worn).getByRole('checkbox').getAttribute('aria-disabled')).toBe('true');
		expect(within(worn).getByText('bulk_tab.drops.worn')).toBeTruthy();
		expect(box('Mark of the Dragon Lord').getAttribute('aria-checked')).toBe('false');
		expect(box('Felstriker').getAttribute('aria-checked')).toBe('true');

		fireEvent.click(worn);
		expect(bulkState(player).dropsExcluded).toEqual([MARK]);
	});

	it('marks a row of an item that binds on equip with the BoE pill', () => {
		selectDungeons();
		openDialog();

		expect(within(row(WEARABLE_ITEM_ID)!).getByTestId('drops-item-boe').textContent).toBe('bulk_tab.drops.results.boe');
		expect(within(row(FELSTRIKER)!).queryByTestId('drops-item-boe')).toBeNull();
	});

	it('selects a row from a press on its sources', () => {
		selectDungeons();
		openDialog();

		fireEvent.click(within(row(FELSTRIKER)!).getByText('Warp Splinter'));

		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([FELSTRIKER]);
	});

	it('lists only what the class can use, with no word of the class-only item or of a random-suffix item none of whose suffixes the database holds', () => {
		act(() => patchBulkState(player, { dropsSources: [key(BOTANICA, SARANNIS), key(MECHANAR, IRON_HAND)] }, ['settings']));
		openDialog();

		expect(sorted(rowIds())).toEqual([FELSTRIKER, BLACKBLADE, DRACORIAN]);
		expect(screen.queryByText('Robe of the Archmage')).toBeNull();
		expect(screen.queryByText('Cloak of the Eagle')).toBeNull();
	});

	it('rebuilds the list when the phase, the race or the gear changes', () => {
		selectDungeons();
		openDialog();
		expect(row(ALLIANCE_ITEM_ID)).toBeTruthy();
		expect(within(row(WEARABLE_ITEM_ID)!).getByRole('checkbox').getAttribute('aria-disabled')).not.toBe('true');

		// Orc is Horde: the Alliance-only item leaves.
		act(() => patchKeyed(player.sim.store, 'players', player.storeKey, { race: Race.RaceOrc }, ['race']));
		expect(row(ALLIANCE_ITEM_ID)).toBeUndefined();
		expect(row(WEARABLE_ITEM_ID)).toBeTruthy();

		// Wearing an item greys its row out.
		worn.push(WEARABLE_ITEM_ID);
		act(() => patchKeyed(player.sim.store, 'players', player.storeKey, {}, ['gear']));
		expect(within(row(WEARABLE_ITEM_ID)!).getByRole('checkbox').getAttribute('aria-disabled')).toBe('true');

		// Every fixture item is above the gear picker's Max ilvl of 1 and still listed.
		const listed = rowIds();
		act(() => patchSlice(player.sim.store, 'sim', { filters: DatabaseFilters.create({ maxIlvl: 1 }) }));
		act(() => patchKeyed(player.sim.store, 'players', player.storeKey, {}, ['gear']));
		expect(rowIds()).toEqual(listed);

		// Every fixture item is of phase 1.
		act(() => patchSlice(player.sim.store, 'sim', { phase: 0 }));
		expect(rows()).toHaveLength(0);
	});

	it('stores one deselected row and selects it again', () => {
		selectDungeons();
		openDialog();

		fireEvent.click(box('Reiver Claws'));

		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([WEARABLE_ITEM_ID]);
		expect(box('Reiver Claws').getAttribute('aria-checked')).toBe('false');

		fireEvent.click(box('Reiver Claws'));

		expect(loadStoredBulkDropsSettings(player)?.dropsExcluded).toEqual([]);
	});
});

describe('DropsSetup by source below md', () => {
	it('opens a dungeon from the chip row, and a boss from the row of its bosses under it', () => {
		selectDungeons();
		openDialog();
		group('by_source');
		atWidth('phone');

		expect(rail()).toEqual([`${SETUP}.all7/7`, 'The Botanica5/5', 'The Mechanar3/3']);
		expect(screen.queryByTestId('drops-items-subrail')).toBeNull();

		pressRail('The Mechanar');

		expect(openEntry()).toBe('The Mechanar3/3');
		expect(subrail()).toEqual([`${SETUP}.all_of name=The Mechanar3/3`, 'Gatewatcher Iron-Hand2/2', 'Pathaleon the Calculator1/1']);
		expect(sorted(rowIds())).toEqual([FELSTRIKER, DRACORIAN, DEATH_GRIPS]);

		fireEvent.click(within(screen.getByTestId('drops-items-subrail')).getByRole('button', { name: /^Gatewatcher Iron-Hand/ }));

		expect(sorted(rowIds())).toEqual([FELSTRIKER, DRACORIAN]);
		expect(subrail()).toHaveLength(3);
	});

	it('steps the chip row on from a boss opened in the row of its bosses', () => {
		selectDungeons();
		openDialog();
		group('by_source');
		atWidth('phone');
		pressRail('The Mechanar');
		fireEvent.click(within(screen.getByTestId('drops-items-subrail')).getByRole('button', { name: /^Gatewatcher Iron-Hand/ }));

		fireEvent.keyDown(dialog(), { key: 'ArrowUp' });

		expect(openEntry()).toBe('The Mechanar3/3');
	});
});
