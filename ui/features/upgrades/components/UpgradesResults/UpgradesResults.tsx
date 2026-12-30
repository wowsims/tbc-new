import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { memo } from 'react';

import { useResultsView } from '../../hooks/useResultsView';
import { bisTagPhaseFor, poolFor } from '../../model/data/data';
import type { SpecId } from '../../model/engine/types';
import type { RunState } from '../../model/run_state';
import { EmptyState } from '../EmptyState';
import { ResultsPanes } from '../ResultsPanes';
import { ProvisionalResultsTable } from '../ResultsTable';
import { RunNotesList } from '../RunNotesList';
import { ViewToggles } from '../ViewToggles';

export interface UpgradesResultsProps {
	run: RunState;
	bisHeadingsOf: (itemId: number) => readonly string[];
	specId?: SpecId;
}

export const UpgradesResults = memo(({ run, bisHeadingsOf, specId }: UpgradesResultsProps) => {
	const { toggles, offered, setToggle, sourceOptions, hiddenSources, toggleHiddenSource, setHiddenSources, rowContext, view } = useResultsView(
		run,
		bisHeadingsOf,
	);
	const host = useSimHost();

	switch (run.status) {
		case 'idle':
			return (
				<EmptyState
					title={i18n.t('upgrades_tab.results.empty_no_ranking', { ns: 'upgrades' })}
					body={i18n.t('upgrades_tab.results.empty_no_ranking_body', { ns: 'upgrades' })}
				/>
			);
		case 'running':
			return run.landedRows.length > 0 ? (
				<ProvisionalResultsTable landedRows={run.landedRows} rowContext={rowContext} />
			) : (
				<EmptyState body={i18n.t('upgrades_tab.results.rows_pending', { ns: 'upgrades' })} />
			);
		case 'error':
			return null;
		case 'done':
		case 'stopped': {
			const hasRows = view !== undefined && view.rows.length > 0;
			const { maxPhase } = run.result.assumptions;
			const bisTagPhase = host.sim.db ? bisTagPhaseFor(host, host.individualConfig.presets.gear, maxPhase)?.tagsFromPhase : undefined;
			const viewToggles = (
				<ViewToggles
					offered={offered}
					toggles={toggles}
					rankedPhase={maxPhase}
					bisTagPhase={bisTagPhase}
					onChange={setToggle}
					sources={{ options: sourceOptions, hidden: hiddenSources, onToggle: toggleHiddenSource, onSetHidden: setHiddenSources }}
				/>
			);
			const poolMissing =
				run.status === 'done' && !hasRows && specId !== undefined && poolFor(host, host.individualConfig.presets.gear, maxPhase).length === 0;
			if (poolMissing) {
				return (
					<>
						{viewToggles}
						<EmptyState
							title={i18n.t('upgrades_tab.results.empty_no_phase_list', { ns: 'upgrades', phase: maxPhase })}
							body={i18n.t('upgrades_tab.results.empty_no_phase_list_body', { ns: 'upgrades', phase: maxPhase })}
						/>
					</>
				);
			}
			const filteredEmpty = !hasRows && view?.sourcesHidden === true;
			const noUpgrades = !hasRows && !filteredEmpty && run.status === 'done';
			return (
				<>
					{viewToggles}
					{view !== undefined && (hasRows || filteredEmpty) && <ResultsPanes view={view} rowContext={rowContext} />}
					{noUpgrades && (
						<EmptyState
							title={i18n.t('upgrades_tab.results.empty_no_upgrades', { ns: 'upgrades' })}
							body={i18n.t('upgrades_tab.results.empty_no_upgrades_body', { ns: 'upgrades' })}
						/>
					)}
					{run.result.substitutions.length > 0 && <RunNotesList notes={run.result.substitutions} />}
				</>
			);
		}
	}
});
