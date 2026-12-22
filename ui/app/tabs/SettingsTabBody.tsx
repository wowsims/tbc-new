import { EncounterPicker, SavedEncounter } from '@features/encounter';
import { SelectorModal } from '@features/gear/components/SelectorModal';
import { OpenSelectorModalContext, useSelectorModalState } from '@features/gear/hooks/useSelectorModal';
import { ConsumesPicker, CustomSection, OtherSettings, PlayerSettings, RaidBuffs, SavedSettings } from '@features/settings';
import * as BuffDebuffInputs from '@features/settings/model/buffs_debuffs';
import * as ConsumablesInputs from '@features/settings/model/consumables';
import { relevantStatOptions } from '@features/settings/model/stat_options';
import i18n from '@i18n/config';
import { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { useSimHost, useSpecConfig } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { CONJURED_CONFIG, relevantConsumableOptions } from '@sim/settings/conjured';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import { useMemo } from 'react';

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
			<SavedSettings />
		</>
	);
};

export const SettingsTabBody = () => {
	const host = useSimHost();
	const config = useSpecConfig();
	const ready = useSimReady();

	const options = useMemo(
		() => ({
			buffs: relevantStatOptions(BuffDebuffInputs.BUFFS_CONFIG, host),
			partyBuffs: relevantStatOptions(BuffDebuffInputs.PARTY_BUFFS_CONFIG, host),
			debuffs: relevantStatOptions(BuffDebuffInputs.DEBUFFS_CONFIG, host),
			debuffsMisc: relevantStatOptions(BuffDebuffInputs.DEBUFFS_MISC_CONFIG, host),
			conjured: ConsumablesInputs.conjuredStatOptionsFrom(relevantConsumableOptions(CONJURED_CONFIG, config)),
			explosive: relevantStatOptions(ConsumablesInputs.EXPLOSIVE_CONFIG, host),
			imbueMH: relevantStatOptions(ConsumablesInputs.IMBUE_CONFIG_MH, host),
			imbueOH: relevantStatOptions(ConsumablesInputs.IMBUE_CONFIG_OH, host),
			drums: relevantStatOptions(ConsumablesInputs.DRUMS_CONFIG, host),
		}),
		[host, config],
	);

	const itemSwapSlots = config.itemSwapSlots || [];
	const hasOtherSettings = config.otherInputs.inputs.length > 0 || itemSwapSlots.length > 0;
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
								<ContentBlock
									rootDataAttributes={{ 'data-block': 'encounter-settings' }}
									config={{ header: { title: i18n.t('settings_tab.encounter.title') } }}>
									<EncounterPicker showExecuteProportion={config.encounterPicker.showExecuteProportion} />
								</ContentBlock>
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
								config={{ header: { title: i18n.t('settings_tab.consumables.title') } }}>
								<ConsumesPicker
									consumableStats={[...(config.consumableStats ?? []), ...config.epStats]}
									conjuredOptions={options.conjured}
									explosiveOptions={options.explosive}
									imbueMHOptions={options.imbueMH}
									imbueOHOptions={options.imbueOH}
									drumsOptions={options.drums}
									encounterConsumes={!gearPlanner}
								/>
							</ContentBlock>
							{hasOtherSettings && (
								<ContentBlock
									rootDataAttributes={{ 'data-block': 'other-settings' }}
									config={{ header: { title: i18n.t('settings_tab.other.title') } }}>
									<OtherSettings inputs={config.otherInputs.inputs} itemSlots={itemSwapSlots} />
								</ContentBlock>
							)}
						</>
					)}
				</TabPanelColumns.Col>
				<TabPanelColumns.Col testId="buff-settings">
					{ready && (
						<>
							<ContentBlock
								rootDataAttributes={{ 'data-block': 'buffs-settings' }}
								config={{
									header: {
										title: i18n.t('settings_tab.raid_buffs.title'),
										tooltip: i18n.t('settings_tab.raid_buffs.tooltip'),
										className: 'flex-col',
									},
									withoutBody: options.buffs.length === 0,
									bodyClassName: 'grid grid-cols-1 xl:grid-cols-2 gap-3 fhd:grid-cols-3',
								}}
								headerChildren={<p className="text-sm">{i18n.t('settings_tab.raid_buffs.description')}</p>}>
								<RaidBuffs options={options.buffs} miscOptions={[]} />
							</ContentBlock>
							{options.partyBuffs.length > 0 && (
								<ContentBlock
									rootDataAttributes={{ 'data-block': 'party-buffs-settings' }}
									config={{
										header: {
											title: i18n.t('settings_tab.party_buffs.title'),
											tooltip: i18n.t('settings_tab.party_buffs.tooltip'),
											className: 'flex-col',
										},
										bodyClassName: 'grid grid-cols-1 xl:grid-cols-2 gap-3 fhd:grid-cols-3',
									}}
									headerChildren={<p className="text-sm">{i18n.t('settings_tab.party_buffs.description')}</p>}>
									<RaidBuffs options={options.partyBuffs} miscOptions={[]} />
								</ContentBlock>
							)}
							{!gearPlanner && (
								<ContentBlock
									rootDataAttributes={{ 'data-block': 'debuffs-settings' }}
									config={{
										header: {
											title: i18n.t('settings_tab.debuffs.title'),
											tooltip: i18n.t('settings_tab.debuffs.tooltip'),
											className: 'flex-col',
										},
										withoutBody: options.debuffs.length === 0,
										bodyClassName: 'grid grid-cols-1 xl:grid-cols-2 gap-3 fhd:grid-cols-3',
									}}>
									<RaidBuffs options={options.debuffs} miscOptions={options.debuffsMisc} />
								</ContentBlock>
							)}
						</>
					)}
				</TabPanelColumns.Col>
			</TabPanelColumns.Left>
			<TabPanelColumns.Right testId="settings-presets">
				<SettingsPresets />
			</TabPanelColumns.Right>
			<SelectorModal state={selector} id="item-swap-selector-modal" rail={false} />
		</OpenSelectorModalContext>
	);
};
