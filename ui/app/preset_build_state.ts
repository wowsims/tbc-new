import { ConsumesSpec, Debuffs, Encounter, EquipmentSpec, HealingModel, IndividualBuffs, ItemSwap, PartyBuffs, RaidBuffs, Spec } from '@generated/proto/common';
import { SavedTalents } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translatePresetConfigurationCategory } from '@i18n/localization';
import { PresetConfigurationCategory } from '@sim/constants/preset_categories';
import { resolvePresetEncounter } from '@sim/presets/resolve_encounter';
import { isEqualAPLRotation } from '@sim/proto/apl_utils';
import { Stats } from '@sim/proto/stats';
import { withoutUnfitImbues } from '@sim/settings/consumables';
import type { IndividualSimHost } from '@sim/sim_host';

import type { PresetBuild } from './preset_utils';

// Keys the walk below must not name: `phase`/`group` are grouping metadata rather than settings,
// and the rest are re-added by their own rules so they read once rather than under two labels.
const NON_CATEGORY_BUILD_KEYS = ['name', 'encounter', 'settings', 'phase', 'group', 'epWeights', 'reforgeSettings', 'itemSwap'];

/** The categories a build touches, as the chip tooltip lists them: de-duplicated and sorted. */
export function buildCategories(build: PresetBuild): Array<string> {
	const categories: Array<string> = [];

	Object.keys(build).forEach(key => {
		if (!NON_CATEGORY_BUILD_KEYS.includes(key) && build[key as PresetConfigurationCategory]) {
			categories.push(translatePresetConfigurationCategory(key as PresetConfigurationCategory));
		}
	});

	// A build's swap set goes with its gear.
	if (build.itemSwap) categories.push(translatePresetConfigurationCategory(PresetConfigurationCategory.Gear));
	if (build.encounter?.encounter || build.encounter?.presetPath) categories.push(translatePresetConfigurationCategory(PresetConfigurationCategory.Encounter));
	if (build.epWeights) categories.push(i18n.t('common.preset.stat_weights'));
	if (build.reforgeSettings) categories.push(i18n.t('common.preset.reforge_settings'));

	if (build.settings) {
		Object.keys(build.settings).forEach(key => {
			if (key === 'name') return;
			if (key === 'specOptions') categories.push(i18n.t('common.preset.class_spec_options'));
			else if (key === 'consumables') categories.push(i18n.t('common.preset.consumables'));
			else if (key === 'reforgeSettings') categories.push(i18n.t('common.preset.reforge_settings'));
			else if (key === 'debuffs') categories.push(i18n.t('common.preset.debuffs'));
			else if (['buffs', 'raidBuffs', 'partyBuffs'].includes(key)) categories.push(i18n.t('common.preset.buffs'));
			else categories.push(i18n.t('common.preset.other_settings'));
		});
	}

	return [...new Set(categories)].sort();
}

/** Whether the live settings match every category defined by the build. */
export function isBuildActive(
	{ gear, itemSwap, rotation, rotationType, talents, epWeights, encounter: encounterPreset, settings }: PresetBuild,
	simUI: IndividualSimHost<Spec>,
): boolean {
	const hasGear = gear ? EquipmentSpec.equals(gear.gear, simUI.player.getGear().asSpec()) : true;
	// A build's swap set goes with its gear, and loading the build turns item swap on with it.
	const hasSwapSet = itemSwap
		? simUI.player.itemSwapSettings.getEnableItemSwap() && isEqualItemSwap(simUI.player.itemSwapSettings.toProto(), itemSwap.itemSwap)
		: true;
	const hasTalents = talents ? SavedTalents.equals(talents.data, SavedTalents.create({ talentsString: simUI.player.getTalentsString() })) : true;

	// Compared last, as resolving the live rotation costs far more than every other part together.
	const hasRotation = () => {
		if (rotationType) return rotationType === simUI.player.getRotationType();
		return !rotation?.rotation.rotation || isEqualAPLRotation(simUI.player, simUI.player.getResolvedAplRotation(), rotation.rotation.rotation);
	};

	const hasEpWeights = epWeights ? simUI.player.getEpWeights().equals(epWeights.epWeights) : true;

	const encounter = resolvePresetEncounter(encounterPreset, simUI.sim);
	const hasEncounter = encounter?.encounter
		? Encounter.equals({ ...encounter.encounter, apiVersion: 0 }, { ...simUI.sim.encounter.toProto(), apiVersion: 0 })
		: !encounterPreset?.presetPath;
	const hasHealingModel = encounter?.healingModel ? HealingModel.equals(encounter.healingModel, simUI.player.getHealingModel()) : true;

	const hasRace = settings?.race ? simUI.player.getRace() === settings.race : true;
	const hasProfession1 = settings?.playerOptions?.profession1 === undefined || simUI.player.getProfession1() === settings.playerOptions.profession1;
	const hasProfession2 = settings?.playerOptions?.profession2 === undefined || simUI.player.getProfession2() === settings.playerOptions.profession2;
	const hasShattFaction = settings?.playerOptions?.shattFaction === undefined || simUI.player.getShattFaction() === settings.playerOptions.shattFaction;
	const hasDistanceFromTarget =
		settings?.playerOptions?.distanceFromTarget === undefined || simUI.player.getDistanceFromTarget() === settings.playerOptions.distanceFromTarget;
	// As applyBuild does: settings with a swap set decide whether item swap is on, else the build's own set turns it on.
	const enablesItemSwap = (settings?.playerOptions?.itemSwap && settings.playerOptions.enableItemSwap) ?? !!itemSwap;
	const hasEnableItemSwap = simUI.player.itemSwapSettings.getEnableItemSwap() === enablesItemSwap;
	const hasItemSwap =
		settings?.playerOptions?.itemSwap === undefined ||
		(!settings?.playerOptions?.enableItemSwap && !simUI.player.itemSwapSettings.getEnableItemSwap()) ||
		isEqualItemSwap(simUI.player.itemSwapSettings.toProto(), settings.playerOptions.itemSwap);
	const hasSpecOptions =
		settings?.specOptions && Object.keys(settings.specOptions).length
			? JSON.stringify(simUI.player.getSpecOptions()) == JSON.stringify(settings.specOptions)
			: true;
	// Loading a build fits its weapon stones to the weapons worn, so the preset's are fitted the same way before comparing.
	// One no weapon takes counts for neither, as its hidden field puts it aside.
	const hasConsumables = () => {
		if (!settings?.consumables) return true;
		const [gear, swapGear] = [simUI.player.getGear(), simUI.player.itemSwapSettings.getGear()];
		const counted = (consumes: ConsumesSpec) => withoutUnfitImbues(consumes, gear, swapGear, simUI.sim.db);
		return ConsumesSpec.equals(counted(simUI.player.getConsumes()), counted(swapGear.adjustSwapImbues(gear.adjustImbues(settings.consumables))));
	};
	const hasPartyBuffs = settings?.partyBuffs ? PartyBuffs.equals(simUI.player.getParty()?.getBuffs(), settings.partyBuffs) : true;
	const hasRaidBuffs = settings?.raidBuffs ? RaidBuffs.equals(simUI.sim.raid.getBuffs(), settings.raidBuffs) : true;
	const hasBuffs = settings?.buffs ? IndividualBuffs.equals(simUI.player.getBuffs(), settings.buffs) : true;
	const hasDebuffs = settings?.debuffs ? Debuffs.equals(simUI.sim.raid.getDebuffs(), settings.debuffs) : true;

	return (
		hasGear &&
		hasTalents &&
		hasEpWeights &&
		hasEncounter &&
		hasHealingModel &&
		hasRace &&
		hasProfession1 &&
		hasProfession2 &&
		hasShattFaction &&
		hasDistanceFromTarget &&
		hasEnableItemSwap &&
		hasItemSwap &&
		hasSwapSet &&
		hasSpecOptions &&
		hasConsumables() &&
		hasPartyBuffs &&
		hasRaidBuffs &&
		hasBuffs &&
		hasDebuffs &&
		hasRotation()
	);
}

/**
 * Compares the items and the prepull bonus stats by value: the live swap always carries a prepull stats
 * message, while a preset's JSON usually leaves it out, and neither apiVersion is part of the setting.
 */
function isEqualItemSwap(live: ItemSwap, preset: ItemSwap): boolean {
	return (
		ItemSwap.equals(ItemSwap.create({ items: live.items }), ItemSwap.create({ items: preset.items })) &&
		Stats.fromProto(live.prepullBonusStats).equals(Stats.fromProto(preset.prepullBonusStats))
	);
}
