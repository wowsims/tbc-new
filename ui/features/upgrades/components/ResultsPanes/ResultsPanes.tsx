import { Tabs } from '@base-ui/react/tabs';
import i18n from '@i18n/config';
import { TabNav, type TabNavTab, TabPanel, TabPanels } from '@ui-kit/TabNav';
import { useMemo, useState } from 'react';

import { useResultsTable } from '../../hooks/useResultsTable';
import { ALL_SLOTS_PANE, type PaneId, type PaneRows, paneRows, type ResultsViewResult, rowCapOf, slotTabs, upgradeRowCount } from '../../model/results_view';
import { simSlotLabel } from '../../utils/format';
import { ExportPanel } from '../ExportPanel';
import { ResultsPane } from '../ResultsPane';
import type { RowContext } from '../ResultsTable';

export interface ResultsPanesProps {
	view: ResultsViewResult;
	rowContext: RowContext;
}

const paneId = (tab: PaneId) => `upgrades-pane-${tab}`;

type PaneContent = { id: PaneId; rows: PaneRows; slot?: ReturnType<typeof slotTabs>[number] };

const withPane = (panes: ReadonlySet<PaneId>, pane: PaneId, included: boolean): ReadonlySet<PaneId> => {
	const next = new Set(panes);
	if (included) next.add(pane);
	else next.delete(pane);
	return next;
};

const keptWhere = (panes: ReadonlySet<PaneId>, contents: readonly PaneContent[], keep: (pane: PaneContent) => boolean): ReadonlySet<PaneId> => {
	const kept = [...panes].filter(id => contents.some(pane => pane.id === id && keep(pane)));
	return kept.length === panes.size ? panes : new Set(kept);
};

export const ResultsPanes = ({ view, rowContext }: ResultsPanesProps) => {
	const [activeTab, setActiveTab] = useState<string>(ALL_SLOTS_PANE);
	const [openGroups, setOpenGroups] = useState<ReadonlySet<PaneId>>(new Set());
	const [expandedPanes, setExpandedPanes] = useState<ReadonlySet<PaneId>>(new Set());
	const [panesSeenFor, setPanesSeenFor] = useState(view);
	const exportTable = useResultsTable(view.shortlist, rowContext);
	const contents = useMemo(
		(): PaneContent[] => [
			{ id: ALL_SLOTS_PANE, rows: paneRows(view, ALL_SLOTS_PANE) },
			...slotTabs(view).map(slot => ({ id: slot.id, slot, rows: paneRows(view, slot.id) })),
		],
		[view],
	);
	if (panesSeenFor !== view) {
		setPanesSeenFor(view);
		setOpenGroups(keptWhere(openGroups, contents, pane => pane.rows.belowCutoff.length > 0));
		setExpandedPanes(keptWhere(expandedPanes, contents, pane => upgradeRowCount(pane.rows) > rowCapOf(pane.id)));
	}

	const shownTab = contents.find(pane => pane.id === activeTab)?.id ?? ALL_SLOTS_PANE;
	const tabs: TabNavTab[] = contents.map(({ id, slot }) => ({
		id,
		ariaControls: id === shownTab ? paneId(id) : '',
		...(slot
			? { label: simSlotLabel(slot.id), badge: String(slot.count), className: slot.count === 0 ? 'opacity-60' : undefined }
			: { label: i18n.t('upgrades_tab.subtabs.all_slots', { ns: 'upgrades' }) }),
	}));

	return (
		<>
			<Tabs.Root value={shownTab} onValueChange={next => setActiveTab(String(next))}>
				<TabNav tabs={tabs} testId="upgrades-results-subtabs" />
				<TabPanels>
					{contents.map(({ id, rows }) => (
						<TabPanel key={id} value={id} id={paneId(id)} keepMounted={false}>
							<ResultsPane
								rows={rows}
								rowContext={rowContext}
								rowCap={rowCapOf(id)}
								expanded={expandedPanes.has(id)}
								onExpandedChange={expanded => setExpandedPanes(current => withPane(current, id, expanded))}
								groupOpen={openGroups.has(id)}
								onGroupOpenChange={open => setOpenGroups(current => withPane(current, id, open))}
							/>
						</TabPanel>
					))}
				</TabPanels>
			</Tabs.Root>
			<ExportPanel rows={exportTable.getRowModel().rows.map(row => row.original)} />
		</>
	);
};
