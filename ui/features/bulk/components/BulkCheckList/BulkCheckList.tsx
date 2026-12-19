import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { useId } from 'react';

import type { SavedRef } from '../../model/builds/saved_refs';

export interface BulkCheckRow {
	ref: SavedRef;
	name: string;
	summary: string;
	checked: boolean;
	/** A row with one shows unchecked and cannot be ticked, whatever `checked` says. */
	disabledReason?: string;
}

export interface BulkCheckListProps {
	/** `presets` heads the presets. A list with no presets leaves it out. */
	strings: { presets?: string; saved: string; empty: string };
	/** The first row, or null for a list with no current entry. */
	current: { label: string; summary: string; checked: boolean; onCheckedChange: (checked: boolean) => void } | null;
	presets: readonly BulkCheckRow[];
	saved: readonly BulkCheckRow[];
	onCheckedChange: (ref: SavedRef, checked: boolean) => void;
	testIds: { list: string; row: string; current?: string };
}

interface CheckRowProps {
	id: string;
	label: string;
	summary: string;
	checked: boolean;
	disabledReason?: string;
	onChange: (checked: boolean) => void;
	testId?: string;
}

// The summary, or the reason a row cannot be ticked, shows on the label's hover.
const CheckRow = ({ id, label, summary, checked, disabledReason, onChange, testId }: CheckRowProps) => (
	<div className="wrap-anywhere" data-testid={testId}>
		<BooleanPicker
			modObject={null}
			config={{
				id,
				label,
				// An element, since a string tooltip is read as markup and the reason quotes a saved name.
				labelTooltip: <>{disabledReason ?? summary}</>,
				layout: 'inline',
				value: disabledReason ? false : checked,
				onChange,
				enableWhen: () => !disabledReason,
			}}
		/>
	</div>
);

export const BulkCheckList = ({ strings, current, presets, saved, onCheckedChange, testIds }: BulkCheckListProps) => {
	const idPrefix = useId();
	// A labelled group per heading, so two rows of one name under two headings read apart.
	const group = (key: string, heading: string, rows: readonly BulkCheckRow[]) =>
		rows.length > 0 && (
			<div key={key} role="group" aria-labelledby={`${idPrefix}-${key}`} className="grid gap-1">
				<h6 id={`${idPrefix}-${key}`} className="mb-0 text-sm text-muted">
					{heading}
				</h6>
				{rows.map((row, index) => (
					<CheckRow
						key={row.name}
						id={`${idPrefix}-${key}-${index}`}
						label={row.name}
						summary={row.summary}
						checked={row.checked}
						disabledReason={row.disabledReason}
						onChange={checked => onCheckedChange(row.ref, checked)}
						testId={testIds.row}
					/>
				))}
			</div>
		);

	return (
		<div className="grid gap-2" data-testid={testIds.list}>
			{current && (
				<CheckRow
					id={`${idPrefix}-current`}
					label={current.label}
					summary={current.summary}
					checked={current.checked}
					onChange={current.onCheckedChange}
					testId={testIds.current}
				/>
			)}
			{group('presets', strings.presets ?? '', presets)}
			{group('saved', strings.saved, saved)}
			{!presets.length && !saved.length && <p className="mb-0 text-sm text-muted">{strings.empty}</p>}
		</div>
	);
};
