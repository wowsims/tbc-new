import { PrecisionCog } from '@features/components/PrecisionCog';
import { EnchantPresets } from '@features/enchant-presets/components/EnchantPresets';
import { SimEncounterPicker } from '@features/encounter/components/SimEncounterPicker';
import { ReforgeSettingsPanel } from '@features/reforge/components/ReforgePanel';
import { PrecisionMetric } from '@generated/proto/api';
import { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import { BulkSimItemSlot, getBulkPlayerCanDualWield } from '@sim/bulk/utils';
import { usePlayer, useSimHost } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { useSimReady } from '@sim/hooks/useSimReady';
import { PRECISION_METRICS } from '@sim/settings/display_metrics';
import { formatToNumber } from '@sim/utils/format';
import { Accordion, AccordionItem } from '@ui-kit/Accordion';
import { Button } from '@ui-kit/Button';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { ChoiceField, type ChoiceFieldProps } from '@ui-kit/ChoiceField';
import { RunCard } from '@ui-kit/RunCard';
import { Spinner } from '@ui-kit/Spinner';
import { type ReactNode, useEffect, useId } from 'react';

import { trackEvent } from '../../../../tracking/utils';
import { useBulkBuildsPlan } from '../../context/BulkBuildsContext';
import { useDropsSetup } from '../../context/DropsSetupContext';
import { useBulkMode } from '../../hooks/useBulkMode';
import { BULK_SETTINGS_GROUP, useBulkSettingsGroups } from '../../hooks/useBulkSettingsGroups';
import { useBulkState } from '../../hooks/useBulkState';
import { useCanRunDrops } from '../../hooks/useCanRunDrops';
import { useRankingMetric } from '../../hooks/useRankingMetric';
import type { BulkBuildsCount } from '../../model/builds/builds';
import { frozenItemSlot } from '../../model/gear/picker_groups';
import { setBulkFrozenItem, setBulkFrozenWeaponSlot } from '../../model/gear/settings';
import { setRankingMetric } from '../../model/run/metric';
import { runBulkBatch } from '../../model/run/run';
import { bulkTopResults } from '../../model/run/top_results';
import { bulkCountPending, bulkDropsCandidates, bulkGearIterations, bulkRunLimits, canRunBatch, canRunBuildsBatch } from '../../model/selectors';
import { BulkGearStrip } from '../BulkGearStrip';
import { BulkStatConstraints } from '../BulkStatConstraints';
import { DropsRunCount } from '../DropsRunCount';
import { BulkTopResultsField } from './BulkTopResultsField';
import { CombinationsCount } from './CombinationsCount';
import { DropsTargetField } from './DropsTargetField';
import { FreezeWeaponTypes } from './FreezeWeaponTypes';
import { RankingMetricField } from './RankingMetricField';

export interface BulkWeaponFreeze {
	/** The frozen weapon slot, or -1 for none. */
	value: number;
	weaponTypes: ReactNode;
}

export interface BulkRunPrecision {
	field: ReactNode;
	disabled: boolean;
}

export interface BulkFreezes {
	items: ReadonlyArray<ChoiceFieldProps<number>>;
	/** Null for a player who cannot dual wield. */
	weapon: BulkWeaponFreeze | null;
	onWeaponSlotChange: (slot: number) => void;
}

export interface BulkSettingsAccordion {
	open: string[];
	onOpenChange: (groups: string[]) => void;
	/** The Enchants group, or null in Builds mode, whose bundles hold their own. */
	enchants: ReactNode;
	/** The Options group, the stat constraints of every mode. */
	constraints: ReactNode;
	/** The Gem settings group, or null for a spec without the gem optimizer. */
	reforge: ReactNode;
	/** The Frozen slots group, Gear mode's alone. */
	freezes: BulkFreezes | null;
}

export interface BulkSettingsViewProps {
	/** The top results control under the counts, or null with power tools off and in Drops mode. */
	topResults: ReactNode;
	/** The field a cog beside the run button opens, Drops mode's Target ± with power tools on, else null. */
	runPrecision?: BulkRunPrecision | null;
	/** The single sim's encounter picker above the run button, or null in Builds mode. */
	runEncounter: ReactNode;
	/** The metric the run ranks on, in the run card, or null while only DPS is offered. */
	rankingMetric?: ReactNode;
	combinationsCount: ReactNode;
	/** The worn gear, between the run card and the setting groups, or null in Builds mode. */
	wornGear: ReactNode;
	canRun: boolean;
	/** What the run still needs, shown under the run button while that is all that keeps it off. */
	hint?: string | null;
	onRun: () => void;
	/** The setting groups under the run card. */
	groups: BulkSettingsAccordion;
	runLabel: string;
	/** The phone dock, which lays the run button and a one-line count out on its bar and the rest in its sheet. */
	dock?: BulkSettingsDock | null;
	/** The count the dock's bar shows. */
	summary: { label: string; value: number; pending: boolean };
}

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

export const BulkSettingsView = ({
	topResults,
	runPrecision = null,
	runEncounter,
	rankingMetric = null,
	combinationsCount,
	wornGear,
	canRun,
	hint = null,
	onRun,
	groups,
	runLabel,
	dock,
	summary,
}: BulkSettingsViewProps) => {
	const hintId = useId();
	const { freezes } = groups;
	const runButton = (
		<Button
			className={dock ? undefined : 'w-full'}
			data-testid="bulk-settings-btn"
			aria-describedby={hint ? hintId : undefined}
			disabled={!canRun}
			onClick={() => {
				onRun();
				dock?.onRunStart();
			}}>
			{runLabel}
		</Button>
	);
	const runAction = runPrecision ? (
		<ButtonGroup className={dock ? undefined : 'flex w-full'}>
			{runButton}
			<PrecisionCog testId="drops-precision-settings" disabled={runPrecision.disabled}>
				{runPrecision.field}
			</PrecisionCog>
		</ButtonGroup>
	) : (
		runButton
	);
	const panel = (
		<div className="grid gap-6" data-testid="bulk-settings-container">
			<RunCard
				testId="bulk-run-card"
				controls={
					rankingMetric ? (
						<>
							{runEncounter}
							{rankingMetric}
						</>
					) : (
						runEncounter
					)
				}
				action={dock ? undefined : runAction}>
				{hint && (
					<p id={hintId} className="mb-0 text-sm text-gray-400" data-testid="bulk-run-hint">
						{hint}
					</p>
				)}
				{combinationsCount}
				{topResults}
			</RunCard>
			{wornGear}
			<Accordion value={groups.open} onValueChange={groups.onOpenChange} variant="boxed">
				{groups.enchants && (
					<AccordionItem
						value={BULK_SETTINGS_GROUP.enchants}
						title={i18n.t('bulk_tab.settings.groups.enchants')}
						testId="bulk-settings-group-enchants">
						{groups.enchants}
					</AccordionItem>
				)}
				<AccordionItem value={BULK_SETTINGS_GROUP.options} title={i18n.t('bulk_tab.settings.groups.options')} testId="bulk-settings-group-options">
					{groups.constraints}
				</AccordionItem>
				{groups.reforge && (
					<AccordionItem value={BULK_SETTINGS_GROUP.reforge} title={i18n.t('bulk_tab.settings.groups.reforge')} testId="bulk-settings-group-reforge">
						<p className="mb-4 text-sm">{i18n.t('bulk_tab.settings.groups.reforge_description')}</p>
						{groups.reforge}
					</AccordionItem>
				)}
				{freezes && (
					<AccordionItem
						value={BULK_SETTINGS_GROUP.freezes}
						title={i18n.t('bulk_tab.settings.groups.frozen_slots')}
						panelClassName="grid gap-4"
						testId="bulk-settings-group-freezes">
						{freezes.items.map(props => (
							<ChoiceField key={props.id} {...props} />
						))}
						{freezes.weapon && (
							<>
								<ChoiceField
									id="freeze-weapon"
									label={i18n.t('bulk_tab.settings.freeze_weapon.label')}
									labelTooltip={i18n.t('bulk_tab.settings.freeze_weapon.tooltip')}
									options={[
										{ value: -1, label: i18n.t('common.none') },
										{ value: ItemSlot.ItemSlotMainHand, label: i18n.t('slots.main_hand', { ns: 'character' }) },
										{ value: ItemSlot.ItemSlotOffHand, label: i18n.t('slots.off_hand', { ns: 'character' }) },
									]}
									value={freezes.weapon.value}
									onChange={freezes.onWeaponSlotChange}
								/>
								{freezes.weapon.weaponTypes}
							</>
						)}
					</AccordionItem>
				)}
			</Accordion>
		</div>
	);
	if (!dock) return panel;
	return dock.layout({
		action: runAction,
		summary: (
			<span className="flex items-center gap-2 whitespace-nowrap" data-testid="bulk-dock-summary">
				{summary.label}
				<b className="tabular-nums">{summary.pending ? <Spinner size="xs" /> : formatToNumber(summary.value)}</b>
			</span>
		),
		panel,
	});
};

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

// Clearing a frozen item whose slot no longer holds it writes to the store, which is not safe during render. It runs in
// every mode, so an item taken off in Drops or Builds and worn again does not come back frozen in Gear.
const useClearMovedFreezes = () => {
	const player = usePlayer();
	const frozenItems = useBulkState(slice => slice.frozenItems);
	const gear = usePlayerStore('gear');
	useEffect(() => {
		for (const pair of FROZEN_PAIRS) {
			const frozenItem = frozenItems.get(pair.bulkSlot);
			if (frozenItem && frozenItemSlot(gear, pair.slots, frozenItem) === null) setBulkFrozenItem(player, pair.bulkSlot, null);
		}
	}, [player, gear, frozenItems]);
};

const useFreezes = (): BulkFreezes => {
	const player = usePlayer();
	const frozenItems = useBulkState(slice => slice.frozenItems);
	const frozenWeaponSlot = useBulkState(slice => slice.frozenWeaponSlot);
	const gear = usePlayerStore('gear');

	const freezeItemProps = (pair: FrozenPair): ChoiceFieldProps<number> => ({
		id: pair.id,
		label: i18n.t(`${pair.labelKey}.label`),
		labelTooltip: i18n.t(`${pair.labelKey}.tooltip`),
		options: [
			{ value: -1, label: i18n.t('common.none') },
			{ value: pair.slots[0], label: i18n.t(pair.slotKeys[0], { ns: 'character' }) },
			{ value: pair.slots[1], label: i18n.t(pair.slotKeys[1], { ns: 'character' }) },
		],
		value: frozenItemSlot(gear, pair.slots, frozenItems.get(pair.bulkSlot)) ?? -1,
		onChange: (newValue: number) => setBulkFrozenItem(player, pair.bulkSlot, newValue === -1 ? null : player.getGear().getEquippedItem(newValue)),
	});

	return {
		items: FROZEN_PAIRS.map(freezeItemProps),
		weapon: getBulkPlayerCanDualWield(player)
			? {
					value: frozenWeaponSlot ?? -1,
					weaponTypes: (
						<>
							<FreezeWeaponTypes slot={ItemSlot.ItemSlotMainHand} />
							<FreezeWeaponTypes slot={ItemSlot.ItemSlotOffHand} />
						</>
					),
				}
			: null,
		onWeaponSlotChange: newValue => setBulkFrozenWeaponSlot(player, newValue === -1 ? null : newValue),
	};
};

// With fewer than two metrics offered there is no picker, and the run ranks on DPS.
const useRunCard = () => {
	const host = useSimHost();
	const ready = useSimReady();
	const isRunning = useBulkState(slice => slice.isRunning);
	const { powerTools } = useBulkMode();
	const { runMode, offered, shown } = useRankingMetric();
	const rankingMetric =
		offered.length > 1 ? (
			<RankingMetricField
				options={offered}
				value={shown}
				disabled={isRunning}
				onChange={metric => {
					if (runMode === 'drops')
						trackEvent({ action: 'settings', category: 'drops', label: 'metric', value: PrecisionMetric[PRECISION_METRICS[metric]] });
					setRankingMetric(host.player, runMode, PRECISION_METRICS[metric]);
				}}
			/>
		) : null;
	return { ready, isRunning, powerTools, limits: bulkRunLimits(host.sim.isNative, powerTools), rankingMetric, onRun: () => void runBulkBatch(host) };
};

// The stat constraints and the gem settings go out with every mode's requests.
const useSettingsAccordion = (enchants: ReactNode, freezes: BulkFreezes | null): BulkSettingsAccordion => {
	const { reforger, reforgeOptions } = useSimHost();
	const [open, onOpenChange] = useBulkSettingsGroups();
	return {
		open,
		onOpenChange,
		enchants,
		constraints: <BulkStatConstraints />,
		reforge: reforger && <ReforgeSettingsPanel model={reforger} options={reforgeOptions ?? undefined} idPrefix="bulk-reforge-optimizer" />,
		freezes,
	};
};

// Gear and Drops count through the count request. A hint shows only where the card explains nothing itself: a run and a
// count error each show their own. Gear's hint reads the count, so it waits for a count in flight too. Drops' reads the
// selection, which needs no count, so it stays through one and the rows under it keep their place.
const useCountRequest = (ready: boolean, isRunning: boolean) => {
	const pending = useBulkState(slice => bulkCountPending(slice, ready));
	const error = useBulkState(slice => slice.combinationsError);
	return { pending, canHint: ready && !isRunning && !error };
};

export interface BulkSettingsProps {
	dock?: BulkSettingsDock | null;
}

const GearBulkSettings = ({ dock }: BulkSettingsProps) => {
	const { ready, isRunning, powerTools, limits, rankingMetric, onRun } = useRunCard();
	const { pending, canHint } = useCountRequest(ready, isRunning);
	const combinations = useBulkState(slice => slice.combinations);
	const canRun = useBulkState(slice =>
		canRunBatch(slice, limits.combinations, limits.iterations, bulkGearIterations(slice, bulkTopResults(powerTools, slice))),
	);
	const groups = useSettingsAccordion(<EnchantPresets />, useFreezes());
	return (
		<BulkSettingsView
			dock={dock}
			hint={canHint && !pending && combinations < 2 ? i18n.t('bulk_tab.settings.no_items_hint') : null}
			summary={{ label: i18n.t('bulk_tab.settings.combinations'), value: combinations, pending }}
			topResults={powerTools ? <BulkTopResultsField /> : null}
			runEncounter={<SimEncounterPicker id="bulk-run-encounter" />}
			rankingMetric={rankingMetric}
			combinationsCount={<CombinationsCount builds={null} pending={pending} />}
			wornGear={<BulkGearStrip />}
			canRun={ready && canRun}
			onRun={onRun}
			groups={groups}
			runLabel={i18n.t('bulk_tab.actions.simulate_batch')}
		/>
	);
};

// Builds runs only with power tools on. Its plan reads the gear sets from the database, so its numbers wait for the sim.
const BuildsBulkSettings = ({ dock, count }: BulkSettingsProps & { count: BulkBuildsCount }) => {
	const { ready, isRunning, limits, rankingMetric, onRun } = useRunCard();
	const groups = useSettingsAccordion(null, null);
	return (
		<BulkSettingsView
			dock={dock}
			summary={{ label: i18n.t('bulk_tab.settings.gear_setups'), value: count.setups, pending: !ready }}
			topResults={<BulkTopResultsField />}
			runEncounter={null}
			rankingMetric={rankingMetric}
			combinationsCount={<CombinationsCount builds={count} pending={!ready} />}
			wornGear={null}
			canRun={ready && canRunBuildsBatch(isRunning, count, limits.combinations, limits.iterations)}
			onRun={onRun}
			groups={groups}
			runLabel={i18n.t('bulk_tab.actions.simulate_builds')}
		/>
	);
};

const DropsBulkSettings = ({ dock }: BulkSettingsProps) => {
	const { ready, isRunning, powerTools, rankingMetric, onRun } = useRunCard();
	const { pending, canHint } = useCountRequest(ready, isRunning);
	const { selected, sourcesSelected } = useDropsSetup();
	const candidates = useBulkState(bulkDropsCandidates);
	const canRun = useCanRunDrops();
	const groups = useSettingsAccordion(<EnchantPresets />, null);
	return (
		<BulkSettingsView
			dock={dock}
			hint={canHint && selected.length === 0 ? i18n.t(`bulk_tab.drops.run.hints.${sourcesSelected ? 'no_selection' : 'no_sources'}`) : null}
			summary={{ label: i18n.t('bulk_tab.drops.run.candidates'), value: candidates, pending }}
			topResults={null}
			runPrecision={powerTools ? { field: <DropsTargetField />, disabled: isRunning } : null}
			runEncounter={<SimEncounterPicker id="bulk-run-encounter" />}
			rankingMetric={rankingMetric}
			combinationsCount={<DropsRunCount />}
			wornGear={<BulkGearStrip />}
			canRun={canRun}
			onRun={onRun}
			groups={groups}
			runLabel={i18n.t('bulk_tab.actions.simulate_drops')}
		/>
	);
};

// A `BulkBuildsProvider` above builds the Builds plan in Builds mode alone.
export const BulkSettings = (props: BulkSettingsProps) => {
	useClearMovedFreezes();
	const plan = useBulkBuildsPlan();
	const { drops } = useBulkMode();
	if (drops) return <DropsBulkSettings {...props} />;
	return plan ? <BuildsBulkSettings count={plan.count} {...props} /> : <GearBulkSettings {...props} />;
};
