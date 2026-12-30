// Reforge-solve request/cache-key helpers, extracted from the ReforgeOptimizer
// component so the domain layer (sim.ts, bulk sim, reforge cache) does not
// depend on the view layer.
import { BulkStatConstraint, Player as PlayerProtoMessageType, ReforgeOptimizeMode, ReforgeOptimizeRequest } from '@generated/proto/api';
import {
	ConsumesSpec,
	Debuffs,
	GemColor,
	IndividualBuffs,
	ItemQuality,
	ItemSwap,
	PartyBuffs,
	Profession,
	Race,
	RaidBuffs,
	ShattrathFaction,
	UnitStats,
} from '@generated/proto/common';
import { SavedSettings, UIGem as Gem } from '@generated/proto/ui';

import { ReforgeGearCache } from '../cache/reforge_cache';
import { SimSettingCategories } from '../constants/sim_settings';
import { type Player, professionSlots } from '../player/player';
import { Database } from '../proto/database';
import { isSameSpecArm } from '../proto/spec_functions';
import type { ReforgeOptimizeConfig } from '../sim';
import { distinct } from '../utils/collections';

// The player state a reforge solve depends on: the listed setting categories, plus bonus
// stats and item-swap config, minus fields that are either keyed separately (equipment),
// derivable (database), or irrelevant to a solve.
function cacheRelevantPlayerProto(player: Player<any>): PlayerProtoMessageType {
	const playerProto = player.toProto(true, false, [
		SimSettingCategories.Talents,
		SimSettingCategories.Consumes,
		SimSettingCategories.External,
		SimSettingCategories.Miscellaneous,
	]);
	playerProto.bonusStats = player.getBonusStats().toProto();
	playerProto.enableItemSwap = player.itemSwapSettings.getEnableItemSwap();
	playerProto.itemSwap = player.itemSwapSettings.toProto();
	playerProto.equipment = undefined;
	playerProto.database = undefined;
	playerProto.channelClipDelayMs = 0;
	playerProto.channelClipDelayMaxMs = 0;
	playerProto.inFrontOfTarget = false;
	playerProto.distanceFromTarget = 0;
	playerProto.shattFaction = ShattrathFaction.ShattrathFactionAldor;
	playerProto.healingModel = undefined;
	return playerProto;
}

// The optimizer config a solve depends on: everything except per-run identity
// (requestId, debug, mode) and the raid, which is keyed separately. Gem options are
// order-normalized so equal sets hash equally.
export function cacheRelevantReforgeRequest(reforgeRequest: ReforgeOptimizeRequest): ReforgeOptimizeRequest {
	const configForHash = ReforgeOptimizeRequest.clone({ ...reforgeRequest, raid: undefined } as ReforgeOptimizeRequest);
	configForHash.requestId = '';
	configForHash.debug = false;
	configForHash.mode = ReforgeOptimizeMode.ReforgeOptimizeModeSingle;
	configForHash.gemOptions = configForHash.gemOptions.sort((a, b) => a.id - b.id);
	// Every stat constraint stays in the key, resistances included. A resistance constraint the gems
	// cannot move still decides whether the solve is infeasible, and an infeasible candidate keeps
	// its own gems, which the gear key does not see.
	return configForHash;
}

/** A Batch Builds request's own talents and bonus stats, and the saved settings it runs under, if not the live ones. */
export interface ReforgeKeyBuild {
	talentsString: string;
	bonusStats: UnitStats;
	settings?: SavedSettings;
}

// The live character's key fields with a Builds request's in their place, as sim.ts writes them onto the request
// (applyBulkSettings). A build the live character holds keys alike, so it shares Suggest Gems' and Gear mode's entries.
function cacheRelevantBuildPlayerProto(player: Player<any>, { talentsString, bonusStats, settings }: ReforgeKeyBuild): PlayerProtoMessageType {
	const playerProto = cacheRelevantPlayerProto(player);
	playerProto.talentsString = talentsString;
	playerProto.bonusStats = UnitStats.clone(bonusStats);
	if (settings) {
		playerProto.buffs = IndividualBuffs.clone(settings.playerBuffs ?? IndividualBuffs.create());
		playerProto.consumables = ConsumesSpec.clone(settings.consumables ?? ConsumesSpec.create());
		if (settings.race in Race) playerProto.race = settings.race;
		[playerProto.profession1, playerProto.profession2] = professionSlots(settings.professions, [playerProto.profession1, playerProto.profession2]);
		playerProto.enableItemSwap = settings.enableItemSwap;
		playerProto.itemSwap = ItemSwap.clone(settings.itemSwap ?? ItemSwap.create());
		playerProto.reactionTimeMs = settings.reactionTimeMs;
		playerProto.reactionTimeMaxMs = settings.reactionTimeMaxMs;
		if (isSameSpecArm(settings.spec, playerProto.spec)) playerProto.spec = SavedSettings.clone(settings).spec;
	}
	return playerProto;
}

/**
 * `raidBuffs`, `partyBuffs` and `debuffs` are the live ones: a `build` with saved settings keys its own in their place.
 */
export async function getReforgeConfigHash({
	player,
	build,
	reforgeRequest,
	raidBuffs,
	partyBuffs,
	debuffs,
}: {
	player: Player<any>;
	build?: ReforgeKeyBuild;
	reforgeRequest: ReforgeOptimizeRequest;
	raidBuffs: RaidBuffs;
	partyBuffs: PartyBuffs | undefined;
	debuffs: Debuffs;
}): Promise<string> {
	const settings = build?.settings;
	if (settings) {
		raidBuffs = settings.raidBuffs ?? RaidBuffs.create();
		partyBuffs = settings.partyBuffs ?? PartyBuffs.create();
		debuffs = settings.debuffs ?? Debuffs.create();
	}
	return ReforgeGearCache.getHash({
		player: PlayerProtoMessageType.toJsonString(build ? cacheRelevantBuildPlayerProto(player, build) : cacheRelevantPlayerProto(player)),
		raid: {
			buffs: RaidBuffs.toJsonString(raidBuffs),
			partyBuffs: partyBuffs ? PartyBuffs.toJsonString(partyBuffs) : null,
			debuffs: Debuffs.toJsonString(debuffs),
		},
		optimizer: ReforgeOptimizeRequest.toJsonString(cacheRelevantReforgeRequest(reforgeRequest)),
	});
}

export function getReforgeGemOptions(db: Database): Gem[] {
	return distinct(
		[GemColor.GemColorRed, GemColor.GemColorBlue, GemColor.GemColorYellow]
			.flatMap(socketColor => db.getGems(socketColor))
			.filter(gem => !gem.name.includes('Perfect') && gem.quality >= ItemQuality.ItemQualityRare)
			.flat(),
		(a, b) => a.id == b.id,
	);
}

export function makeReforgeConfigRequestFields(config: ReforgeOptimizeConfig, db: Database) {
	return {
		preCapEpWeights: config.preCapEPWeights.toProto(),
		undershootCaps: config.undershootCaps.toProto(),
		settings: config.settings,
		statConstraints: (config.statConstraints ?? []).map(constraint => BulkStatConstraint.clone(constraint)),
		softCaps: config.softCaps.map(softCap => ({
			unitStat: softCap.unitStat.toProto(),
			breakpoints: softCap.breakpoints.slice(),
			capType: softCap.capType,
			postCapEPs: softCap.postCapEPs.slice(),
		})),
		gemOptions: getReforgeGemOptions(db).map(gem => ({
			id: gem.id,
			name: gem.name,
			icon: gem.icon,
			color: gem.color,
			stats: gem.stats.slice(),
			phase: gem.phase,
			quality: gem.quality ?? ItemQuality.ItemQualityJunk,
			unique: gem.unique,
			requiredProfession: gem.requiredProfession ?? Profession.ProfessionUnknown,
		})),
	};
}
