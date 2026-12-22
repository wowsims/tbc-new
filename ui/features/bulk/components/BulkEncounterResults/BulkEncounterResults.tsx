import { formatEncounterDuration } from '@features/encounter/model/encounter_list';
import i18n from '@i18n/config';
import type { BulkEncounterResults as BulkEncounterResultsEntry } from '@sim/bulk/types';
import { formatDeltaText, formatToNumber } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import type { ReactNode } from 'react';

import { useBulkResults } from '../../hooks/useBulkResults';
import { encounterLabel } from '../../model/builds/encounters';

interface BulkEncounterResultRow {
	label: string;
	durationLabel: string;
	bestDps: string;
	/** The best set's gain over the current gear, signed, with its percentage, or null when the best set is the current gear or was not compared with it. */
	gain: string | null;
}

const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`bulk_tab.results.${key}`, options);

const resultRow = (entry: BulkEncounterResultsEntry): BulkEncounterResultRow => {
	const { chains, originalGearResults, referenceIsCurrent } = entry.results;
	const best = chains[0]?.[0] ?? originalGearResults;
	const gain = best.dpsMetrics.avg - originalGearResults.dpsMetrics.avg;
	return {
		label: encounterLabel(entry),
		durationLabel: formatEncounterDuration(entry),
		bestDps: formatToNumber(best.dpsMetrics.avg, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
		gain:
			!referenceIsCurrent || gain === 0 ? null : formatDeltaText(originalGearResults.dpsMetrics.avg, best.dpsMetrics.avg, 2, undefined, true, true).text,
	};
};

export interface BulkEncounterResultsProps {
	selected: number;
	onSelect: (index: number) => void;
	/** Rendered under the rows, such as Compare encounters. */
	footer?: ReactNode;
}

// One row per finished encounter, the current one first, each with its best set's DPS. It renders nothing for a run with
// one encounter, which has nothing to pick.
export const BulkEncounterResults = ({ selected, onSelect, footer }: BulkEncounterResultsProps) => {
	const results = useBulkResults();
	if (!results || results.length < 2) return null;
	const gains = results[0]?.results.referenceIsCurrent ?? true;
	return (
		<div className="mb-6 grid gap-2 border border-border p-4" data-testid="bulk-encounter-results">
			<h6 className="mb-0">{t('encounters')}</h6>
			<p className="mb-0 text-sm">
				{t(gains ? 'encounters_caption' : 'encounters_caption_best', { metric: i18n.t('sidebar.results.metrics.dps.label') })}
			</p>
			<div role="group" aria-label={t('encounters')} className="flex flex-wrap gap-2">
				{results.map(resultRow).map((row, index) => (
					<Button
						key={index}
						size="sm"
						variant={index === selected ? 'primary' : 'outline-primary'}
						aria-pressed={index === selected}
						data-testid="bulk-encounter-result"
						onClick={() => onSelect(index)}>
						<span className="grid text-left">
							<span>
								{row.label} <span className="text-sm opacity-75">{row.durationLabel}</span>
							</span>
							<span className="tabular-nums">
								{row.bestDps}
								{row.gain !== null && <span className="ml-1 text-sm opacity-75">{row.gain}</span>}
							</span>
						</span>
					</Button>
				))}
			</div>
			{footer}
		</div>
	);
};
