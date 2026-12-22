import { Tabs } from '@base-ui/react/tabs';
import i18n from '@i18n/config';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Box } from '@ui-kit/Box';
import { Button } from '@ui-kit/Button';
import { CheckTile } from '@ui-kit/CheckTile';
import { Dialog } from '@ui-kit/Dialog';
import { DisclosureChevron, Icon } from '@ui-kit/Icon';
import { Pill } from '@ui-kit/Pill';
import { TabNav } from '@ui-kit/TabNav';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';

import { dropsNodeSelection, dropsNodeSelectionState, type DropsSelectionState, type DropsSourceNode } from '../../model/drops/sources';

export interface DropsSourcesDialogViewProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	tree: readonly DropsSourceNode[];
	selectedKeys: ReadonlySet<string>;
	onNodeSelectedChange: (node: DropsSourceNode, selected: boolean) => void;
	/** The worn items of the selected sources. The Select all row leaves them out of its item count, as the Sources header does. */
	wornItemIds?: ReadonlySet<number>;
	/** The key of a category or of a node under one. The dialog opens on its tab, with its tile open, in view and focused. */
	target?: string | null;
	/** Where focus goes at the close. An empty one leaves it to the dialog. */
	finalFocus?: RefObject<HTMLElement | null>;
}

const t = (key: string, values: Record<string, unknown> = {}) => i18n.t(`bulk_tab.drops.setup.${key}`, values);

const tabId = (category: DropsSourceNode) => `drops-sources-${category.key}`;

// Only a zone can be partly selected.
const tileMeta = (node: DropsSourceNode, state: DropsSelectionState, selectedKeys: ReadonlySet<string>) => {
	if (state === 'mixed') {
		const selection = dropsNodeSelection(node, selectedKeys);
		return [
			t('items_of', { selected: selection.items, total: node.itemIds.length }),
			t('sources_of', { selected: selection.leaves, total: node.leafKeys.length }),
		].join(' · ');
	}
	const zone = node.children.length > 0;
	return [t('item_count', { count: node.itemIds.length }), ...(zone ? [t('source_count', { count: node.leafKeys.length })] : [])].join(' · ');
};

interface SourceTileProps {
	node: DropsSourceNode;
	selectedKeys: ReadonlySet<string>;
	onNodeSelectedChange: DropsSourcesDialogViewProps['onNodeSelectedChange'];
	/** Only the target's tile has one: it takes the box the dialog focuses. */
	focusRef: RefObject<HTMLElement | null> | null;
}

// A press anywhere on the tile but its fold-out selects or deselects the whole node, and on a partly selected one
// selects the rest. The fold-out is a separate button.
const SourceTile = ({ node, selectedKeys, onNodeSelectedChange, focusRef }: SourceTileProps) => {
	const zone = node.children.length > 0;
	const targeted = focusRef !== null;
	const [open, setOpen] = useState(false);
	const [wasTargeted, setWasTargeted] = useState(false);
	const frame = useRef<HTMLDivElement>(null);
	const state = dropsNodeSelectionState(node, selectedKeys);
	// A tile can stay mounted from an earlier opening, so its sources fold out whenever it becomes the target.
	if (targeted !== wasTargeted) {
		setWasTargeted(targeted);
		if (targeted && zone) setOpen(true);
	}

	useEffect(() => {
		if (targeted) frame.current?.scrollIntoView({ block: 'nearest' });
	}, [targeted]);

	return (
		<Box
			ref={frame}
			border="surface-border"
			data-state={state}
			className="grid content-start gap-2 bg-surface data-[state=checked]:border-primary data-[state=checked]:bg-primary-dampened data-[state=mixed]:border-dashed data-[state=mixed]:border-primary">
			<CheckTile
				boxRef={focusRef}
				className="select-none"
				size="xs"
				value={state === 'checked'}
				indeterminate={state === 'mixed'}
				onChange={checked => onNodeSelectedChange(node, checked)}
				title={<span className="truncate font-semibold">{node.label}</span>}
				meta={tileMeta(node, state, selectedKeys)}
				trailing={
					zone && (
						<Button
							iconOnly
							aria-label={t('show_sources', { name: node.label })}
							aria-expanded={open}
							className="shrink-0 text-gray-400"
							onClick={() => setOpen(wasOpen => !wasOpen)}>
							<DisclosureChevron open={open} className="size-4" />
						</Button>
					)
				}
			/>
			{open && (
				<div className="-mx-2 -mb-2 flex flex-wrap gap-2 bg-background p-2">
					{node.children.map(source => {
						const pressed = selectedKeys.has(source.key);
						return (
							<Button
								key={source.key}
								variant={pressed ? 'field' : 'outline-field'}
								size="sm"
								aria-pressed={pressed}
								className="max-w-full min-w-0"
								onClick={() => onNodeSelectedChange(source, !pressed)}>
								<Icon name={pressed ? 'check' : 'plus'} fixedWidth className={pressed ? 'shrink-0 text-primary' : 'shrink-0 text-gray-400'} />
								<span className="truncate">{source.label}</span>
								<span className="shrink-0 text-gray-400 tabular-nums">{source.itemIds.length}</span>
							</Button>
						);
					})}
				</div>
			)}
		</Box>
	);
};

interface CategorySelectionProps {
	category: DropsSourceNode;
	selectedKeys: ReadonlySet<string>;
	onNodeSelectedChange: DropsSourcesDialogViewProps['onNodeSelectedChange'];
	wornItemIds: DropsSourcesDialogViewProps['wornItemIds'];
}

// A press selects every source of the tab, or deselects them all when all are selected, and on a partly selected tab
// selects the rest.
const CategorySelection = ({ category, selectedKeys, onNodeSelectedChange, wornItemIds }: CategorySelectionProps) => {
	const state = dropsNodeSelectionState(category, selectedKeys);
	const selection = dropsNodeSelection(category, selectedKeys, wornItemIds);
	return (
		<div className="col-span-full flex items-center justify-between gap-2">
			<span className="text-sm text-gray-400">
				{[t('sources_selected_of', { selected: selection.leaves, total: category.leafKeys.length }), t('item_count', { count: selection.items })].join(
					' · ',
				)}
			</span>
			<BooleanPicker
				id={useId()}
				label={t('select_all')}
				reverse
				layout="inline"
				size="xs"
				value={state === 'checked'}
				indeterminate={state === 'mixed'}
				onChange={checked => onNodeSelectedChange(category, checked)}
				testId="drops-sources-select-all"
			/>
		</div>
	);
};

// Only the open tab mounts its tiles, since Quests and Vendors hold many zones.
export const DropsSourcesDialogView = ({
	open,
	onOpenChange,
	tree,
	selectedKeys,
	onNodeSelectedChange,
	wornItemIds,
	target = null,
	finalFocus,
}: DropsSourcesDialogViewProps) => {
	const [tab, setTab] = useState<string | null>(null);
	const [shownTarget, setShownTarget] = useState<string | null>(null);
	const targetBox = useRef<HTMLElement>(null);
	// A new target moves to its category's tab once, so a tab picked after it stays.
	if (target !== shownTarget) {
		setShownTarget(target);
		const category = tree.find(node => node.key === target || node.children.some(child => child.key === target));
		if (category) setTab(tabId(category));
	}
	const active = tree.find(category => tabId(category) === tab) ?? tree[0];

	return (
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			initialFocus={targetBox}
			finalFocus={finalFocus}
			size="xl"
			title={t('sources_title')}
			testId="drops-sources-dialog">
			{active === undefined ? (
				<p className="mb-0 text-gray-400">{t('sources_none')}</p>
			) : (
				<Tabs.Root className="contents" value={tabId(active)} onValueChange={next => setTab(String(next))}>
					<TabNav
						tabs={tree.map(category => {
							const reached = category.children.filter(child => dropsNodeSelectionState(child, selectedKeys) !== 'unchecked').length;
							return {
								id: tabId(category),
								label: (
									<span className="flex items-center gap-2">
										{category.label}
										<Pill size="xs" tone={reached > 0 ? 'primary' : 'neutral'} className="tabular-nums">
											{reached}/{category.children.length}
										</Pill>
									</span>
								),
							};
						})}
					/>
					{tree.map(category => (
						<Tabs.Panel
							key={category.key}
							value={tabId(category)}
							id={tabId(category)}
							className="grid grid-cols-1 content-start items-start gap-2 pt-4 sm:grid-cols-2 lg:grid-cols-3">
							<CategorySelection
								category={category}
								selectedKeys={selectedKeys}
								onNodeSelectedChange={onNodeSelectedChange}
								wornItemIds={wornItemIds}
							/>
							{category.children.map(child => (
								<SourceTile
									key={child.key}
									node={child}
									selectedKeys={selectedKeys}
									onNodeSelectedChange={onNodeSelectedChange}
									focusRef={child.key === target ? targetBox : null}
								/>
							))}
						</Tabs.Panel>
					))}
				</Tabs.Root>
			)}
		</Dialog>
	);
};
