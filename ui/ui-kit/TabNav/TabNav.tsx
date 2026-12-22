import { Tabs } from '@base-ui/react/tabs';
import { TabBadge } from '@ui-kit/TabBadge';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import clsx from 'clsx';
import { Fragment, type ReactElement, type ReactNode, useId } from 'react';

export interface TabNavTab {
	id: string;
	label: ReactNode;
	className?: string;
	badge?: string;
	tabId?: string;
	ariaControls?: string;
	dataLabel?: string;
	buttonClassName?: string;
	/** A tab with one cannot be opened, and shows the reason on hover and on focus. */
	disabledReason?: string;
	/** The `sim` variant places the built tab through it, e.g. as a menu's trigger, and returning it unchanged leaves a plain tab. */
	renderTab?: (tab: ReactElement) => ReactNode;
}

export interface TabNavProps {
	tabs: Array<TabNavTab>;
	className?: string;
	variant?: 'nav-tabs' | 'sim';
	/** The `sim` variant's edge of the page: `bottom` spreads the tabs across the bar. */
	placement?: 'top' | 'bottom';
	tabItemClassName?: string;
	bordered?: boolean;
	wrap?: boolean;
	testId?: string;
}

const placeTab = (tab: TabNavTab, element: ReactElement): ReactNode => (tab.renderTab ? tab.renderTab(element) : element);

export const TabNav = ({ tabs, className, variant = 'nav-tabs', placement, tabItemClassName, bordered = true, wrap = true, testId }: TabNavProps) => {
	const tooltipId = useId();
	const disabled = tabs.filter(tab => tab.disabledReason !== undefined);
	// The sr-only copy of a reason describes its tab for screen readers, which the tooltip does not reach.
	const reasonId = (tab: TabNavTab) => `${tooltipId}-${tab.id}`;
	const disabledProps = (tab: TabNavTab) =>
		tab.disabledReason === undefined ? {} : { disabled: true, 'aria-describedby': reasonId(tab), ...tooltipAnchorProps(tooltipId, tab.disabledReason) };
	const reasons = disabled.length > 0 && (
		<>
			{disabled.map(tab => (
				<span key={tab.id} id={reasonId(tab)} className="sr-only">
					{tab.disabledReason}
				</span>
			))}
			<Tooltip id={tooltipId} place={variant === 'sim' && placement === 'bottom' ? 'top' : 'bottom'} />
		</>
	);

	if (variant === 'sim') {
		return (
			<>
				<Tabs.List className={clsx('ui-tabs-sim font-bold', className)} data-testid={testId} data-placement={placement} activateOnFocus>
					{tabs.map(tab => (
						<Fragment key={tab.id}>
							{placeTab(
								tab,
								<Tabs.Tab value={tab.id} className={clsx(tab.id, 'ui-tab', tab.buttonClassName)} data-testid={tab.id} {...disabledProps(tab)}>
									{tab.label}
									<TabBadge label={tab.badge} />
								</Tabs.Tab>,
							)}
						</Fragment>
					))}
				</Tabs.List>
				{reasons}
			</>
		);
	}

	return (
		<>
			<Tabs.List
				className={clsx('ui-tabs', wrap ? 'flex-wrap' : 'flex-nowrap', bordered ? 'border-b border-b-border' : 'border-b-0', className)}
				data-testid={testId}
				activateOnFocus
				render={<ul />}>
				{tabs.map(tab => (
					<li key={tab.id} className={clsx('flex items-center', tabItemClassName, tab.className)} role="presentation">
						<Tabs.Tab
							value={tab.id}
							id={tab.tabId}
							aria-controls={tab.ariaControls ?? tab.id}
							data-label={tab.dataLabel}
							className={clsx('ui-tab ui-tab-nav', tab.buttonClassName)}
							{...disabledProps(tab)}>
							{tab.label}
							<TabBadge label={tab.badge} />
						</Tabs.Tab>
					</li>
				))}
			</Tabs.List>
			{reasons}
		</>
	);
};
