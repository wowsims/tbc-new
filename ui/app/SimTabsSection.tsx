import { BulkModeMenu } from '@features/bulk/components/BulkModeMenu';
import { BULK_TAB_ID, GEAR_TAB_ID, RESULTS_TAB_ID, ROTATION_TAB_ID, SETTINGS_TAB_ID, TALENTS_TAB_ID } from '@features/hooks/useActivateTab';
import { DetailedResults } from '@features/results/components/DetailedResults';
import i18n from '@i18n/config';
import { SimTabPane } from '@ui-kit/SimTabPane';
import { memo, type ReactElement } from 'react';

import type { SimHostObject } from './individual_sim_ui';
import { SimTabDef } from './SimTabDef';
import { SimTabs } from './SimTabs';
import { BulkTabBody } from './tabs/BulkTabBody';
import { GearTabBody } from './tabs/GearTabBody';
import { RotationTabPane } from './tabs/RotationTabPane';
import { SettingsTabBody } from './tabs/SettingsTabBody';
import { TalentsTabBody } from './tabs/TalentsTabBody';

export interface SimTabsSectionProps {
	host: SimHostObject<any>;
}

const renderBulkTab = (tab: ReactElement) => <BulkModeMenu tab={tab} />;

// `memo`, because the panes are elements again on every render of this component and three of them
// are heavy: without it, opening the settings dialog re-renders all six.
export const SimTabsSection = memo(({ host }: SimTabsSectionProps) => (
	<SimTabs panes={host.simTabContentsContainer}>
		<SimTabDef id={GEAR_TAB_ID} title={i18n.t('gear_tab.title')}>
			<SimTabPane id={GEAR_TAB_ID}>
				<GearTabBody />
			</SimTabPane>
		</SimTabDef>
		<SimTabDef id={SETTINGS_TAB_ID} title={i18n.t('settings_tab.title')}>
			<SimTabPane
				id={SETTINGS_TAB_ID}
				className="[&_.ui-columns-left-settings]:max-xl:flex-wrap [&_.ui-columns-left-settings>.ui-columns-col]:max-xl:basis-full [&>.ui-tab-pane]:max-xxl:flex-col">
				<SettingsTabBody />
			</SimTabPane>
		</SimTabDef>
		<SimTabDef id={TALENTS_TAB_ID} title={i18n.t('talents_tab.title')}>
			<SimTabPane id={TALENTS_TAB_ID}>
				<TalentsTabBody />
			</SimTabPane>
		</SimTabDef>
		{/* The three tabs that only mean something once a sim has run. A gear planner never runs one. */}
		{!host.simDisabled && (
			<>
				<SimTabDef id={ROTATION_TAB_ID} title={i18n.t('rotation_tab.title')}>
					<RotationTabPane />
				</SimTabDef>
				{/* Not a `SimTabPane`: the doubled id and the missing content container are what the stylesheets select on. */}
				<SimTabDef id={RESULTS_TAB_ID} title={i18n.t('results_tab.title')}>
					<div id={RESULTS_TAB_ID}>
						<div>
							<DetailedResults resultsManager={host.raidSimResultsManager} />
						</div>
					</div>
				</SimTabDef>
				<SimTabDef id={BULK_TAB_ID} title={i18n.t('bulk_tab.title')} badge={i18n.t('bulk_tab.title_badge')} renderTab={renderBulkTab}>
					<SimTabPane id={BULK_TAB_ID} className="p-0">
						<BulkTabBody />
					</SimTabPane>
				</SimTabDef>
			</>
		)}
	</SimTabs>
));
