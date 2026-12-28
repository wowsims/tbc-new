import i18n from '@i18n/config';
import type { ActionId } from '@sim/proto/action_id';

import { createMetricsColumnHelper } from '../../hooks/useMetricsTable';
import type { MetricRow } from '../../model/grouping';
import { MetricsActionCell } from './MetricsActionCell';

interface NameColumnOptions<T> {
	/** The name a row shows and sorts by in place of its metric's own. */
	label?: (row: MetricRow<T>) => string | undefined;
	useBuffAura?: boolean;
}

/** The Name column every metrics table opens with: the action's icon and name, and the toggle of a row with sub-rows. */
export const nameColumn = <T extends { name: string; actionId: ActionId }>({ label, useBuffAura }: NameColumnOptions<T> = {}) =>
	createMetricsColumnHelper<T>().accessor(row => label?.(row) ?? row.metric.name, {
		id: 'name',
		header: i18n.t('results_tab.details.columns.name'),
		cell: info => (
			<MetricsActionCell
				name={info.getValue()}
				actionId={info.row.original.metric.actionId}
				useBuffAura={useBuffAura}
				expandable={info.row.getCanExpand()}
				expanded={info.row.getIsExpanded()}
				onToggle={info.row.getToggleExpandedHandler()}
			/>
		),
	});
