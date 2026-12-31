package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var ownExposeWeaknessByClass = map[proto.Class]func(talentsString string) bool{}

// RegisterCharacterSheetExposeWeakness lets a class report whether a talent string applies Expose
// Weakness itself, in which case the sheet credits the character's own agility.
func RegisterCharacterSheetExposeWeakness(class proto.Class, appliesOwn func(talentsString string) bool) {
	ownExposeWeaknessByClass[class] = appliesOwn
}

// CharacterSheetExposeWeaknessAgility returns the agility the stats panel credits Expose
// Weakness with: the character's own for one who applies it with their own talent (see
// RegisterCharacterSheetExposeWeakness), else the agility configured for the debuff.
// characterAgility is the character's final agility, or 0 when it is not known, which falls back
// to the configured value as the panel does. Mirrors characterSheetExposeWeaknessAgility in
// ui/sim/player/debuff_stats.ts.
func CharacterSheetExposeWeaknessAgility(debuffs *proto.Debuffs, player *proto.Player, characterAgility float64) float64 {
	appliesOwn := ownExposeWeaknessByClass[player.GetClass()]
	if appliesOwn == nil || characterAgility <= 0 || !appliesOwn(player.GetTalentsString()) {
		return debuffs.GetExposeWeaknessHunterAgility()
	}
	return characterAgility
}

// CharacterSheetDebuffStats returns what the stats panel adds to a character's final stats for the
// raid's debuffs. They lower the target's defences rather than raising the character's stats, so
// FinalStats leaves them out, but the panel shows them as the character's own, and batch stat
// constraints and the gem optimizer's caps are judged on the panel's values. exposeWeaknessAgility
// is what CharacterSheetExposeWeaknessAgility returns. The off hand's percents are 0 without dualWielding.
// Mirrors characterSheetDebuffStats in ui/sim/player/debuff_stats.ts.
func CharacterSheetDebuffStats(debuffs *proto.Debuffs, exposeWeaknessAgility float64, dualWielding bool) UnitStats {
	result := NewUnitStats()
	if debuffs.GetFaerieFire() == proto.TristateEffect_TristateEffectImproved {
		result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMeleeHitPercent), 3)
		if dualWielding {
			result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatOffHandHitPercent), 3)
		}
		result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedHitPercent), 3)
	}
	if debuffs.GetImprovedSealOfTheCrusader() == proto.TristateEffect_TristateEffectImproved {
		result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMeleeCritPercent), 3)
		if dualWielding {
			result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatOffHandCritPercent), 3)
		}
		result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatRangedCritPercent), 3)
		result.AddStat(stats.UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatSpellCritPercent), 3)
	}
	if debuffs.GetExposeWeaknessUptime() != 0 && debuffs.GetExposeWeaknessHunterAgility() != 0 {
		attackPower := exposeWeaknessAgility * 0.25
		result.AddStat(stats.UnitStatFromStat(stats.AttackPower), attackPower)
		result.AddStat(stats.UnitStatFromStat(stats.RangedAttackPower), attackPower)
	}
	if debuffs.GetHuntersMark() != proto.TristateEffect_TristateEffectMissing {
		result.AddStat(stats.UnitStatFromStat(stats.RangedAttackPower), 440)
		if debuffs.GetHuntersMark() == proto.TristateEffect_TristateEffectImproved {
			result.AddStat(stats.UnitStatFromStat(stats.AttackPower), 110)
		}
	}
	return result
}

// WithCharacterSheetDebuffs returns the player's final stats as the stats panel shows them: with
// the raid's debuffs added (see CharacterSheetDebuffStats).
func WithCharacterSheetDebuffs(finalStats *proto.UnitStats, debuffs *proto.Debuffs, player *proto.Player) *proto.UnitStats {
	characterAgility := 0.0
	if int(stats.Agility) < len(finalStats.GetStats()) {
		characterAgility = finalStats.GetStats()[stats.Agility]
	}
	sheet := CharacterSheetDebuffStats(debuffs, CharacterSheetExposeWeaknessAgility(debuffs, player, characterAgility), SheetIsDualWielding(finalStats.GetPseudoStats()))
	result := &proto.UnitStats{
		Stats:       make([]float64, max(len(finalStats.GetStats()), len(sheet.Stats))),
		PseudoStats: make([]float64, max(len(finalStats.GetPseudoStats()), len(sheet.PseudoStats))),
	}
	copy(result.Stats, finalStats.GetStats())
	copy(result.PseudoStats, finalStats.GetPseudoStats())
	for i, value := range sheet.Stats {
		result.Stats[i] += value
	}
	for i, value := range sheet.PseudoStats {
		result.PseudoStats[i] += value
	}
	return result
}

// Whether the final stats are a dual wielder's: only then does the sheet have an off hand weapon's DPS.
func SheetIsDualWielding(pseudoStats []float64) bool {
	return stats.PseudoStatValue(pseudoStats, proto.PseudoStat_PseudoStatOffHandDps) != 0
}

type sheetAttackStats struct {
	HitPercent, CritPercent, HitRating, CritRating float64
	ExpertisePercent, ExpertiseRating              float64
}

// The hit, crit and expertise the character sheet shows for the auto attack with this proc mask: the
// physical percent, the ranged percent for a ranged probe, and the mods that reach the attack. The
// dual-wield miss penalty is not in them.
//
// The rating is the hit, crit or expertise rating and the mods converted from a rating. A hit or crit percent
// and a racial's expertise are in the percent alone. A talent's expertise is in the rating, as the stat holds it.
func (character *Character) sheetAttackStats(probe ProcMask) sheetAttackStats {
	var channelHit, channelCrit float64
	if probe.Matches(ProcMaskRanged) {
		channelHit, channelCrit = character.GetStat(stats.RangedHitPercent), character.GetStat(stats.RangedCritPercent)
	}
	scoped := character.ScopedPercents(probe)
	probeSpell := &Spell{Unit: &character.Unit, BonusExpertiseRating: scoped.ExpertiseRating}
	return sheetAttackStats{
		HitPercent:       character.GetStat(stats.PhysicalHitPercent) + channelHit + scoped.Hit,
		CritPercent:      character.GetStat(stats.PhysicalCritPercent) + channelCrit + scoped.Crit,
		HitRating:        character.GetStat(stats.MeleeHitRating) + scoped.HitFromRating*PhysicalHitRatingPerHitPercent,
		CritRating:       character.GetStat(stats.MeleeCritRating) + scoped.CritFromRating*PhysicalCritRatingPerCritPercent,
		ExpertisePercent: probeSpell.DodgeParrySuppression() * 100,
		ExpertiseRating:  character.GetStat(stats.ExpertiseRating) - character.racialExpertiseRating,
	}
}

// The attack table against the current target, nil before the attack tables exist.
func (character *Character) sheetAttackTable() *AttackTable {
	if character.CurrentTarget == nil || int(character.CurrentTarget.UnitIndex) >= len(character.AttackTables) {
		return nil
	}
	return character.AttackTables[character.CurrentTarget.UnitIndex]
}

// An agent that moves the melee crit cap the character sheet shows, called once for each hand. Suppression and
// the cap are worked out after the hook, the cap from the info fields, so a change to any of them reaches it.
type MeleeCritCapModifier interface {
	ModifyMeleeCritCap(info *proto.MeleeCritCapInfo)
}

// The melee crit cap of a hand's auto against the current target, nil before the attack tables exist and
// without that auto. The raid's debuffs are not up while the sheet is worked out, so the hit Improved
// Faerie Fire and the crit Improved Seal of the Crusader give in the fight are added here, as the sheet adds
// them to the hit and crit it shows.
func (character *Character) meleeCritCapProto(auto *Spell, debuffs *proto.Debuffs) *proto.MeleeCritCapInfo {
	table := character.sheetAttackTable()
	if table == nil || auto == nil {
		return nil
	}
	debuffCrit := float64(sealOfTheCrusaderCritPoints(debuffs))
	sheetCritPercent := character.sheetAttackStats(auto.ProcMask).CritPercent + debuffCrit
	white := auto.whiteHitTable(table, improvedFaerieFireHitPercent(debuffs))
	info := &proto.MeleeCritCapInfo{
		Glancing:           white.glance * 100,
		RemainingHit:       white.miss * 100,
		RemainingExpertise: (white.dodge + white.parry) * 100,
		Block:              white.block * 100,
	}
	if modifier, ok := character.Env.GetAgentFromUnit(&character.Unit).(MeleeCritCapModifier); ok {
		modifier.ModifyMeleeCritCap(info)
	}
	info.Suppression = sheetCritPercent + info.SpecOffset - auto.physicalCritChanceUnclamped(table, debuffCrit+info.SpecOffset)*100
	info.CritCap = 100 - info.Glancing - info.RemainingHit - info.RemainingExpertise - info.Block - info.SpecOffset + info.Suppression
	info.Delta = sheetCritPercent - info.CritCap
	return info
}

func (character *Character) GetPseudoStatsProto() []float64 {
	mainHand, ranged := character.sheetAttackStats(ProcMaskMeleeMHAuto), character.sheetAttackStats(ProcMaskRangedAuto)
	var offHand sheetAttackStats
	if character.AutoAttacks.IsDualWielding {
		offHand = character.sheetAttackStats(ProcMaskMeleeOHAuto)
	}
	var rangedAttacksPerSecond float64
	if speed := character.AutoAttacks.Ranged().SwingSpeed; speed != 0 {
		rangedAttacksPerSecond = 1 / speed
	}
	return []float64{
		proto.PseudoStat_PseudoStatMainHandDps: character.AutoAttacks.MH().DPS(),
		proto.PseudoStat_PseudoStatOffHandDps:  character.AutoAttacks.OH().DPS(),
		proto.PseudoStat_PseudoStatRangedDps:   character.AutoAttacks.Ranged().DPS(),
		// The speeds the hands swing at before haste. A druid form sets the main hand's in place of the weapon.
		proto.PseudoStat_PseudoStatMainHandWeaponSpeed:    character.AutoAttacks.MH().SwingSpeed,
		proto.PseudoStat_PseudoStatOffHandWeaponSpeed:     character.AutoAttacks.OH().SwingSpeed,
		proto.PseudoStat_PseudoStatRangedAttacksPerSecond: rangedAttacksPerSecond,

		// Base values are modified by Enemy attackTables, but we display for LVL 70 enemy as paperdoll default
		proto.PseudoStat_PseudoStatDodgePercent:            (character.PseudoStats.BaseDodgeChance + character.GetDodgeFromRating() + character.GetDefenseReduction()) * 100,
		proto.PseudoStat_PseudoStatParryPercent:            Ternary(character.PseudoStats.CanParry, (0.05+character.PseudoStats.BaseParryChance+character.GetParryFromRating()+character.GetDefenseReduction())*100, 0),
		proto.PseudoStat_PseudoStatBlockPercent:            Ternary(character.PseudoStats.CanBlock, (0.05+character.PseudoStats.BaseBlockChance+character.GetBlockFromRating()+character.GetDefenseReduction())*100, 0),
		proto.PseudoStat_PseudoStatBlockValueMultiplier:    character.PseudoStats.BlockValueMultiplier,
		proto.PseudoStat_PseudoStatReducedCritTakenPercent: character.PseudoStats.ReducedCritTakenPercent * 100,

		// Used by UI to incorporate multiplicative Haste buffs into final character stats display.
		proto.PseudoStat_PseudoStatRangedSpeedMultiplier: character.PseudoStats.RangedSpeedMultiplier * character.PseudoStats.AttackSpeedMultiplier,
		proto.PseudoStat_PseudoStatMeleeSpeedMultiplier:  character.PseudoStats.MeleeSpeedMultiplier * character.PseudoStats.AttackSpeedMultiplier,
		proto.PseudoStat_PseudoStatCastSpeedMultiplier:   character.PseudoStats.CastSpeedMultiplier,
		proto.PseudoStat_PseudoStatMeleeHastePercent:     (character.TotalMeleeHasteMultiplier() - 1) * 100,
		proto.PseudoStat_PseudoStatRangedHastePercent:    (character.TotalRangedHasteMultiplier() - 1) * 100,
		proto.PseudoStat_PseudoStatSpellHastePercent:     (character.TotalSpellHasteMultiplier() - 1) * 100,

		// School-specific fully buffed Hit/Crit are represented as proper Stats in the back-end so
		// that stat dependencies will work correctly, but are stored as PseudoStats in proto
		// messages. This is done so that the stats arrays embedded in database files and saved
		// Encounter settings can omit these extraneous fields.
		proto.PseudoStat_PseudoStatSpellHitPercent:        character.GetStat(stats.SpellHitPercent),
		proto.PseudoStat_PseudoStatSchoolHitPercentArcane: character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexArcane],
		proto.PseudoStat_PseudoStatSchoolHitPercentFire:   character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFire],
		proto.PseudoStat_PseudoStatSchoolHitPercentFrost:  character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexFrost],
		proto.PseudoStat_PseudoStatSchoolHitPercentHoly:   character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexHoly],
		proto.PseudoStat_PseudoStatSchoolHitPercentNature: character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexNature],
		proto.PseudoStat_PseudoStatSchoolHitPercentShadow: character.GetStat(stats.SpellHitPercent) + character.PseudoStats.SchoolBonusHitChance[stats.SchoolIndexShadow],
		proto.PseudoStat_PseudoStatSpellCritPercent:       character.GetStat(stats.SpellCritPercent),

		proto.PseudoStat_PseudoStatMeleeHitPercent:         mainHand.HitPercent,
		proto.PseudoStat_PseudoStatMeleeCritPercent:        mainHand.CritPercent,
		proto.PseudoStat_PseudoStatExpertisePercent:        mainHand.ExpertisePercent,
		proto.PseudoStat_PseudoStatMainHandHitRating:       mainHand.HitRating,
		proto.PseudoStat_PseudoStatMainHandCritRating:      mainHand.CritRating,
		proto.PseudoStat_PseudoStatMainHandExpertiseRating: mainHand.ExpertiseRating,
		proto.PseudoStat_PseudoStatOffHandHitPercent:       offHand.HitPercent,
		proto.PseudoStat_PseudoStatOffHandCritPercent:      offHand.CritPercent,
		proto.PseudoStat_PseudoStatOffHandExpertisePercent: offHand.ExpertisePercent,
		proto.PseudoStat_PseudoStatOffHandHitRating:        offHand.HitRating,
		proto.PseudoStat_PseudoStatOffHandCritRating:       offHand.CritRating,
		proto.PseudoStat_PseudoStatOffHandExpertiseRating:  offHand.ExpertiseRating,
		proto.PseudoStat_PseudoStatRangedHitPercent:        ranged.HitPercent,
		proto.PseudoStat_PseudoStatRangedCritPercent:       ranged.CritPercent,
		proto.PseudoStat_PseudoStatRangedHitRating:         ranged.HitRating,
		proto.PseudoStat_PseudoStatRangedCritRating:        ranged.CritRating,
	}
}
