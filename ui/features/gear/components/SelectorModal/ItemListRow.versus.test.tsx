import { PlayerStats } from '@generated/proto/api';
import { ItemQuality, ItemSlot, MobType, Target } from '@generated/proto/common';
import { UIItem } from '@generated/proto/ui';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { Encounter } from '@sim/raid/encounter';
import type { Sim } from '@sim/sim';
import { createSimStore, PLAYER_FIELDS, seedKeyed, zeroVersions } from '@sim/state/sim_store';
import { fakeHost } from '@testing/sim/fake_host';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

import type { ItemData, ItemListType } from '../../types';
import { SelectorModalTabs } from '../../types';
import { ItemListRow } from './ItemListRow';

vi.mock('@ui-kit/hooks/useActionId', () => ({ useActionId: () => ({ iconUrl: '', name: '', href: '', ready: true }) }));
vi.mock('@features/bulk/model/gear/items', () => ({ hasBulkItem: () => false, addBulkItem: vi.fn(), removeBulkItem: vi.fn() }));
vi.mock('./ItemSource', () => ({ ItemSource: () => null }));
vi.mock('../GearPicker/ItemNoticeIcon', () => ({ ItemNoticeIcon: () => null }));

// The row with its real versus chips: a chip sits beside the row's equip link, so its click sets the targets alone.
it('sets the targets from a chip in an item row without equipping the item', () => {
	const store = createSimStore();
	const sim = { store } as { store: typeof store; encounter: Encounter };
	sim.encounter = new Encounter(sim as unknown as Sim);
	sim.encounter.setTargets([Target.create({ mobType: MobType.MobTypeMechanical })]);
	seedKeyed(store, 'players', 0, { currentStats: PlayerStats.create(), v: zeroVersions(PLAYER_FIELDS) } as never);
	const item = UIItem.create({ id: 23206, mobTypes: [MobType.MobTypeUndead] });
	const onEquip = vi.fn();
	render(
		<SimHostProvider host={fakeHost({ sim, player: { sim, storeKey: 0 } })}>
			<ItemListRow
				itemData={
					{ item, id: item.id, name: 'Mark of the Champion', quality: ItemQuality.ItemQualityEpic, onEquip } as unknown as ItemData<
						ItemListType,
						ReactNode
					>
				}
				label={SelectorModalTabs.Items}
				slot={ItemSlot.ItemSlotTrinket1}
				active={false}
				equippedEP={null}
				itemEP={0}
				favourited={false}
				favouriteTooltipId="favourite"
				compareTooltipId="compare"
				onEquip={onEquip}
				onToggleFavourite={vi.fn()}
			/>
		</SimHostProvider>,
	);
	const chip = screen.getByTestId('gear-versus-chip');
	expect(chip.closest('a, [role="button"]')).toBeNull();

	fireEvent.click(chip);
	expect(sim.encounter.getTargets()[0].mobType).toBe(MobType.MobTypeUndead);
	expect(onEquip).not.toHaveBeenCalled();
});
