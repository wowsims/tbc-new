import { SimPrecisionPopover } from '@features/results/components/SimPrecisionPopover';
import i18n from '@i18n/config';
import type { Sim } from '@sim/sim';
import { formatToNumber } from '@sim/utils/format';
import { Icon } from '@ui-kit/Icon';
import { Popover } from '@ui-kit/Popover';
import { useStore } from 'zustand';

export interface IterationsPickerProps {
	sim: Sim;
}

/**
 * The run's precision as a line that opens its settings: Target ± and its target, or the iteration count. A power tool;
 * without it a run takes the defaults (`Sim.getRunPrecision`).
 */
export const IterationsPicker = ({ sim }: IterationsPickerProps) => {
	const shown = useStore(sim.store, s => s.ui.showPowerTools);
	const precisionMode = useStore(sim.store, s => s.sim.precisionMode);
	const iterations = useStore(sim.store, s => s.sim.iterations);
	const target = useStore(sim.store, s => s.sim.target);
	const summary =
		precisionMode === 'target'
			? i18n.t('sidebar.precision.summary_target', { target: formatToNumber(target, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })
			: i18n.t('sidebar.precision.summary_iterations', { iterations: formatToNumber(iterations) });

	if (!shown) return null;

	return (
		<div className="flex w-full items-center justify-between gap-2" data-testid="iterations-picker">
			<span className="font-semibold">{i18n.t('common.precision.label')}</span>
			<Popover
				side="right"
				align="start"
				triggerClassName="ui-button ui-button-outline-primary ui-button-sm flex items-center gap-2"
				triggerTestId="sim-precision-settings"
				triggerProps={{ title: i18n.t('sidebar.precision.settings') }}
				trigger={
					<>
						<span className="tabular-nums">{summary}</span>
						<Icon name="cog" />
					</>
				}>
				<SimPrecisionPopover sim={sim} />
			</Popover>
		</div>
	);
};
