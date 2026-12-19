import i18n from '@i18n/config';
import type { PrecisionSettings } from '@sim/settings/precision';
import type { PrecisionMode } from '@sim/state/sim_store';
import type { StoreSubscribe } from '@sim/state/subscriptions';
import { Button } from '@ui-kit/Button';
import { ButtonGroup } from '@ui-kit/ButtonGroup';
import { NumberPicker } from '@ui-kit/NumberPicker';

const MODES: ReadonlyArray<PrecisionMode> = ['target', 'iterations'];

/** The settings a run's precision is read from and written to. */
export interface PrecisionModel {
	readonly precision: PrecisionSettings;
	setPrecision(patch: Partial<PrecisionSettings>): void;
}

export type PrecisionText = (key: 'target' | 'target_tooltip' | 'iterations_tooltip' | 'max_multiplier_tooltip') => string;

export interface PrecisionOptionsProps<Model extends PrecisionModel> {
	model: Model;
	/** Rings when the model's precision changes. */
	storeSubscribe: (model: Model) => StoreSubscribe;
	precisionMode: PrecisionMode;
	/** The count an empty Iterations field runs: the sim's own. */
	defaultIterations: number;
	/** Each field's id and test id start with it, and the fieldset's test id is `${idPrefix}-options`. */
	idPrefix: string;
	text: PrecisionText;
	/** The target's decimals. */
	maxDecimalDigits: number;
	disabled?: boolean;
}

/** A run's precision: Target ± with its target and Max, or a fixed count. Like the Simulate popover's, but the run's own. */
export const PrecisionOptions = <Model extends PrecisionModel>({
	model,
	storeSubscribe,
	precisionMode,
	defaultIterations,
	idPrefix,
	text,
	maxDecimalDigits,
	disabled,
}: PrecisionOptionsProps<Model>) => (
	<fieldset className="mb-3 flex max-w-80 flex-col gap-2" disabled={disabled} data-testid={`${idPrefix}-options`}>
		<span className="font-bold">{i18n.t('common.precision.label')}</span>
		<ButtonGroup size="sm" aria-label={i18n.t('common.precision.label')}>
			{MODES.map(mode => (
				<Button
					key={mode}
					size="sm"
					variant={precisionMode === mode ? 'primary' : 'outline-primary'}
					aria-pressed={precisionMode === mode}
					onClick={() => model.setPrecision({ precisionMode: mode })}>
					{i18n.t(`common.precision.mode_${mode}`)}
				</Button>
			))}
		</ButtonGroup>
		{precisionMode === 'target' ? (
			<div className="grid grid-cols-2 gap-4">
				<NumberPicker
					modObject={model}
					testId={`${idPrefix}-target`}
					config={{
						id: `${idPrefix}-target`,
						label: text('target'),
						labelTooltip: text('target_tooltip'),
						float: true,
						positive: true,
						showZeroes: false,
						maxDecimalDigits,
						storeSubscribe,
						getValue: subject => subject.precision.target,
						// A cleared target is 0, which leaves the run disabled until a target is entered.
						setValue: (subject, target) => subject.setPrecision({ target }),
					}}
				/>
				<NumberPicker
					modObject={model}
					testId={`${idPrefix}-max-multiplier`}
					config={{
						id: `${idPrefix}-max-multiplier`,
						label: i18n.t('common.precision.max_multiplier'),
						labelTooltip: text('max_multiplier_tooltip'),
						positive: true,
						showZeroes: false,
						placeholder: i18n.t('common.precision.max_multiplier_none'),
						storeSubscribe,
						getValue: subject => subject.precision.maxIterationMultiplier,
						setValue: (subject, maxIterationMultiplier) => subject.setPrecision({ maxIterationMultiplier }),
					}}
				/>
			</div>
		) : (
			<NumberPicker
				modObject={model}
				testId={`${idPrefix}-iterations`}
				config={{
					id: `${idPrefix}-iterations`,
					label: i18n.t('common.precision.iterations'),
					labelTooltip: text('iterations_tooltip'),
					positive: true,
					showZeroes: false,
					placeholder: String(defaultIterations),
					storeSubscribe,
					getValue: subject => subject.precision.iterations,
					setValue: (subject, iterations) => subject.setPrecision({ iterations }),
				}}
			/>
		)}
	</fieldset>
);
