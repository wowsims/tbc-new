import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import clsx from 'clsx';
import { Fragment, type ReactNode, useEffect, useRef } from 'react';

import { dropsSelectableIds, dropsSelectedCount } from '../../model/drops/items';
import type { DropsGrouping, DropsRailGroup, DropsRailParent } from '../../model/drops/rail';
import type { DropsItemRowProps } from '../DropsItemRow';
import { DropsRailRow } from '../DropsRailRow';

export interface DropsItemsRailProps {
	grouping: DropsGrouping;
	/** All first, then one group per slot or source. */
	groups: readonly DropsRailGroup[];
	/** By source, the tree nodes that hold sources, each with its sources. */
	parents: readonly DropsRailParent[];
	openGroup: DropsRailGroup;
	/** The parents expanded to their sources from md up. */
	expanded: ReadonlySet<string>;
	onOpen: (key: string) => void;
	onToggleParent: (key: string) => void;
	/** The ids of the listed items the filters hide. A row's box leaves them out. */
	hidden: ReadonlySet<number>;
	/** Called with a row's non-worn ids the filters pass, from its box. */
	onItemsSelectedChange: DropsItemRowProps['onItemsSelectedChange'];
	medium: boolean;
}

const t = (key: string, values: Record<string, unknown> = {}) => i18n.t(`bulk_tab.drops.setup.${key}`, values);

const RAIL_NAV = clsx(
	'shrink-0 border-border max-md:-mx-(--modal-padding) max-md:flex max-md:scrollbar-none max-md:overflow-x-auto max-md:border-b max-md:px-(--modal-padding) md:w-72 md:overflow-y-auto md:border-e',
);
const RAIL_ENTRY = clsx(
	'flex shrink-0 cursor-pointer items-center border-b-2 border-transparent p-2 leading-normal text-link transition-colors duration-150 ease-in-out select-none hover:text-link-hover focus-visible:focus-ring-inset data-active:border-primary data-active:text-white',
);

interface RailNavProps {
	label: string;
	children: ReactNode;
}

// The rail scrolls, sideways below md, so the entry the dialog opens on can sit outside it. The rail mounts with the
// dialog's popup, later than the dialog itself, so the scroll is its own.
const RailNav = ({ label, children }: RailNavProps) => {
	const ref = useRef<HTMLElement>(null);
	useEffect(() => {
		ref.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
	}, []);
	return (
		<nav ref={ref} aria-label={label} className={RAIL_NAV} data-testid="drops-items-rail">
			{children}
		</nav>
	);
};

interface RailEntryProps {
	group: DropsRailGroup;
	title?: string;
	active: boolean;
	onClick: () => void;
	/** The smaller entry of the row of the open parent's sources. */
	compact?: boolean;
}

// A tab of the rail below md, its counts raised beside the name.
const RailEntry = ({ group, title = group.title, active, onClick, compact }: RailEntryProps) => {
	const { selected, total } = dropsSelectedCount(group.items);
	return (
		<Button
			variant="unstyled"
			aria-current={active ? 'true' : undefined}
			data-active={active ? '' : undefined}
			className={clsx(RAIL_ENTRY, compact ? 'text-xs font-normal' : 'text-sm font-bold')}
			onClick={onClick}>
			<span className="min-w-0 grow truncate">{title}</span>
			<span className="-mt-px shrink-0 self-start ps-px text-xs leading-none font-normal tabular-nums">
				{selected}/{total}
			</span>
		</Button>
	);
};

// From md up every row has a box that selects its non-worn items the filters pass, and by source a parent's row only
// expands it. Below md the rail is a row of chips with no boxes, by source one per parent, and a second row under it
// holds the open parent's sources.
export const DropsItemsRail = ({
	grouping,
	groups,
	parents,
	openGroup,
	expanded,
	onOpen,
	onToggleParent,
	hidden,
	onItemsSelectedChange,
	medium,
}: DropsItemsRailProps) => {
	const [all] = groups;
	const openParent = grouping === 'source' ? parents.find(parent => parent.group.key === (openGroup.parent ?? openGroup.key)) : undefined;

	const railRow = (group: DropsRailGroup, onClick: () => void, parentExpanded?: boolean) => {
		const shown = group.items.filter(entry => !hidden.has(entry.item.id));
		return (
			<DropsRailRow
				key={group.key}
				label={group.title}
				{...dropsSelectedCount(group.items)}
				box={dropsSelectedCount(shown)}
				onSelectedChange={all => onItemsSelectedChange(dropsSelectableIds(shown), all)}
				expanded={parentExpanded}
				active={group.key === openGroup.key}
				onClick={onClick}
			/>
		);
	};
	const openableRow = (group: DropsRailGroup) => railRow(group, () => onOpen(group.key));
	const parentRows = (parent: DropsRailParent) => {
		const parentExpanded = expanded.has(parent.group.key);
		return (
			<Fragment key={parent.group.key}>
				{railRow(parent.group, () => onToggleParent(parent.group.key), parentExpanded)}
				{parentExpanded && <div className="ms-2 grid border-s border-border pb-1">{parent.leaves.map(openableRow)}</div>}
			</Fragment>
		);
	};
	const rows = grouping === 'slot' ? groups.map(openableRow) : [openableRow(all), ...parents.map(parentRows)];

	const entry = (group: DropsRailGroup, extra?: Partial<RailEntryProps>) => (
		<RailEntry key={group.key} group={group} active={group.key === openGroup.key} onClick={() => onOpen(group.key)} {...extra} />
	);
	const chips = (grouping === 'slot' ? groups : [all, ...parents.map(parent => parent.group)]).map(group => entry(group));

	return (
		<>
			<RailNav label={t(grouping === 'slot' ? 'by_slot' : 'by_source')}>{medium ? rows : chips}</RailNav>
			{!medium && openParent && (
				<nav aria-label={openParent.group.title} className={clsx(RAIL_NAV, 'max-md:-mt-2')} data-testid="drops-items-subrail">
					{entry(openParent.group, { title: t('all_of', { name: openParent.group.title }), compact: true })}
					{openParent.leaves.map(leaf => entry(leaf, { compact: true }))}
				</nav>
			)}
		</>
	);
};
