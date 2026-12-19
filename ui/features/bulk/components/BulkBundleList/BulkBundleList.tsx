import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ConfirmPopover } from '@ui-kit/ConfirmPopover';
import { Icon } from '@ui-kit/Icon';
import { useId, useRef, useState } from 'react';

import { type BulkSetupLabels, BulkSetupLines } from '../BulkSetupLabel';

export interface BulkBundleListProps {
	current: { label: string; checked: boolean; onCheckedChange(checked: boolean): void };
	/**
	 * A row with a `disabledReason` shows unchecked and cannot be ticked, whatever `checked` says. A named row's label is
	 * its name, and `parts` holds its four parts. A row with a `problem` is the same, and its text shows under the label,
	 * with a Fix button when it is `fixable`, which opens the row's edit.
	 */
	rows: ReadonlyArray<{
		key: string;
		label: string;
		checked: boolean;
		disabledReason?: string;
		problem?: { text: string; tone: 'danger' | 'muted'; fixable?: boolean };
		parts?: BulkSetupLabels;
	}>;
	onCheckedChange(key: string, checked: boolean): void;
	onEdit(key: string): void;
	onDelete(key: string): void;
	testIds: { list: string; row: string; current: string };
}

const t = (key: string, bundle: string) => i18n.t(`bulk_tab.builds.bundles.${key}`, { bundle });

// A disabled row's reason, and a named row's parts after it, show on the label's hover.
export const BulkBundleList = ({ current, rows, onCheckedChange, onEdit, onDelete, testIds }: BulkBundleListProps) => {
	const idPrefix = useId();
	const [confirming, setConfirming] = useState<string | null>(null);
	const editButtons = useRef(new Map<string, HTMLButtonElement>());
	return (
		<div className="grid gap-2" data-testid={testIds.list}>
			<div className="wrap-anywhere" data-testid={testIds.current}>
				<BooleanPicker
					modObject={null}
					config={{ id: `${idPrefix}-current`, label: current.label, layout: 'inline', value: current.checked, onChange: current.onCheckedChange }}
				/>
			</div>
			{rows.map((row, index) => {
				const details = (row.disabledReason || row.parts) && (
					<>
						{row.disabledReason && <span className="block">{row.disabledReason}</span>}
						{row.parts && <BulkSetupLines labels={row.parts} />}
					</>
				);
				return (
					<div key={row.key} className="grid gap-1" data-testid={testIds.row}>
						<div className="flex items-center gap-2">
							<div className="min-w-0 flex-1 wrap-anywhere">
								<BooleanPicker
									modObject={null}
									config={{
										id: `${idPrefix}-${index}`,
										label: row.label,
										labelTooltip: details || undefined,
										layout: 'inline',
										value: row.disabledReason || row.problem ? false : row.checked,
										onChange: checked => onCheckedChange(row.key, checked),
										enableWhen: () => !row.disabledReason && !row.problem,
									}}
								/>
							</div>
							<Button
								ref={element => {
									if (element) editButtons.current.set(row.key, element);
									else editButtons.current.delete(row.key);
								}}
								iconOnly
								aria-label={t('edit', row.label)}
								data-testid="bulk-bundle-edit"
								onClick={() => onEdit(row.key)}>
								<Icon name="pencil-alt" />
							</Button>
							<ConfirmPopover
								open={confirming === row.key}
								onOpenChange={open => setConfirming(open ? row.key : null)}
								trigger={<Icon name="times" />}
								triggerClassName="text-link-danger"
								triggerProps={{ 'aria-label': t('delete', row.label) }}
								confirmLabel={i18n.t('common.delete')}
								onConfirm={() => onDelete(row.key)}>
								{t('delete_confirm', row.label)}
							</ConfirmPopover>
						</div>
						{row.problem && (
							// Indented past the box, so the line starts under the label.
							<div className="flex flex-wrap items-baseline gap-x-2 pl-6 text-sm" data-testid="bulk-bundle-problem">
								<span className={row.problem.tone === 'danger' ? 'text-danger' : 'text-muted'}>
									<Icon name="exclamation-triangle" className="mr-1" />
									{row.problem.text}
								</span>
								{row.problem.fixable && (
									<Button
										variant="link"
										aria-label={t('fix_label', row.label)}
										onClick={() => {
											// The Fix button leaves with the problem once saved, so focus moves to the row's Edit button,
											// which the dialog returns it to.
											editButtons.current.get(row.key)?.focus();
											onEdit(row.key);
										}}>
										{i18n.t('bulk_tab.builds.bundles.fix')}
									</Button>
								)}
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
};
