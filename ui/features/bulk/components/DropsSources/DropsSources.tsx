import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Chip } from '@ui-kit/Chip';
import { Icon } from '@ui-kit/Icon';
import { Pill } from '@ui-kit/Pill';
import { SearchComboBox } from '@ui-kit/SearchComboBox';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { type RefObject, useId, useMemo, useState } from 'react';

import {
	DROPS_SEARCH_MIN_LENGTH,
	dropsNodeSelectionState,
	type DropsQuickPick,
	type DropsSearchHit,
	type DropsSourceChip,
	dropsSourceChips,
	type DropsSourceNode,
	dropsSourceSearch,
} from '../../model/drops/sources';

export interface DropsSourcesViewProps {
	tree: readonly DropsSourceNode[];
	/** The selected leaf keys, which may name nodes the tree does not list. */
	selectedKeys: ReadonlySet<string>;
	onNodeSelectedChange: (node: DropsSourceNode, selected: boolean) => void;
	quickPicks: readonly DropsQuickPick[];
	onQuickPick: (pick: DropsQuickPick | 'clear') => void;
	/** Opens the source list, on a chip's node when given. */
	onBrowse: (node?: DropsSourceNode) => void;
	/** The distinct items of the selected sources, as the Items card counts them. */
	items: number;
	/** The search field, which takes focus when a chip that held it leaves. */
	searchRef: RefObject<HTMLInputElement | null>;
}

const t = (key: string, values: Record<string, unknown> = {}) => i18n.t(`bulk_tab.drops.setup.${key}`, values);

const HIT_ICONS = { checked: 'check', mixed: 'minus', unchecked: 'plus' } as const;

const HitLabel = ({ hit }: { hit: DropsSearchHit }) => {
	const { label } = hit.node;
	const [start, end] = hit.match;
	return (
		<>
			{label.slice(0, start)}
			<strong>{label.slice(start, end)}</strong>
			{label.slice(end)}
		</>
	);
};

const SourceHit = ({ hit, selectedKeys }: { hit: DropsSearchHit; selectedKeys: ReadonlySet<string> }) => {
	const state = dropsNodeSelectionState(hit.node, selectedKeys);
	return (
		<>
			<Icon name={HIT_ICONS[state]} fixedWidth className={state === 'unchecked' ? 'shrink-0 text-gray-400' : 'shrink-0 text-primary'} />
			<span className="min-w-0 grow truncate">
				<HitLabel hit={hit} />
				{hit.detail && <span className="text-gray-400"> · {hit.detail}</span>}
				{state === 'mixed' && <span className="sr-only">, {t('partly_selected')}</span>}
			</span>
			<span className="shrink-0 text-xs text-gray-400">{t('item_count', { count: hit.node.itemIds.length })}</span>
		</>
	);
};

type SearchProps = Pick<DropsSourcesViewProps, 'tree' | 'selectedKeys' | 'onNodeSelectedChange'> & { inputRef: RefObject<HTMLInputElement | null> };

// A hit reads as selected only while its node is wholly selected, so a press on a partly selected zone selects the rest
// of it.
const SourceSearch = ({ tree, selectedKeys, onNodeSelectedChange, inputRef }: SearchProps) => {
	const [query, setQuery] = useState('');
	const groups = useMemo(
		() => dropsSourceSearch(tree, query).map(group => ({ key: group.category.key, label: group.category.label, items: group.hits })),
		[tree, query],
	);

	return (
		<SearchComboBox
			query={query}
			onQueryChange={setQuery}
			groups={groups}
			itemKey={hit => hit.node.key}
			itemLabel={hit => hit.node.label}
			isItemSelected={hit => dropsNodeSelectionState(hit.node, selectedKeys) === 'checked'}
			onItemPress={(hit, selected) => onNodeSelectedChange(hit.node, selected)}
			renderItem={hit => <SourceHit hit={hit} selectedKeys={selectedKeys} />}
			label={t('search_sources')}
			placeholder={t('search_sources_placeholder')}
			emptyText={t('search_sources_empty')}
			icon="magnifying-glass"
			minQueryLength={DROPS_SEARCH_MIN_LENGTH}
			inputRef={inputRef}
		/>
	);
};

// Above this many sources a zone's tooltip lists them in two columns.
const TOOLTIP_ONE_COLUMN_MAX = 10;

interface SourceChipProps {
	chip: DropsSourceChip;
	selectedKeys: ReadonlySet<string>;
	/** A zone's chip lists the zone's sources in a tooltip and in its description. */
	listsSources: boolean;
	onShow: () => void;
	onRemove: () => void;
}

const SourceChip = ({ chip, selectedKeys, listsSources, onShow, onRemove }: SourceChipProps) => {
	const { node, detail, selection } = chip;
	const tooltipId = useId();
	const name = [
		node.label,
		...(detail ? [detail] : []),
		...(selection ? [t('sources_of', { selected: selection.leaves, total: node.leafKeys.length })] : []),
	].join(', ');
	const names = (sources: readonly DropsSourceNode[]) => sources.map(source => source.label).join(', ');
	const selectedSources = node.children.filter(source => selectedKeys.has(source.key));
	const deselectedSources = node.children.filter(source => !selectedKeys.has(source.key));
	const twoColumns = node.children.length > TOOLTIP_ONE_COLUMN_MAX;
	return (
		<li className="flex max-w-full min-w-0">
			<Chip
				nameProps={{
					className: 'min-w-0',
					'aria-label': t('show_source', { name }),
					...(listsSources ? { 'aria-describedby': `${tooltipId}-text`, ...tooltipAnchorProps(tooltipId) } : {}),
				}}
				className="max-w-full min-w-0"
				onSelect={onShow}
				label={
					<span className="flex min-w-0 items-center gap-2">
						<span className="truncate">
							{node.label}
							{detail && <span className="text-gray-400"> · {detail}</span>}
						</span>
						{selection && (
							<span className="shrink-0 text-gray-400 tabular-nums">
								{selection.leaves}/{node.leafKeys.length}
							</span>
						)}
						<Pill size="xs" count className="shrink-0">
							{selection ? selection.items : node.itemIds.length}
						</Pill>
					</span>
				}
				confirmDelete={false}
				deleteLabel={t('remove', { name })}
				onDelete={onRemove}
				testId="drops-source-chip"
			/>
			{listsSources && (
				<>
					<span id={`${tooltipId}-text`} className="sr-only">
						{[
							...(selectedSources.length > 0 ? [t('sources_selected', { names: names(selectedSources) })] : []),
							...(deselectedSources.length > 0 ? [t('sources_not_selected', { names: names(deselectedSources) })] : []),
						].join('. ')}
					</span>
					<Tooltip
						id={tooltipId}
						align="start"
						maxWidth={twoColumns ? 'max-w-tooltip-dropdown max-md:max-w-tooltip-sm' : undefined}
						content={
							<ul aria-hidden className={clsx('m-0 list-none p-0', twoColumns && 'columns-2 gap-x-4')}>
								{node.children.map(source => (
									<li key={source.key} className={clsx('break-inside-avoid truncate py-px', !selectedKeys.has(source.key) && 'opacity-40')}>
										{source.label}
									</li>
								))}
							</ul>
						}
					/>
				</>
			)}
		</li>
	);
};

export const DropsSourcesView = ({ tree, selectedKeys, onNodeSelectedChange, quickPicks, onQuickPick, onBrowse, items, searchRef }: DropsSourcesViewProps) => {
	const chips = useMemo(() => dropsSourceChips(tree, selectedKeys), [tree, selectedKeys]);
	const quickPicksLabel = useId();
	// A removed chip takes its delete button with it, so focus goes to the search.
	const remove = (node: DropsSourceNode) => {
		onNodeSelectedChange(node, false);
		searchRef.current?.focus();
	};

	return (
		<div className="grid content-start gap-4">
			<div className="flex items-center gap-2">
				<h5 className="mb-0">{t('sources_title')}</h5>
				<span className="mr-auto text-sm text-gray-400" data-testid="drops-sources-items">
					{items > 0 && t('item_count', { count: items })}
				</span>
				<Button variant="primary" size="sm" onClick={() => onBrowse()}>
					{t('browse_all')}
				</Button>
				<Button variant="link" size="sm" data-testid="drops-sources-clear" onClick={() => onQuickPick('clear')}>
					{i18n.t('common.clear')}
				</Button>
			</div>
			<SourceSearch tree={tree} selectedKeys={selectedKeys} onNodeSelectedChange={onNodeSelectedChange} inputRef={searchRef} />
			{quickPicks.length > 0 && (
				<div role="group" aria-labelledby={quickPicksLabel} className="grid gap-2">
					<span id={quickPicksLabel} className="text-sm text-gray-400">
						{t('quick_picks_title')}
					</span>
					<div className="flex flex-wrap gap-2">
						{quickPicks.map(pick => (
							<Button key={pick.id} variant="field" size="sm" className="text-xs" onClick={() => onQuickPick(pick)}>
								{pick.label}
								<Icon name="plus" className="ml-1" />
							</Button>
						))}
					</div>
				</div>
			)}
			{chips.length === 0 ? (
				<p className="mb-0 text-sm text-gray-400">{t('sources_empty')}</p>
			) : (
				<ul aria-label={t('selected_sources')} className="m-0 flex list-none flex-wrap gap-2 p-0">
					{chips.map(chip => (
						<SourceChip
							key={chip.node.key}
							chip={chip}
							selectedKeys={selectedKeys}
							listsSources={!tree.includes(chip.node) && chip.node.children.length > 0}
							onShow={() => onBrowse(chip.node)}
							onRemove={() => remove(chip.node)}
						/>
					))}
				</ul>
			)}
		</div>
	);
};
