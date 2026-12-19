package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

var interceptRank = spellData.Intercept.BySpellID(25275)

func (war *Warrior) registerIntercept() {
	actionID := core.ActionID{SpellID: interceptRank.SpellID}
	chargeMinRange := interceptRank.MinRange

	var spell *core.Spell
	var interceptTarget *core.Unit

	aura := war.RegisterAura(core.Aura{
		Label:    "Intercept",
		ActionID: actionID,
		Duration: 15 * time.Second,
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			war.MultiplyMovementSpeed(sim, 3.0)
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			war.MultiplyMovementSpeed(sim, 1.0/3.0)
			spell.CalcAndDealDamage(sim, interceptTarget, 105, spell.OutcomeAlwaysHit)
		},
	})

	war.RegisterMovementCallback(func(sim *core.Simulation, position float64, kind core.MovementUpdateType) {
		if kind == core.MovementEnd && aura.IsActive() {
			aura.Deactivate(sim)
		}
	})

	spell = war.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolPhysical,
		Flags:          core.SpellFlagAPL | core.SpellFlagMovesToTarget,
		ClassSpellMask: SpellMaskIntercept,
		MinRange:       chargeMinRange,
		MaxRange:       interceptRank.MaxRange,

		RageCost: core.RageCostOptions{
			Cost: interceptRank.Cost,
		},
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    war.NewTimer(),
				Duration: interceptRank.Cooldown,
			},
			IgnoreHaste: true,
		},

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return war.StanceMatches(BerserkerStance)
		},

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			interceptTarget = target
			aura.Activate(sim)
			war.MoveTo(chargeMinRange-3.5, sim) // movement aura is discretized in 1 yard intervals, so need to overshoot to guarantee melee range
		},
	})
}
