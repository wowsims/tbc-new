import { useSimHost } from '@sim/context/SimHostContext';
import { useMemo } from 'react';

import type { RowContext } from '../components/ResultsTable';
import {
	appliedToggles,
	dpsSortKeyFor,
	hiddenOfferedSourcesOf,
	offeredToggles,
	resultsViewFor,
	type ResultsViewResult,
	sourcesView,
	type ViewSourceOptions,
	type ViewToggleState,
} from '../model/results_view';
import type { RunState } from '../model/run_state';
import { type GearSetOption, rowBadgeIndex, sourceOptions } from '../model/settings_pool';
import { selectHiddenSources, selectViewToggles } from '../model/upgrades_store';
import { useUpgradesStore } from './useUpgradesStore';

const NO_GEAR_SETS: readonly GearSetOption[] = [];

export type ResultsView = {
	toggles: ViewToggleState;
	offered: ViewToggleState;
	setToggle: (toggle: keyof ViewToggleState, on: boolean) => void;
	sourceOptions: ViewSourceOptions;
	hiddenSources: readonly string[];
	toggleHiddenSource: (key: string) => void;
	setHiddenSources: (keys: readonly string[]) => void;
	rowContext: RowContext;
	view: ResultsViewResult | undefined;
};

export function useResultsView(run: RunState, bisHeadingsOf: (itemId: number) => readonly string[]): ResultsView {
	const { sim } = useSimHost();
	const toggles = useUpgradesStore(selectViewToggles);
	const setToggle = useUpgradesStore(state => state.setViewToggle);
	const hiddenSources = useUpgradesStore(selectHiddenSources);
	const toggleHiddenSource = useUpgradesStore(state => state.toggleHiddenSource);
	const setHiddenSources = useUpgradesStore(state => state.setHiddenSources);
	const offered = offeredToggles(run);
	const { withSetPotential, onlyBis } = appliedToggles(offered, toggles);
	const ranking = run.status === 'done' || run.status === 'stopped' ? run.result : undefined;
	const measuredOn = run.status === 'running' || run.status === 'done' || run.status === 'stopped' ? run.measuredOn : undefined;
	const rankedGearSets = measuredOn?.selectedGearSets ?? NO_GEAR_SETS;
	const gearSetBadgesOf = useMemo(() => rowBadgeIndex(rankedGearSets), [rankedGearSets]);
	const viewBeforeSourceFilter = useMemo(() => resultsViewFor(run, { withSetPotential, onlyBis }), [run, withSetPotential, onlyBis]);
	const offeredSources = useMemo(() => sourceOptions(viewBeforeSourceFilter?.rows ?? []), [viewBeforeSourceFilter]);
	const view = useMemo(
		() => (viewBeforeSourceFilter && hiddenSources.length > 0 ? sourcesView(viewBeforeSourceFilter, hiddenSources) : viewBeforeSourceFilter),
		[viewBeforeSourceFilter, hiddenSources],
	);
	const hiddenOfferedSources = useMemo(() => hiddenOfferedSourcesOf(offeredSources, hiddenSources), [offeredSources, hiddenSources]);
	const rowContext = useMemo<RowContext>(
		() => ({
			itemOf: itemId => sim.db.getItemById(itemId),
			sim,
			rankingContext: { ranking, wornItemIds: measuredOn?.wornItemIds, specId: measuredOn?.specId, withSetPotential },
			gearSetBadgesOf,
			bisHeadingsOf,
			dpsKey: dpsSortKeyFor(ranking, withSetPotential),
			hiddenSources: hiddenOfferedSources,
		}),
		[sim, ranking, measuredOn, withSetPotential, gearSetBadgesOf, bisHeadingsOf, hiddenOfferedSources],
	);

	return { toggles, offered, setToggle, sourceOptions: offeredSources, hiddenSources, toggleHiddenSource, setHiddenSources, rowContext, view };
}
