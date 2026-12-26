import { applyBuild } from '@features/settings/model/apply_build';
import i18n from '@i18n/config';
import type { Phase } from '@sim/constants/other';
import type { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useReadyStoreSubscribe } from '@sim/hooks/useReadyStoreSubscribe';
import { useSimReady } from '@sim/hooks/useSimReady';
import { subscribeSimChange } from '@sim/state/subscriptions';
import { ContentBlock, type ContentBlockHeaderCollapsibleProps } from '@ui-kit/ContentBlock';
import { useId, useMemo } from 'react';

import { isBuildActive } from '../preset_build_state';
import type { PresetBuild } from '../preset_utils';
import { PresetBuildChip, PresetBuildChipTooltip } from '../PresetBuildChip';
import { PresetGroupPicker, usePresetFilterPhase } from '../PresetGroupPicker';
import { usePresetBuildCollapsed } from './hooks/usePresetBuildCollapsed';

export interface PresetConfigurationPickerViewProps {
	builds: ReadonlyArray<PresetBuild>;
	/** Parallel to `builds`, and null until the sim is ready. */
	active: ReadonlyArray<boolean> | null;
	collapsible: ContentBlockHeaderCollapsibleProps;
	ready: boolean;
	phases: ReadonlyArray<Phase>;
	phase: Phase;
	onSelectPhase: (phase: Phase) => void;
	onApply: (build: PresetBuild) => void;
}

export const PresetConfigurationPickerView = ({
	builds,
	active,
	collapsible,
	ready,
	phases,
	phase,
	onSelectPhase,
	onApply,
}: PresetConfigurationPickerViewProps) => {
	const tooltipId = useId();

	if (!builds.length) return null;

	const grouped = builds.some(build => build.phase !== undefined || build.group !== undefined);
	const title = i18n.t('gear_tab.preset_configurations.title');
	const tooltip = i18n.t('gear_tab.preset_configurations.tooltip');
	const chips = builds.map((build, index) => (
		<PresetBuildChip key={build.name} build={build} active={active?.[index]} tooltipId={tooltipId} onApply={onApply} />
	));

	return (
		<>
			{grouped ? (
				<PresetGroupPicker
					phases={collapsible.expanded ? phases : []}
					phase={phase}
					onSelectPhase={onSelectPhase}
					sections={[
						{
							title,
							tooltip,
							collapsible,
							items: ready
								? builds.map((build, index) => ({ key: `${index}-${build.name}`, phase: build.phase, group: build.group, node: chips[index] }))
								: [],
						},
					]}
				/>
			) : (
				<ContentBlock config={{ header: { title, tooltip, collapsible } }}>
					{ready && (
						<div className="ui-saved-data-container">
							<div className="ui-saved-data-presets" data-testid="saved-data-presets">
								{chips}
							</div>
						</div>
					)}
				</ContentBlock>
			)}
			<PresetBuildChipTooltip id={tooltipId} builds={builds} />
		</>
	);
};

export interface PresetConfigurationPickerProps {
	categories: Array<PresetConfigurationCategory>;
}

export const PresetConfigurationPicker = ({ categories }: PresetConfigurationPickerProps) => {
	const host = useSimHost();
	const presets = useSpecPresets();
	const ready = useSimReady();

	const builds = useMemo(() => (presets.builds ?? []).filter(build => categories.some(category => !!build[category])), [presets, categories]);

	// A new object on each change of the sim, null until the sim is ready: the active check must never run against an
	// uninitialised one.
	const change = useReadyStoreSubscribe(subscribeSimChange(host.sim), () => ({}), ready);
	const active = useMemo(() => change && builds.map(build => isBuildActive(build, host)), [change, builds, host]);

	const filter = usePresetFilterPhase(builds);
	const collapsible = usePresetBuildCollapsed();

	const apply = (build: PresetBuild) => {
		applyBuild(build, host);
		filter.selectPhase(build.phase);
	};

	return (
		<PresetConfigurationPickerView
			builds={builds}
			active={active}
			collapsible={collapsible}
			ready={ready}
			phases={filter.phases}
			phase={filter.phase}
			onSelectPhase={filter.selectPhase}
			onApply={apply}
		/>
	);
};
