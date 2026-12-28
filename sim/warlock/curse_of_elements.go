package warlock

import (
	"github.com/wowsims/tbc/sim/core"
)

var curseOfElementsRank = spellData.CurseOfTheElements.BySpellID(27228)

func (warlock *Warlock) registerCurseOfElements() {
	warlock.CurseOfElementsAuras = warlock.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
		return core.CurseOfElementsAura(target, 1, warlock.Talents.Malediction)
	})
	warlock.CurseOfElements = warlock.RegisterSpell(core.SpellConfig{
		SpellID:        curseOfElementsRank.SpellID,
		SpellSchool:    curseOfElementsRank.SpellSchool,
		DefenseType:    curseOfElementsRank.DefenseType,
		ProcMask:       core.ProcMaskEmpty,
		Flags:          core.SpellFlagAPL,
		ClassSpellMask: WarlockSpellCurseOfElements,

		ManaCost: core.ManaCostOptions{
			FlatCost: curseOfElementsRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: curseOfElementsRank.GCD,
			},
		},

		ThreatMultiplier: 1,

		ApplyEffects: warlock.castCurse(func(sim *core.Simulation, target *core.Unit, _ *core.Spell) {
			warlock.CurseOfElementsAuras.Get(target).Activate(sim)
		}),

		RelatedAuraArrays: warlock.CurseOfElementsAuras.ToMap(),
	})
}
