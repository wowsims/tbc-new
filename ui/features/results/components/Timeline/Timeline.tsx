import { type AplRun, runRotation } from '@features/apl/model/apl_entry';
import { APLRotation } from '@generated/proto/apl';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { withoutEmpty } from '@sim/proto/apl_utils';
import type { UnitMetrics } from '@sim/proto/sim_result';
import { omitDeep } from '@sim/utils/collections';
import { memoLast } from '@sim/utils/misc';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Icon } from '@ui-kit/Icon';
import { NOTICE_COLOR } from '@ui-kit/Notice';
import { useEffect, useMemo, useState } from 'react';

import { useHeldSimResult } from '../../hooks/useHeldSimResult';
import { shownPlayer } from '../../model/result_data';
import { buildRotationModel } from '../../model/timeline/rotation';
import { chartSpec } from './chart/build';
import { TimelineChart } from './chart/TimelineChart';
import { ChartViewPicker } from './ChartViewPicker';
import { RotationTrack } from './rotation/RotationTrack';
import type { ChartView } from './utils';

export interface TimelineProps {
	/** The timeline tab is open. While it is not, a finished run is held rather than drawn. */
	active: boolean;
}

export const Timeline = ({ active }: TimelineProps) => {
	const shown = useHeldSimResult(active);
	const [view, setView] = useState<ChartView>('rotation');
	// GCD spans are model rows and model items, not a CSS overlay: a row hidden with display still
	// owns its height in the windower's prefix sums.
	const [showGcd, setShowGcd] = useState(false);
	// The versus marks are only hidden, so the toggle leaves the model alone.
	const [showVersus, setShowVersus] = useState(true);

	// A cleared result still emits, with an empty raid.
	const player = useMemo(() => (shown ? (shownPlayer(shown) ?? null) : null), [shown]);
	const duration = shown ? shown.result.result.firstIterationDuration || 1 : 1;

	const simPlayer = usePlayer();
	const aplRun = useMemo((): AplRun | undefined => {
		const rotation = shown && player ? runRotation(shown.result, player) : undefined;
		if (!rotation) return undefined;
		// The editor changes the rotation in place, so its counter in the store is the only sign of an edit.
		const version = () => simPlayer.sim.store.getState().players[simPlayer.storeKey]?.v.rotation;
		const compared = memoLast<boolean>();
		// Without what the editor writes as it draws: the values' uuids, and an empty value or id in an unset field.
		const changed = () => !APLRotation.equals(withoutEmpty(omitDeep(rotation, ['uuid'])), withoutEmpty(simPlayer.getResolvedAplRotation()));
		return { rotation, changedSinceRun: () => compared([version()], changed) };
	}, [shown, player, simPlayer]);

	// The unit walk is inside the guard, not beside it: a result the model cannot be built from
	// leaves the rotation empty rather than taking the whole Results tab down with it.
	const model = useMemo(() => {
		if (!shown || !player) return null;
		try {
			return buildRotationModel({ player, targets: shown.result.getTargets(shown.filter), duration, showGcd });
		} catch (e) {
			console.log('Failed to update rotation chart: ', e);
			return null;
		}
	}, [shown, player, duration, showGcd]);

	// The chart's series are built only once someone has asked for them, and then kept, so switching
	// back and forth is free.
	const chartVisible = view === 'dps';
	const [armed, setArmed] = useState<{ player: UnitMetrics; duration: number } | null>(null);
	useEffect(() => {
		if (!player) setArmed(null);
		else if (chartVisible) setArmed(prev => (prev?.player === player && prev.duration === duration ? prev : { player, duration }));
	}, [chartVisible, player, duration]);

	const spec = useMemo(() => (armed ? chartSpec(armed.player, armed.duration) : null), [armed]);

	return (
		<div className="flex h-full flex-col">
			<div className="flex flex-wrap items-start gap-2">
				<div className="flex flex-col max-lg:shrink max-lg:grow max-lg:basis-full">
					<p>
						<Icon name="triangle-exclamation" style="base" size="xl" className={`${NOTICE_COLOR.warning} mr-2`} />
						{i18n.t('results_tab.details.timeline.disclaimer')}
					</p>
					<p>{i18n.t('results_tab.details.timeline.note')}</p>
				</div>
				<div className="ml-auto flex shrink-0 flex-wrap items-center gap-2 self-start max-lg:shrink">
					<BooleanPicker
						id="timeline-show-gcd"
						label={i18n.t('results_tab.details.timeline.show_gcd')}
						layout="inline"
						className={['w-auto', 'whitespace-nowrap']}
						value={showGcd}
						onChange={setShowGcd}
					/>
					<BooleanPicker
						id="timeline-show-versus"
						label={i18n.t('results_tab.details.timeline.show_versus')}
						layout="inline"
						className={['w-auto', 'whitespace-nowrap']}
						value={showVersus}
						onChange={setShowVersus}
					/>
					<ChartViewPicker value={view} onChange={setView} className="w-auto shrink-0" />
				</div>
			</div>
			<div className="grow">
				{chartVisible ? (
					<div data-testid="dps-resources-plot" className="h-128">
						<TimelineChart spec={spec} />
					</div>
				) : (
					<div className="m-auto" data-testid="rotation-plot" data-versus={showVersus ? 'shown' : 'hidden'}>
						<RotationTrack model={model} active={active} aplRun={aplRun} />
					</div>
				)}
			</div>
		</div>
	);
};
