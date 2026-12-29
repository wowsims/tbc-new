package paladin

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Judgement
// https://www.wowhead.com/tbc/spell=20271
//
// Unleashes the energy of a Seal to judge an enemy for 20 sec.
// The effect depends on which Seal is active.
func (paladin *Paladin) registerJudgement() {
	// Judgement functions as a dummy spell in TBC.
	// It rolls on the spell hit table and can only miss or hit.
	// Individual seals have their own effects that this spell triggers,
	// that are handled in the implementations of the seal auras.
	paladin.RegisterSpell(core.SpellConfig{
		ActionID:    core.ActionID{SpellID: 20271},
		SpellSchool: core.SpellSchoolHoly,
		ProcMask:    core.ProcMaskEmpty,
		Flags:       core.SpellFlagMeleeMetrics | core.SpellFlagAPL | core.SpellFlagPassiveSpell | core.SpellFlagNoOnCastComplete,

		ClassSpellMask: SpellMaskJudgement,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
			CD: core.Cooldown{
				Timer:    paladin.NewTimer(),
				Duration: time.Second * 10,
			},
		},

		ManaCost: core.ManaCostOptions{
			BaseCostPercent: 5,
		},

		ExtraCastCondition: func(_ *core.Simulation, _ *core.Unit) bool {
			return paladin.CurrentSeal.IsActive() || paladin.PreviousSeal.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			// The oldest seal is consumed, if active. This only matters for if the paladin judges during a twist.
			if paladin.PreviousSeal.IsActive() {
				paladin.JudgedSealSpell = paladin.PreviousSealSpell
				paladin.PreviousJudgement.Cast(sim, target)
				paladin.PreviousSeal.Deactivate(sim)
			} else {
				paladin.JudgedSealSpell = paladin.CurrentSealSpell
				paladin.CurrentJudgement.Cast(sim, target)
				paladin.CurrentSeal.Deactivate(sim)
			}

			pa := sim.GetConsumedPendingActionFromPool()
			pa.NextActionAt = sim.CurrentTime + spell.TimeToReady(sim) + core.SpellBatchWindow

			pa.OnAction = func(sim *core.Simulation) {
				paladin.ReactToEvent(sim, false, false)
			}

			sim.AddPendingAction(pa)
		},
	})
}

// Puts up a judgement debuff. Only one per paladin is active on a target at a time, so the one this paladin last put
// there goes first. One from the raid settings stays.
func (paladin *Paladin) applyJudgement(sim *core.Simulation, target *core.Unit, aura *core.Aura) {
	if last := paladin.lastJudgements.Get(target); last != nil && last != aura && last.Duration != core.NeverExpires {
		last.Deactivate(sim)
	}

	// Paladins share the debuff of a judgement, so it now belongs to this one.
	for _, agent := range paladin.Env.Raid.GetPlayersOfClass(proto.Class_ClassPaladin) {
		if other := agent.(PaladinAgent).GetPaladin(); other.lastJudgements.Get(target) == aura {
			other.lastJudgements[target.UnitIndex] = nil
		}
	}
	paladin.lastJudgements[target.UnitIndex] = aura

	aura.Activate(sim)
}

// The paladin's own white swings that land refresh the judgement this paladin has on the target.
func (paladin *Paladin) registerJudgementRefresh() {
	paladin.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Judgement Refresh" + paladin.Label,
		Callback:           core.CallbackOnSpellHitDealt,
		ProcMask:           core.ProcMaskMeleeWhiteHit,
		Outcome:            core.OutcomeLanded,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
			if aura := paladin.lastJudgements.Get(result.Target); aura.IsActive() {
				aura.Refresh(sim)
			}
		},
	})
}
