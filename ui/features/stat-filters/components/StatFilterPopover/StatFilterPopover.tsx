import type { Class } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { UnitStat } from '@sim/proto/stats';
import { Accordion, AccordionItem } from '@ui-kit/Accordion';
import { BooleanPicker } from '@ui-kit/BooleanPicker';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Popover } from '@ui-kit/Popover';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { type ReactNode, useId, useMemo, useState } from 'react';

import { hasHover } from '../../../../shared/pointer';
import { useOpenFilterGroups } from '../../hooks/useOpenFilterGroups';
import { filterGroupsOf, ratingsByPercentKey, type StatGroupKey } from '../../model/stat_groups';

export interface StatFilterListProps {
	universe: ReadonlyArray<UnitStat>;
	shown: ReadonlyArray<UnitStat>;
	customised: boolean;
	playerClass: Class;
	/** The whole new list, in universe order. */
	onChange: (stats: UnitStat[]) => void;
	/** Clears the slot back to the spec defaults. */
	onReset: () => void;
	openGroups: string[];
	onOpenGroupsChange: (groups: string[]) => void;
	idPrefix: string;
}

export interface StatFilterPopoverProps extends Omit<StatFilterListProps, 'openGroups' | 'onOpenGroupsChange' | 'idPrefix'> {
	/** Where the browser keeps the popover's open groups. */
	groupsStorageKey: string;
	/** The trigger's name, one per panel: every stat filter popup shares one title. */
	ariaLabel: string;
	testId: string;
}

const groupLabel = (key: StatGroupKey | 'other') =>
	key === 'primary' || key === 'other' ? i18n.t(`stat_filters.groups.${key}`) : i18n.t(`sidebar.character_stats.groups.${key}`);

/** The popover's body without its trigger, for a popover that holds other filters as well. */
export const StatFilterList = ({
	universe,
	shown,
	customised,
	playerClass,
	onChange,
	onReset,
	openGroups,
	onOpenGroupsChange,
	idPrefix,
}: StatFilterListProps) => {
	const shownKeys = new Set(shown.map(stat => stat.getKey()));
	const ratingsByPercent = useMemo(() => ratingsByPercentKey(universe), [universe]);
	const rowStats = (stat: UnitStat) => [stat, ...(ratingsByPercent.get(stat.getKey()) ?? [])];
	const isShown = (stat: UnitStat) => rowStats(stat).some(rowStat => shownKeys.has(rowStat.getKey()));
	const toggle = (stat: UnitStat, checked: boolean) => {
		const row = rowStats(stat);
		onChange(universe.filter(other => (row.some(rowStat => rowStat.equals(other)) ? checked : isShown(other))));
	};
	const groups = useMemo(() => filterGroupsOf(universe), [universe]);

	return (
		<div className="flex min-h-0 flex-col gap-2">
			{/* Scrolls on its own, so the buttons stay in view in a popup capped to the viewport. */}
			<Accordion
				value={openGroups}
				onValueChange={onOpenGroupsChange}
				variant="divided"
				density="compact"
				className="ui-popover-body"
				testId={`${idPrefix}-groups`}>
				{groups.map(group => (
					<AccordionItem
						key={group.key}
						value={group.key}
						title={i18n.t('stat_filters.group_count', {
							group: groupLabel(group.key),
							shown: group.stats.filter(isShown).length,
							total: group.stats.length,
						})}
						panelClassName="pb-2"
						testId={`${idPrefix}-group-${group.key}`}>
						<div className="flex flex-col gap-y-1">
							{group.stats.map(stat => (
								<BooleanPicker
									key={stat.getKey()}
									id={`${idPrefix}-${stat.getKey()}`}
									label={stat.getShortName(playerClass)}
									layout="inline"
									size="xs"
									value={isShown(stat)}
									onChange={checked => toggle(stat, checked)}
								/>
							))}
						</div>
					</AccordionItem>
				))}
			</Accordion>
			<div className="flex shrink-0 justify-end gap-2">
				<Button variant="outline-primary" size="sm" data-testid={`${idPrefix}-reset`} disabled={!customised} onClick={onReset}>
					{i18n.t('stat_filters.spec_defaults')}
				</Button>
				<Button variant="outline-primary" size="sm" data-testid={`${idPrefix}-all`} onClick={() => onChange([...universe])}>
					{i18n.t('stat_filters.all')}
				</Button>
			</div>
		</div>
	);
};

export interface FilterPopoverProps {
	ariaLabel: string;
	title: string;
	triggerClassName?: string;
	triggerTestId: string;
	testId: string;
	/** The panel holds a setting of the user's own, and the trigger shows bright instead of muted. */
	customised: boolean;
	onOpenChange?: (open: boolean) => void;
	children: ReactNode;
}

export const FilterPopover = ({ ariaLabel, title, triggerClassName, triggerTestId, testId, customised, onOpenChange, children }: FilterPopoverProps) => {
	const tooltipId = useId();
	const [open, setOpen] = useState(false);
	return (
		<>
			<Popover
				open={open}
				onOpenChange={next => {
					setOpen(next);
					onOpenChange?.(next);
				}}
				trigger={<Icon name="filter" />}
				triggerRender={
					<Button
						variant="link"
						size="sm"
						data-customised={customised ? '' : undefined}
						className="text-muted hover:text-link-hover data-customised:text-foreground"
					/>
				}
				triggerClassName={triggerClassName}
				triggerTestId={triggerTestId}
				triggerProps={{ 'aria-label': ariaLabel, ...tooltipAnchorProps(tooltipId) }}
				side="bottom"
				align="end"
				backdrop
				title={title}
				className="w-80 lg:max-h-filter-popover-max-h"
				testId={testId}>
				{children}
			</Popover>
			{/* The popover carries the title itself. A tap opens both at once, and the tooltip would stay over it. */}
			{hasHover() && <Tooltip id={tooltipId} content={title} hidden={open} />}
		</>
	);
};

export const StatFilterPopover = ({ ariaLabel, testId, groupsStorageKey, ...listProps }: StatFilterPopoverProps) => {
	const { onPopoverOpenChange, ...groups } = useOpenFilterGroups(groupsStorageKey, listProps.universe, listProps.shown);
	return (
		<FilterPopover
			ariaLabel={ariaLabel}
			title={i18n.t('stat_filters.title')}
			triggerTestId={`${testId}-button`}
			testId={testId}
			customised={listProps.customised}
			onOpenChange={onPopoverOpenChange}>
			<StatFilterList {...listProps} {...groups} idPrefix={testId} />
		</FilterPopover>
	);
};
