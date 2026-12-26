import { Faction, ItemQuality, Profession } from '@generated/proto/common';
import { DungeonDifficulty, PvpSource, RepFaction, RepLevel, UIItem as Item, UIItem_FactionRestriction } from '@generated/proto/ui';
import { ActionId } from '@sim/proto/action_id';
import { difficultyNames, professionNames, REP_FACTION_NAMES, REP_FACTION_QUARTERMASTERS, REP_LEVEL_NAMES } from '@sim/proto/names';
import type { Sim } from '@sim/sim';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from '@ui-kit/Dialog';
import { describe, expect, it, vi } from 'vitest';

import { ItemListRowView } from './ItemListRow';
import { ItemSource } from './ItemSource';

// A TBC faction whose quartermaster is known. Named here rather than read out of the shared tables
// so the rep case still asserts the wiring while `@sim/proto/names` is being ported.
const REP_FACTION = RepFaction.RepFactionTheConsortium;

interface DbStub {
	zones?: Record<number, { id: number; name: string }>;
	npcs?: Record<number, { id: number; name: string }>;
}

const sim = ({ zones = {}, npcs = {} }: DbStub = {}) =>
	({
		db: {
			getZone: (id: number) => zones[id] ?? null,
			getNpc: (id: number) => npcs[id] ?? null,
		},
	}) as unknown as Sim;

const mount = (item: Item, dbStub: DbStub = {}) => render(<ItemSource item={item} sim={sim(dbStub)} />);

const pvp = (fields: Partial<PvpSource>) => ({ source: { oneofKind: 'pvp' as const, pvp: PvpSource.create(fields) } });
const vendor = (npcId: number, npcName: string) => ({
	source: { oneofKind: 'soldBy' as const, soldBy: { npcId, npcName, zoneId: 0, faction: Faction.Unknown } },
});

describe('ItemSource', () => {
	it('links to the world drop page for an item with random suffix options and no sources', () => {
		const item = Item.create({ id: 100, sources: [], randomSuffixOptions: [1] });
		const { container, getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(`${ActionId.makeItemUrl(100)}#dropped-by`);
		expect(container.textContent).toBe('common.sources.world_drop');
	});

	it.each([
		['the season of arena gear', { season: 2 }, 'common.sources.arena_seasoncommon.sources.pvp'],
		['a season’s honor gear', { season: 3, honorGear: true }, 'common.sources.season_honor_gearcommon.sources.pvp'],
		['honor gear of no season', { honorGear: true }, 'common.sources.honor_gearcommon.sources.pvp'],
		['level 60 rank gear as PVP alone', {}, 'common.sources.pvp'],
	])('names %s, linked to the item page', (_case, fields, text) => {
		const { container, getByRole } = mount(Item.create({ id: 200, sources: [pvp(fields)] }));

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeItemUrl(200));
		expect(container.textContent).toBe(text);
	});

	it('shows arena gear by its season with the vendors behind +N', () => {
		const { container, getByTestId } = mount(Item.create({ id: 201, sources: [vendor(5, 'Aldraan'), pvp({ season: 4 })] }));

		expect(container.textContent).toContain('common.sources.arena_seasoncommon.sources.pvp');
		expect(getByTestId('item-source-more').textContent).toBe('+1');
	});

	it('renders nothing for a plain item with no sources, no suffixes, and no pvp name', () => {
		const item = Item.create({ id: 300, name: 'Plain Sword', sources: [], randomSuffixOptions: [] });
		const { container } = mount(item);

		expect(container.innerHTML).toBe('');
	});

	it('links to the crafting spell for a crafted source with a spell id', () => {
		const item = Item.create({
			id: 400,
			sources: [{ source: { oneofKind: 'crafted', crafted: { profession: Profession.Blacksmithing, spellId: 5000 } } }],
		});
		const { container, getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeSpellUrl(5000));
		expect(container.textContent).toBe(professionNames.get(Profession.Blacksmithing));
	});

	it('links to the item page for a crafted source without a spell id', () => {
		const item = Item.create({
			id: 401,
			sources: [{ source: { oneofKind: 'crafted', crafted: { profession: Profession.Tailoring, spellId: 0 } } }],
		});
		const { getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeItemUrl(401));
	});

	it('renders nothing and logs an error when the drop source zone is unknown', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const item = Item.create({
			id: 500,
			sources: [{ source: { oneofKind: 'drop', drop: { zoneId: 1, npcId: 1, difficulty: 0, otherName: '', category: '' } } }],
		});
		const { container } = mount(item, { zones: {}, npcs: {} });

		expect(container.innerHTML).toBe('');
		expect(errorSpy).toHaveBeenCalled();
		errorSpy.mockRestore();
	});

	it('links to the npc for a drop source with a known npc, showing zone, difficulty, and npc name', () => {
		const item = Item.create({
			id: 600,
			sources: [
				{
					source: {
						oneofKind: 'drop',
						drop: { zoneId: 10, npcId: 20, difficulty: DungeonDifficulty.DifficultyRaid10H, otherName: '', category: 'Hard Mode' },
					},
				},
			],
		});
		const { container, getByRole } = mount(item, { zones: { 10: { id: 10, name: 'Icecrown Citadel' } }, npcs: { 20: { id: 20, name: 'The Lich King' } } });

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeNpcUrl(20));
		expect(container.textContent).toBe(`Icecrown Citadel (${difficultyNames.get(DungeonDifficulty.DifficultyRaid10H)})The Lich King - Hard Mode`);
	});

	it('shows an open world drop with no difficulty', () => {
		const item = Item.create({
			id: 603,
			sources: [
				{
					source: {
						oneofKind: 'drop',
						drop: { zoneId: 13, npcId: 21, difficulty: DungeonDifficulty.DifficultyUnknown, otherName: '', category: '' },
					},
				},
			],
		});
		const { container } = mount(item, { zones: { 13: { id: 13, name: 'Shadowmoon Valley' } }, npcs: { 21: { id: 21, name: 'Doomwalker' } } });

		expect(container.textContent).toBe('Shadowmoon ValleyDoomwalker');
	});

	it('names a drop with no zone and links to the item, logging nothing', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const item = Item.create({
			id: 604,
			sources: [{ source: { oneofKind: 'drop', drop: { zoneId: 0, npcId: 0, difficulty: 0, otherName: 'World Drop', category: '' } } }],
		});
		const { container, getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(`${ActionId.makeItemUrl(604)}#dropped-by`);
		expect(container.textContent).toBe('World Drop');
		expect(errorSpy).not.toHaveBeenCalled();
		errorSpy.mockRestore();
	});

	it('links to the zone for a drop source with no npc but another name', () => {
		const item = Item.create({
			id: 601,
			sources: [{ source: { oneofKind: 'drop', drop: { zoneId: 11, npcId: 0, difficulty: 0, otherName: 'Trash', category: '' } } }],
		});
		const { container, getByRole } = mount(item, { zones: { 11: { id: 11, name: 'Deadwind Pass' } } });

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeZoneUrl(11));
		expect(container.textContent).toBe('Deadwind PassTrash');
	});

	it('links to the zone for a drop source with neither npc nor other name', () => {
		const item = Item.create({
			id: 602,
			sources: [{ source: { oneofKind: 'drop', drop: { zoneId: 12, npcId: 0, difficulty: 0, otherName: '', category: '' } } }],
		});
		const { container, getByRole } = mount(item, { zones: { 12: { id: 12, name: 'Stranglethorn Vale' } } });

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeZoneUrl(12));
		expect(container.textContent).toBe('Stranglethorn Vale');
	});

	it('shows an alliance icon for a quest available only to alliance', () => {
		const item = Item.create({
			id: 700,
			factionRestriction: UIItem_FactionRestriction.ALLIANCE_ONLY,
			sources: [{ source: { oneofKind: 'quest', quest: { id: 1, name: 'A Call to Arms', faction: Faction.Unknown, zoneId: 0 } } }],
		});
		const { getByRole, getByAltText } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeQuestUrl(1));
		expect(getByAltText('').getAttribute('src')).toBe('/tbc/assets/img/alliance.png');
	});

	it('shows a horde icon for a quest available only to horde', () => {
		const item = Item.create({
			id: 701,
			factionRestriction: UIItem_FactionRestriction.HORDE_ONLY,
			sources: [{ source: { oneofKind: 'quest', quest: { id: 2, name: 'For the Horde', faction: Faction.Unknown, zoneId: 0 } } }],
		});
		const { getByAltText } = mount(item);

		expect(getByAltText('').getAttribute('src')).toBe('/tbc/assets/img/horde.png');
	});

	it('shows no faction icon for a quest with no faction restriction', () => {
		const item = Item.create({
			id: 702,
			factionRestriction: UIItem_FactionRestriction.UNSPECIFIED,
			sources: [{ source: { oneofKind: 'quest', quest: { id: 3, name: 'Neutral Ground', faction: Faction.Unknown, zoneId: 0 } } }],
		});
		const { container, queryByRole } = mount(item);

		expect(queryByRole('img')).toBeNull();
		expect(container.textContent).toBe('common.sources.questNeutral Ground');
	});

	it('finds and renders a rep source even ahead of a vendor listed before it', () => {
		const item = Item.create({
			id: 800,
			sources: [
				{ source: { oneofKind: 'soldBy', soldBy: { npcId: 1, npcName: 'Ignored Vendor', zoneId: 0, faction: Faction.Unknown } } },
				{ source: { oneofKind: 'rep', rep: { repFactionId: REP_FACTION, repLevel: RepLevel.RepLevelRevered, factionId: 0 } } },
			],
		});
		const { getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeNpcUrl(REP_FACTION_QUARTERMASTERS[REP_FACTION]));
		expect(getByRole('link').querySelectorAll('span:not(.ui-item-source-break)')).toHaveLength(2);
		expect(getByRole('link').textContent).toBe(`${REP_FACTION_NAMES[REP_FACTION]}${REP_LEVEL_NAMES[RepLevel.RepLevelRevered]}`);
	});

	it('links to the vendor for a soldBy source', () => {
		const item = Item.create({
			id: 900,
			sources: [{ source: { oneofKind: 'soldBy', soldBy: { npcId: 5, npcName: "Sha'tari Quartermaster", zoneId: 0, faction: Faction.Unknown } } }],
		});
		const { container, getByRole } = mount(item);

		expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeNpcUrl(5));
		expect(container.textContent).toBe(`common.sources.sold_by${"Sha'tari Quartermaster"}`);
	});

	it('opens external links in a new tab, with noopener and noreferrer', () => {
		const item = Item.create({ id: 1000, sources: [], randomSuffixOptions: [1] });
		const { getByRole } = mount(item);

		expect(getByRole('link').getAttribute('target')).toBe('_blank');
		expect(getByRole('link').getAttribute('rel')!.split(/\s+/)).toEqual(expect.arrayContaining(['noopener', 'noreferrer']));
	});

	it('opts every source anchor out of the wowhead link icon', () => {
		const item = Item.create({ id: 100, sources: [], randomSuffixOptions: [1] });
		const { getByRole } = mount(item);

		expect(getByRole('link').getAttribute('data-whtticon')).toBe('false');
	});

	const quest = (id: number, name: string, faction: Faction) => ({ source: { oneofKind: 'quest' as const, quest: { id, name, faction, zoneId: 0 } } });
	const rep = { source: { oneofKind: 'rep' as const, rep: { repFactionId: REP_FACTION, repLevel: RepLevel.RepLevelRevered, factionId: 0 } } };

	it('shows the first source by kind and lists the others behind +N', async () => {
		const item = Item.create({ id: 1100, sources: [vendor(5, 'Aldraan'), rep, quest(7, 'Rise, Overseer!', Faction.Unknown)] });
		const { getByTestId } = mount(item);

		expect(getByTestId('item-source-more').textContent).toBe('+2');
		fireEvent.keyUp(getByTestId('item-source-more'), { key: 'Tab' });
		const list = await screen.findByRole('list');
		expect([...list.querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual([
			ActionId.makeNpcUrl(REP_FACTION_QUARTERMASTERS[REP_FACTION]),
			ActionId.makeNpcUrl(5),
		]);
	});

	it("leaves out the other side's quest, and keeps it when the item has no other source", () => {
		const both = Item.create({ id: 1101, sources: [quest(1, 'For the Horde', Faction.Horde), quest(2, 'For the Alliance', Faction.Alliance)] });
		const { container, queryByTestId, unmount } = render(<ItemSource item={both} sim={sim()} faction={Faction.Alliance} />);
		expect(container.textContent).toBe('common.sources.questFor the Alliance');
		expect(queryByTestId('item-source-more')).toBeNull();
		unmount();

		const hordeOnly = Item.create({ id: 1102, sources: [quest(1, 'For the Horde', Faction.Horde)] });
		expect(render(<ItemSource item={hordeOnly} sim={sim()} faction={Faction.Alliance} />).container.textContent).toBe('common.sources.questFor the Horde');
	});

	it("leaves out the other side's rank gear", () => {
		const item = Item.create({ id: 1104, sources: [pvp({ faction: Faction.Horde }), pvp({ honorGear: true, faction: Faction.Alliance })] });
		const { container, queryByTestId } = render(<ItemSource item={item} sim={sim()} faction={Faction.Alliance} />);
		expect(container.textContent).toBe('common.sources.honor_gearcommon.sources.pvp');
		expect(queryByTestId('item-source-more')).toBeNull();
	});

	it('shows an entry the database repeats once', () => {
		const item = Item.create({ id: 1103, sources: [vendor(5, 'Aldraan'), vendor(5, 'Aldraan')] });
		const { queryByTestId, getAllByRole } = mount(item);

		expect(getAllByRole('link')).toHaveLength(1);
		expect(queryByTestId('item-source-more')).toBeNull();
	});

	describe('trainers', () => {
		const trainer = (npcId: number, npcName: string, faction = Faction.Unknown) => ({
			source: { oneofKind: 'trainer' as const, trainer: { npcId, npcName, zoneId: 0, faction, spellId: 27899 } },
		});
		const johan = trainer(18753, 'Johan Barnes', Faction.Alliance);
		const felannia = trainer(18773, 'Felannia', Faction.Horde);
		const show = (sources: Item['sources'], faction?: Faction) => render(<ItemSource item={{ id: 0, sources }} sim={sim()} faction={faction} />);

		it('names the one trainer and links to its page', () => {
			const { getByRole } = show([johan]);

			expect(getByRole('link').textContent).toBe('common.sources.trainerJohan Barnes');
			expect(getByRole('link').getAttribute('href')).toBe(ActionId.makeNpcUrl(18753));
		});

		it('reads several trainers as one source linked to the list on the spell page, uncounted', () => {
			const { getByRole, queryByRole, container } = show([johan, felannia]);

			expect(container.textContent).toBe('common.sources.trainers');
			expect(getByRole('link').getAttribute('href')).toBe(`${ActionId.makeSpellUrl(27899)}#taught-by-npc`);
			expect(queryByRole('button')).toBeNull();
		});

		it('names the one trainer of the character side', () => {
			expect(show([johan, felannia], Faction.Horde).container.textContent).toBe('common.sources.trainerFelannia');
		});
	});

	describe('the other sources', () => {
		const drop = (npcId: number) => ({ source: { oneofKind: 'drop', drop: { zoneId: 28, npcId, difficulty: 0, otherName: '', category: '' } } }) as const;
		const quest = { source: { oneofKind: 'quest', quest: { id: 7, name: 'Bounty', faction: 0, zoneId: 0 } } } as const;
		const db: DbStub = { zones: { 28: { id: 28, name: 'Hellfire Peninsula' } }, npcs: { 4494: { id: 4494, name: 'Bonechewer Hungerer' } } };
		const threeSources = () => Item.create({ id: 900, sources: [vendor(5, 'Quartermaster'), quest, drop(4494)] });
		// A list row renders the source twice, under the name for a narrow list and in its column; either count opens the list.
		const moreButton = () => screen.getAllByRole('button', { name: 'gear_tab.gear_picker.more_sources' })[0];
		const openList = () => {
			fireEvent.click(moreButton());
			return screen.findByTestId('sim-popover-popup');
		};
		const listGone = () => waitFor(() => expect(screen.queryByTestId('sim-popover-popup')).toBeNull());

		it('builds the list of others only when it is shown', async () => {
			const getNpc = vi.fn((id: number) => ({ id, name: `Npc ${id}` }));
			const stub = { db: { getZone: () => ({ id: 28, name: 'Hellfire Peninsula' }), getNpc } } as unknown as Sim;
			render(<ItemSource item={Item.create({ id: 904, sources: [drop(1), drop(2)] })} sim={stub} />);
			expect(getNpc.mock.calls.map(([id]) => id)).not.toContain(2);

			await openList();
			expect(getNpc.mock.calls.map(([id]) => id)).toContain(2);
		});

		it('counts only the sources it can name', () => {
			const unknownZone = { source: { oneofKind: 'drop', drop: { zoneId: 1, npcId: 1, difficulty: 0, otherName: '', category: '' } } } as const;
			const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
			mount(Item.create({ id: 902, sources: [unknownZone, vendor(5, 'Quartermaster')] }));

			expect(screen.getByRole('link').getAttribute('href')).toBe(ActionId.makeNpcUrl(5));
			expect(screen.queryByRole('button')).toBeNull();
			expect(errorSpy).toHaveBeenCalled();
			errorSpy.mockRestore();
		});

		it('lists the others in the same kind order, each with its own link and the text the cell gives it', async () => {
			mount(threeSources(), db);
			const links = within(await openList()).getAllByRole('link');

			expect(links.map(link => link.getAttribute('href'))).toEqual([ActionId.makeQuestUrl(7), ActionId.makeNpcUrl(5)]);
			expect(links.map(link => link.textContent)).toEqual(['common.sources.questBounty', 'common.sources.sold_byQuartermaster']);
		});

		it('shows the list when Tab reaches the count, on a real button', async () => {
			mount(threeSources(), db);
			expect(moreButton().tagName).toBe('BUTTON');

			await userEvent.tab();
			expect(document.activeElement).toBe(screen.getByRole('link'));
			expect(screen.queryByTestId('sim-popover-popup')).toBeNull();

			await userEvent.tab();
			expect(document.activeElement).toBe(moreButton());
			expect(await screen.findByTestId('sim-popover-popup')).toBeTruthy();
		});

		it('opens the list on a press that focuses the count first, as a tap does, and closes it on a second press', async () => {
			mount(threeSources(), db);

			moreButton().focus();
			await openList();

			fireEvent.click(moreButton());
			await listGone();
		});

		it('leaves an open list alone on a mouse click', async () => {
			mount(threeSources(), db);
			await openList();

			fireEvent(moreButton(), new PointerEvent('click', { bubbles: true, cancelable: true, pointerType: 'mouse' }));

			expect(screen.getByTestId('sim-popover-popup').hasAttribute('data-open')).toBe(true);
		});

		it.each([
			['the count', () => moreButton()],
			['elsewhere in the dialog', () => screen.getByRole('textbox')],
		])('closes only the list on Escape, with focus on %s', async (_, focused) => {
			const onOpenChange = vi.fn();
			render(
				<Dialog open onOpenChange={onOpenChange}>
					<input aria-label="Search" />
					<ItemSource item={threeSources()} sim={sim(db)} />
				</Dialog>,
			);
			await openList();

			fireEvent.keyDown(focused(), { key: 'Escape' });
			await listGone();
			expect(onOpenChange).not.toHaveBeenCalled();

			fireEvent.keyDown(focused(), { key: 'Escape' });
			expect(onOpenChange).toHaveBeenCalledOnce();
		});

		it('equips nothing on a press of the count or a link in the list, and opens no row link', async () => {
			const onEquip = vi.fn();
			render(
				<div data-testid="row">
					<ItemListRowView
						name="Mongoose"
						quality={ItemQuality.ItemQualityUncommon}
						nameDescription=""
						iconUrl="icon.jpg"
						href="https://example.com/item"
						active={false}
						onEquip={onEquip}
						source={<ItemSource item={threeSources()} sim={sim(db)} />}
						favourited={false}
						favouriteTooltipId="favourite"
						onToggleFavourite={vi.fn()}
					/>
				</div>,
			);

			const list = await openList();
			fireEvent.click(within(list).getAllByRole('link')[0]);
			fireEvent.click(moreButton());

			expect(onEquip).not.toHaveBeenCalled();

			fireEvent.click(screen.getByTestId('selector-modal-list-item-row-link'));
			expect(onEquip).toHaveBeenCalledOnce();
		});
	});
});
