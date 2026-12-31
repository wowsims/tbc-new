import { Tabs } from '@base-ui/react/tabs';
import { EncounterPicker, SavedEncounter, TargetsPicker } from '@features/encounter';
import { SelectorModal } from '@features/gear/components/SelectorModal';
import { OpenSelectorModalContext, useSelectorModalState } from '@features/gear/hooks/useSelectorModal';
import { inputPicked } from '@features/inputs/icon_input_values';
import {
	BuffSection,
	ConsumesFilters,
	ConsumesPicker,
	CustomSection,
	OtherSettings,
	PlayerSettings,
	SavedSettings,
	type SettingsCardId,
	SettingsCards,
	SettingsTabs,
	StatOptionRows,
	useSettingsCards,
} from '@features/settings';
import * as BuffDebuffInputs from '@features/settings/model/buffs_debuffs';
import { cardTitle, settingsCardIds } from '@features/settings/model/card_summaries';
import { splitOtherInputs } from '@features/settings/model/other_inputs';
import { SETTINGS_GROUPS } from '@features/settings/model/settings_groups';
import {
	applyOwnerClassLabels,
	type PickerStatOptions,
	relevantStatOptions,
	type RenderableStatOptions,
	statOptionScope,
} from '@features/settings/model/stat_options';
import { StatFilterPopover, useStatFilter } from '@features/stat-filters';
import type { Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { usePlayer, useSimHost, useSpecConfig } from '@sim/context/SimHostContext';
import { useSimReady } from '@sim/hooks/useSimReady';
import { useStoreField } from '@sim/hooks/useStoreField';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { memoLast } from '@sim/utils/misc';
import { ContentBlock } from '@ui-kit/ContentBlock';
import { useMediumLayout } from '@ui-kit/hooks/useMediumLayout';
import { TabPanelColumns } from '@ui-kit/TabPanelColumns';
import clsx from 'clsx';
import { type ReactNode, useMemo, useState } from 'react';
import { useStore } from 'zustand';

import { trackPageView } from '../../tracking/utils';
import { PresetConfigurationPicker } from '../PresetConfigurationPicker';

const anyOffered = (list: ReadonlyArray<RenderableStatOptions>, player: Player<any>) =>
	list.some(option => !option.config.keptBy || inputPicked(option.config, player));

// Whether any option is offered, worked out again only when the raid slice, the player's slice or the list changes. An
// option's value is read from those two slices.
const useAnyOffered = (list: ReadonlyArray<RenderableStatOptions>, player: Player<any>) => {
	const [offered] = useState(() => memoLast<boolean>());
	return useStore(player.sim.store, state => offered([state.raid, state.players[player.storeKey], list], () => anyOffered(list, player)));
};

const SETTINGS_PRESETS = [PresetConfigurationCategory.Settings];
const ENCOUNTER_PRESETS = [PresetConfigurationCategory.Encounter];
// One list for the Encounter card, as a build that sets both the settings and the encounter would show in each list otherwise.
const SETTINGS_AND_ENCOUNTER_PRESETS = [PresetConfigurationCategory.Settings, PresetConfigurationCategory.Encounter];

/** The settings presets of every card, which the narrow screen's presets dialog shows. */
export const SettingsPresets = () => (
	<>
		<PresetConfigurationPicker categories={SETTINGS_PRESETS} />
		{SETTINGS_GROUPS.map(group => (
			<SavedSettings key={group} group={group} />
		))}
	</>
);

/** The encounter presets of the Encounter card, which the narrow screen's presets dialog shows. */
export const EncounterPresets = () => (
	<>
		<PresetConfigurationPicker categories={ENCOUNTER_PRESETS} />
		<SavedEncounter />
	</>
);

// The tank inputs a spec lists, at least one of them, as a block that shows while one of its rows does.
const TankSettings = ({ inputs }: { inputs: ReadonlyArray<InputConfig<Player<any>>> }) => {
	const player = usePlayer();
	const fields = inputs.flatMap(input => input.storeField ?? []);
	const shown = useStoreSubscribe(useStoreField(fields)!, () => inputs.some(input => !input.showWhen || input.showWhen(player)));
	if (!shown) return null;
	return (
		<ContentBlock rootDataAttributes={{ 'data-block': 'tank-settings' }} config={{ header: { title: i18n.t('settings_tab.tank.title') } }}>
			<OtherSettings inputs={inputs} itemSlots={[]} />
		</ContentBlock>
	);
};

// The character besides its gear and talents: the player, the spec's own sections and its other settings.
const CharacterBlocks = () => {
	const config = useSpecConfig();
	const itemSwapSlots = config.itemSwapSlots || [];
	const { other } = splitOtherInputs(config.otherInputs.inputs);
	const hasOtherSettings = other.length > 0 || itemSwapSlots.length > 0;
	const selector = useSelectorModalState();

	return (
		<OpenSelectorModalContext value={selector.openTab}>
			<ContentBlock rootDataAttributes={{ 'data-block': 'player-settings' }} config={{ header: { title: i18n.t('settings_tab.player.title') } }}>
				<PlayerSettings iconInputs={config.playerIconInputs} inputs={config.playerInputs?.inputs ?? []} />
			</ContentBlock>
			{config.sections?.map(section => (
				<CustomSection key={section.id} section={section} />
			))}
			{hasOtherSettings && (
				<ContentBlock rootDataAttributes={{ 'data-block': 'other-settings' }} config={{ header: { title: i18n.t('settings_tab.other.title') } }}>
					<OtherSettings inputs={other} itemSlots={itemSwapSlots} />
				</ContentBlock>
			)}
			<SelectorModal state={selector} id="item-swap-selector-modal" rail={false} />
		</OpenSelectorModalContext>
	);
};

// The fight across the row, and under it the tank inputs beside the targets, which take the whole row without them.
// The tank inputs come first, so a long list of targets does not push them down the page where the two stack.
const EncounterBlocks = () => {
	const host = useSimHost();
	const config = useSpecConfig();
	const { encounter } = splitOtherInputs(config.otherInputs.inputs);

	return (
		<TabPanelColumns.Col>
			<ContentBlock rootDataAttributes={{ 'data-block': 'encounter-settings' }} config={{ header: { title: i18n.t('settings_tab.encounter.title') } }}>
				<EncounterPicker />
			</ContentBlock>
			<div className="grid grid-cols-auto-fit-220 gap-section max-lg:flex max-lg:flex-col">
				{encounter.length > 0 && <TankSettings inputs={encounter} />}
				<ContentBlock
					rootDataAttributes={{ 'data-block': 'targets-settings' }}
					config={{ header: { title: i18n.t('settings_tab.encounter.groups.targets') } }}>
					<TargetsPicker encounter={host.sim.encounter} />
				</ContentBlock>
			</div>
		</TabPanelColumns.Col>
	);
};

const ConsumablesBlock = () => {
	const gearPlanner = useSimHost().simDisabled;

	return (
		<ContentBlock
			rootDataAttributes={{ 'data-block': 'consumes-settings' }}
			config={{ header: { title: i18n.t('settings_tab.consumables.title') } }}
			headerChildren={<ConsumesFilters />}>
			<ConsumesPicker encounterConsumes={!gearPlanner} />
		</ContentBlock>
	);
};

// The buff, party buff and debuff sections, apart from the rest of the tab so a filter write re-renders only them.
const BuffSections = () => {
	const gearPlanner = useSimHost().simDisabled;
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
			return applyOwnerClassLabels(customised ? relevant : relevant.filter(option => !option.config.keptBy), player);
		};
		return {
			buffs: offered(BuffDebuffInputs.BUFFS_CONFIG, buffStats, buffFilter.customised),
			partyBuffs: offered(BuffDebuffInputs.PARTY_BUFFS_CONFIG, buffStats, buffFilter.customised),
			debuffs: offered(BuffDebuffInputs.DEBUFFS_CONFIG, debuffStats, debuffFilter.customised),
		};
	}, [config, player, buffFilter.shown, buffFilter.customised, debuffFilter.shown, debuffFilter.customised]);

	// The spec's inputs that no buff has a row for, such as the uptime of Expose Weakness.
	const { partyBuffs: partyBuffInputs, debuffs: debuffInputs } = splitOtherInputs(config.otherInputs.inputs);

	// A kept option counts as offered only while it is picked.
	const offersBuffs = useAnyOffered(options.buffs, player);
	const offersPartyBuffs = useAnyOffered(options.partyBuffs, player) || partyBuffInputs.length > 0;
	const offersDebuffs = useAnyOffered(options.debuffs, player) || debuffInputs.length > 0;

	// The rows are keyed by their place in the list, which setting the filter changes: the key mounts them anew.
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
			{(offersPartyBuffs || !gearPlanner) && (
				<TabPanelColumns.Col>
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
				</TabPanelColumns.Col>
			)}
		</>
	);
};

// Elements, not components: the same element each time, so opening a card does not re-render every group's rows.
const GROUPS: Record<SettingsCardId, { blocks: ReactNode; testId?: string; columns?: string }> = {
	character: { blocks: <CharacterBlocks /> },
	encounter: { blocks: <EncounterBlocks /> },
	consumables: { blocks: <ConsumablesBlock /> },
	buffs: { blocks: <BuffSections />, testId: 'buff-settings', columns: 'grid-cols-option-blocks' },
};

// The cards follow every setting, so they stand apart from the groups, which would re-render with them otherwise.
const CardRow = ({ shown, lastUsed }: { shown: SettingsCardId; lastUsed: Partial<Record<SettingsCardId, string>> }) => {
	const cards = useSettingsCards(lastUsed);
	const wide = useMediumLayout();
	if (!wide) return <SettingsTabs cards={cards} open={shown} />;
	return (
		<div className="w-full lg:max-xxl:mb-2">
			<SettingsCards cards={cards} />
		</div>
	);
};

/**
 * Everything about the character besides gear and talents, by group: a card for each sums it up and opens it, and one
 * group always shows. Below `md` a bar of plain tabs takes the cards' place.
 */
export const SettingsTabBody = () => {
	const gearPlanner = useSimHost().simDisabled;
	const ready = useSimReady();
	const [open, setOpen] = useState<SettingsCardId>('character');
	// The entry last loaded or saved in each card, which its tag prefers.
	const [lastUsed, setLastUsed] = useState<Partial<Record<SettingsCardId, string>>>({});

	const groups = settingsCardIds(gearPlanner);
	const shown = groups.includes(open) ? open : 'character';
	const openGroup = (id: SettingsCardId) => {
		setOpen(id);
		trackPageView(cardTitle(id, gearPlanner), `settings-tab/${id}`);
	};
	const onUse = (name: string) => setLastUsed(used => ({ ...used, [shown]: name }));

	return (
		<Tabs.Root className="contents" value={shown} onValueChange={openGroup}>
			<CardRow shown={shown} lastUsed={lastUsed} />
			<TabPanelColumns.Left variant="stacked">
				{groups.map(id => {
					const { blocks, testId, columns = 'grid-cols-auto-fit-220' } = GROUPS[id];
					return (
						// `keepMounted`: a row zeroes a pick that no longer fits and gives it back later, whichever group shows.
						<Tabs.Panel
							key={id}
							value={id}
							keepMounted
							hidden={id !== shown}
							className={clsx('grid gap-section max-lg:flex max-lg:flex-col', columns)}
							data-testid={testId}>
							{ready && blocks}
						</Tabs.Panel>
					);
				})}
			</TabPanelColumns.Left>
			<TabPanelColumns.Right testId="settings-presets">
				<PresetConfigurationPicker categories={shown === 'encounter' ? SETTINGS_AND_ENCOUNTER_PRESETS : SETTINGS_PRESETS} />
				{shown === 'encounter' ? <SavedEncounter onUse={onUse} /> : <SavedSettings key={shown} group={shown} onUse={onUse} />}
			</TabPanelColumns.Right>
		</Tabs.Root>
	);
};
