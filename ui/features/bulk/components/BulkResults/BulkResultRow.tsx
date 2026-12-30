import { PrecisionMetric } from '@generated/proto/api';
import i18n from '@i18n/config';
import type { BulkRankedResult, BulkResults } from '@sim/bulk/types';
import { useSimHost } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import type { TalentsConfig } from '@sim/talents/config';
import { classTalentsConfig } from '@sim/talents/factory';
import { type DeltaText, formatDeltaText, formatSignificance } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Pill } from '@ui-kit/Pill';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { type ReactNode, useId } from 'react';

import { useOtherMetrics } from '../../hooks/useOtherMetrics';
import { rowGearLabel } from '../../model/builds/gear_setups';
import { rotationLabel } from '../../model/builds/rotations';
import { settingsLabel } from '../../model/builds/settings_entries';
import { talentsLabel } from '../../model/builds/talents';
import { changedEnchantLabels } from '../../model/results/compare';
import { bulkResultKey, equipAndAnnounce } from '../../model/results/results';
import { bulkRowMetrics, lowerIsBetter, otherRowMetrics } from '../../model/results/row_metrics';
import { metricLabel } from '../../model/run/metric';
import { BulkDpsCell } from '../BulkDpsCell';
import { BulkEnchantsDiffer } from '../BulkEnchantsDiffer';
import { BulkOtherMetrics } from '../BulkOtherMetrics';
import { BulkSetupLabel, type BulkSetupLabels, BulkSetupLines, bulkSetupText } from '../BulkSetupLabel';
import { BulkTalentsGrid, bulkTalentsText } from '../BulkTalentsGrid';
import { BulkResultSlots } from './BulkResultSlots';

export interface BulkResultRowViewProps {
	showDamage: boolean;
	avg: number;
	/** The label after `avg`, DPS when left out. */
	unit?: string;
	/** The 95% margin of `avg` (`bulkRowMetrics`). Zero leaves it out. */
	plusMinus: number;
	/** The current gear's row: named so, with no delta and no Equip. */
	isBase: boolean;
	/** Names the current gear's row, "Current gear" when left out. */
	baseLabel?: string;
	/** The reference row: no delta. */
	isReference?: boolean;
	delta: DeltaText;
	significance: string;
	/** The metrics the run did not rank on, under the value. */
	otherMetrics?: ReactNode;
	/** The row's gear setup as its pill label, "Current gear" on a Builds batch's current gear row, or none in Gear mode. */
	gearSetup?: string | null;
	/** The gems do not meet the requirements of the gear's meta gem, which then gives nothing. */
	metaInactive?: boolean;
	/** The gear setup's enchants that differ from its gear set's own, each as "Slot: Enchant". An empty list shows no count. */
	enchants?: readonly string[];
	/** The row's talent setup, with its talents in the label's tooltip, or none in Gear mode. */
	talents?: { label: string; talentsString: string; config: TalentsConfig<any> } | null;
	/** The row's rotation, or none in Gear mode. */
	rotation?: { label: string } | null;
	/** The row's settings, or none in Gear mode. */
	settings?: { label: string } | null;
	/** A named bundle's row: its name shows in place of the four parts, which its tooltip lists. */
	bundle?: string | null;
	/** The current gear with other talents, rotation or settings: says so in place of the gear cells. */
	gearUnchanged?: boolean;
	/** The row's gear is worn now: says so in place of Equip. */
	equipped?: boolean;
	onEquip: () => void;
	children: ReactNode;
}

const NO_ENCHANTS: readonly string[] = [];

// The sr-only copies of the talents and of a bundle's parts describe their pills for screen readers, which the tooltips do
// not reach.
export const BulkResultRowView = ({
	showDamage,
	avg,
	unit,
	plusMinus,
	isBase,
	baseLabel = i18n.t('bulk_tab.results.current_gear'),
	isReference = false,
	delta,
	significance,
	otherMetrics,
	gearSetup = null,
	metaInactive = false,
	enchants = NO_ENCHANTS,
	talents = null,
	rotation = null,
	settings = null,
	bundle = null,
	gearUnchanged = false,
	equipped = false,
	onEquip,
	children,
}: BulkResultRowViewProps) => {
	const talentsTooltipId = useId();
	const bundleTooltipId = useId();
	const metaTooltipId = useId();
	const parts: BulkSetupLabels = { gear: gearSetup, talents: talents?.label ?? null, rotation: rotation?.label ?? null, settings: settings?.label ?? null };

	return (
		<div
			className="flex items-center gap-4 not-last:not-only:mb-6 not-last:not-only:border-b not-last:not-only:border-b-border not-last:not-only:pb-6 max-md:flex-wrap"
			data-testid="bulk-sim-result-root">
			{/* Wide enough for "9,999.99 DPS(±1)" and its pill on one line each, so every row's gear starts at the same x. */}
			<div className="w-52 shrink-0" data-testid="results-sim">
				{showDamage ? (
					<BulkDpsCell
						testId="results-sim-dps"
						label={isBase ? baseLabel : undefined}
						avg={avg}
						unit={unit}
						plusMinus={plusMinus}
						diff={isBase || isReference ? null : { ...delta, significance }}
					/>
				) : (
					isBase && <span className="text-sm">{baseLabel}</span>
				)}
				{otherMetrics}
			</div>
			<div className="flex min-w-0 flex-1 flex-wrap gap-1 max-md:order-last max-md:basis-full" data-testid="bulk-gear-combo">
				{(gearSetup !== null || talents || rotation || settings || bundle || metaInactive) && (
					<div className="flex basis-full flex-wrap items-center gap-2 text-sm wrap-break-word" data-testid="bulk-result-talents">
						{bundle && (
							<>
								<Pill
									rounded="xs"
									tabIndex={0}
									className="cursor-default focus-visible:focus-ring"
									aria-describedby={`${bundleTooltipId}-text`}
									testId="bulk-result-bundle"
									{...tooltipAnchorProps(bundleTooltipId)}>
									{bundle}
								</Pill>
								<span id={`${bundleTooltipId}-text`} className="sr-only">
									{bulkSetupText(parts)}
								</span>
								<Tooltip id={bundleTooltipId} align="start" content={<BulkSetupLines labels={parts} />} />
							</>
						)}
						{!bundle && gearSetup !== null && (
							<Pill rounded="xs" testId="bulk-result-gear-set">
								<BulkSetupLabel kind="gear" label={gearSetup} />
							</Pill>
						)}
						{metaInactive && (
							<>
								<Pill
									tone="warning"
									rounded="xs"
									tabIndex={0}
									className="cursor-default focus-visible:focus-ring"
									aria-describedby={`${metaTooltipId}-text`}
									testId="bulk-result-meta-inactive"
									{...tooltipAnchorProps(metaTooltipId)}>
									{i18n.t('bulk_tab.drops.results.meta_inactive')}
								</Pill>
								<span id={`${metaTooltipId}-text`} className="sr-only">
									{i18n.t('bulk_tab.drops.results.meta_inactive_tooltip')}
								</span>
								<Tooltip id={metaTooltipId} align="start" content={i18n.t('bulk_tab.drops.results.meta_inactive_tooltip')} />
							</>
						)}
						{enchants.length > 0 && <BulkEnchantsDiffer enchants={enchants} />}
						{!bundle && talents && (
							<>
								<Pill
									rounded="xs"
									tabIndex={0}
									className="cursor-default focus-visible:focus-ring"
									aria-describedby={`${talentsTooltipId}-text`}
									testId="bulk-result-talents-anchor"
									{...tooltipAnchorProps(talentsTooltipId)}>
									<BulkSetupLabel kind="talents" label={talents.label} />
								</Pill>
								<span id={`${talentsTooltipId}-text`} className="sr-only">
									{bulkTalentsText(talents)}
								</span>
								<Tooltip
									id={talentsTooltipId}
									align="start"
									content={<BulkTalentsGrid config={talents.config} talentsString={talents.talentsString} />}
								/>
							</>
						)}
						{!bundle && rotation && (
							<Pill rounded="xs" testId="bulk-result-rotation">
								<BulkSetupLabel kind="rotation" label={rotation.label} />
							</Pill>
						)}
						{!bundle && settings && (
							<Pill rounded="xs" testId="bulk-result-settings">
								<BulkSetupLabel kind="settings" label={settings.label} />
							</Pill>
						)}
					</div>
				)}
				{gearUnchanged ? (
					<span className="text-sm text-muted" data-testid="bulk-result-gear-unchanged">
						{i18n.t('bulk_tab.results.gear_unchanged')}
					</span>
				) : (
					children
				)}
			</div>
			<div className="ml-auto flex shrink-0 items-center justify-end gap-4">
				{equipped ? (
					<Pill tone="positive" rounded="xs" className="flex items-center gap-1" testId="bulk-result-equipped">
						<Icon name="check" />
						{i18n.t('bulk_tab.results.equipped')}
					</Pill>
				) : (
					<Button className={clsx(isBase && 'hidden')} data-testid="bulk-equip-btn" data-hidden={isBase ? '' : undefined} onClick={onEquip}>
						{i18n.t('bulk_tab.results.equip_button')}
					</Button>
				)}
			</div>
		</div>
	);
};

export interface BulkResultRowProps {
	result: BulkRankedResult;
	results: BulkResults;
	onActivateTab: (id: string) => void;
}

export const BulkResultRow = ({ result, results, onActivateTab }: BulkResultRowProps) => {
	const host = useSimHost();
	const { damage: showDamage } = useDisplayMetrics(host.sim);
	const { originalGearResults: baseResult, currentGear, metric } = results;
	const otherMetrics = useOtherMetrics(metric);

	const { avg, plusMinus, diff, significance } = bulkRowMetrics(result, results);
	const isReference = bulkResultKey(result) === bulkResultKey(baseResult);
	const isBaseResult = isReference && results.referenceIsCurrent;
	const delta = formatDeltaText(baseResult.dpsMetrics.avg, baseResult.dpsMetrics.avg + diff, 2, lowerIsBetter(metric), !significance.isDiff, true);

	// Gear-mode rows carry no settings. A Builds row names all four parts of its build, shared with every other row or
	// not.
	const builds = result.settings !== null;
	const gearUnchanged = builds && !isBaseResult && result.gear.equals(currentGear);

	return (
		<BulkResultRowView
			// The damage toggle hides a batch's DPS, as it hides the sidebar's. Another metric is the user's pick and shows.
			showDamage={showDamage || metric !== PrecisionMetric.PrecisionMetricDps}
			avg={avg}
			unit={metricLabel(metric)}
			plusMinus={plusMinus}
			isBase={isBaseResult}
			isReference={isReference}
			delta={delta}
			significance={formatSignificance(significance)}
			otherMetrics={<BulkOtherMetrics metrics={otherRowMetrics(result, results, otherMetrics)} isBase={isBaseResult} />}
			gearSetup={builds ? rowGearLabel(result, currentGear) : null}
			metaInactive={result.gear.hasInactiveMetaGem()}
			enchants={changedEnchantLabels(result)}
			talents={
				builds
					? {
							label: talentsLabel(result.talents),
							talentsString: result.talents.talentsString,
							config: classTalentsConfig[host.player.getClass()],
						}
					: null
			}
			rotation={builds ? { label: rotationLabel(result.rotation) } : null}
			settings={result.settings ? { label: settingsLabel(result.settings) } : null}
			bundle={result.gearSetup?.bundle ?? null}
			gearUnchanged={gearUnchanged}
			onEquip={() => equipAndAnnounce(host, result, onActivateTab)}>
			{!isBaseResult && <BulkResultSlots gear={result.gear} currentGear={currentGear} />}
		</BulkResultRowView>
	);
};
