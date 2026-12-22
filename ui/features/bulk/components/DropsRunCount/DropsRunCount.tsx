import i18n from '@i18n/config';
import { usePlayer, useSim, useSimHost } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { BooleanPicker } from '@ui-kit/BooleanPicker';

import { trackEvent } from '../../../../tracking/utils';
import { useDropsSetup } from '../../context/DropsSetupContext';
import { useBulkState } from '../../hooks/useBulkState';
import { setDropsCombinedGain } from '../../model/drops/settings';
import { bulkIterationsLimit } from '../../model/run/limits';
import { bulkCountPending, bulkDropsCandidates, bulkDropsIterations } from '../../model/selectors';
import { BULK_COUNT_LIST_CLASS, BulkCountError, BulkCountRow } from '../BulkCountRow';
import { TotalIterations } from '../TotalIterations';

export interface DropsRunCountViewProps {
	/** A spinner replaces the numbers while the count is not final. */
	pending: boolean;
	/** The items the Setup pane lists as selected. */
	selected: number;
	/** The selected items a worn two-hander skips, noted when above 0. */
	twoHanderSkipped: number;
	candidates: number;
	iterations: number;
	iterationsLimit: number;
	// Why the selection gives no candidate, shown under the numbers and apart from the notes.
	error: string | null;
	combinedGain: boolean;
	onCombinedGainChange: (on: boolean) => void;
	/** Whether the run gems its gear with the player's gem optimizer. */
	regemmed: boolean;
}

const NOTES = ['one_change', 'slots', 'hands'] as const;

const runText = (key: string) => i18n.t(`bulk_tab.drops.run.${key}`);

// How the candidates are built, behind the Candidates help icon.
const CandidatesHelp = ({ regemmed }: Pick<DropsRunCountViewProps, 'regemmed'>) => (
	<ul className="mb-0 grid list-disc gap-1 ps-4 text-left">
		{[...NOTES, ...(regemmed ? (['regemmed'] as const) : [])].map(note => (
			<li key={note} data-testid="drops-run-note">
				{runText(`notes.${note}`)}
			</li>
		))}
	</ul>
);

export const DropsRunCountView = ({
	pending,
	selected,
	twoHanderSkipped,
	candidates,
	iterations,
	iterationsLimit,
	error,
	combinedGain,
	onCombinedGainChange,
	regemmed,
}: DropsRunCountViewProps) => {
	const overLimit = !pending && iterations > iterationsLimit;

	return (
		<div className="grid gap-4">
			<dl className={BULK_COUNT_LIST_CLASS}>
				<BulkCountRow
					label={runText('items_selected')}
					value={selected}
					pending={pending}
					testId="drops-run-selected"
					help={twoHanderSkipped > 0 ? runText('two_hander_skipped') : undefined}
				/>
				<BulkCountRow
					label={runText('candidates')}
					value={candidates}
					pending={pending}
					testId="drops-run-candidates"
					help={<CandidatesHelp regemmed={regemmed} />}
				/>
				<TotalIterations pending={pending} iterations={iterations} empty={candidates === 0} overLimit={overLimit} iterationsLimit={iterationsLimit} />
			</dl>
			<BooleanPicker
				id="drops-combined-gain"
				label={runText('combined_gain')}
				labelTooltip={runText('combined_gain_tooltip')}
				layout="inline"
				size="xs"
				value={combinedGain}
				onChange={onCombinedGainChange}
			/>
			{!regemmed && (
				<p className="mb-0 text-sm text-gray-400" data-testid="drops-run-no-optimizer">
					{runText('notes.no_optimizer')}
				</p>
			)}
			{!pending && error && <BulkCountError error={error} />}
		</div>
	);
};

export const DropsRunCount = () => {
	const sim = useSim();
	const player = usePlayer();
	const { reforger } = useSimHost();
	const ready = useSimReady();
	const { selected, twoHanderSkipped } = useDropsSetup();
	const pending = useBulkState(slice => bulkCountPending(slice, ready));
	const candidates = useBulkState(bulkDropsCandidates);
	const iterations = useBulkState(bulkDropsIterations);
	const error = useBulkState(slice => slice.combinationsError);
	const combinedGain = useBulkState(slice => slice.dropsCombinedGain);

	return (
		<DropsRunCountView
			pending={pending}
			selected={selected.length}
			twoHanderSkipped={twoHanderSkipped}
			candidates={candidates}
			iterations={iterations}
			iterationsLimit={bulkIterationsLimit(sim.isNative)}
			error={error}
			combinedGain={combinedGain}
			onCombinedGainChange={on => {
				trackEvent({ action: 'settings', category: 'drops', label: 'combined_gain', value: on });
				setDropsCombinedGain(player, on);
			}}
			regemmed={!!reforger}
		/>
	);
};
