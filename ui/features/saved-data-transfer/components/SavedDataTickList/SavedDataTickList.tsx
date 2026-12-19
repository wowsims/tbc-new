import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { useId } from 'react';

export interface SavedDataTickRow {
	name: string;
	note?: string;
	checked: boolean;
}

export interface SavedDataTickListProps {
	rows: readonly SavedDataTickRow[];
	onChange: (index: number, checked: boolean) => void;
}

export const SavedDataTickList = ({ rows, onChange }: SavedDataTickListProps) => {
	const idPrefix = useId();
	return (
		<div
			className="mt-2 mb-2 grid max-h-[30vh] grid-cols-auto-fit-220 gap-x-4 gap-y-1 overflow-y-auto"
			data-testid="saved-data-tick-list">
			{rows.map(({ name, note, checked }, index) => (
				<div key={index} className="flex items-center gap-2 wrap-anywhere" data-testid="saved-data-tick-row">
					<BooleanPicker
						modObject={null}
						config={{ id: `${idPrefix}-${index}`, label: name, layout: 'inline', value: checked, onChange: next => onChange(index, next) }}
					/>
					{note && (
						<span className="min-w-0 text-sm wrap-anywhere text-muted" data-testid="saved-data-tick-note">
							{note}
						</span>
					)}
				</div>
			))}
		</div>
	);
};
