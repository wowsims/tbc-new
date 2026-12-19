import { RunProgressDialog } from '@features/upgrades/components/RunProgress';
import { RunSettingsPanel } from '@features/upgrades/components/RunSettingsPanel';
import { StaleNotice, StatusLine } from '@features/upgrades/components/StatusLine';
import { UpgradesResults } from '@features/upgrades/components/UpgradesResults';
import { useRunStale } from '@features/upgrades/hooks/useRunStale';
import { useUpgradesRun } from '@features/upgrades/hooks/useUpgradesRun';
import { useUpgradesSettings } from '@features/upgrades/hooks/useUpgradesSettings';
import { selectRun, useUpgradesStore } from '@features/upgrades/hooks/useUpgradesStore';
import { rankForPlayer } from '@features/upgrades/model/run';
import { inputsSignature, pageInputsSignature } from '@features/upgrades/model/run_inputs';
import { measuredOnOf } from '@features/upgrades/model/run_state';
import { specIdFor } from '@features/upgrades/model/spec_id';
import { usePlayer, useSim } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import { useCallback } from 'react';

export const UpgradesTabBodyInner = () => {
	const sim = useSim();
	const player = usePlayer();
	const ready = useSimReady();
	const run = useUpgradesStore(selectRun);
	const { start, stop } = useUpgradesRun(rankForPlayer);
	const settings = useUpgradesSettings();
	const { runSettings } = settings;
	const stale = useRunStale(runSettings);
	const signatureNow = useCallback(() => inputsSignature({ liveKey: pageInputsSignature(sim, player), settings: runSettings }), [sim, player, runSettings]);
	const { selectedGearSets } = settings;
	const onStart = useCallback(() => start(runSettings, signatureNow(), selectedGearSets), [start, runSettings, signatureNow, selectedGearSets]);
	const specId = measuredOnOf(run)?.specId ?? specIdFor(player.getSpec());

	return (
		<div className="contents" data-testid="upgrades-tab-root" data-runner={measuredOnOf(run)?.runner}>
			<TabPanelColumns.Left variant="stacked" className="pt-2">
				<div data-testid="upgrades-tab-left">
					{stale && <StaleNotice />}
					<StatusLine run={run} />
					<UpgradesResults run={run} bisHeadingsOf={settings.bisHeadingsOf} specId={specId} />
				</div>
			</TabPanelColumns.Left>
			<TabPanelColumns.Right className="max-xl:order-first">
				<div className="sticky top-sim-header pt-6">
					<RunSettingsPanel settings={settings} ready={ready} running={run.status === 'running'} onStart={onStart} />
				</div>
			</TabPanelColumns.Right>
			{run.status === 'running' && <RunProgressDialog onStop={stop} stopping={run.stopping} />}
		</div>
	);
};
