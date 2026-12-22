import { GearChangeIcon } from '@features/gear/components/GearChangeIcon';
import { ItemDetailCell } from '@features/gear/components/ItemCell';
import { GEAR_TAB_ID, useActivateTab } from '@features/hooks/useActivateTab';
import { ItemSlot, ItemSpec } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkRankedResult, BulkResults } from '@sim/bulk/types';
import { BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS, getBulkItemSlotFromSlot, getBulkPlayerCanDualWield } from '@sim/bulk/utils';
import { useSimHost } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import type { Gear } from '@sim/proto/gear';
import { formatDeltaText, formatSignificance, formatToNumber } from '@sim/utils/format';
import { stDevToConf95, zTest } from '@sim/utils/math';
import { Button } from '@ui-kit/Button';
import { Pill } from '@ui-kit/Pill';
import { toastManager } from '@ui-kit/Toast';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { toneTextClass } from '@ui-kit/utils/css';
import clsx from 'clsx';
import { useId } from 'react';

import { rowGearLabel } from '../../model/builds/gear_setups';
import { rotationLabel } from '../../model/builds/rotations';
import { settingsLabel } from '../../model/builds/settings_entries';
import { talentsLabel } from '../../model/builds/talents';
import { type BulkEquipped, bulkResultKey, equipBulkResult } from '../../model/results/results';
import { rowIterations } from '../../model/results/tie_chains';
import { BulkSetupLabel, type BulkSetupLabels, BulkSetupLines } from '../BulkSetupLabel';

export interface BulkResultRowProps {
	result: BulkRankedResult;
	results: BulkResults;
}

const equippedToast = (equipped: BulkEquipped): string =>
	equipped === 'build' ? i18n.t('bulk_tab.results.build_equipped') : i18n.t('bulk_tab.results.gear_equipped');

// A Builds row names all four parts of its build, shared with every other row or not. A named bundle's row shows its name
// in place of the four, which its tooltip lists. Gear-mode rows carry no settings and name none.
const BuildLabels = ({ result, currentGear, bundleTooltipId }: { result: BulkRankedResult; currentGear: Gear; bundleTooltipId: string }) => {
	const parts: BulkSetupLabels = {
		gear: rowGearLabel(result, currentGear),
		talents: talentsLabel(result.talents),
		rotation: rotationLabel(result.rotation),
		settings: result.settings ? settingsLabel(result.settings) : null,
	};
	const bundle = result.gearSetup?.bundle;
	return (
		<div className="flex basis-full flex-wrap items-center gap-2 text-sm wrap-break-word" data-testid="bulk-result-build">
			{bundle ? (
				<>
					<Pill rounded="xs" testId="bulk-result-bundle" {...tooltipAnchorProps(bundleTooltipId)}>
						{bundle}
					</Pill>
					<Tooltip id={bundleTooltipId} render={() => <BulkSetupLines labels={parts} />} />
				</>
			) : (
				(['gear', 'talents', 'rotation', 'settings'] as const).map(
					kind =>
						parts[kind] !== null && (
							<Pill key={kind} rounded="xs" testId={`bulk-result-${kind}`}>
								<BulkSetupLabel kind={kind} label={parts[kind]!} />
							</Pill>
						),
				)
			)}
		</div>
	);
};

const getSwappableItemSlotPair = (slot: number, canDualWield: boolean): [ItemSlot, ItemSlot] | undefined =>
	BULK_SIM_ITEM_SLOT_TO_ITEM_SLOT_PAIRS.get(getBulkItemSlotFromSlot(slot, canDualWield));

const itemSpecPairsEqualUnordered = (resultItems: ItemSpec[], originalItems: ItemSpec[], [slot1, slot2]: [ItemSlot, ItemSlot]): boolean =>
	(ItemSpec.equals(resultItems[slot1], originalItems[slot1]) && ItemSpec.equals(resultItems[slot2], originalItems[slot2])) ||
	(ItemSpec.equals(resultItems[slot1], originalItems[slot2]) && ItemSpec.equals(resultItems[slot2], originalItems[slot1]));

export const BulkResultRow = ({ result, results }: BulkResultRowProps) => {
	const { originalGearResults: baseResult, currentGear, iterations } = results;
	const host = useSimHost();
	const { damage: showDamage } = useDisplayMetrics(host.sim);
	const activateTab = useActivateTab();
	const marginTooltipId = useId();
	const deltaTooltipId = useId();
	const bundleTooltipId = useId();

	// Displayed per-row uncertainty (95% CI of the mean). Deliberately the UNPAIRED error:
	// it describes this row's own mean; tie grouping uses the much tighter paired error of
	// the difference between rows — both are correct, they answer different questions.
	const plusMinusDps = stDevToConf95(result.dpsMetrics.stdev, rowIterations(result, iterations));
	const isReference = bulkResultKey(result) === bulkResultKey(baseResult);
	const isBaseResult = isReference && results.referenceIsCurrent;
	const builds = result.settings !== null;
	// The current gear with other talents, rotation or settings: says so in place of the gear cells.
	const gearUnchanged = builds && !isBaseResult && result.gear.equals(currentGear);

	const test = zTest(
		rowIterations(result, iterations),
		result.dpsMetrics.avg,
		result.dpsMetrics.stdev,
		rowIterations(baseResult, iterations),
		baseResult.dpsMetrics.avg,
		baseResult.dpsMetrics.stdev,
	);
	const delta = formatDeltaText(baseResult.dpsMetrics.avg, result.dpsMetrics.avg, 2, undefined, !test.isDiff, true);

	const canDualWield = getBulkPlayerCanDualWield(host.player);
	const resultAsSpec = result.gear.asSpec();
	const originalEquipmentSpec = currentGear.asSpec();

	return (
		<div
			className="flex items-center gap-4 not-last:not-only:mb-6 not-last:not-only:border-b not-last:not-only:border-b-border not-last:not-only:pb-6"
			data-testid="bulk-sim-result-root">
			<div className="flex-3 text-center" data-testid="results-sim">
				{showDamage && (
					<div className="grid grid-cols-wide-narrow gap-2 text-left leading-none font-bold" data-testid="results-sim-dps">
						<span className="mr-1 text-2xl" data-testid="topline-result-avg">
							{formatToNumber(result.dpsMetrics.avg)}
						</span>
						{plusMinusDps > 0 && (
							<>
								<span className="text-sm text-muted" {...tooltipAnchorProps(marginTooltipId)}>
									{' ±' + formatToNumber(plusMinusDps, { maximumFractionDigits: 0 })}
								</span>
								<Tooltip
									id={marginTooltipId}
									content={i18n.t('bulk_tab.results.margin_of_error', { metric: i18n.t('sidebar.results.metrics.dps.label') })}
								/>
							</>
						)}
						<div className="mb-0 flex items-end font-normal" data-testid="results-reference">
							{isBaseResult ? (
								<span className="font-bold">{i18n.t('bulk_tab.results.current_gear')}</span>
							) : isReference ? null : (
								<>
									<span
										className={clsx('font-bold', toneTextClass(delta.tone))}
										data-testid="results-reference-diff"
										{...tooltipAnchorProps(deltaTooltipId)}>
										{delta.text}
									</span>
									<Tooltip id={deltaTooltipId} content={formatSignificance(test)} />
								</>
							)}
						</div>
					</div>
				)}
			</div>
			<div className="flex flex-5 flex-wrap gap-1" data-testid="bulk-gear-combo">
				{builds && <BuildLabels result={result} currentGear={currentGear} bundleTooltipId={bundleTooltipId} />}
				{gearUnchanged && (
					<span className="text-sm text-muted" data-testid="bulk-result-gear-unchanged">
						{i18n.t('bulk_tab.results.gear_unchanged')}
					</span>
				)}
				{!isBaseResult &&
					!gearUnchanged &&
					resultAsSpec.items.map((spec, idx) => {
						const swappableItemSlotPair = getSwappableItemSlotPair(idx, canDualWield);
						const itemChanged = swappableItemSlotPair
							? !itemSpecPairsEqualUnordered(resultAsSpec.items, originalEquipmentSpec.items, swappableItemSlotPair)
							: !ItemSpec.equals(spec, originalEquipmentSpec.items[idx]);

						// Three display states per slot:
						// 1. Unchanged -  slots stay empty
						// 2. Same - Item with different gems shows the compact change icon (socket markers);
						// 3. New - The item appearing at all already says the slot changed.
						if (itemChanged && spec.id !== 0 && spec.id === originalEquipmentSpec.items[idx]?.id) {
							return (
								<div key={idx} className="ui-bulk-result-item ui-bulk-item-cell" data-testid="bulk-result-item">
									<GearChangeIcon
										slot={idx}
										item={host.sim.db.lookupItemSpec(spec) ?? undefined}
										previousItem={currentGear.getEquippedItem(idx) ?? undefined}
									/>
								</div>
							);
						}

						return (
							<ItemDetailCell
								key={idx}
								testId="bulk-result-item"
								className="ui-bulk-result-item ui-bulk-item-cell mb-0 p-0 [&_.ui-item-picker-labels-container]:hidden"
								slot={idx}
								item={itemChanged && spec.id !== 0 ? host.sim.db.lookupItemSpec(spec) : null}
								nameDescriptionFlush
							/>
						);
					})}
			</div>
			<div className="flex flex-1 justify-end">
				<Button
					className={clsx(isBaseResult && 'hidden')}
					data-testid="bulk-equip-btn"
					onClick={() => {
						const equipped = equipBulkResult(host, result);
						activateTab(GEAR_TAB_ID);
						toastManager.add({ variant: 'success', body: equippedToast(equipped) });
					}}>
					{i18n.t('bulk_tab.results.equip_button')}
				</Button>
			</div>
		</div>
	);
};
