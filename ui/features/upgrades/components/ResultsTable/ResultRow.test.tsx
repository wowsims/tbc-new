import { itemsTabData } from '@features/gear/model/item_data';
import type { GearData } from '@features/gear/types';
import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { ItemQuality } from '@generated/proto/common';
import { DungeonDifficulty, UIItem } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { ActionId } from '@sim/proto/action_id';
import { fakeHost } from '@sim/testing';
import { render, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { RankedItem } from '../../model/engine/rank';
import { fixtureRow, RANKING_FIXTURE } from '../../testing/ranking_fixture';

vi.mock('../RowToggles', () => ({ FavoriteToggle: () => <span data-testid="favorite-stub" />, BatchToggle: () => <span data-testid="batch-stub" /> }));
vi.mock('@ui-kit/hooks/useActionId', async () => {
	const { ActionId: Id } = await import('@sim/proto/action_id');
	return {
		useActionId: (actionId: { itemId: number; randomSuffixId: number }) => ({
			iconUrl: '',
			name: '',
			href: actionId.itemId ? Id.makeItemUrl(actionId.itemId, actionId.randomSuffixId) : '',
			ready: true,
		}),
	};
});
vi.mock('../../model/engine/items', async importOriginal => ({
	...(await importOriginal<typeof import('../../model/engine/items')>()),
	getItem: (itemId: number) =>
		itemId === 31034 || itemId === 31044 ? { setId: 676, setName: 'Thunderheart Harness' } : itemId === 0 ? undefined : { setId: null, setName: null },
}));

const { ResultRow } = await import('./ResultRow');
type RowContext = import('./ResultRow').RowContext;

loadEnglishBundles({ character: true });

const ITEMS: Record<number, UIItem> = {
	32332: UIItem.create({ id: 32332, name: 'Torch of the Damned', quality: ItemQuality.ItemQualityEpic }),
	30882: UIItem.create({ id: 30882, name: 'Blade of Infamy', quality: ItemQuality.ItemQualityEpic }),
};
const CONTEXT: RowContext = {
	itemOf: itemId => ITEMS[itemId],
	sim: fakeHost().sim,
	rankingContext: { ranking: RANKING_FIXTURE, specId: 'ret' },
	gearSetBadgesOf: () => [],
	bisHeadingsOf: () => [],
};

const renderRow = (row: RankedItem, context: RowContext = CONTEXT, { notUpgrade = false } = {}) => {
	const { container } = render(
		<table>
			<tbody>
				<ResultRow row={row} position={3} context={context} notUpgrade={notUpgrade} />
			</tbody>
		</table>,
	);
	const tr = container.querySelector('tr');
	if (!tr) throw new Error('no row rendered');
	return tr;
};

const testIdText = (tr: HTMLElement, testId: string) =>
	within(tr)
		.queryAllByTestId(testId)
		.map(el => el.textContent);

describe('ResultRow', () => {
	it('shows its place, the item, DPS change, slot and source, then two cells for the row toggles', () => {
		const tr = renderRow(fixtureRow(0));
		const cells = within(tr).getAllByRole('cell');
		expect(cells.map(cell => cell.textContent)).toEqual([
			'3',
			'Torch of the DamnedBiS',
			'+45.7',
			'Main Hand',
			'Black Temple · Reliquary of the Lost',
			'',
			'',
		]);
		expect(within(tr).getByTestId('upgrades-delta-cell')).toBe(cells[2]);
		expect(cells[5]?.querySelector('[data-testid="favorite-stub"]')).not.toBeNull();
		expect(cells[6]?.querySelector('[data-testid="batch-stub"]')).not.toBeNull();
		expect(tr.dataset.itemId).toBe('32332');
		expect(tr.dataset.testid).toBe('upgrades-result-row');
	});

	it('names only a shown source of a row from two raids while Filter by source hides the other', () => {
		const HYJAL = 3606;
		const BLACK_TEMPLE = 3959;
		const drop = (zoneId: number) => ({
			source: { oneofKind: 'drop' as const, drop: { zoneId, npcId: 0, difficulty: DungeonDifficulty.DifficultyNormal, otherName: '', category: '' } },
		});
		const choker = UIItem.create({ id: 32591, sources: [drop(HYJAL), drop(BLACK_TEMPLE)] });
		const hyjal = { kind: 'raid', zone: 'Hyjal Summit' } as const;
		const row: RankedItem = { ...fixtureRow(0), itemId: 32591, source: hyjal, sources: [hyjal, { kind: 'raid', zone: 'Black Temple' }] };
		const { sim } = fakeHost({
			sim: {
				db: {
					getZone: (id: number) => ({ [HYJAL]: { id, name: 'Hyjal Summit' }, [BLACK_TEMPLE]: { id, name: 'Black Temple' } })[id] ?? null,
					getNpc: () => null,
				},
			},
		});
		const sourceCell = (hiddenSources?: readonly string[]) => {
			const tr = renderRow(row, { ...CONTEXT, itemOf: () => choker, sim, hiddenSources });
			return within(tr).getAllByRole('cell')[4]!;
		};

		expect(within(sourceCell()).getByRole('link').textContent).toBe('Hyjal Summit');
		for (const [hidden, shown] of [
			[['Hyjal Summit'], 'Black Temple'],
			[['Black Temple'], 'Hyjal Summit'],
		] as const) {
			const cell = sourceCell(hidden);
			expect(cell.textContent).toBe(shown);
			expect(cell.querySelector('small')?.textContent).toBe(shown);
			expect(within(cell).queryByRole('link')).toBeNull();
		}
		expect(within(sourceCell(['Karazhan'])).getByRole('link').textContent).toBe('Hyjal Summit');
	});

	it('names the boss of an npc whose name overran its AtlasLoot key, and keeps a real name with quotes', () => {
		const DIRE_MAUL = 2557;
		const ISALIEN = 16097;
		const ERIC = 6907;
		const names: Record<number, string> = { [ISALIEN]: 'Isalien"].." - "..format(AL["Tier %s Sets', [ERIC]: 'Eric "The Swift"' };
		const { sim } = fakeHost({
			sim: {
				db: {
					getZone: (id: number) => (id === DIRE_MAUL ? { id, name: 'Dire Maul' } : null),
					getNpc: (id: number) => (names[id] ? { id, name: names[id] } : null),
				},
			},
		});
		const sourceCell = (npcId: number) => {
			const libram = UIItem.create({
				id: 22401,
				sources: [
					{
						source: {
							oneofKind: 'drop',
							drop: { zoneId: DIRE_MAUL, npcId, difficulty: DungeonDifficulty.DifficultyNormal, otherName: '', category: '' },
						},
					},
				],
			});
			return within(renderRow(fixtureRow(0), { ...CONTEXT, itemOf: () => libram, sim })).getAllByRole('cell')[4]!;
		};

		const overrun = sourceCell(ISALIEN);
		const overrunLink = within(overrun).getByRole('link');
		expect(overrunLink.textContent).toBe('Dire Maul\u00a0(N)Isalien');
		expect(overrunLink.getAttribute('href')).toBe(ActionId.makeNpcUrl(ISALIEN));
		expect(overrun.textContent).not.toMatch(/["[\]]/);

		const real = within(sourceCell(ERIC)).getByRole('link');
		expect(real.textContent).toBe('Dire Maul\u00a0(N)Eric "The Swift"');
		expect(real.getAttribute('href')).toBe(ActionId.makeNpcUrl(ERIC));
	});

	it('shows the engine’s label as plain text when the site has no source to link', () => {
		const tr = renderRow(fixtureRow(0));
		expect(within(tr).queryByRole('link', { name: /Black Temple/ })).toBeNull();
		expect(within(tr).getByText('Black Temple · Reliquary of the Lost').tagName).toBe('SMALL');
	});

	const token = {
		kind: 'token',
		zone: 'Black Temple',
		boss: 'The Illidari Council',
		token: 'Leggings of the Forgotten Protector',
	} as const;

	it('names a tier token’s boss, a reputation’s standing and a PvP item’s currency in the plain text', () => {
		const sourceText = (source: RankedItem['source']) => {
			const { sources: _, ...row } = { ...fixtureRow(0), source };
			const tr = renderRow(row, { ...CONTEXT, itemOf: () => undefined });
			return within(tr).getAllByRole('cell')[4]!.querySelector('small')?.textContent;
		};
		expect(sourceText(token)).toBe('Black Temple\u00a0(N) · The Illidari Council');
		expect(sourceText({ kind: 'rep', faction: 'The Scale of the Sands', standing: 'Revered' })).toBe('The Scale of the Sands · Revered');
		expect(sourceText({ kind: 'pvp', via: 'arena' })).toBe('PvP vendor · Arena');
	});

	it('names only the shown zone of a two-zone token row while Filter by source hides the other', () => {
		const hyjal = { kind: 'raid', zone: 'Hyjal Summit', boss: 'Archimonde' } as const;
		const row: RankedItem = { ...fixtureRow(0), source: token, sources: [token, hyjal] };
		const cell = within(renderRow(row, { ...CONTEXT, itemOf: () => undefined, hiddenSources: ['Black Temple'] })).getAllByRole('cell')[4]!;
		expect(cell.textContent).toBe('Hyjal Summit · Archimonde');
	});

	it('names a random-suffix row with its suffix and links it to that suffix on wowhead, as the gear picker does', () => {
		const OF_THE_TIGER = -14;
		const row: RankedItem = { ...fixtureRow(0), itemId: 30687, name: "Ravager's Bracers of the Tiger", randomSuffix: OF_THE_TIGER };
		const name = within(renderRow(row, { ...CONTEXT, itemOf: () => undefined })).getByTestId('upgrades-item-name');
		expect(name.textContent).toBe("Ravager's Bracers of the Tiger");
		expect(name.getAttribute('href')).toBe(ActionId.makeItemUrl(30687, OF_THE_TIGER));
		expect(new URL(name.getAttribute('href')!).searchParams.get('rand')).toBe(String(OF_THE_TIGER));
	});

	it('colors the item name by its quality', () => {
		const name = within(renderRow(fixtureRow(0))).getByTestId('upgrades-item-name');
		expect(name.classList.contains('text-quality-epic')).toBe(true);
	});

	const ringStep = (id: number, ilvl: number) =>
		UIItem.create({ id, name: 'Band of Eternity', quality: ItemQuality.ItemQualityEpic, scalingOptions: { 0: { ilvl, stats: {} } } });
	const RINGS: Record<number, UIItem> = { 29299: ringStep(29299, 136), 29300: ringStep(29300, 135) };
	const RING_CONTEXT: RowContext = { ...CONTEXT, itemOf: itemId => RINGS[itemId] };
	const ringRow = (itemId: number): RankedItem => ({ ...fixtureRow(1), itemId, name: 'Band of Eternity' });
	const pickerGearData: GearData = { equipItem: () => undefined, getEquippedItem: () => null, subscribe: () => () => undefined };

	it('shows the item level after the name, as the gear picker reads it, so two steps of one ring chain differ', () => {
		const ids = [29299, 29300];
		const lines = ids.map(id => {
			const tr = renderRow(ringRow(id), RING_CONTEXT);
			const name = within(tr).getByTestId('upgrades-item-name');
			const ilvl = within(tr).getByTestId('upgrades-item-ilvl');
			expect(name.contains(ilvl)).toBe(false);
			expect(name.compareDocumentPosition(ilvl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
			return ilvl.textContent;
		});
		expect(lines).toEqual(['ILvl 136', 'ILvl 135']);
		const heading = i18n.t('gear_tab.gear_picker.table_headers.ilvl');
		const pickerRows = itemsTabData(
			pickerGearData,
			ids.map(id => RINGS[id]!),
		);
		expect(lines).toEqual(pickerRows.map(picked => `${heading} ${picked.ilvl}`));
	});

	it('shows the item level beside the BiS badge, the owned note and the not-an-upgrade note', () => {
		const row = { ...ringRow(29299), bisTags: ['BiS'] as RankedItem['bisTags'], owned: true };
		const ilvl = within(renderRow(row, RING_CONTEXT, { notUpgrade: true })).getByTestId('upgrades-item-ilvl');
		expect(ilvl.parentElement?.textContent).toBe('ILvl 136BiS(Owned)(Not an upgrade)');
	});

	it('shows no item-level line for an item the site’s database lacks or gives no level', () => {
		expect(within(renderRow(fixtureRow(0), { ...CONTEXT, itemOf: () => undefined })).queryByTestId('upgrades-item-ilvl')).toBeNull();
		expect(within(renderRow(fixtureRow(1))).queryByTestId('upgrades-item-ilvl')).toBeNull();
	});

	it('marks a worn row and says it is owned', () => {
		const worn = renderRow(fixtureRow(7));
		expect(worn.dataset.worn).toBe('true');
		expect(worn.textContent).toContain('(Owned)');

		const notWorn = renderRow(fixtureRow(0));
		expect(notWorn.dataset.worn).toBeUndefined();
	});

	it('names the worn item a two-item swap removes', () => {
		expect(testIdText(renderRow(fixtureRow(8)), 'upgrades-removed-items')).toEqual(['removes worn Blade of Infamy (Off Hand)']);
		expect(testIdText(renderRow(fixtureRow(0)), 'upgrades-removed-items')).toEqual([]);
	});

	it('hints at set detail on a row whose swap breaks a measured bonus, and on no other', () => {
		expect(testIdText(renderRow(fixtureRow(10)), 'upgrades-set-bonus')).toEqual(['set detail']);
		expect(testIdText(renderRow(fixtureRow(0)), 'upgrades-set-bonus')).toEqual([]);
	});

	it('hints at set detail on a non-set row whose own swap breaks a worn bonus, from the gear the ranking was measured on', () => {
		const worn = [8345, 30017, 30055, 29994, 30101, 29966, 31034, 30106, 31044, 28545, 29997, 30052, 30627, 29383, 32014, 0, 32387];
		const legs: RankedItem = { ...fixtureRow(0), itemId: 30900, name: 'Bow-stitched Leggings', slot: 'legs', deltaDps: -94.1, deltaPct: -3.8 };
		const ranking = { ...RANKING_FIXTURE, brokenSetValues: [{ setId: 676, setName: 'Thunderheart Harness', threshold: 2, dps: 106.24, se: 2 }] };

		expect(testIdText(renderRow(legs, { ...CONTEXT, rankingContext: { ranking, wornItemIds: worn, specId: 'feral' } }), 'upgrades-set-bonus')).toEqual([
			'set detail',
		]);
		expect(testIdText(renderRow(legs, { ...CONTEXT, rankingContext: { ranking, specId: 'feral' } }), 'upgrades-set-bonus')).toEqual([]);
	});

	it('shows a figure with nothing to itemize as plain text, not a button', () => {
		expect(within(renderRow(fixtureRow(0))).queryByRole('button', { name: '+45.7' })).toBeNull();
	});

	it('shows a figure just below the cutoff one tenth under the cutoff', () => {
		const tr = renderRow({ ...fixtureRow(0), deltaDps: 2.96, belowCutoff: true });
		expect(within(tr).getByTestId('upgrades-delta-cell').textContent).toMatch(/^\+2\.9/);
	});

	it('keeps a Set potential figure just below the cutoff under the cutoff', () => {
		const tr = renderRow(fixtureRow(0), { ...CONTEXT, dpsKey: () => 2.96 });
		expect(within(tr).getByTestId('upgrades-delta-cell').textContent).toMatch(/^\+2\.9/);
	});
});
