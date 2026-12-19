import i18n from '@i18n/config';
import { Sim } from '@sim/sim';
import type { PrecisionMode } from '@sim/state/sim_store';
import { subscribeSimField } from '@sim/state/subscriptions';
import { formatToCompactNumber } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { NumberPicker } from '@ui-kit/NumberPicker';
import { useStore } from 'zustand';

import { trackEvent } from '../../../../tracking/utils';

const setIterations = (sim: Sim, iterations: number) => {
	trackEvent({ action: 'settings', category: 'iterations', label: 'update', value: iterations });
	sim.setIterations(iterations);
};

const MODES: ReadonlyArray<PrecisionMode> = ['target', 'iterations'];

export interface SimPrecisionPopoverProps {
	sim: Sim;
}

/** The precision popover's body: Target ± with its target and Max, or a fixed count with the default and twice it as presets. */
export const SimPrecisionPopover = ({ sim }: SimPrecisionPopoverProps) => {
	const precisionMode = useStore(sim.store, s => s.sim.precisionMode);
	const iterations = useStore(sim.store, s => s.sim.iterations);

	return (
		<div className="flex w-64 flex-col gap-2" data-testid="sim-precision-popover">
			<span className="text-sm font-semibold">{i18n.t('common.precision.label')}</span>
			<ButtonGroup size="sm" aria-label={i18n.t('common.precision.label')}>
				{MODES.map(mode => (
					<Button
						key={mode}
						size="sm"
						variant={precisionMode === mode ? 'primary' : 'outline-primary'}
						aria-pressed={precisionMode === mode}
						onClick={() => sim.setPrecisionMode(mode)}>
						{i18n.t(`common.precision.mode_${mode}`)}
					</Button>
				))}
			</ButtonGroup>
			{/* A cleared target or count keeps the one before: neither has a value that means unset. */}
			{precisionMode === 'target' ? (
				<div className="grid grid-cols-2 gap-4">
					<NumberPicker
						modObject={sim}
						testId="sim-precision-target"
						config={{
							id: 'sim-precision-target',
							label: i18n.t('sidebar.precision.target'),
							labelTooltip: i18n.t('sidebar.precision.target_tooltip'),
							float: true,
							positive: true,
							showZeroes: false,
							maxDecimalDigits: 2,
							storeSubscribe: sim => subscribeSimField(sim, 'target'),
							getValue: sim => sim.getPrecisionTarget(),
							setValue: (sim, target) => {
								if (target > 0) sim.setPrecisionTarget(target);
							},
						}}
					/>
					<NumberPicker
						modObject={sim}
						testId="sim-precision-max-multiplier"
						config={{
							id: 'sim-precision-max-multiplier',
							label: i18n.t('common.precision.max_multiplier'),
							labelTooltip: i18n.t('sidebar.precision.max_multiplier_tooltip'),
							positive: true,
							showZeroes: false,
							placeholder: i18n.t('common.precision.max_multiplier_none'),
							storeSubscribe: sim => subscribeSimField(sim, 'maxIterationMultiplier'),
							getValue: sim => sim.getMaxIterationMultiplier(),
							setValue: (sim, maxIterationMultiplier) => sim.setMaxIterationMultiplier(maxIterationMultiplier),
						}}
					/>
				</div>
			) : (
				<div className="flex items-end gap-2">
					<div className="min-w-0 flex-1">
						<NumberPicker
							modObject={sim}
							testId="sim-precision-iterations"
							config={{
								id: 'sim-precision-iterations',
								label: i18n.t('common.precision.iterations'),
								labelTooltip: i18n.t('sidebar.precision.iterations_tooltip'),
								positive: true,
								showZeroes: false,
								storeSubscribe: sim => subscribeSimField(sim, 'iterations'),
								getValue: sim => sim.getIterations(),
								setValue: (sim, newIterations) => {
									if (newIterations > 0) setIterations(sim, newIterations);
								},
							}}
						/>
					</div>
					{Sim.ITERATION_PRESETS.map(preset => (
						<Button
							key={preset}
							size="sm"
							variant={iterations === preset ? 'primary' : 'outline-primary'}
							aria-pressed={iterations === preset}
							data-testid="sim-precision-preset"
							onClick={() => setIterations(sim, preset)}>
							{formatToCompactNumber(preset)}
						</Button>
					))}
				</div>
			)}
		</div>
	);
};
