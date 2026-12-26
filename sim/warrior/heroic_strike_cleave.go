package warrior

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var heroicStrikeRank = spellData.HeroicStrike.BySpellID(29707)
var heroicStrikeBaseDamage, _ = heroicStrikeRank.Direct.Range()
var cleaveRank = spellData.Cleave.BySpellID(25231)

func (war *Warrior) registerHeroicStrike() {
	spell := war.RegisterSpell(core.SpellConfig{
		SpellID:        heroicStrikeRank.SpellID,
		SpellSchool:    heroicStrikeRank.SpellSchool,
		DefenseType:    heroicStrikeRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMH,
		Flags:          core.SpellFlagMeleeMetrics,
		ClassSpellMask: SpellMaskHeroicStrike,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost:   heroicStrikeRank.Cost,
			Refund: 0.8,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		FlatThreatBonus:  194,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := heroicStrikeBaseDamage + war.MHWeaponDamage(sim, spell.MeleeAttackPower(target))
			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeMeleeWeaponSpecialHitAndCrit)
			war.consumeQueue(sim)
			spell.DealDamage(sim, result)

			if !result.Landed() {
				spell.IssueRefund(sim)
			}
		},
	})
	war.makeQueueSpellsAndAura(spell)
}

func (war *Warrior) registerCleave() {
	const maxTargets int32 = 2
	cleaveVal, _ := cleaveRank.Direct.Range()
	flatDamage := cleaveVal * spellData.ImprovedCleave.MultiplierAt(war.Talents.ImprovedCleave)

	spell := war.RegisterSpell(core.SpellConfig{
		SpellID:        cleaveRank.SpellID,
		SpellSchool:    cleaveRank.SpellSchool,
		DefenseType:    cleaveRank.DefenseType,
		ProcMask:       core.ProcMaskMeleeMH,
		Flags:          core.SpellFlagMeleeMetrics,
		ClassSpellMask: SpellMaskCleave,
		MaxRange:       core.MaxMeleeRange,

		RageCost: core.RageCostOptions{
			Cost: cleaveRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
		},

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		FlatThreatBonus:  125,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			baseDamage := flatDamage + war.MHWeaponDamage(sim, spell.MeleeAttackPower(target))
			read := core.StatRead{Stat: stats.AttackPower, PerPoint: war.MHWeaponDamagePerAttackPower()}
			spell.CalcCleaveDamageReading(sim, target, maxTargets, baseDamage, read, spell.OutcomeMeleeWeaponSpecialHitAndCrit)
			war.consumeQueue(sim)
			spell.DealBatchedAoeDamage(sim)
		},
	})
	war.makeQueueSpellsAndAura(spell)
}

// The queue lifts the dual-wield miss penalty, so it ends after the hit roll. It ends before the
// damage is dealt: an extra main-hand swing procced by that damage must not become another queued
// Heroic Strike or Cleave.
func (war *Warrior) consumeQueue(sim *core.Simulation) {
	if war.curQueueAura != nil {
		war.curQueueAura.Deactivate(sim)
	}
}

func (war *Warrior) makeQueueSpellsAndAura(srcSpell *core.Spell) *core.Spell {
	isQueueQueued := false

	queueAura := war.RegisterAura(core.Aura{
		Label:    "HS/Cleave Queue Aura-" + srcSpell.ActionID.String(),
		ActionID: srcSpell.ActionID.WithTag(1),
		Duration: core.NeverExpires,
		OnReset: func(aura *core.Aura, sim *core.Simulation) {
			isQueueQueued = false
		},
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			if war.curQueueAura != nil {
				war.curQueueAura.Deactivate(sim)
			}
			war.PseudoStats.DisableDWMissPenalty = true
			war.curQueueAura = aura
			war.curQueuedAutoSpell = srcSpell
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			war.PseudoStats.DisableDWMissPenalty = false
			war.curQueueAura = nil
			war.curQueuedAutoSpell = nil
		},
	})

	queueSpell := war.RegisterSpell(core.SpellConfig{
		ActionID:    srcSpell.ActionID.WithTag(1),
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: srcSpell.DefenseType,
		ProcMask:    core.ProcMaskMeleeMHSpecial,
		Flags:       core.SpellFlagMeleeMetrics | core.SpellFlagAPL | core.SpellFlagNoMetrics,

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				NonEmpty: true,
			},
		},

		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return war.curQueueAura == nil &&
				!isQueueQueued &&
				war.CurrentRage() >= srcSpell.Cost.GetCurrentCost() &&
				war.queuedRealismICD.IsReady(sim)
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			srcSpell.CountManualCast(target)
			if war.queuedRealismICD.IsReady(sim) {
				isQueueQueued = true
				war.queuedRealismICD.Use(sim)
				sim.AddPendingAction(&core.PendingAction{
					NextActionAt: sim.CurrentTime + war.queuedRealismICD.Duration,
					OnAction: func(sim *core.Simulation) {
						queueAura.Activate(sim)
						isQueueQueued = false
					},
				})
			}
		},
	})

	return queueSpell
}

// Returns true if the regular melee swing should be used, false otherwise.
func (war *Warrior) TryHSOrCleave(sim *core.Simulation, mhSwingSpell *core.Spell) *core.Spell {
	if !war.curQueueAura.IsActive() || (mhSwingSpell.ActionID.Tag != 1 && mhSwingSpell.ActionID.Tag != 12281) {
		war.PseudoStats.DisableDWMissPenalty = false
		return mhSwingSpell
	}

	if !war.curQueuedAutoSpell.CanCast(sim, war.CurrentTarget) {
		war.curQueueAura.Deactivate(sim)
		return mhSwingSpell
	}

	return war.curQueuedAutoSpell
}

// A dual-wield warrior's melee crit cap assumes Heroic Strike or Cleave is queued, as the TBC sheet always has:
// the queue takes the dual-wield miss off both hands, so each hand's cap counts the one-hand miss only.
func (war *Warrior) ModifyMeleeCritCap(info *proto.MeleeCritCapInfo) {
	if war.AutoAttacks.IsDualWielding {
		info.RemainingHit = max(info.RemainingHit-19, 0)
		info.HeroicStrikeQueued = true
	}
}
