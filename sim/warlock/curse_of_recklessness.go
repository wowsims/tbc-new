package warlock

import (
	"github.com/wowsims/tbc/sim/core"
)

var curseOfRecklessnessRank = spellData.CurseOfRecklessness.BySpellID(27226)

func (warlock *Warlock) registerCurseOfRecklessness() {
	warlock.CurseOfRecklessnessAuras = warlock.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return core.CurseOfRecklessnessAura(target, 1)
	})
	warlock.CurseOfRecklessness = warlock.RegisterSpell(core.SpellConfig{
		SpellID:        curseOfRecklessnessRank.SpellID,
		SpellSchool:    curseOfRecklessnessRank.SpellSchool,
		DefenseType:    curseOfRecklessnessRank.DefenseType,
		ProcMask:       core.ProcMaskEmpty,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellCurseOfRecklessness,

		ManaCost: core.ManaCostOptions{
			FlatCost: curseOfRecklessnessRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: curseOfRecklessnessRank.GCD,
			},
		},

		ThreatMultiplier: 1,

		ApplyEffects: warlock.castCurse(func(sim *core.Simulation, target *core.Unit, _ *core.Spell) {
			warlock.CurseOfRecklessnessAuras.Get(target).Activate(sim)
		}),

		RelatedAuraArrays: warlock.CurseOfRecklessnessAuras.ToMap(),
	})
}
