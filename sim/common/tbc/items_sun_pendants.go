package tbc

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	// Shattered Sun Pendant of Acumen
	// https://www.wowhead.com/tbc/item=34678/shattered-sun-pendant-of-acumen
	//
	// Your spells have a chance to call on the power of the Arcane if you're exalted with the Scryers, or the Light if
	// you're exalted with the Aldor.
	registerSunPendant(34678, "Shattered Sun Pendant of Acumen", 45481, true,
		sunPendantBuff(45479, stats.HealingPower, stats.SpellDamage),
		sunPendantDamage(45429, spelldata.Magic(core.ProcMaskEmpty), shared.OutcomeSpellCanCrit),
	)

	// Shattered Sun Pendant of Might
	// https://www.wowhead.com/tbc/item=34679/shattered-sun-pendant-of-might
	//
	// Your melee and ranged attacks have a chance to call on the power of the Arcane if you're exalted with the
	// Scryers, or the Light if you're exalted with the Aldor.
	registerSunPendant(34679, "Shattered Sun Pendant of Might", 45482, true,
		sunPendantBuff(45480, stats.AttackPower, stats.RangedAttackPower),
		sunPendantDamage(45428, spelldata.Melee(core.ProcMaskEmpty), shared.OutcomeMeleeCanCrit),
	)

	// Shattered Sun Pendant of Resolve
	// https://www.wowhead.com/tbc/item=34680/shattered-sun-pendant-of-resolve
	//
	// Your melee and ranged attacks have a chance to call on the power of the Arcane if you're exalted with the
	// Scryers, or the Light if you're exalted with the Aldor.
	registerSunPendant(34680, "Shattered Sun Pendant of Resolve", 45483, false,
		sunPendantBuff(45432, stats.DodgeRating),
		sunPendantBuff(45431, stats.ExpertiseRating),
	)
}

// What a pendant does for one faction: the proc's handler, and the buff it starts if it is one.
type sunPendantEffect func(character *core.Character) (core.ProcHandler, *core.StatBuffAura)

func registerSunPendant(itemID int32, name string, procSpellID int32, needsDamage bool, aldor, scryer sunPendantEffect) {
	core.NewItemEffect(itemID, func(agent core.Agent) {
		character := agent.GetCharacter()

		effect := aldor
		if character.ShattFaction == proto.ShattrathFaction_ShattrathFactionScryer {
			effect = scryer
		}
		handler, buff := effect(character)

		trigger := spelldata.ProcTrigger(character, spelldata.MustFind(procSpellID), handler)
		trigger.Name = name
		trigger.ActionID = core.ActionID{ItemID: itemID}
		if needsDamage {
			// Since a hotfix of April 2008 only damage starts it, though the proc flags of Acumen (0x254000) name heals too.
			trigger.RequireDamageDealt = true
			trigger.Callback &^= core.CallbackOnHealDealt | core.CallbackOnPeriodicHealDealt
		}
		procAura := character.MakeProcTriggerAura(trigger)

		if buff == nil {
			character.ItemSwap.RegisterProc(itemID, procAura)
			return
		}
		buff.Icd = procAura.Icd
		character.AddItemStatProc(itemID, buff, procAura)
	})
}

// The stats are those of the spell's effects, in their order.
func sunPendantBuff(spellID int32, buffed ...stats.Stat) sunPendantEffect {
	return func(character *core.Character) (core.ProcHandler, *core.StatBuffAura) {
		row := spelldata.MustFind(spellID)
		bonus := stats.Stats{}
		for i, stat := range buffed {
			bonus[stat] = row.EffectN(i + 1).BaseValue()
		}
		buff := character.NewTemporaryStatsAura(row.Name, core.ActionID{SpellID: row.ID}, bonus, row.Duration())
		return core.ActivateAura(buff.Aura), buff
	}
}

func sunPendantDamage(spellID int32, kind spelldata.SpellOpt, outcome shared.OutcomeType) sunPendantEffect {
	return func(character *core.Character) (core.ProcHandler, *core.StatBuffAura) {
		row := spelldata.MustFind(spellID)
		damage := row.DamageEffect()
		config := spelldata.SpellConfig(&character.Unit, row, kind, spelldata.Proc(), spelldata.Triggered())
		config.ApplyEffects = shared.DealRoll(damage.Min(), damage.Max(), outcome)
		spell := character.RegisterSpell(config)

		return func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
			spell.Proc(sim, result.Target)
		}, nil
	}
}
