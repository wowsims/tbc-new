package mage

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

var blizzardRank = spellData.Blizzard.BySpellID(27085)

func (mage *Mage) registerBlizzardSpell() {

	blizzardActionId := core.ActionID{SpellID: blizzardRank.SpellID}

	// https://wago.tools/db2/SpellEffect?build=2.5.5.65295&filter%5BSpellID%5D=42208
	blizzardCoefficient := 0.11900000274

	// TODO: In game the cast rolls Arcane Concentration and the ticks roll no on-hit procs (R-0002).
	// Here the cast deals no hit, so it rolls nothing, and this tick spell's direct damage rolls
	// Arcane Concentration on every tick.
	blizzardTickSpell := mage.RegisterSpell(core.SpellConfig{
		ActionID:       blizzardActionId,
		SpellSchool:    core.SpellSchoolFrost,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagProc, // 42198 lacks Not a Proc.
		ClassSpellMask: MageSpellBlizzard,

		DamageMultiplier: 1,
		BonusCoefficient: blizzardCoefficient,
		ThreatMultiplier: 1,

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			spell.CalcAndDealAoeDamage(sim, 184, spell.OutcomeMagicHit)
		},
	})

	mage.RegisterSpell(core.SpellConfig{
		ActionID:       blizzardActionId,
		SpellSchool:    core.SpellSchoolFrost,
		DefenseType:    core.DefenseTypeMagic,
		ProcMask:       core.ProcMaskSpellDamage,
		Flags:          core.SpellFlagChanneled | core.SpellFlagChannelPushback | core.SpellFlagAPL,
		ClassSpellMask: MageSpellBlizzard,
		ManaCost: core.ManaCostOptions{
			FlatCost: blizzardRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: blizzardRank.GCD,
			},
		},
		Dot: core.DotConfig{
			IsAOE: true,
			Aura: core.Aura{
				Label:    "Blizzard",
				ActionID: blizzardActionId,
			},
			NumberOfTicks:        8,
			TickLength:           time.Second * 1,
			AffectedByCastSpeed:  true,
			HasteReducesDuration: true,
			OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
				blizzardTickSpell.Cast(sim, target)
			},
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.AOEDot().Apply(sim)
		},
	})
}
