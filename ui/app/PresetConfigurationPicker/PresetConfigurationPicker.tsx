import { applyBuild } from '@features/settings/model/apply_build';
import i18n from '@i18n/config';
import type { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { useSimHost, useSpecPresets } from '@sim/context/SimHostContext';
import { useReadyStoreSubscribe } from '@sim/hooks/useReadyStoreSubscribe';
import { useSimReady } from '@sim/hooks/useSimReady';
import { subscribeSimChange } from '@sim/state/subscriptions';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { useId, useMemo } from 'react';

import { isBuildActive } from '../preset_build_state';
import { PresetBuildChip, PresetBuildChipTooltip } from '../PresetBuildChip';
import { PresetGroupPicker, usePresetFilterPhase } from '../PresetGroupPicker';
import { usePresetBuildCollapsed } from './hooks/usePresetBuildCollapsed';

export interface PresetConfigurationPickerProps {
	categories: Array<PresetConfigurationCategory>;
}

export const PresetConfigurationPicker = ({ categories }: PresetConfigurationPickerProps) => {
	const host = useSimHost();
	const presets = useSpecPresets();
	const ready = useSimReady();
	const tooltipId = useId();

	const builds = useMemo(() => (presets.builds ?? []).filter(build => categories.some(category => !!build[category])), [presets, categories]);
	const grouped = useMemo(() => builds.some(build => build.phase !== undefined || build.group !== undefined), [builds]);

	// The active check must never run against an uninitialised sim; `useReadyStoreSubscribe` keeps
	// that true here.
	const active = useReadyStoreSubscribe(subscribeSimChange(host.sim), () => builds.map(build => isBuildActive(build, host)), ready);

	const filter = usePresetFilterPhase(builds);

	const collapsible = usePresetBuildCollapsed();

	const chips = builds.map((build, index) => (
		<PresetBuildChip
			key={build.name}
			build={build}
			active={active?.[index]}
			tooltipId={tooltipId}
			onApply={() => {
				applyBuild(build, host);
				filter.selectPhase(build.phase);
			}}
		/>
	));

	if (!builds.length) return null;

	const title = i18n.t('gear_tab.preset_configurations.title');
	const tooltip = i18n.t('gear_tab.preset_configurations.tooltip');

	return (
		<div data-testid="preset-configuration-picker-root" data-saved-data-manager="">
			{grouped ? (
				<PresetGroupPicker
					phases={collapsible.expanded ? filter.phases : []}
					phase={filter.phase}
					onSelectPhase={filter.selectPhase}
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
		</div>
	);
};
