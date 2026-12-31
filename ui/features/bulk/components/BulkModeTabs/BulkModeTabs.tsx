import { Tabs } from '@base-ui/react/tabs';
import { BULK_TAB_ID, useActivateTab } from '@features/hooks/useActivateTab';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import type { BulkMode } from '@sim/state/sim_store';
import { TabNav, type TabNavProps } from '@ui-kit/TabNav';
import { useEffect } from 'react';

import { trackPageView } from '../../../../tracking/utils';
import { useBulkMode } from '../../hooks/useBulkMode';
import { bulkMenuModes, bulkRunMode, setBulkMode } from '../../model/mode';

const tabId = (mode: BulkMode) => `bulk-mode-${mode}`;
const SETTINGS_ID = 'bulk-mode-settings';

export interface BulkModeTabsViewProps {
	modes: readonly BulkMode[];
	current: BulkMode;
	onPick: (mode: BulkMode) => void;
	/** The single sim's Settings pane is open from the Settings tab after the modes. */
	settingsOpen: boolean;
	onOpenSettings: () => void;
	placement?: TabNavProps['placement'];
	className?: string;
}

// The Upgrades side's tab strip: one tab per batch mode, then Settings, in the place the single sim's tabs take. It has
// its own `Tabs.Root` with no panels: every mode shares the one batch pane, and Settings opens the single sim's pane.
export const BulkModeTabsView = ({ modes, current, onPick, settingsOpen, onOpenSettings, placement = 'top', className }: BulkModeTabsViewProps) => (
	<Tabs.Root
		className="contents"
		value={settingsOpen ? SETTINGS_ID : tabId(current)}
		onValueChange={next => (next === SETTINGS_ID ? onOpenSettings() : onPick(modes.find(mode => tabId(mode) === next) ?? current))}>
		<TabNav
			variant="sim"
			placement={placement}
			className={className}
			testId="bulk-mode-tabs"
			tabs={[
				...modes.map(mode => ({
					id: tabId(mode),
					label: i18n.t(`bulk_tab.modes.${mode}.label`),
					badge: mode === 'drops' ? i18n.t('common.status.beta') : undefined,
				})),
				{ id: SETTINGS_ID, label: i18n.t('settings_tab.title') },
			]}
		/>
	</Tabs.Root>
);

export const BulkModeTabs = ({
	settingsOpen,
	onOpenSettings,
	placement,
	className,
}: Pick<BulkModeTabsViewProps, 'settingsOpen' | 'onOpenSettings' | 'placement' | 'className'>) => {
	const player = usePlayer();
	const activate = useActivateTab();
	const { powerTools, mode: storedMode } = useBulkMode();
	const runMode = bulkRunMode(powerTools, storedMode);
	// The strip mounts with the Upgrades side, so opening it reports the mode as well as a pick does.
	useEffect(() => trackPageView(i18n.t(`bulk_tab.modes.${runMode}.label`), `bulk-tab/${runMode}`), [runMode]);
	return (
		<BulkModeTabsView
			modes={bulkMenuModes(powerTools)}
			current={runMode}
			onPick={mode => {
				setBulkMode(player, mode);
				if (settingsOpen) activate(BULK_TAB_ID);
			}}
			settingsOpen={settingsOpen}
			onOpenSettings={onOpenSettings}
			placement={placement}
			className={className}
		/>
	);
};
