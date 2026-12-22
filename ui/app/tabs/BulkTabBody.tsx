import { Tabs } from '@base-ui/react/tabs';
import { BulkBuildsColumns } from '@features/bulk/components/BulkBuildsColumns';
import { BulkCompareButton } from '@features/bulk/components/BulkCompareButton';
import { BulkEncounterResults } from '@features/bulk/components/BulkEncounterResults';
import { BulkPickerGroups } from '@features/bulk/components/BulkPickerGroups';
import { BulkProgressDialog } from '@features/bulk/components/BulkProgress';
import { BulkResults } from '@features/bulk/components/BulkResults';
import { BulkResultsCsvButton } from '@features/bulk/components/BulkResultsCsvButton';
import { DropsResults } from '@features/bulk/components/DropsResults';
import { DropsSetup } from '@features/bulk/components/DropsSetup';
import { BulkBuildsProvider } from '@features/bulk/context/BulkBuildsContext';
import { DropsSetupProvider } from '@features/bulk/context/DropsSetupContext';
import { useBulkMode } from '@features/bulk/hooks/useBulkMode';
import { useBulkResults } from '@features/bulk/hooks/useBulkResults';
import { useBulkResultSelection } from '@features/bulk/hooks/useBulkResultSelection';
import { useBulkState } from '@features/bulk/hooks/useBulkState';
import { addBulkItems, clearBulkItems } from '@features/bulk/model/gear/items';
import { SelectorModal } from '@features/gear/components/SelectorModal';
import { OpenSelectorModalContext, useSelectorModalState } from '@features/gear/hooks/useSelectorModal';
import { useActivateTab } from '@features/hooks/useActivateTab';
import { BulkGearImporterDialog } from '@features/import-export';
import { ItemSpec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { REPO_RELEASES_URL } from '@sim/constants/other';
import { useSimHost } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import type { BulkMode } from '@sim/state/sim_store';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { TabNav, TabPanel, TabPanels } from '@ui-kit/TabNav';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { UpgradesRunPanel, useUpgradesRunSlot } from '../UpgradesRunSlot';

const PANES = [
	{ id: 'bulkSetupTab', labelKey: 'bulk_tab.tabs.setup' },
	{ id: 'bulkResultsTab', labelKey: 'bulk_tab.tabs.results' },
] as const;

type BulkPaneId = (typeof PANES)[number]['id'];

export interface BulkTabActionsViewProps {
	showNativeDownload: boolean;
	onImportBags: () => void;
	onImportFavorites: () => void;
	onClear: () => void;
}

export const BulkTabActionsView = ({ showNativeDownload, onImportBags, onImportFavorites, onClear }: BulkTabActionsViewProps) => (
	<>
		{showNativeDownload && (
			<p className="mb-0">
				<Button href={REPO_RELEASES_URL} target="_blank" variant="unstyled">
					<Icon name="gauge-high" className="mr-1" />
					{i18n.t('bulk_tab.download_native')}
				</Button>
			</p>
		)}
		<div className="flex grid-flow-col gap-2" data-testid="bulk-gear-actions">
			<Button variant="field" onClick={onImportBags}>
				<Icon name="download" style="base" /> {i18n.t('bulk_tab.actions.import_bags')}
			</Button>
			<Button variant="field" onClick={onImportFavorites}>
				<Icon name="download" style="base" /> {i18n.t('bulk_tab.actions.import_favorites')}
			</Button>
			<Button variant="danger" className="ml-auto" onClick={onClear}>
				<Icon name="xmark" className="mr-1" />
				{i18n.t('bulk_tab.actions.clear_items')}
			</Button>
		</div>
	</>
);

export const BulkTabBody = () => {
	const host = useSimHost();
	const ready = useSimReady();
	const activateTab = useActivateTab();
	const results = useBulkResults();
	const isRunning = useBulkState(slice => slice.isRunning);
	const { runMode } = useBulkMode();

	const [activeId, setActiveId] = useState<BulkPaneId>('bulkSetupTab');
	const [importOpen, setImportOpen] = useState(false);
	const [selectedEncounter, selectEncounter] = useBulkResultSelection();
	const selector = useSelectorModalState();
	const runSlot = useUpgradesRunSlot();
	const resultsMode = useRef(runMode);
	const hasResults = !!results?.length;
	// Starting a run clears its mode's results and drops back to setup. Finishing one opens the results. Switching modes
	// swaps the results shown and keeps the pane.
	useEffect(() => {
		if (resultsMode.current !== runMode) {
			resultsMode.current = runMode;
			return;
		}
		setActiveId(hasResults ? 'bulkResultsTab' : 'bulkSetupTab');
	}, [hasResults, runMode]);
	// A mode with no results has its Results tab off, so it shows its setup whichever pane was open.
	const shownId = hasResults ? activeId : 'bulkSetupTab';

	const bulkResults = <BulkResults onActivateTab={activateTab} selected={selectedEncounter} />;
	// A Drops run has one encounter, so its pane carries the export itself and there is no encounter list.
	const panes: Record<BulkMode, { setup: ReactNode; results: ReactNode; resultsHintKey: string; encounterList: boolean }> = {
		gear: {
			setup: (
				<>
					<BulkTabActionsView
						showNativeDownload={ready && host.sim.isNative === false}
						onImportBags={() => setImportOpen(true)}
						onImportFavorites={() =>
							addBulkItems(
								host.player,
								host.sim.getFilters().favoriteItems.map(itemID => ItemSpec.create({ id: itemID })),
							)
						}
						onClear={() => clearBulkItems(host.player)}
					/>
					<BulkPickerGroups />
				</>
			),
			results: bulkResults,
			resultsHintKey: 'bulk_tab.results.run_simulation',
			encounterList: true,
		},
		builds: { setup: <BulkBuildsColumns />, results: bulkResults, resultsHintKey: 'bulk_tab.results.run_simulation', encounterList: true },
		drops: { setup: <DropsSetup />, results: <DropsResults />, resultsHintKey: 'bulk_tab.drops.results.run_simulation', encounterList: false },
	};
	const pane = panes[runMode];

	return (
		<OpenSelectorModalContext value={selector.openTab}>
			<BulkBuildsProvider>
				<DropsSetupProvider>
					{runSlot && createPortal(<UpgradesRunPanel />, runSlot)}
					<Tabs.Root className="w-full pt-2" data-testid="bulk-tab-tabs" value={shownId} onValueChange={next => setActiveId(next as BulkPaneId)}>
						<TabNav
							tabs={PANES.map(tab => ({
								id: tab.id,
								label: i18n.t(tab.labelKey),
								disabledReason: tab.id === 'bulkResultsTab' && !hasResults ? i18n.t(pane.resultsHintKey) : undefined,
							}))}
						/>
						<TabPanels>
							<TabPanel value="bulkSetupTab">
								<TabPanelColumns.Root fullWidth>
									<TabPanelColumns.Left variant="auto-columns">{pane.setup}</TabPanelColumns.Left>
								</TabPanelColumns.Root>
							</TabPanel>
							<TabPanel value="bulkResultsTab">
								<TabPanelColumns.Root fullWidth>
									<TabPanelColumns.Left variant="stacked">{pane.results}</TabPanelColumns.Left>
									{pane.encounterList && results && results.length > 0 && (
										<BulkEncounterResults
											selected={selectedEncounter}
											onSelect={selectEncounter}
											footer={
												<div className="flex flex-wrap gap-2">
													<BulkResultsCsvButton />
													{results.length > 1 && <BulkCompareButton />}
												</div>
											}
										/>
									)}
								</TabPanelColumns.Root>
							</TabPanel>
						</TabPanels>
					</Tabs.Root>
				</DropsSetupProvider>
			</BulkBuildsProvider>
			{importOpen && <BulkGearImporterDialog open onOpenChange={setImportOpen} />}
			<SelectorModal state={selector} id="bulk-selector-modal" rail={false} />
			{isRunning && <BulkProgressDialog />}
		</OpenSelectorModalContext>
	);
};
