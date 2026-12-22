import { isCustomEntry, type SidebarRegistry } from '@app/sidebar_registry';
import { SidebarActionButton } from '@ui-kit/SidebarActionButton';
import { Fragment, useSyncExternalStore } from 'react';

export interface SidebarActionsProps {
	registry: SidebarRegistry;
	/** Only the power tools, or only the rest. Unset shows every entry. */
	powerTools?: boolean;
}

export const SidebarActions = ({ registry, powerTools }: SidebarActionsProps) => {
	const registered = useSyncExternalStore(registry.subscribe, registry.getEntries);
	const entries = powerTools === undefined ? registered : registered.filter(entry => !!entry.powerTool === powerTools);

	return (
		<>
			{entries.map(entry =>
				isCustomEntry(entry) ? (
					<Fragment key={entry.id}>{entry.render()}</Fragment>
				) : (
					<SidebarActionButton
						key={entry.id}
						className={entry.className}
						testId={entry.testId}
						onClick={entry.onClick}
						disabled={entry.disabled}
						loading={entry.loading}>
						{entry.label}
					</SidebarActionButton>
				),
			)}
		</>
	);
};
