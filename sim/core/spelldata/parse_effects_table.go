package spelldata

import (
	"fmt"
	"math"
	"strings"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The misc values the stat and school auras key on.
const (
	miscAllSchools  int32 = 127 // every school bit, which the sim states as one multiplier
	miscMagicSchool int32 = 126 // every school but physical, which is what spell damage covers
	miscArmor       int32 = 1   // A_MOD_RESISTANCE, A_MOD_ARMOR_NO_MODS and the two resistance percentages state armor as school 1
	miscAllStats    int32 = -1  // A_MOD_STAT, A_MOD_PERCENT_STAT and A_MOD_TOTAL_STAT_PERCENTAGE: all five at once
	miscDefense     int32 = 95  // A_MOD_SKILL on the Defense skill line
)

// The five stats the game files count in their own order, which is what A_MOD_STAT, A_MOD_PERCENT_STAT
// and A_MOD_TOTAL_STAT_PERCENTAGE index by.
var clientStats = [5]stats.Stat{stats.Strength, stats.Agility, stats.Stamina, stats.Intellect, stats.Spirit}

// The state one ParseEffects or ParseStatic call shares with the table.
type parser struct {
	unit  *core.Unit
	spell *Spell

	// The character the unit belongs to, for the rows whose helper is a character's rather than a
	// unit's. An aura on a unit with no character of its own (an enemy's debuff) leaves it nil,
	// and those rows are skipped there.
	character *core.Character

	// ParseStatic: there is no aura whose gain hands a Simulation to the attachment, so the rows
	// that need one to act are skipped instead of attached.
	static bool

	// The caller gates every mod through a closure, so a row that cannot be turned back off is
	// skipped instead of attached.
	conditional bool

	// The spell states CumulativeAura, or the caller counts the aura more than once, so a value follows
	// a level other than 1. The rows whose value cannot be scaled are skipped while this is set;
	// IgnoreStacks clears the stacks' share of it.
	stacking bool

	// The aura the attachments follow, which the unit's temporary stats listeners are told about.
	// Nil on the static path.
	aura *core.Aura

	// DryRun: the rows are read for what they would attach, and nothing is registered on the unit.
	dry bool

	// OnHand: the weapon the spell sits on.
	hand core.ProcMask

	// The slot FromCaster names, which the rows that reach only the caster's attacks share. Nil
	// without a caster.
	casterSlot *casterSlot
}

// One attachment made for one effect: the sim kind it became, the value in the sim's own units, and
// the single operation that turns it on, off or up. The level is 0 for off, 1 for the plain value and
// N for an aura sitting at N stacks.
type attachment struct {
	kind  string
	value float64
	set   func(sim *core.Simulation, level float64)

	// The operation reads the Simulation it is handed, so it cannot act on an aura that was already
	// up when the parse ran.
	needsSim bool

	// The value multiplies rather than adds, so a category prices it by how far it is from 1.
	multiplicative bool

	// The name a per-stat category files the attachment under, which is the one core's own exclusive
	// stat buffs use: the stat's name, or the name of the PseudoStats field the row writes.
	key string

	// One attachment per stat, for a row that writes several: a per-stat category and a school's
	// resistance category each hold one stat. A part of a stat row bids its own value, the scale core's
	// exclusive stat buffs bid on.
	parts   []*attachment
	stat    stats.Stat
	statBid bool

	// The stats the attachment adds to or multiplies.
	stats []stats.Stat

	skipReason string
}

func skipped(reason string) *attachment {
	return &attachment{skipReason: reason}
}

// What the parser does with one effect, by the aura it applies. A row answers nil for an effect it
// cannot take, or skipped with the reason, which sends the effect to Skipped and to the report.
type row func(p *parser, e *Effect, v float64) *attachment

// The auras the parser knows, keyed the way the game files store them. A_ADD_FLAT_MODIFIER and
// A_ADD_PCT_MODIFIER name a spell property in their misc value and read the two tables below it.
// A percentage crit chance is the same percentage points the flat one adds, so it reads the flat row
// with the game files' own number.
//
// TBC adaptation: the rows are Forever's, less the ones whose sim field TBC's core does not have (the
// regen, skill, armor ignore and mechanic duration rows, and the spell mod kinds TBC lacks).
// An aura with no row is skipped and reported like any other unparsed aura.
var auraTable = map[dbcenums.EffectAuraType]row{
	dbcenums.A_ADD_FLAT_MODIFIER: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.classMaskSkip(e); reason != "" {
			return skipped(reason)
		}
		return lookup(flatModTable, dbcenums.SpellModOp(e.Misc))(p, e, v)
	},
	dbcenums.A_ADD_PCT_MODIFIER: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.classMaskSkip(e); reason != "" {
			return skipped(reason)
		}
		op := dbcenums.SpellModOp(e.Misc)
		if op == dbcenums.SPELLMOD_CRITICAL_CHANCE {
			return lookup(flatModTable, op)(p, e, v)
		}
		return lookup(pctModTable, op)(p, e, v/100)
	},

	// The damage the unit deals and takes, by school mask. A row bound to the weapon its spell requires
	// is skipped: TBC's core has no equip gate to hold it on that weapon.
	dbcenums.A_MOD_DAMAGE_PERCENT_DONE: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.schoolMultiplier("damage-dealt", "DamageDealtMultiplier", e.Misc, core.MultiplierFromPercent(v),
			&p.unit.PseudoStats.DamageDealtMultiplier, &p.unit.PseudoStats.SchoolDamageDealtMultiplier)
	},
	dbcenums.A_MOD_DAMAGE_PERCENT_TAKEN: func(p *parser, e *Effect, v float64) *attachment {
		return p.schoolMultiplier("damage-taken", "DamageTakenMultiplier", e.Misc, core.MultiplierFromPercent(v),
			&p.unit.PseudoStats.DamageTakenMultiplier, &p.unit.PseudoStats.SchoolDamageTakenMultiplier)
	},

	// Flat damage done, which the sim keeps as a stat per school.
	dbcenums.A_MOD_DAMAGE_DONE: func(p *parser, e *Effect, v float64) *attachment {
		return p.statsBuff(DamageDoneStats(e.Misc), v)
	},
	// The cost of the spells of the schools the mask names, in core's multiplicative cost bucket.
	// Whether a second stack multiplies again or adds again is not stated, so a stacking row is
	// skipped.
	dbcenums.A_MOD_POWER_COST_SCHOOL_PCT: func(p *parser, e *Effect, v float64) *attachment {
		if p.stacking || e.Misc == 0 {
			return nil
		}
		return p.modFloat("SpellMod_PowerCost_Pct", core.SpellModConfig{
			Kind:   core.SpellMod_PowerCost_Pct,
			School: core.SpellSchool(e.Misc),
		}, v/100)
	},

	// Flat damage taken, which the sim keeps once for physical and once for every spell school
	// together: every school is both, and a mask that names some spell schools and not others has no
	// field to land on.
	dbcenums.A_MOD_DAMAGE_TAKEN: func(p *parser, e *Effect, v float64) *attachment {
		physical := func() *attachment {
			return p.pseudoAdd("physical-damage-taken-flat", "BonusPhysicalDamageTaken",
				[]*float64{&p.unit.PseudoStats.BonusPhysicalDamageTaken}, v)
		}
		spell := func() *attachment {
			return p.pseudoAdd("spell-damage-taken-flat", "BonusSpellDamageTaken",
				[]*float64{&p.unit.PseudoStats.BonusSpellDamageTaken}, v)
		}
		switch {
		case e.Misc&miscAllSchools == miscAllSchools:
			return combined("damage-taken-flat", physical(), spell())
		case e.Misc&int32(core.SpellSchoolPhysical) != 0:
			return physical()
		case e.Misc&miscMagicSchool == miscMagicSchool:
			return spell()
		}
		return nil
	},

	// The threat the unit generates. TBC keeps one threat multiplier and none per school, so only the
	// mask of every school has a field to land on.
	dbcenums.A_MOD_THREAT: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		if e.Misc&miscAllSchools != miscAllSchools {
			return nil
		}
		return p.pseudoMultiplier("threat", "ThreatMultiplier", []*float64{&p.unit.PseudoStats.ThreatMultiplier},
			core.MultiplierFromPercent(v))
	},

	dbcenums.A_MOD_ATTACK_POWER: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.AttackPower, v)
	},

	// A stat against the creature types the misc value masks.
	dbcenums.A_MOD_MELEE_ATTACK_POWER_VERSUS:  mobTypeStatRow,
	dbcenums.A_MOD_RANGED_ATTACK_POWER_VERSUS: mobTypeStatRow,
	dbcenums.A_MOD_FLAT_SPELL_DAMAGE_VERSUS:   mobTypeStatRow,
	dbcenums.A_MOD_DAMAGE_DONE_CREATURE:       mobTypeStatRow,

	dbcenums.A_MOD_RANGED_ATTACK_POWER: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.RangedAttackPower, v)
	},

	// Ranged attack power for whoever shoots the unit, which the sim keeps on the unit shot.
	dbcenums.A_RANGED_ATTACK_POWER_ATTACKER_BONUS: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoAdd("ranged-attack-power-attacker-bonus", "BonusRangedAttackPower",
			[]*float64{&p.unit.PseudoStats.BonusRangedAttackPower}, v)
	},

	// The ratings the misc value names as a mask of the game files' combat ratings, by the combinations
	// the sim keeps one stat for. A row that names the weapon it needs, and a mask of ranged bits alone,
	// hold for some attacks only, which TBC's core cannot scope, so they are skipped.
	dbcenums.A_MOD_RATING: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.statsBuff(RatingStats(e.Misc), v)
	},

	dbcenums.A_MOD_STAT: func(p *parser, e *Effect, v float64) *attachment {
		return p.statsBuff(clientStatList(e.Misc), v)
	},
	dbcenums.A_MOD_PERCENT_STAT:          percentStatRow,
	dbcenums.A_MOD_TOTAL_STAT_PERCENTAGE: totalStatPercentRow,

	// Hit and crit, which the sim states in percentage points the way the game files do. A row that
	// names the weapon it needs is skipped, as above.
	dbcenums.A_MOD_HIT_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.statBuff(stats.PhysicalHitPercent, v)
	},
	dbcenums.A_MOD_SPELL_HIT_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.statBuff(stats.SpellHitPercent, v)
	},
	dbcenums.A_MOD_WEAPON_CRIT_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.statBuff(stats.PhysicalCritPercent, v)
	},
	dbcenums.A_MOD_SPELL_CRIT_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.SpellCritPercent, v)
	},
	dbcenums.A_MOD_CRIT_PCT: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.weaponSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.statsBuff([]stats.Stat{stats.PhysicalCritPercent, stats.SpellCritPercent}, v)
	},

	// The haste auras. Each multiplies a speed the unit recomputes, so each needs the Simulation an
	// aura's gain hands over. Melee and ranged speed together is the sim's attack speed.
	dbcenums.A_MOD_CASTING_SPEED_NOT_STACK: func(p *parser, e *Effect, v float64) *attachment {
		return p.speed("cast-speed", "CastSpeedMultiplier", (*core.Unit).MultiplyCastSpeed, core.SymmetricMultiplierFromPercent(v))
	},
	dbcenums.A_MOD_MELEE_HASTE_3: func(p *parser, e *Effect, v float64) *attachment {
		return p.speed("melee-speed", "MeleeSpeedMultiplier", (*core.Unit).MultiplyMeleeSpeed, core.SymmetricMultiplierFromPercent(v))
	},
	dbcenums.A_MOD_ATTACKSPEED:          attackSpeedRow,
	dbcenums.A_MOD_MELEE_RANGED_HASTE_2: attackSpeedRow,
	dbcenums.A_MOD_RANGED_HASTE: func(p *parser, e *Effect, v float64) *attachment {
		return p.speed("ranged-speed", "RangedSpeedMultiplier", (*core.Unit).MultiplyRangedSpeed, core.SymmetricMultiplierFromPercent(v))
	},

	// Healing. 135 is the flat bonus to healing done, 136 the multiplier on it, and 118 the
	// multiplier on healing taken. 115 is the flat bonus to healing taken.
	dbcenums.A_MOD_HEALING_DONE: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.HealingPower, v)
	},
	dbcenums.A_MOD_HEALING_DONE_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoMultiplier("healing-dealt", "HealingDealtMultiplier",
			[]*float64{&p.unit.PseudoStats.HealingDealtMultiplier}, core.MultiplierFromPercent(v))
	},
	// The crit bonus of the heals of the schools in misc: +50% makes a 150% heal crit 175% (Forever evidence 0290).
	dbcenums.A_MOD_CRITICAL_HEALING_AMOUNT: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc == 0 {
			return nil
		}
		return p.modFloat("SpellMod_CritMultiplier_Flat", core.SpellModConfig{
			Kind:     core.SpellMod_CritMultiplier_Flat,
			School:   core.SpellSchool(e.Misc),
			ProcMask: core.ProcMaskSpellHealing,
		}, v/100)
	},
	dbcenums.A_MOD_HEALING_PCT: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoMultiplier("healing-taken", "HealingTakenMultiplier",
			[]*float64{&p.unit.PseudoStats.HealingTakenMultiplier}, core.MultiplierFromPercent(v))
	},
	dbcenums.A_MOD_HEALING: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoAdd("healing-taken-flat", "BonusHealingTaken", []*float64{&p.unit.PseudoStats.BonusHealingTaken}, v)
	},

	// The chance a hit pushes a cast back, which the sim keeps as a chance that starts at 1: the
	// game files' 35% less pushback is -0.35 there.
	dbcenums.A_REDUCE_PUSHBACK: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoAdd("pushback", "PushbackChance", []*float64{&p.unit.PseudoStats.PushbackChance}, -v/100)
	},

	// Mana regen, which the game files state per five seconds on the mana bar.
	dbcenums.A_MOD_POWER_REGEN: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc != int32(dbcenums.POWER_MANA) {
			return nil
		}
		return p.statBuff(stats.MP5, v)
	},
	// The share of spirit regen that continues while casting, and a multiplier on spirit regen. The
	// energy bar's regen is a speed, which needs the Simulation an aura's gain hands over.
	dbcenums.A_MOD_MANA_REGEN_INTERRUPT: func(p *parser, e *Effect, v float64) *attachment {
		return p.refreshingManaRegen(p.pseudoAdd("spirit-regen-casting", "SpiritRegenRateCasting",
			[]*float64{&p.unit.PseudoStats.SpiritRegenRateCasting}, v/100))
	},
	dbcenums.A_MOD_POWER_REGEN_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		switch e.Misc {
		case int32(dbcenums.POWER_MANA):
			return p.refreshingManaRegen(p.pseudoMultiplier("spirit-regen", "SpiritRegenMultiplier",
				[]*float64{&p.unit.PseudoStats.SpiritRegenMultiplier}, core.MultiplierFromPercent(v)))
		case int32(dbcenums.POWER_ENERGY):
			if !p.unit.HasEnergyBar() {
				return nil
			}
			return p.speed("energy-regen", "EnergyRegenMultiplier", (*core.Unit).MultiplyEnergyRegenSpeed,
				core.MultiplierFromPercent(v))
		}
		return nil
	},

	dbcenums.A_MOD_MAX_POWER:       maxPowerRow,
	dbcenums.A_MOD_INCREASE_ENERGY: maxPowerRow,

	dbcenums.A_MOD_INCREASE_HEALTH: flatHealthRow,
	dbcenums.A_MOD_MAX_HEALTH:      flatHealthRow,
	dbcenums.A_MOD_INCREASE_HEALTH_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		return p.statMultiplier([]stats.Stat{stats.Health}, core.MultiplierFromPercent(v))
	},

	// Armor is school 1 of the resistance aura, and the other bits are the five magic resistances.
	dbcenums.A_MOD_RESISTANCE: func(p *parser, e *Effect, v float64) *attachment {
		return p.statsBuff(resistanceStats(e.Misc), v)
	},
	// The tooltip's "armor from items" is stated twice: this effect scales the items' base armor, and
	// A_MOD_BONUS_ARMOR_PCT beside it scales their bonus armor ("+N Armor"), a stat of its own. In game each
	// applies once (Forever evidence 0037).
	dbcenums.A_MOD_BASE_RESISTANCE_PCT: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc&miscArmor == 0 {
			return nil
		}
		return p.equipScaling(stats.Armor, core.MultiplierFromPercent(v))
	},
	dbcenums.A_MOD_BONUS_ARMOR_PCT: func(p *parser, _ *Effect, v float64) *attachment {
		return p.equipScaling(stats.BonusArmor, core.MultiplierFromPercent(v))
	},
	// The resistance percentage multiplies the whole of the stat but the A_MOD_ARMOR_NO_MODS armor,
	// which it leaves alone. Armor alone is taken: no row states it for a magic resistance.
	dbcenums.A_MOD_RESISTANCE_PCT: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc != miscArmor {
			return nil
		}
		return p.statMultiplier([]stats.Stat{stats.Armor}, core.MultiplierFromPercent(v))
	},

	// Armor, attack power, spell damage and healing worth a share of a stat. The spell damage aura names
	// its schools in the first misc value and the stat in the second, and only the mask of every magic
	// school has a stat to land on.
	dbcenums.A_MOD_ARMOR_PCT_FROM_STAT:                 statShareRow,
	dbcenums.A_MOD_ATTACK_POWER_OF_STAT_PERCENT:        statShareRow,
	dbcenums.A_MOD_RANGED_ATTACK_POWER_OF_STAT_PERCENT: statShareRow,
	dbcenums.A_MOD_SPELL_DAMAGE_OF_STAT_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc != miscMagicSchool {
			return nil
		}
		return p.statShare(clientStatList(e.Misc2), stats.SpellDamage, v/100)
	},
	dbcenums.A_MOD_SPELL_HEALING_OF_STAT_PERCENT: statShareRow,

	dbcenums.A_MOD_MAX_POWER_PCT: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc != int32(dbcenums.POWER_MANA) {
			return nil
		}
		return p.statMultiplier([]stats.Stat{stats.Mana}, core.MultiplierFromPercent(v))
	},

	dbcenums.A_MOD_BLOCK_VALUE_PCT: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoMultiplier("block-value", "BlockValueMultiplier",
			[]*float64{&p.unit.PseudoStats.BlockValueMultiplier}, core.MultiplierFromPercent(v))
	},

	// The chance to be hit by melee, which the sim keeps in percentage points as a reduction that
	// ranged attacks read too. The ranged aura has no field of its own, and a row stating both would
	// count the one field twice.
	dbcenums.A_MOD_ATTACKER_MELEE_HIT_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		return p.pseudoAdd("physical-hit-taken", "ReducedPhysicalHitTakenChance",
			[]*float64{&p.unit.PseudoStats.ReducedPhysicalHitTakenChance}, -v)
	},

	// The target's resistance the unit's attacks ignore: armor as ArmorPenetration, and every magic
	// school together as SpellPenetration, the one piercing stat TBC keeps. The sign differs between rows
	// while the tooltip states the amount pierced either way, so the amount is its size.
	dbcenums.A_MOD_TARGET_RESISTANCE: func(p *parser, e *Effect, v float64) *attachment {
		v = math.Abs(v)
		switch {
		case e.Misc == miscArmor:
			return p.statBuff(stats.ArmorPenetration, v)
		case e.Misc|int32(core.SpellSchoolHoly) == miscMagicSchool: // No resistance to Holy exists.
			return p.statBuff(stats.SpellPenetration, v)
		}
		return nil
	},

	// Avoidance, in percentage points. TBC keeps dodge and parry as ratings, so a percent is the rating
	// that buys it.
	dbcenums.A_MOD_BLOCK_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.BlockPercent, v)
	},
	dbcenums.A_MOD_DODGE_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.DodgeRating, v*core.DodgeRatingPerDodgePercent)
	},
	dbcenums.A_MOD_PARRY_PERCENT: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.ParryRating, v*core.ParryRatingPerParryPercent)
	},

	// Skill points on the Defense skill line, as defense rating. TBC's core keeps no weapon skill or
	// Feral Combat skill, so those and the profession skills are skipped.
	dbcenums.A_MOD_SKILL: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc == miscDefense {
			return p.statBuff(stats.DefenseRating, v*core.DefenseRatingPerDefenseLevel)
		}
		return nil
	},

	// The off-hand bonus is a damage modifier on the off-hand's own hits rather than on a family of
	// spells, so it carries a proc mask instead of the effect's class flags.
	dbcenums.A_MOD_OFFHAND_DAMAGE_PCT: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_DamageDone_Pct", core.SpellModConfig{
			Kind:     core.SpellMod_DamageDone_Pct,
			ProcMask: core.ProcMaskMeleeOH,
		}, v/100)
	},

	// Expertise points, which TBC keeps as the rating that buys them.
	dbcenums.A_MOD_EXPERTISE: func(p *parser, e *Effect, v float64) *attachment {
		return p.statBuff(stats.ExpertiseRating, v*core.ExpertisePerQuarterPercentReduction)
	},

	// The damage the unit takes from the attacks of the aura's caster: see FromCaster. TBC's attack
	// table has no crit chance by caster, so A_MOD_CRIT_CHANCE_FOR_CASTER_WITH_ABILITIES has no row.
	dbcenums.A_MOD_SCHOOL_MASK_DAMAGE_FROM_CASTER: func(p *parser, e *Effect, v float64) *attachment {
		if e.Misc <= 0 {
			return nil
		}
		school := core.SpellSchool(e.Misc)
		return p.casterDamage("caster-damage-by-school", v, func(spell *core.Spell) bool {
			return spell.SpellSchool.Matches(school)
		})
	},
	dbcenums.A_MOD_SPELL_DAMAGE_FROM_CASTER: func(p *parser, e *Effect, v float64) *attachment {
		if reason := p.classMaskSkip(e); reason != "" {
			return skipped(reason)
		}
		return p.casterDamage("caster-damage-by-spell", v, func(*core.Spell) bool { return true })
	},
}

// A_ADD_FLAT_MODIFIER: the game files' own amount, in the property's units.
var flatModTable = map[dbcenums.SpellModOp]row{
	dbcenums.SPELLMOD_COST: func(p *parser, e *Effect, v float64) *attachment {
		cfg := p.modConfig(e, core.SpellMod_Custom)
		cfg.ApplyCustom = func(mod *core.SpellMod, spell *core.Spell) { addFlatCost(spell, mod.GetIntValue()) }
		cfg.RemoveCustom = func(mod *core.SpellMod, spell *core.Spell) { addFlatCost(spell, -mod.GetIntValue()) }
		return p.modInt("SpellMod_PowerCost_Flat", cfg, v)
	},
	dbcenums.SPELLMOD_CASTING_TIME: func(p *parser, e *Effect, v float64) *attachment {
		return p.modTime("SpellMod_CastTime_Flat", p.modConfig(e, core.SpellMod_CastTime_Flat), v)
	},
	dbcenums.SPELLMOD_COOLDOWN: func(p *parser, e *Effect, v float64) *attachment {
		return p.modTime("SpellMod_Cooldown_Flat", p.modConfig(e, core.SpellMod_Cooldown_Flat), v)
	},
	dbcenums.SPELLMOD_GLOBAL_COOLDOWN: func(p *parser, e *Effect, v float64) *attachment {
		return p.modTime("SpellMod_GlobalCooldown_Flat", p.modConfig(e, core.SpellMod_GlobalCooldown_Flat), v)
	},
	dbcenums.SPELLMOD_ACTIVATION_TIME: func(p *parser, e *Effect, v float64) *attachment {
		return p.modTime("SpellMod_DotTickLength_Flat", p.modConfig(e, core.SpellMod_DotTickLength_Flat), v)
	},
	dbcenums.SPELLMOD_CRITICAL_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_BonusCrit_Percent", p.modConfig(e, core.SpellMod_BonusCrit_Percent), v)
	},
	dbcenums.SPELLMOD_RESIST_MISS_CHANCE: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_BonusHit_Percent", p.modConfig(e, core.SpellMod_BonusHit_Percent), v)
	},
	dbcenums.SPELLMOD_EFFECT1: flatEffectAmount,
	dbcenums.SPELLMOD_EFFECT2: flatEffectAmount,
	dbcenums.SPELLMOD_EFFECT3: flatEffectAmount,
}

// A_ADD_PCT_MODIFIER: a percentage the game files state as an integer, handed over as a fraction. Two such
// rows on one spell multiply, for cost, direct damage and periodic damage alike, and a flat
// A_ADD_FLAT_MODIFIER on the same spell applies before any percent. The aura type decides which table a
// row takes, whatever its tooltip reads: Unleashed Fury 19616 describes a percent and the game files state a
// flat 107 modifier.
//
// TBC's core has no direct-damage-only, proc chance, proc cooldown, GCD percent, range or pushback
// protection spell mod, so SPELLMOD_DAMAGE, SPELLMOD_CHANCE_OF_SUCCESS, SPELLMOD_PROC_COOLDOWN,
// SPELLMOD_GLOBAL_COOLDOWN, SPELLMOD_RANGE and SPELLMOD_NOT_LOSE_CASTING_TIME have no row here, nor
// SPELLMOD_DURATION, SPELLMOD_CHARGES, SPELLMOD_RANGE and SPELLMOD_CHANCE_OF_SUCCESS in the flat table.
var pctModTable = map[dbcenums.SpellModOp]row{
	dbcenums.SPELLMOD_ALL_EFFECTS: pctDamageDone,
	dbcenums.SPELLMOD_DOT: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_DotDamageDone_Pct", p.modConfig(e, core.SpellMod_DotDamageDone_Pct), v)
	},
	dbcenums.SPELLMOD_COST: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_PowerCost_Pct", p.modConfig(e, core.SpellMod_PowerCost_Pct), v)
	},
	dbcenums.SPELLMOD_CASTING_TIME: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_CastTime_Pct", p.modConfig(e, core.SpellMod_CastTime_Pct), v)
	},
	dbcenums.SPELLMOD_COOLDOWN: func(p *parser, e *Effect, v float64) *attachment {
		// The field is the multiplier itself, not a bonus on top of one.
		return p.modMultiplier("SpellMod_Cooldown_Multiplier", p.modConfig(e, core.SpellMod_Cooldown_Multiplier), 1+v)
	},
	dbcenums.SPELLMOD_CRIT_DAMAGE_BONUS: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_CritMultiplier_Flat", p.modConfig(e, core.SpellMod_CritMultiplier_Flat), v)
	},
	dbcenums.SPELLMOD_THREAT: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_ThreatMultiplier_Pct", p.modConfig(e, core.SpellMod_ThreatMultiplier_Pct), v)
	},
	dbcenums.SPELLMOD_DURATION: func(p *parser, e *Effect, v float64) *attachment {
		return p.modFloat("SpellMod_DotBaseDuration_Pct", p.modConfig(e, core.SpellMod_DotBaseDuration_Pct), v)
	},
	dbcenums.SPELLMOD_EFFECT1: pctEffectAmount,
	dbcenums.SPELLMOD_EFFECT2: pctEffectAmount,
	dbcenums.SPELLMOD_EFFECT3: pctEffectAmount,
}

// SPELLMOD_ALL_EFFECTS raises every hit the spell deals, direct and periodic, which the sim sums into
// spell.DamageMultiplierAdditive.
func pctDamageDone(p *parser, e *Effect, v float64) *attachment {
	return p.modFloat("SpellMod_DamageDone_Flat", p.modConfig(e, core.SpellMod_DamageDone_Flat), v)
}

// SPELLMOD_EFFECT1/2/3 name one effect of the target spell, and which effect carries the damage is a
// property of that spell rather than of this one. The parser assumes the named effect is the damage
// and says so in the kind.
func flatEffectAmount(p *parser, e *Effect, v float64) *attachment {
	return p.modFloat(effectAssumedKind(e.Misc, "SpellMod_BaseDamage_Flat"),
		p.modConfig(e, core.SpellMod_BaseDamage_Flat), v)
}

func pctEffectAmount(p *parser, e *Effect, v float64) *attachment {
	return p.modFloat(effectAssumedKind(e.Misc, "SpellMod_DamageDone_Flat"),
		p.modConfig(e, core.SpellMod_DamageDone_Flat), v)
}

func effectAssumedKind(misc int32, kind string) string {
	n := 1
	switch dbcenums.SpellModOp(misc) {
	case dbcenums.SPELLMOD_EFFECT2:
		n = 2
	case dbcenums.SPELLMOD_EFFECT3:
		n = 3
	}
	return "effect" + string(rune('0'+n)) + "-assumed-damage " + kind
}

// The row for a misc value, or one that skips: a modifier op the table does not know is reported the
// same way an unknown aura is.
func lookup(table map[dbcenums.SpellModOp]row, op dbcenums.SpellModOp) row {
	if r, ok := table[op]; ok {
		return r
	}
	return skipRow
}

func skipRow(_ *parser, _ *Effect, _ float64) *attachment {
	return nil
}

// The most power the unit's bar holds, by the power type the misc value names. Mana is the Mana stat,
// which the sim keeps as the maximum. TBC's core cannot change the rage or energy maximum, so those are
// skipped.
func maxPowerRow(p *parser, e *Effect, v float64) *attachment {
	if dbcenums.PowerType(e.Misc) == dbcenums.POWER_MANA {
		return p.statBuff(stats.Mana, v)
	}
	return nil
}

func percentStatRow(p *parser, e *Effect, v float64) *attachment {
	return p.statMultiplier(clientStatList(e.Misc), core.MultiplierFromPercent(v))
}

func totalStatPercentRow(p *parser, e *Effect, v float64) *attachment {
	return p.statMultiplier(e.TotalStatPercentStats(), core.MultiplierFromPercent(v))
}

// A spell mod on every spell. TBC's spell mods name their spells by the sim's own ClassSpellMask, which
// the game files do not state, so a row that names spells by class flags is skipped (classMaskSkip).
func (p *parser) modConfig(_ *Effect, kind core.SpellModType) core.SpellModConfig {
	return core.SpellModConfig{Kind: kind}
}

// The spells a modifier effect names. The game files leave the mask empty on an effect that means the
// caster's whole family, and a spell with no family of its own leaves the mod unrestricted.
func (p *parser) classFlags(e *Effect) core.ClassFlags {
	if e.ClassFlags.IsZero() && p.spell.ClassFlags.Family != 0 {
		return core.ClassFlags{
			Family: p.spell.ClassFlags.Family,
			Mask:   [4]uint32{^uint32(0), ^uint32(0), ^uint32(0), ^uint32(0)},
		}
	}
	return e.ClassFlags
}

// Why a modifier row that names its spells by class flags is skipped, or "" for one that names none.
// TBC's core.Spell carries no game files class flags to match the row against (Forever matches them
// through Spell.MatchesFlags).
func (p *parser) classMaskSkip(e *Effect) string {
	if p.classFlags(e).IsZero() {
		return ""
	}
	return "names its spells by class flags, which TBC's spell mods cannot match"
}

// A flat cost modifier on one spell, in the units of the power that spell costs. The effect states no
// power type and the game files state rage on a 0-1000 bar, so a -30 is 3 rage off a rage cost and 30
// off any other (Shredding Attacks takes 18 Energy off Shred and 30 off Lacerate's 150 Rage).
func addFlatCost(spell *core.Spell, v int32) {
	if spell.Cost == nil {
		return
	}
	if _, ok := spell.Cost.ResourceCostImpl.(*core.RageCost); ok {
		v /= 10
	}
	spell.Cost.FlatModifier += v
}

// Why a row bound to a weapon is skipped, or "" for one WeaponScope binds to none. Forever holds such a
// row on the weapon through equip-gated spell mods and stats, which TBC's core does not have.
func (p *parser) weaponSkip(e *Effect) string {
	if rule, _ := WeaponScope(p.spell, e); rule != WeaponRuleNone {
		return "is bound to a weapon, which TBC's core cannot gate a mod or stat on"
	}
	return ""
}

// One attachment for parts that apply together, its value the first part's.
func combined(kind string, parts ...*attachment) *attachment {
	a := &attachment{kind: kind, value: parts[0].value, parts: parts}
	a.set = func(sim *core.Simulation, level float64) {
		for _, part := range a.parts {
			part.set(sim, level)
		}
	}
	return a
}

// A spell mod the parse turns on and off. AddDynamicMod rather than AddStaticMod even on a passive:
// a mod that can be switched off is what lets an expiring aura and a conditional share one path.
func (p *parser) mod(kind string, cfg core.SpellModConfig, value float64, scale func(*core.SpellMod, float64)) *attachment {
	a := &attachment{kind: kind, value: value}
	if p.dry {
		return a
	}

	mod := p.unit.AddDynamicMod(cfg)
	a.set = func(_ *core.Simulation, level float64) {
		if level <= 0 {
			mod.Deactivate()
			return
		}
		scale(mod, level)
		mod.Activate()
	}
	return a
}

func (p *parser) modFloat(kind string, cfg core.SpellModConfig, v float64) *attachment {
	cfg.FloatValue = v
	return p.mod(kind, cfg, v, func(mod *core.SpellMod, level float64) {
		mod.UpdateFloatValue(v * level)
	})
}

func (p *parser) modInt(kind string, cfg core.SpellModConfig, v float64) *attachment {
	cfg.IntValue = int32(v)
	return p.mod(kind, cfg, v, func(mod *core.SpellMod, level float64) {
		mod.UpdateIntValue(int32(v * level))
	})
}

// The game files state a time modifier in milliseconds, which is also what Value reports.
func (p *parser) modTime(kind string, cfg core.SpellModConfig, ms float64) *attachment {
	cfg.TimeValue = core.DurationFromMillis(ms)
	return p.mod(kind, cfg, ms, func(mod *core.SpellMod, level float64) {
		mod.UpdateTimeValue(core.DurationFromMillis(ms * level))
	})
}

// A mod whose field is the multiplier itself rather than a bonus on top of one. Whether a second
// stack multiplies again or adds again is not stated anywhere, so a stacking row is skipped the way
// the other multiplier rows are.
func (p *parser) modMultiplier(kind string, cfg core.SpellModConfig, mult float64) *attachment {
	if p.stacking {
		return nil
	}

	cfg.FloatValue = mult
	a := p.mod(kind, cfg, mult, func(mod *core.SpellMod, _ float64) {
		mod.UpdateFloatValue(mult)
	})
	a.multiplicative = true
	return a
}

func (p *parser) statBuff(stat stats.Stat, v float64) *attachment {
	return p.statsBuff([]stats.Stat{stat}, v)
}

// Flat stats, which follow the stacks: the attachment keeps what it has handed out and adds the
// difference, so a level of 2 is worth twice the game files' amount.
func (p *parser) statsBuff(sts []stats.Stat, v float64) *attachment {
	if len(sts) == 0 {
		return nil
	}

	a := additive("stat "+statNames(sts), v, p.addStats(sts))
	a.stats = sts
	for _, stat := range sts {
		part := additive("stat "+stat.StatName(), v, p.addStats([]stats.Stat{stat}))
		part.key, part.stat, part.statBid = stat.StatName(), stat, true
		a.parts = append(a.parts, part)
	}
	return a
}

func attackSpeedRow(p *parser, _ *Effect, v float64) *attachment {
	return p.speed("attack-speed", "AttackSpeedMultiplier", (*core.Unit).MultiplyAttackSpeed, core.SymmetricMultiplierFromPercent(v))
}

// Flat health. The bear forms state it on A_MOD_MAX_HEALTH; Last Stand states a percentage on
// A_MOD_INCREASE_HEALTH, which the warrior reads by hand rather than parsing.
func flatHealthRow(p *parser, _ *Effect, v float64) *attachment {
	return p.statBuff(stats.Health, v)
}

// The stat each stat-share aura adds to, a share of the stat its misc value names.
var statShareTargets = map[dbcenums.EffectAuraType]stats.Stat{
	dbcenums.A_MOD_ARMOR_PCT_FROM_STAT:                 stats.Armor,
	dbcenums.A_MOD_ATTACK_POWER_OF_STAT_PERCENT:        stats.AttackPower,
	dbcenums.A_MOD_RANGED_ATTACK_POWER_OF_STAT_PERCENT: stats.RangedAttackPower,
	dbcenums.A_MOD_SPELL_HEALING_OF_STAT_PERCENT:       stats.HealingPower,
}

func statShareRow(p *parser, e *Effect, v float64) *attachment {
	return p.statShare(clientStatList(e.Misc), statShareTargets[e.Aura], v/100)
}

// A stat the unit has against the mob types a creature type mask names, which the sim keeps on the
// attack tables under the spell that grants it.
func mobTypeStatRow(p *parser, e *Effect, v float64) *attachment {
	versus := VersusAura(e.Aura)
	mobTypes := MobTypes(e.Misc)
	if len(mobTypes) == 0 {
		return nil
	}

	var names []string
	for _, stat := range versus.Stats {
		names = append(names, stat.StatName())
	}
	name := strings.Join(names, "+")
	source := core.ActionID{SpellID: p.spell.ID}
	if p.aura != nil {
		p.aura.RegisterVersusStats(source, versus.Bonus(v), mobTypes)
	}
	a := additive("mob-type-stat "+name, v, p.onAttackTables(func(_ *core.Simulation, delta float64) {
		p.unit.AddMobTypeBonusStats(source, versus.Bonus(delta), mobTypes...)
	}))
	// A bonus against other creature types does not compete with this one.
	a.key = fmt.Sprintf("%sVersus%d", name, e.Misc)
	return a
}

// The attack tables exist once the environment is finalized, so the static path, which runs while
// the unit is being built, acts on them after that; an aura's gain acts at once.
func (p *parser) onAttackTables(apply func(sim *core.Simulation, v float64)) func(sim *core.Simulation, v float64) {
	if !p.static {
		return apply
	}
	return func(sim *core.Simulation, v float64) {
		if env := p.unit.Env; env != nil && !env.IsFinalized() {
			env.RegisterPostFinalizeEffect(func() { apply(sim, v) })
			return
		}
		apply(sim, v)
	}
}

func (p *parser) addStats(sts []stats.Stat) func(sim *core.Simulation, delta float64) {
	return func(sim *core.Simulation, delta float64) {
		bonus := stats.Stats{}
		for _, stat := range sts {
			bonus[stat] = delta
		}
		if sim == nil {
			p.unit.AddStats(bonus)
		} else {
			p.unit.AddStatsDynamic(sim, bonus)
		}
	}
}

// A multiplier on a stat, which the sim states as a dependency.
func (p *parser) statMultiplier(sts []stats.Stat, mult float64) *attachment {
	if len(sts) == 0 {
		return nil
	}

	a := &attachment{kind: "multiply-stat " + statNames(sts), value: mult, multiplicative: true, stats: sts}
	for _, stat := range sts {
		a.parts = append(a.parts, &attachment{kind: "multiply-stat " + stat.StatName(), value: mult, multiplicative: true,
			key: stat.StatName(), stat: stat, statBid: true})
	}
	return p.dependencies(a, func() {
		for _, stat := range sts {
			p.unit.MultiplyStat(stat, mult)
		}
	}, func() (toggles []func(sim *core.Simulation, level float64)) {
		for _, part := range a.parts {
			part.set = p.statDependency(p.unit.NewDynamicMultiplyStat(part.stat, mult))
			toggles = append(toggles, part.set)
		}
		return toggles
	})
}

// A share of each source stat added to another stat, which the sim states as a dependency.
func (p *parser) statShare(sources []stats.Stat, stat stats.Stat, share float64) *attachment {
	if len(sources) == 0 {
		return nil
	}

	a := &attachment{kind: "stat-share " + statNames(sources) + ">" + stat.StatName(), value: share,
		stats: []stats.Stat{stat}}
	return p.dependencies(a, func() {
		for _, source := range sources {
			p.unit.AddStatDependency(source, stat, share)
		}
	}, func() (toggles []func(sim *core.Simulation, level float64)) {
		for _, source := range sources {
			toggles = append(toggles, p.statDependency(p.unit.NewDynamicStatDependency(source, stat, share)))
		}
		return toggles
	})
}

// Turns an attachment on through stat dependencies. A dependency cannot carry a per-stack value, so a
// stacking row is skipped rather than attached at one stack. The static path has no aura to follow and
// no Simulation to answer a later Refresh with, so it applies once, and a conditional row is skipped
// there. Off the static path the toggles are built unless the parse is dry, and the unit's temporary
// stats listeners hear the stats they add or remove, measured at that moment.
func (p *parser) dependencies(a *attachment, applyStatic func(), newToggles func() []func(sim *core.Simulation, level float64)) *attachment {
	if p.stacking || (p.static && p.conditional) {
		return nil
	}

	if p.static {
		applied := false
		a.set = func(_ *core.Simulation, level float64) {
			if level <= 0 || applied {
				return
			}
			applied = true
			applyStatic()
		}
		return a
	}

	if p.dry {
		return a
	}
	toggles := newToggles()
	active := false
	a.set = func(sim *core.Simulation, level float64) {
		if (level > 0) == active {
			return
		}
		active = level > 0
		p.announceStats(sim, func() {
			for _, toggle := range toggles {
				toggle(sim, level)
			}
		})
	}
	return a
}

// Runs a change to the unit's stats and hands the unit's temporary stats listeners the difference it
// made, measured at that moment.
func (p *parser) announceStats(sim *core.Simulation, change func()) {
	if sim == nil || len(p.unit.OnTemporaryStatsChanges) == 0 {
		change()
		return
	}

	before := p.unit.GetStats()
	change()
	delta := p.unit.GetStats().Subtract(before)
	for _, onChange := range p.unit.OnTemporaryStatsChanges {
		onChange(sim, p.aura, delta)
	}
}

func (p *parser) statDependency(dep *stats.StatDependency) func(sim *core.Simulation, level float64) {
	active := false
	return func(sim *core.Simulation, level float64) {
		if (level > 0) == active {
			return
		}
		active = level > 0
		if active {
			p.unit.EnableBuildPhaseStatDep(sim, dep)
		} else {
			p.unit.DisableBuildPhaseStatDep(sim, dep)
		}
	}
}

// A multiplier on the equipment share of a stat, which is what the game files' base-resistance
// modifier states. The character keeps one multiplier per stat, so the value cannot follow stacks,
// and the static path has no Simulation for a later Refresh to hand over.
//
// Expiry undoes the multiplier by dividing by it, so a row that states -100% or worse has no way
// back and is reported rather than applied. A pet wears no equipment, so there is no share to scale.
func (p *parser) equipScaling(stat stats.Stat, mult float64) *attachment {
	if p.character == nil || p.unit.Type == core.PetUnit || p.stacking || (p.static && p.conditional) || mult <= 0 {
		return nil
	}

	return multiplier("equip-scaling "+stat.StatName(), mult, func(sim *core.Simulation, factor float64) {
		if sim == nil {
			p.character.ApplyEquipScaling(stat, factor)
		} else {
			p.character.ApplyDynamicEquipScaling(sim, stat, factor)
		}
	})
}

// A pseudo-stat the sim multiplies rather than adds. A stack multiplies again, which the parser
// refuses to assume: a stacking row is skipped unless the caller says the value does not follow the
// stacks.
//
// Expiry divides the multiplier back out, so a row that states -100% or worse leaves the field at
// zero or at an infinity and is reported rather than applied.
func (p *parser) pseudoMultiplier(kind string, key string, fields []*float64, mult float64) *attachment {
	if p.stacking || mult <= 0 {
		return nil
	}

	a := multiplier(kind, mult, func(_ *core.Simulation, factor float64) {
		for _, field := range fields {
			*field *= factor
		}
	})
	a.key = key
	return a
}

// A pseudo-stat the sim adds to, which follows the stacks the way a flat stat does.
func (p *parser) pseudoAdd(kind string, key string, fields []*float64, v float64) *attachment {
	a := additive(kind, v, func(_ *core.Simulation, delta float64) {
		for _, field := range fields {
			*field += delta
		}
	})
	a.key = key
	return a
}

// A pseudo-stat the mana bar's regen reads, which the unit recomputes after every change.
func (p *parser) refreshingManaRegen(a *attachment) *attachment {
	if a == nil {
		return nil
	}
	set := a.set
	a.set = func(sim *core.Simulation, level float64) {
		set(sim, level)
		p.unit.UpdateManaRegenRates(sim)
	}
	return a
}

// One of the speeds the unit recomputes on every change. They take the Simulation the aura's gain
// hands over, so the static path skips them; a stack multiplies the speed again, which the parser
// does not assume.
func (p *parser) speed(kind string, key string, apply func(*core.Unit, *core.Simulation, float64), mult float64) *attachment {
	if p.static || p.stacking {
		return nil
	}

	a := multiplier(kind, mult, func(sim *core.Simulation, factor float64) {
		apply(p.unit, sim, factor)
	})
	a.key = key
	a.needsSim = true
	return a
}

// A value added once per level: the attachment keeps what it has handed out and passes on the
// difference.
func additive(kind string, v float64, apply func(sim *core.Simulation, delta float64)) *attachment {
	current := 0.0
	return &attachment{kind: kind, value: v, set: func(sim *core.Simulation, level float64) {
		delta := v*level - current
		if delta == 0 {
			return
		}
		current = v * level
		apply(sim, delta)
	}}
}

// A multiplier applied while the level is up and divided back out when it drops. Only a row that does
// not stack reaches one, so the level is 0 or 1.
func multiplier(kind string, mult float64, apply func(sim *core.Simulation, factor float64)) *attachment {
	active := false
	return &attachment{kind: kind, value: mult, multiplicative: true, set: func(sim *core.Simulation, level float64) {
		if (level > 0) == active {
			return
		}
		active = level > 0

		factor := mult
		if !active {
			factor = 1 / mult
		}
		apply(sim, factor)
	}}
}

// The damage multipliers the sim keeps once for everything and once per school: the game files'
// mask of every school is the first, and a narrower mask is the second, once per school bit it
// names.
func (p *parser) schoolMultiplier(kind string, key string, mask int32, mult float64, all *float64, perSchool *[stats.SchoolLen]float64) *attachment {
	if mask == miscAllSchools {
		return p.pseudoMultiplier(kind, key, []*float64{all}, mult)
	}

	var fields []*float64
	for _, index := range schoolIndexes(mask) {
		fields = append(fields, &perSchool[index])
	}
	if len(fields) == 0 {
		return nil
	}
	return p.pseudoMultiplier(kind+"-by-school", "School"+key, fields, mult)
}

// The stats a game files stat index names: -1 is all five, and 0 through 4 are one of them.
func clientStatList(misc int32) []stats.Stat {
	if misc == miscAllStats {
		return clientStats[:]
	}
	if misc < 0 || misc >= int32(len(clientStats)) {
		return nil
	}
	return []stats.Stat{clientStats[misc]}
}

// The stats a game files stat mask names, one bit per stat index.
func statMaskList(mask int32) []stats.Stat {
	var statList []stats.Stat
	for i, stat := range clientStats {
		if mask&(1<<i) != 0 {
			statList = append(statList, stat)
		}
	}
	return statList
}

// The stats an A_MOD_TOTAL_STAT_PERCENTAGE effect multiplies. A mask in the second misc value, where
// there is one, names them, and the first then does not: Heart of the Wild 17003 states 0 and 8,
// Intellect, and Vitality 29140 states 2 and 5, Strength and Stamina.
func (e *Effect) TotalStatPercentStats() []stats.Stat {
	if e.Misc2 != 0 {
		return statMaskList(e.Misc2)
	}
	return clientStatList(e.Misc)
}

// The stats a flat damage mask names: the sim keeps one stat for physical damage and one for magic,
// plus a stat per magic school, so a mask of every school is the first two together, a mask of every
// magic school is the second alone, and any other mask names a stat for each school it states: the
// Spellstones' 36 is fire and shadow damage.
func DamageDoneStats(mask int32) []stats.Stat {
	switch mask {
	case miscAllSchools:
		return []stats.Stat{stats.PhysicalDamage, stats.SpellDamage}
	case miscMagicSchool:
		return []stats.Stat{stats.SpellDamage}
	}

	var out []stats.Stat
	if mask&int32(core.SpellSchoolPhysical) != 0 {
		out = append(out, stats.PhysicalDamage)
	}
	for bit := int32(core.SpellSchoolHoly); bit <= int32(core.SpellSchoolArcane); bit <<= 1 {
		if mask&bit != 0 {
			out = append(out, core.SpellSchool(bit).SchoolDamage())
		}
	}
	return out
}

// The stats a resistance mask names: school 1 is armor, and holy has no resistance stat to take.
func resistanceStats(mask int32) []stats.Stat {
	var out []stats.Stat
	if mask&miscArmor != 0 {
		out = append(out, stats.Armor)
	}

	// Holy is the one magic school with no resistance stat.
	for bit := int32(core.SpellSchoolFire); bit <= int32(core.SpellSchoolArcane); bit <<= 1 {
		if mask&bit != 0 {
			out = append(out, core.SpellSchool(bit).ResistanceStat())
		}
	}
	return out
}

// Whether the effect states armor alone with A_MOD_ARMOR_NO_MODS. TBC's stats have no armor that the
// armor percentages leave alone (Forever's ArmorNoMods), so the parse has no row for the aura.
func (e *Effect) ArmorNoMods() bool {
	return e.Aura == dbcenums.A_MOD_ARMOR_NO_MODS && e.Misc == miscArmor
}

// The ratings a combat rating mask names, read bit by bit, so a mask naming several ratings gives each
// of them. TBC keeps melee and spell hit, crit and haste as ratings of their own, so the melee and
// spell bits name different stats. The ranged bits are not read: beside the melee bit of the same
// rating they add nothing, and a mask of them alone is a ranged row, which ScopedRatingStats reads.
func RatingStats(mask int32) []stats.Stat {
	var out []stats.Stat
	for _, rating := range []struct {
		bits int32
		stat stats.Stat
	}{
		{dbcenums.RATING_MOD_DEFENSE, stats.DefenseRating},
		{dbcenums.RATING_MOD_DODGE, stats.DodgeRating},
		{dbcenums.RATING_MOD_PARRY, stats.ParryRating},
		{dbcenums.RATING_MOD_BLOCK, stats.BlockRating},
		{dbcenums.RATING_MOD_HIT_MELEE, stats.MeleeHitRating},
		{dbcenums.RATING_MOD_HIT_SPELL, stats.SpellHitRating},
		{dbcenums.RATING_MOD_CRIT_MELEE, stats.MeleeCritRating},
		{dbcenums.RATING_MOD_CRIT_SPELL, stats.SpellCritRating},
		{dbcenums.RATING_MOD_HASTE_MELEE, stats.MeleeHasteRating},
		{dbcenums.RATING_MOD_HASTE_SPELL, stats.SpellHasteRating},
		{dbcenums.RATING_MOD_RESILIENCE, stats.ResilienceRating},
		{dbcenums.RATING_MOD_EXPERTISE, stats.ExpertiseRating},
	} {
		if mask&rating.bits != 0 {
			out = append(out, rating.stat)
		}
	}
	return out
}

// The school bits a mask names, as the positions the sim's per-school arrays index by.
func schoolIndexes(mask int32) []stats.SchoolIndex {
	var out []stats.SchoolIndex
	for bit := int32(1); bit <= int32(core.SpellSchoolArcane); bit <<= 1 {
		if mask&bit != 0 {
			out = append(out, core.SpellSchool(bit).SchoolIndex())
		}
	}
	return out
}

func statNames(sts []stats.Stat) string {
	var out strings.Builder
	for i, stat := range sts {
		if i > 0 {
			out.WriteString("+")
		}
		out.WriteString(stat.StatName())
	}
	return out.String()
}
