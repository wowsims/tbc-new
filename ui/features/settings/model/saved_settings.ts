import { Player } from '@generated/proto/api';
import { HealingModel, ItemSwap, PartyBuffs } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { isSameSpecArm, withSpec } from '@sim/proto/spec_functions';
import { Stats } from '@sim/proto/stats';
import type { IndividualSimHost } from '@sim/sim_host';
import { batch } from '@sim/state/batch';

import { withCleared } from './settings_groups';

const liveSpec = (host: IndividualSimHost<any>): SavedSettings['spec'] => withSpec(host.player.getSpec(), Player.create(), host.player.getSpecOptions()).spec;

export const readSavedSettings = (host: IndividualSimHost<any>): SavedSettings =>
	SavedSettings.create({
		raidBuffs: host.sim.raid.getBuffs(),
		partyBuffs: host.player.getParty()?.getBuffs() || PartyBuffs.create(),
		playerBuffs: host.player.getBuffs(),
		debuffs: host.sim.raid.getDebuffs(),
		consumables: host.player.getConsumes(),
		race: host.player.getRace(),
		professions: host.player.getProfessions(),
		shattFaction: host.player.getShattFaction(),
		enableItemSwap: host.player.itemSwapSettings.getEnableItemSwap(),
		itemSwap: host.player.itemSwapSettings.toProto(),
		reactionTimeMs: host.player.getReactionTime(),
		reactionTimeMaxMs: host.player.getReactionTimeMax(),
		channelClipDelayMs: host.player.getChannelClipDelay(),
		channelClipDelayMaxMs: host.player.getChannelClipDelayMax(),
		inFrontOfTarget: host.player.getInFrontOfTarget(),
		distanceFromTarget: host.player.getDistanceFromTarget(),
		healingModel: host.player.getHealingModel(),
		spec: liveSpec(host),
	});

export const applySavedSettings = (host: IndividualSimHost<any>, saved: SavedSettings): void => {
	const settings = withCleared(saved);
	batch(() => {
		host.sim.raid.setBuffs(settings.raidBuffs);
		host.sim.raid.setDebuffs(settings.debuffs);
		host.player.getParty()?.setBuffs(settings.partyBuffs);
		host.player.setBuffs(settings.playerBuffs);
		host.player.itemSwapSettings.setItemSwapSettings(
			settings.enableItemSwap,
			host.sim.db.lookupItemSwap(settings.itemSwap || ItemSwap.create()),
			Stats.fromProto(settings.itemSwap?.prepullBonusStats),
		);
		host.player.setConsumes(settings.consumables);
		host.player.setRace(settings.race);
		host.player.setProfessions(settings.professions);
		host.player.setShattFaction(settings.shattFaction);
		host.player.setReactionTime(settings.reactionTimeMs);
		host.player.setReactionTimeMax(settings.reactionTimeMaxMs);
		host.player.setChannelClipDelay(settings.channelClipDelayMs);
		host.player.setChannelClipDelayMax(settings.channelClipDelayMaxMs);
		host.player.setInFrontOfTarget(settings.inFrontOfTarget);
		host.player.setDistanceFromTarget(settings.distanceFromTarget);
		host.player.setHealingModel(settings.healingModel || HealingModel.create());
		if (isSameSpecArm(settings.spec, liveSpec(host)))
			host.player.setSpecOptions(host.player.specTypeFunctions.optionsFromPlayer(Player.create({ spec: settings.spec })));
	});
};
