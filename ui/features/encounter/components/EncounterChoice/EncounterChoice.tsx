import { ChoiceField, type ChoiceFieldProps, type ChoiceOption } from '@ui-kit/ChoiceField';

export interface EncounterChoiceProps<V> {
	/** The block's test id. The select's id is `${id}-pick` and the summary's `${id}-summary`. */
	id: string;
	label: string;
	labelTooltip: string;
	options: ReadonlyArray<ChoiceOption<V>>;
	value: V;
	/** Two values are the same pick. It defaults to `Object.is`. */
	equals?(a: V, b: V): boolean;
	/** The picked encounter's formatEncounterSummary. */
	summary: string;
	onChange(value: V): void;
	/** An option's hover card, the encounter picking it applies. */
	renderOptionTooltip?: ChoiceFieldProps<V>['renderOptionTooltip'];
	/** On the field. */
	className?: string;
}

// The summary is hint text under the select, which a field description would draw as a filled box like an input.
export const EncounterChoice = <V,>({
	id,
	label,
	labelTooltip,
	options,
	value,
	equals,
	summary,
	onChange,
	renderOptionTooltip,
	className,
}: EncounterChoiceProps<V>) => (
	<div className="grid gap-1" data-testid={id}>
		<ChoiceField
			id={`${id}-pick`}
			className={className}
			label={label}
			labelTooltip={labelTooltip}
			options={options}
			value={value}
			equals={equals}
			renderValue={({ label: picked }) => <span className="truncate">{picked}</span>}
			aria-describedby={`${id}-summary`}
			renderOptionTooltip={renderOptionTooltip}
			onChange={onChange}
		/>
		<p id={`${id}-summary`} className="mb-0 text-xs text-gray-400">
			{summary}
		</p>
	</div>
);
