import { ReforgeSettingsPanel } from '@features/reforge/components/ReforgePanel';
import { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import { BulkSimItemSlot, getBulkPlayerCanDualWield } from '@sim/bulk/utils';
import { usePlayer, useSimHost } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimReady } from '@sim/hooks/useSimReady';
import { Accordion, AccordionItem } from '@ui-kit/Accordion';
import { Button } from '@ui-kit/Button';
import { EnumPicker } from '@ui-kit/EnumPicker';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import { type ReactNode, useEffect } from 'react';

import { useBulkBuildsPlan } from '../../context/BulkBuildsContext';
import { useBulkMode } from '../../hooks/useBulkMode';
import { BULK_SETTINGS_GROUP, useBulkSettingsGroups } from '../../hooks/useBulkSettingsGroups';
import { useBulkState } from '../../hooks/useBulkState';
import { frozenItemSlot } from '../../model/gear/picker_groups';
import { setBulkFrozenItem, setBulkFrozenWeaponSlot } from '../../model/gear/settings';
import { bulkCombinationsLimit, bulkIterationsLimit } from '../../model/run/limits';
import { runBulkBatch } from '../../model/run/run';
import { bulkTopResults } from '../../model/run/top_results';
import { bulkGearIterations, canRunBatch, canRunBuildsBatch } from '../../model/selectors';
import { BulkStatConstraints } from '../BulkStatConstraints';
import { BulkTopResultsField } from './BulkTopResultsField';
import { CombinationsCount } from './CombinationsCount';
import { FreezeWeaponTypes } from './FreezeWeaponTypes';

interface FrozenPair {
	bulkSlot: BulkSimItemSlot.ItemSlotFinger | BulkSimItemSlot.ItemSlotTrinket;
	slots: [ItemSlot, ItemSlot];
	id: string;
	labelKey: string;
	slotKeys: [string, string];
}

const FROZEN_PAIRS: readonly FrozenPair[] = [
	{
		bulkSlot: BulkSimItemSlot.ItemSlotFinger,
		slots: [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2],
		id: 'freeze-ring',
		labelKey: 'bulk_tab.settings.freeze_ring',
		slotKeys: ['slots.finger_1', 'slots.finger_2'],
	},
	{
		bulkSlot: BulkSimItemSlot.ItemSlotTrinket,
		slots: [ItemSlot.ItemSlotTrinket1, ItemSlot.ItemSlotTrinket2],
		id: 'freeze-trinket',
		labelKey: 'bulk_tab.settings.freeze_trinket',
		slotKeys: ['slots.trinket_1', 'slots.trinket_2'],
	},
];

export interface BulkSettingsDockParts {
	/** The run button, with the Target ± cog beside it when there is one. */
	action: ReactNode;
	summary: ReactNode;
	/** The run card and everything under it. */
	panel: ReactNode;
}

export interface BulkSettingsDock {
	layout: (parts: BulkSettingsDockParts) => ReactNode;
	/** Called on a press of the run button. */
	onRunStart: () => void;
}

export interface BulkSettingsProps {
	/** The phone dock, which lays the parts out itself, or null in the sidebar. This panel does not read it yet. */
	dock?: BulkSettingsDock | null;
}

export const BulkSettings = (_props: BulkSettingsProps) => {
	const host = useSimHost();
	const player = usePlayer();
	const frozenItems = useBulkState(slice => slice.frozenItems);
	const frozenWeaponSlot = useBulkState(slice => slice.frozenWeaponSlot);
	const { powerTools } = useBulkMode();
	// In Builds mode the count comes off the plan a `BulkBuildsProvider` above builds.
	const builds = useBulkBuildsPlan()?.count ?? null;
	const ready = useSimReady();
	const isRunning = useBulkState(slice => slice.isRunning);
	// The iterations gate needs power tools, which hold the Top results control that lowers it. Without them the batch
	// gates on the combinations limit alone, and past the iterations limit the count only warns.
	const iterationsLimit = powerTools ? bulkIterationsLimit(player.sim.isNative) : Number.POSITIVE_INFINITY;
	const canRunGear = useBulkState(slice =>
		canRunBatch(slice, bulkCombinationsLimit(player.sim.isNative), iterationsLimit, bulkGearIterations(slice, bulkTopResults(powerTools, slice))),
	);
	const canRun = builds ? ready && canRunBuildsBatch(isRunning, builds, bulkCombinationsLimit(player.sim.isNative), iterationsLimit) : canRunGear;
	const gear = usePlayerStore('gear');
	const [openGroups, setOpenGroups] = useBulkSettingsGroups();

	// Clearing a frozen item whose slot no longer holds it writes to the store; that is not safe
	// during render, so it runs in an effect after render instead.
	useEffect(() => {
		for (const pair of FROZEN_PAIRS) {
			const frozenItem = frozenItems.get(pair.bulkSlot);
			if (frozenItem && frozenItemSlot(gear, pair.slots, frozenItem) === null) setBulkFrozenItem(player, pair.bulkSlot, null);
		}
	}, [player, gear, frozenItems]);

	const freezeItemConfig = (pair: FrozenPair) => ({
		id: pair.id,
		label: i18n.t(`${pair.labelKey}.label`),
		labelTooltip: i18n.t(`${pair.labelKey}.tooltip`),
		values: [
			{ name: i18n.t('common.none'), value: -1 },
			{ name: i18n.t(pair.slotKeys[0], { ns: 'character' }), value: pair.slots[0] },
			{ name: i18n.t(pair.slotKeys[1], { ns: 'character' }), value: pair.slots[1] },
		],
		value: frozenItemSlot(gear, pair.slots, frozenItems.get(pair.bulkSlot)) ?? -1,
		onChange: (newValue: number) => setBulkFrozenItem(player, pair.bulkSlot, newValue === -1 ? null : player.getGear().getEquippedItem(newValue)),
	});

	return (
		<TabPanelColumns.Right>
			<div className="sticky top-sim-header pt-6 lg:max-h-bulk-settings-max-h lg:overflow-y-auto">
				<div className="grid gap-6 border border-border bg-background p-4" data-testid="bulk-settings-container">
					<CombinationsCount builds={builds} ready={ready} />
					{powerTools && <BulkTopResultsField />}
					<Button data-testid="bulk-settings-btn" disabled={!canRun} onClick={() => void runBulkBatch(host)}>
						{i18n.t(builds ? 'bulk_tab.actions.simulate_builds' : 'bulk_tab.actions.simulate_batch')}
					</Button>
					<Accordion value={openGroups} onValueChange={setOpenGroups}>
						<AccordionItem
							value={BULK_SETTINGS_GROUP.options}
							title={i18n.t('bulk_tab.settings.groups.options')}
							panelClassName="grid gap-6"
							testId="bulk-settings-group-options">
							<BulkStatConstraints />
						</AccordionItem>
						{host.reforger && (
							<AccordionItem
								value={BULK_SETTINGS_GROUP.reforge}
								title={i18n.t('bulk_tab.settings.groups.reforge')}
								testId="bulk-settings-group-reforge">
								<p className="mb-4 text-sm">{i18n.t('bulk_tab.settings.groups.reforge_description')}</p>
								<ReforgeSettingsPanel model={host.reforger} options={host.reforgeOptions ?? undefined} idPrefix="bulk-reforge-optimizer" />
							</AccordionItem>
						)}
						{/* The frozen slots set up Gear mode's candidates, which a Builds batch does not generate. */}
						{!builds && (
							<AccordionItem
								value={BULK_SETTINGS_GROUP.freezes}
								title={i18n.t('bulk_tab.settings.groups.frozen_slots')}
								panelClassName="grid gap-6"
								testId="bulk-settings-group-freezes">
								{FROZEN_PAIRS.map(pair => (
									<div key={pair.id}>
										<EnumPicker modObject={player} config={freezeItemConfig(pair)} />
									</div>
								))}
								{getBulkPlayerCanDualWield(player) && (
									<>
										<div>
											<EnumPicker
												modObject={player}
												config={{
													id: 'freeze-weapon',
													label: i18n.t('bulk_tab.settings.freeze_weapon.label'),
													labelTooltip: i18n.t('bulk_tab.settings.freeze_weapon.tooltip'),
													values: [
														{ name: i18n.t('common.none'), value: -1 },
														{ name: i18n.t('slots.main_hand', { ns: 'character' }), value: ItemSlot.ItemSlotMainHand },
														{ name: i18n.t('slots.off_hand', { ns: 'character' }), value: ItemSlot.ItemSlotOffHand },
													],
													value: frozenWeaponSlot ?? -1,
													onChange: (newValue: number) => setBulkFrozenWeaponSlot(player, newValue === -1 ? null : newValue),
												}}
											/>
										</div>
										<FreezeWeaponTypes slot={ItemSlot.ItemSlotMainHand} />
										<FreezeWeaponTypes slot={ItemSlot.ItemSlotOffHand} />
									</>
								)}
							</AccordionItem>
						)}
					</Accordion>
				</div>
			</div>
		</TabPanelColumns.Right>
	);
};
