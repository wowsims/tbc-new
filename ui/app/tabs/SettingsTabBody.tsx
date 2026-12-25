import { EncounterPicker, SavedEncounter, TargetsPicker } from '@features/encounter';
import { SelectorModal } from '@features/gear/components/SelectorModal';
import { OpenSelectorModalContext, useSelectorModalState } from '@features/gear/hooks/useSelectorModal';
import { inputPicked } from '@features/inputs/icon_input_values';
import { BuffSection, ConsumesFilters, ConsumesPicker, CustomSection, OtherSettings, PlayerSettings, SavedSettings, StatOptionRows } from '@features/settings';
import * as BuffDebuffInputs from '@features/settings/model/buffs_debuffs';
import { splitOtherInputs } from '@features/settings/model/other_inputs';
import { SETTINGS_GROUPS } from '@features/settings/model/settings_groups';
import { type PickerStatOptions, relevantStatOptions, type RenderableStatOptions, statOptionScope } from '@features/settings/model/stat_options';
import { StatFilterPopover, useStatFilter } from '@features/stat-filters';
import type { Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { usePlayer, useSimHost, useSpecConfig } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import type { Player } from '@sim/player/player';
import { memoLast } from '@sim/utils/misc';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import { useMemo, useState } from 'react';
import { useStore } from 'zustand';

import { PresetConfigurationPicker } from '../PresetConfigurationPicker';

const SETTINGS_PRESETS = [PresetConfigurationCategory.Encounter, PresetConfigurationCategory.Settings];
const GEAR_PLANNER_PRESETS = [PresetConfigurationCategory.Settings];

/** The tab's presets column, which the narrow screen's presets dialog also shows. A gear planner runs no encounter. */
export const SettingsPresets = () => {
	const gearPlanner = useSimHost().simDisabled;
	return (
		<>
			<PresetConfigurationPicker categories={gearPlanner ? GEAR_PLANNER_PRESETS : SETTINGS_PRESETS} />
			{!gearPlanner && <SavedEncounter />}
			{SETTINGS_GROUPS.map(group => (
				<SavedSettings key={group} group={group} />
			))}
		</>
	);
};

const anyOffered = (list: ReadonlyArray<RenderableStatOptions>, player: Player<any>) =>
	list.some(option => !option.config.keptBy || inputPicked(option.config, player));

// Whether any option is offered, worked out again only when the raid slice, the player's slice or the list changes. An
// option's value is read from those two slices.
const useAnyOffered = (list: ReadonlyArray<RenderableStatOptions>, player: Player<any>) => {
	const [offered] = useState(() => memoLast<boolean>());
	return useStore(player.sim.store, state => offered([state.raid, state.players[player.storeKey], list], () => anyOffered(list, player)));
};

// The buff, party buff and debuff sections, apart from the rest of the tab so a filter write re-renders only them.
const BuffSections = ({ gearPlanner }: { gearPlanner: boolean }) => {
	const config = useSpecConfig();
	const player = usePlayer();

	const buffScope = useMemo(() => statOptionScope(BuffDebuffInputs.BUFF_OPTIONS, config), [config]);
	const debuffScope = useMemo(() => statOptionScope(BuffDebuffInputs.DEBUFFS_CONFIG, config), [config]);
	const buffFilter = useStatFilter('buffs', buffScope);
	const debuffFilter = useStatFilter('debuffs', debuffScope);

	const options = useMemo(() => {
		const buffStats = new Set(buffFilter.shown.map(stat => stat.getStat()));
		const debuffStats = new Set(debuffFilter.shown.map(stat => stat.getStat()));
		// A picked buff whose stats the spec never shows is listed only once the player sets the filter.
		const offered = <Option extends PickerStatOptions>(list: Array<Option>, shown: ReadonlySet<Stat>, customised: boolean) => {
			const relevant = relevantStatOptions(list, config, shown);
			return customised ? relevant : relevant.filter(option => !option.config.keptBy);
		};
		return {
			buffs: offered(BuffDebuffInputs.BUFFS_CONFIG, buffStats, buffFilter.customised),
			partyBuffs: offered(BuffDebuffInputs.PARTY_BUFFS_CONFIG, buffStats, buffFilter.customised),
			debuffs: offered(BuffDebuffInputs.DEBUFFS_CONFIG, debuffStats, debuffFilter.customised),
		};
	}, [config, buffFilter.shown, buffFilter.customised, debuffFilter.shown, debuffFilter.customised]);

	// The spec's inputs that no buff has a row for, such as the uptime of Expose Weakness.
	const { partyBuffs: partyBuffInputs, debuffs: debuffInputs } = splitOtherInputs(config.otherInputs.inputs);

	// A kept option counts as offered only while it is picked.
	const offersBuffs = useAnyOffered(options.buffs, player);
	const offersPartyBuffs = useAnyOffered(options.partyBuffs, player) || partyBuffInputs.length > 0;
	const offersDebuffs = useAnyOffered(options.debuffs, player) || debuffInputs.length > 0;

	// The pickers are keyed by their place in the list, which setting the filter changes: the key mounts them anew.
	const buffRows = buffFilter.customised ? 'all' : 'spec';
	const debuffRows = debuffFilter.customised ? 'all' : 'spec';

	return (
		<>
			<BuffSection
				section="raid_buffs"
				empty={!offersBuffs}
				filter={<StatFilterPopover {...buffFilter} ariaLabel={i18n.t('stat_filters.triggers.buffs')} testId="buffs-filter" />}>
				<StatOptionRows key={buffRows} options={options.buffs} />
			</BuffSection>
			{offersPartyBuffs && (
				<BuffSection section="party_buffs" empty={false}>
					<StatOptionRows key={buffRows} options={options.partyBuffs} />
					<OtherSettings inputs={partyBuffInputs} itemSlots={[]} />
				</BuffSection>
			)}
			{!gearPlanner && (
				<BuffSection
					section="debuffs"
					empty={!offersDebuffs}
					filter={<StatFilterPopover {...debuffFilter} ariaLabel={i18n.t('stat_filters.triggers.debuffs')} testId="debuffs-filter" />}>
					<StatOptionRows key={debuffRows} options={options.debuffs} />
					<OtherSettings inputs={debuffInputs} itemSlots={[]} />
				</BuffSection>
			)}
		</>
	);
};

export const SettingsTabBody = () => {
	const host = useSimHost();
	const config = useSpecConfig();
	const ready = useSimReady();

	const itemSwapSlots = config.itemSwapSlots || [];
	const { other, encounter } = splitOtherInputs(config.otherInputs.inputs);
	const otherInputs = [...other, ...encounter];
	const hasOtherSettings = otherInputs.length > 0 || itemSwapSlots.length > 0;
	const selector = useSelectorModalState();
	// A gear planner never runs an encounter, so only the sections that change the character's stats are shown:
	// no encounter, debuffs or saved encounters, and no potions or explosives.
	const gearPlanner = host.simDisabled;

	return (
		<OpenSelectorModalContext value={selector.openTab}>
			<TabPanelColumns.Left variant="settings-columns">
				<TabPanelColumns.Col>
					{ready && (
						<>
							{!gearPlanner && (
								<>
									<ContentBlock
										rootDataAttributes={{ 'data-block': 'encounter-settings' }}
										config={{ header: { title: i18n.t('settings_tab.encounter.title') } }}>
										<EncounterPicker />
									</ContentBlock>
									<ContentBlock
										rootDataAttributes={{ 'data-block': 'targets-settings' }}
										config={{ header: { title: i18n.t('settings_tab.encounter.groups.targets') } }}>
										<TargetsPicker encounter={host.sim.encounter} />
									</ContentBlock>
								</>
							)}
							<ContentBlock
								rootDataAttributes={{ 'data-block': 'player-settings' }}
								config={{ header: { title: i18n.t('settings_tab.player.title') } }}>
								<PlayerSettings iconInputs={config.playerIconInputs} inputs={config.playerInputs?.inputs ?? []} />
							</ContentBlock>
						</>
					)}
				</TabPanelColumns.Col>
				<TabPanelColumns.Col>
					{ready && (
						<>
							{config.sections?.map(section => (
								<CustomSection key={section.id} section={section} />
							))}
							<ContentBlock
								rootDataAttributes={{ 'data-block': 'consumes-settings' }}
								config={{ header: { title: i18n.t('settings_tab.consumables.title') } }}
								headerChildren={<ConsumesFilters />}>
								<ConsumesPicker encounterConsumes={!gearPlanner} />
							</ContentBlock>
							{hasOtherSettings && (
								<ContentBlock
									rootDataAttributes={{ 'data-block': 'other-settings' }}
									config={{ header: { title: i18n.t('settings_tab.other.title') } }}>
									<OtherSettings inputs={otherInputs} itemSlots={itemSwapSlots} />
								</ContentBlock>
							)}
						</>
					)}
				</TabPanelColumns.Col>
				<TabPanelColumns.Col testId="buff-settings">{ready && <BuffSections gearPlanner={gearPlanner} />}</TabPanelColumns.Col>
			</TabPanelColumns.Left>
			<TabPanelColumns.Right testId="settings-presets">
				<SettingsPresets />
			</TabPanelColumns.Right>
			<SelectorModal state={selector} id="item-swap-selector-modal" rail={false} />
		</OpenSelectorModalContext>
	);
};
