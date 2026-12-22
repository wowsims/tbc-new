import { FilterPopover, StatFilterList, useOpenFilterGroups, useStatFilter } from '@features/stat-filters';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { Database } from '@sim/proto/database';
import { useMemo } from 'react';

import { consumableFilterScope } from '../../model/consumables';

export const ConsumesFilters = () => {
	const { player } = useSimHost();
	const scope = useMemo(() => consumableFilterScope(player, Database.getSync()), [player]);
	const { groupsStorageKey, ...statFilter } = useStatFilter('consumables', scope);
	const { onPopoverOpenChange, ...groups } = useOpenFilterGroups(groupsStorageKey, statFilter.universe, statFilter.shown);

	return (
		<FilterPopover
			ariaLabel={i18n.t('settings_tab.consumables.filters.trigger')}
			title={i18n.t('stat_filters.title')}
			triggerClassName="ml-auto"
			triggerTestId="consumes-filters-button"
			testId="consumes-filters-popover"
			customised={statFilter.customised}
			onOpenChange={onPopoverOpenChange}>
			<StatFilterList {...statFilter} {...groups} idPrefix="consumes-filters-stats" />
		</FilterPopover>
	);
};
