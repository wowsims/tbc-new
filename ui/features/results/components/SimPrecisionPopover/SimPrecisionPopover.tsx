import { PrecisionOptions } from '@features/components/PrecisionOptions';
import i18n from '@i18n/config';
import { useSim } from '@sim/context/SimHostContext';
import type { PrecisionSettings } from '@sim/settings/precision';
import { Sim } from '@sim/sim';
import { formatToCompactNumber } from '@sim/utils/format';
import { Button } from '@ui-kit/Button';
import { useStore } from 'zustand';

import { trackEvent } from '../../../../tracking/utils';

const t = (key: string) => i18n.t(`sidebar.precision.${key}`);

const setIterations = (sim: Sim, iterations: number) => {
	trackEvent({ action: 'settings', category: 'iterations', label: 'update', value: iterations });
	sim.setIterations(iterations);
};

/** The Simulate cog's body: Target ± with its target and Max, or a fixed count with the default and twice it as presets. */
export const SimPrecisionPopover = () => {
	const sim = useSim();
	const precisionMode = useStore(sim.store, s => s.sim.precisionMode);
	const iterations = useStore(sim.store, s => s.sim.iterations);
	const target = useStore(sim.store, s => s.sim.target);
	const maxIterationMultiplier = useStore(sim.store, s => s.sim.maxIterationMultiplier);

	// A cleared target or count keeps the one before: neither has a value that means unset.
	const onChange = (patch: Partial<PrecisionSettings>) => {
		if (patch.precisionMode) sim.setPrecisionMode(patch.precisionMode);
		if (patch.target) sim.setPrecisionTarget(patch.target);
		if (patch.maxIterationMultiplier !== undefined) sim.setMaxIterationMultiplier(patch.maxIterationMultiplier);
		if (patch.iterations) setIterations(sim, patch.iterations);
	};

	return (
		<div className="flex w-64 flex-col gap-2" data-testid="sim-precision-popover">
			<PrecisionOptions
				value={{ precisionMode, iterations, target, maxIterationMultiplier }}
				onChange={onChange}
				defaultIterations={Sim.DEFAULT_ITERATIONS}
				idPrefix="sim-precision"
				text={t}
				maxDecimalDigits={2}
				iterationsAside={Sim.ITERATION_PRESETS.map(preset => (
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
			/>
		</div>
	);
};
