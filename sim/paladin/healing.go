package paladin

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

func (paladin *Paladin) registerHealingSpells() {
	HolyLightRankMap.RegisterAll(paladin.registerHolyLight)
	FlashOfLightRankMap.RegisterAll(paladin.registerFlashOfLight)
	LayOnHandsRankMap.RegisterAll(paladin.registerLayOnHands)
}

var HolyLightRankMap = spellData.HolyLight

// Holy Light
// https://www.wowhead.com/tbc/spell=27136
//
// Heals a friendly target for a large amount.
func (paladin *Paladin) registerHolyLight(rankConfig shared.SpellData) {
	spellID := rankConfig.SpellID
	cost := rankConfig.Cost
	coefficient := rankConfig.Heal.BonusCoefficient()

	paladin.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: spellID},
		SpellSchool:    core.SpellSchoolHoly,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellHealing,
		Flags:          core.SpellFlagAPL | core.SpellFlagHelpful,
		Rank:           rankConfig.Rank,
		ClassSpellMask: SpellMaskHolyLight,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		MaxRange: rankConfig.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      rankConfig.GCD,
				CastTime: rankConfig.CastTime,
			},
		},

		BonusCoefficient: coefficient,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealHealing(sim, target, rankConfig.Heal.Damage(sim), spell.OutcomeHealingCrit)
		},
	})
}

var FlashOfLightRankMap = spellData.FlashOfLight

// Flash of Light
// https://www.wowhead.com/tbc/spell=27137
//
// Heals a friendly target for a small amount.
func (paladin *Paladin) registerFlashOfLight(rankConfig shared.SpellData) {
	spellID := rankConfig.SpellID
	cost := rankConfig.Cost
	coefficient := rankConfig.Heal.BonusCoefficient()

	paladin.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: spellID},
		SpellSchool:    core.SpellSchoolHoly,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellHealing,
		Flags:          core.SpellFlagAPL | core.SpellFlagHelpful,
		Rank:           rankConfig.Rank,
		ClassSpellMask: SpellMaskFlashOfLight,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		MaxRange: rankConfig.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD:      rankConfig.GCD,
				CastTime: rankConfig.CastTime,
			},
		},

		BonusCoefficient: coefficient,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealHealing(sim, target, rankConfig.Heal.Damage(sim), spell.OutcomeHealingCrit)
		},
	})
}

var LayOnHandsRankMap = spellData.LayOnHands

// Lay on Hands
// https://www.wowhead.com/tbc/spell=27154
//
// Heals a friendly target for an amount equal to the Paladin's maximum health
// and restores mana to the target. Causes Forbearance for 1 min.
func (paladin *Paladin) registerLayOnHands(rankConfig shared.SpellData) {
	spellID := rankConfig.SpellID
	manaRestore := shared.SpellDataMin(rankConfig.Energize)

	cd := core.Cooldown{
		Timer:    paladin.NewTimer(),
		Duration: time.Hour,
	}

	manaMetrics := paladin.NewManaMetrics(core.ActionID{SpellID: spellID})
	// The mana restored counts for the unit that gets it.
	restoreMetrics := map[*core.Unit]*core.ResourceMetrics{&paladin.Unit: manaMetrics}

	paladin.RegisterSpell(core.SpellConfig{
		ActionID:       core.ActionID{SpellID: spellID},
		SpellSchool:    core.SpellSchoolHoly,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellHealing,
		Flags:          core.SpellFlagAPL | core.SpellFlagHelpful,
		Rank:           rankConfig.Rank,
		ClassSpellMask: SpellMaskLayOnHands,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		MaxRange: rankConfig.MaxRange,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			CD: cd,
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			// Drain all of the caster's mana
			spell.Unit.SpendMana(sim, spell.Unit.CurrentMana(), manaMetrics)

			// Restore mana and health to the target
			if target.HasManaBar() {
				if restoreMetrics[target] == nil {
					restoreMetrics[target] = target.NewManaMetrics(core.ActionID{SpellID: spellID})
				}
				target.AddMana(sim, manaRestore, restoreMetrics[target])
			}
			spell.CalcAndDealHealing(sim, target, spell.Unit.MaxHealth(), spell.OutcomeHealingCrit)
		},
	})
}
