import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { ConfirmPopover } from '@ui-kit/ConfirmPopover';
import { Icon } from '@ui-kit/Icon';
import { Tree } from '@ui-kit/Tree';
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from 'react';

import { type BulkSetupLabels, BulkSetupLines, bulkSetupText } from '../BulkSetupLabel';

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
	/** `to` is the row index the dragged row lands before, read against the rows as they are before it leaves. */
	onMove(key: string, to: number): void;
	testIds: { list: string; row: string; current: string };
}

const t = (key: string, bundle: string) => i18n.t(`bulk_tab.builds.bundles.${key}`, { bundle });

// A disabled row's reason, and a named row's parts after it, show below the row, clear of the row's own buttons, on
// the label's hover, and on the box's focus when the row is disabled.
export const BulkBundleList = ({ current, rows, onCheckedChange, onEdit, onDelete, onMove, testIds }: BulkBundleListProps) => {
	const idPrefix = useId();
	const [confirming, setConfirming] = useState<string | null>(null);
	const editButtons = useRef(new Map<string, HTMLButtonElement>());
	const list = useRef<HTMLDivElement>(null);
	// The row whose handle takes focus once a move by keyboard lands, since rows are keyed by their place.
	const movedTo = useRef<number | null>(null);
	useLayoutEffect(() => {
		if (movedTo.current === null) return;
		list.current?.querySelectorAll<HTMLElement>('.ui-tree-item-handle')[movedTo.current]?.focus();
		movedTo.current = null;
	}, [rows]);
	// The arrow keys on a row's handle move it one place, as dragging it does.
	const onHandleKeyDown = (event: KeyboardEvent, key: string, index: number) => {
		const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
		if (!step || !(event.target as HTMLElement).classList.contains('ui-tree-item-handle')) return;
		event.preventDefault();
		if (index + step < 0 || index + step >= rows.length) return;
		movedTo.current = index + step;
		onMove(key, step < 0 ? index - 1 : index + 2);
	};
	return (
		<div ref={list} className="grid gap-2" data-testid={testIds.list}>
			<BooleanPicker
				id={`${idPrefix}-current`}
				// Indented by the handle and its gap, so its box lines up with the bundles' boxes below.
				className={rows.length > 0 ? 'pl-4 wrap-anywhere' : 'wrap-anywhere'}
				label={current.label}
				layout="inline"
				size="xs"
				value={current.checked}
				onChange={current.onCheckedChange}
				testId={testIds.current}
			/>
			{rows.length > 0 && (
				<Tree.Root density="compact" sortable={{ onMove: ({ from, to }) => onMove(from.id, to.index) }}>
					<Tree.Items>
						{rows.map((row, index) => {
							const detailsId = row.disabledReason || row.parts ? `${idPrefix}-${index}-details` : undefined;
							const problemId = row.problem ? `${idPrefix}-${index}-problem` : undefined;
							const describedBy = [detailsId, problemId].filter(Boolean).join(' ') || undefined;
							return (
								<Tree.Item key={row.key} id={row.key} testId={testIds.row}>
									<Tree.Item.Header>
										<span className="contents" onKeyDown={event => onHandleKeyDown(event, row.key, index)}>
											<Tree.Item.Handle label={t('move', row.label)} />
										</span>
										<Tree.Item.Title as="div">
											<BooleanPicker
												id={`${idPrefix}-${index}`}
												className="min-w-0 wrap-anywhere"
												label={row.label}
												// An element, since a string tooltip is read as markup and this one quotes saved names.
												labelTooltip={
													detailsId && (
														<>
															{row.disabledReason && <span className="block">{row.disabledReason}</span>}
															{row.parts && <BulkSetupLines labels={row.parts} />}
														</>
													)
												}
												labelTooltipPlace="bottom"
												layout="inline"
												size="xs"
												value={row.disabledReason || row.problem ? false : row.checked}
												disabled={!!row.disabledReason || !!row.problem}
												focusableWhenDisabled
												aria-describedby={describedBy}
												onChange={checked => onCheckedChange(row.key, checked)}
											/>
											{detailsId && (
												<span id={detailsId} className="sr-only">
													{[row.disabledReason, row.parts && bulkSetupText(row.parts)].filter(Boolean).join('. ')}
												</span>
											)}
										</Tree.Item.Title>
										<Tree.Item.Aside>
											<Button
												ref={element => {
													if (element) editButtons.current.set(row.key, element);
													else editButtons.current.delete(row.key);
												}}
												iconOnly
												aria-label={t('edit', row.label)}
												aria-describedby={describedBy}
												onClick={() => onEdit(row.key)}>
												<Icon name="pencil" />
											</Button>
											<ConfirmPopover
												open={confirming === row.key}
												onOpenChange={open => setConfirming(open ? row.key : null)}
												trigger={<Icon name="xmark" />}
												triggerClassName="text-link-danger"
												triggerProps={{ 'aria-label': t('delete', row.label), 'aria-describedby': describedBy }}
												confirmLabel={i18n.t('common.delete')}
												onConfirm={() => onDelete(row.key)}>
												{t('delete_confirm', row.label)}
											</ConfirmPopover>
										</Tree.Item.Aside>
									</Tree.Item.Header>
									{row.problem && (
										// Indented past the handle, the box and their gaps, so the line starts under the label.
										<Tree.Item.Body className="flex flex-wrap items-baseline gap-x-2 pl-12 text-xs">
											<span className={row.problem.tone === 'danger' ? 'text-link-danger' : 'text-muted'}>
												<Icon name="triangle-exclamation" aria-hidden className="mr-1" />
												<span id={problemId}>{row.problem.text}</span>
											</span>
											{row.problem.fixable && (
												<Button
													variant="link"
													size="sm"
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
										</Tree.Item.Body>
									)}
								</Tree.Item>
							);
						})}
					</Tree.Items>
				</Tree.Root>
			)}
		</div>
	);
};
