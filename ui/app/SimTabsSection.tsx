import { BULK_TAB_ID, GEAR_TAB_ID, RESULTS_TAB_ID, ROTATION_TAB_ID, SETTINGS_TAB_ID, TALENTS_TAB_ID } from '@features/hooks/useActivateTab';
import { DetailedResults } from '@features/results/components/DetailedResults';
import i18n from '@i18n/config';
import { SimTabPane } from '@ui-kit/SimTabPane';
import { type ReactNode, useMemo } from 'react';

import type { SimHostObject } from './individual_sim_ui';
import { SimTabDef } from './SimTabDef';
import { SimTabs } from './SimTabs';
import { BulkTabBody } from './tabs/BulkTabBody';
import { GearTabBody } from './tabs/GearTabBody';
import { RotationTabPane } from './tabs/RotationTabPane';
import { SettingsTabBody } from './tabs/SettingsTabBody';
import { TalentsTabBody } from './tabs/TalentsTabBody';

export interface SimTabsSectionProps {
	host: SimHostObject<any> | null;
	children: ReactNode;
}

// The pane list is built once per host, so `SimTabsPanels` keeps the same elements (and every
// `keepMounted` pane's state) across a shell re-render that has nothing to do with the tabs.
export const SimTabsSection = ({ host, children }: SimTabsSectionProps) => {
	const defs = useMemo(
		() =>
			host && (
				<>
					<SimTabDef id={GEAR_TAB_ID} title={i18n.t('gear_tab.title')}>
						<SimTabPane id={GEAR_TAB_ID}>
							<GearTabBody />
						</SimTabPane>
					</SimTabDef>
					<SimTabDef id={SETTINGS_TAB_ID} title={i18n.t('settings_tab.title')}>
						<SimTabPane
							id={SETTINGS_TAB_ID}
							className="[&_.ui-columns-left-settings]:max-xl:flex-wrap [&_.ui-columns-left-settings>.ui-columns-col]:max-xl:basis-full"
							contentClassName="max-xxl:flex-col">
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
							<SimTabDef id={BULK_TAB_ID} title={i18n.t('bulk_tab.title')}>
								<SimTabPane id={BULK_TAB_ID} className="p-0">
									<BulkTabBody />
								</SimTabPane>
							</SimTabDef>
						</>
					)}
				</>
			),
		[host],
	);

	// Always `SimTabs`, even with no `defs` yet: switching element types here on the render the host
	// arrives would remount `children` (the header and `main`).
	return <SimTabs defs={defs}>{children}</SimTabs>;
};
