import i18n from '@i18n/config';
import type { StatWeightActionSettings } from '@sim/settings/stat_weight_settings';
import type { PrecisionMode } from '@sim/state/sim_store';
import { Button } from '@ui-kit/Button';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { NumberPicker } from '@ui-kit/NumberPicker';

const MODES: ReadonlyArray<PrecisionMode> = ['target', 'iterations'];

const text = (key: string) => i18n.t(`sidebar.buttons.stat_weights.precision.${key}`);

export interface PrecisionOptionsProps {
	settings: StatWeightActionSettings;
	precisionMode: PrecisionMode;
	/** The count an empty Iterations field runs: the sim's own. */
	defaultIterations: number;
	disabled?: boolean;
}

/** The EP run's precision: Target ± with its target and Max, or a fixed count. Like the Simulate popover's, but the EP dialog's own. */
export const PrecisionOptions = ({ settings, precisionMode, defaultIterations, disabled }: PrecisionOptionsProps) => (
	<fieldset className="mb-3 flex max-w-80 flex-col gap-2" disabled={disabled} data-testid="ep-precision-options">
		<span className="font-bold">{i18n.t('common.precision.label')}</span>
		<ButtonGroup size="sm" aria-label={i18n.t('common.precision.label')}>
			{MODES.map(mode => (
				<Button
					key={mode}
					size="sm"
					variant={precisionMode === mode ? 'primary' : 'outline-primary'}
					aria-pressed={precisionMode === mode}
					onClick={() => settings.setPrecision({ precisionMode: mode })}>
					{i18n.t(`common.precision.mode_${mode}`)}
				</Button>
			))}
		</ButtonGroup>
		{precisionMode === 'target' ? (
			<div className="grid grid-cols-2 gap-4">
				<NumberPicker
					modObject={settings}
					testId="ep-precision-target"
					config={{
						id: 'ep-precision-target',
						label: text('target'),
						labelTooltip: text('target_tooltip'),
						float: true,
						positive: true,
						showZeroes: false,
						maxDecimalDigits: 4,
						storeField: 'statWeights:settings',
						getValue: subject => subject.precision.target,
						// A cleared target is 0, which leaves Calculate disabled until a target is entered.
						setValue: (subject, target) => subject.setPrecision({ target }),
					}}
				/>
				<NumberPicker
					modObject={settings}
					testId="ep-precision-max-multiplier"
					config={{
						id: 'ep-precision-max-multiplier',
						label: i18n.t('common.precision.max_multiplier'),
						labelTooltip: text('max_multiplier_tooltip'),
						positive: true,
						showZeroes: false,
						placeholder: i18n.t('common.precision.max_multiplier_none'),
						storeField: 'statWeights:settings',
						getValue: subject => subject.precision.maxIterationMultiplier,
						setValue: (subject, maxIterationMultiplier) => subject.setPrecision({ maxIterationMultiplier }),
					}}
				/>
			</div>
		) : (
			<NumberPicker
				modObject={settings}
				testId="ep-precision-iterations"
				config={{
					id: 'ep-precision-iterations',
					label: i18n.t('common.precision.iterations'),
					labelTooltip: text('iterations_tooltip'),
					positive: true,
					showZeroes: false,
					placeholder: String(defaultIterations),
					storeField: 'statWeights:settings',
					getValue: subject => subject.precision.iterations,
					setValue: (subject, iterations) => subject.setPrecision({ iterations }),
				}}
			/>
		)}
	</fieldset>
);
