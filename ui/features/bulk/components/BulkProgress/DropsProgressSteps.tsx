import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import { Spinner } from '@ui-kit/Spinner';
import { type Ref, useImperativeHandle, useState } from 'react';

import type { BulkDropsPhases } from '../../model/run/progress';

export type DropsProgressStepsProps = Pick<BulkDropsPhases, 'phases' | 'running'>;

// What the run goes through, so the dialog says what follows the phase its bar counts.
export const DropsProgressSteps = ({ phases, running }: DropsProgressStepsProps) => (
	<ol className="mb-0 grid list-none gap-1 p-0 text-left text-sm" data-testid="drops-progress-steps">
		{phases.map((step, index) => {
			const state = index < running ? 'done' : index === running ? 'running' : 'pending';
			return (
				<li
					key={step}
					className="flex items-center gap-2 data-[state=pending]:opacity-50"
					data-state={state}
					aria-current={state === 'running' ? 'step' : undefined}
					data-testid="drops-progress-step">
					<span className="flex w-4 shrink-0 justify-center">
						{state === 'done' && <Icon name="circle-check" className="text-success" title={i18n.t('common.progress.done')} />}
						{state === 'running' && <Spinner size="xs" tone="strong" label={i18n.t('common.progress.running')} />}
						{state === 'pending' && <span aria-hidden>{index + 1}</span>}
					</span>
					{i18n.t(`bulk_tab.progress.drops_steps.${step}`)}
				</li>
			);
		})}
	</ol>
);

export interface DropsProgressStepsHandle {
	setSteps: (steps: Pick<BulkDropsPhases, 'running'>) => void;
}

/** Takes the running phase through `ref`, as `HandleBulkProgressSteps` does. */
export const HandleDropsProgressSteps = ({ phases, ref }: Pick<BulkDropsPhases, 'phases'> & { ref?: Ref<DropsProgressStepsHandle> }) => {
	const [running, setRunning] = useState(0);
	useImperativeHandle(ref, () => ({ setSteps: steps => setRunning(steps.running) }), []);
	return <DropsProgressSteps phases={phases} running={running} />;
};
