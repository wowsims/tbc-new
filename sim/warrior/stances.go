package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

type Stance uint8

const (
	StanceNone          = 0
	BattleStance Stance = 1 << iota
	DefensiveStance
	BerserkerStance
)

const stanceEffectCategory = "Stance"

func (warrior *Warrior) StanceMatches(other Stance) bool {
	return (warrior.Stance & other) != 0
}

// The ExtraCastCondition of a spell that needs only one of the stances.
func (warrior *Warrior) inStance(stances Stance) core.CanCastCondition {
	return func(_ *core.Simulation, _ *core.Unit) bool { return warrior.StanceMatches(stances) }
}

func (warrior *Warrior) makeStanceSpell(stance Stance, mask int64, defenseType core.DefenseType, aura *core.Aura, stanceCD *core.Timer) *core.Spell {
	maxRetainedRage := 10.0 + spellData.TacticalMastery.Effect(shared.A_DUMMY, 0).ValueAt(warrior.Talents.TacticalMastery)
	actionID := aura.ActionID
	rageMetrics := warrior.NewRageMetrics(actionID)
	aura.MenuGroup = "stances"

	return warrior.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		DefenseType:    defenseType,
		ClassSpellMask: mask,
		Flags:          core.SpellFlagNoOnCastComplete | core.SpellFlagAPL,
		MenuGroup:      "stances",

		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    stanceCD,
				Duration: time.Second * 1,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return warrior.Stance != stance
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
			if warrior.WarriorInputs.StanceSnapshot {
				// Delayed, so same-GCD casts are affected by the current aura.
				// Alternatively, those casts could just (artificially) happen before the stance change.
				sim.RunAt(sim.CurrentTime+10*time.Millisecond, core.ActionPriorityGCD, aura.Activate)
			} else {
				aura.Activate(sim)
			}

			if warrior.CurrentRage() > maxRetainedRage {
				warrior.SpendRage(sim, warrior.CurrentRage()-maxRetainedRage, rageMetrics)
			}

			warrior.Stance = stance
		},

		RelatedSelfBuff: aura,
	})
}

// The aura of a stance, up from the start for the stance the options choose.
func (warrior *Warrior) registerStanceAura(label string, spellID int32, stance proto.WarriorStance) *core.Aura {
	aura := warrior.RegisterAura(core.Aura{
		Label:      label,
		ActionID:   core.ActionID{SpellID: spellID},
		Duration:   core.NeverExpires,
		BuildPhase: core.Ternary(warrior.DefaultStance == stance, core.CharacterBuildPhaseBuffs, core.CharacterBuildPhaseNone),
	})
	aura.NewExclusiveEffect(stanceEffectCategory, true, core.ExclusiveEffect{})
	return aura
}

func (warrior *Warrior) registerBattleStanceAura() *core.Aura {
	return warrior.registerStanceAura("Battle Stance", 2457, proto.WarriorStance_WarriorStanceBattle).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.ThreatMultiplier, 0.8)
}

func (warrior *Warrior) registerDefensiveStanceAura() *core.Aura {
	return warrior.registerStanceAura("Defensive Stance", 71, proto.WarriorStance_WarriorStanceDefensive).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.ThreatMultiplier, 1.3).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.DamageTakenMultiplier, 0.9).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.DamageDealtMultiplier, 0.9)
}

func (warrior *Warrior) registerBerserkerStanceAura() *core.Aura {
	threatMultiplier := 0.8 + spellData.ImprovedBerserkerStance.Effect(shared.A_ADD_FLAT_MODIFIER, shared.SPELLMOD_EFFECT3).FractionAt(warrior.Talents.ImprovedBerserkerStance)

	return warrior.registerStanceAura("Berserker Stance", 2458, proto.WarriorStance_WarriorStanceBerserker).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.ThreatMultiplier, threatMultiplier).
		AttachMultiplicativePseudoStatBuff(&warrior.PseudoStats.DamageTakenMultiplier, 1.1).
		AttachStatBuff(stats.PhysicalCritPercent, 3)
}

func (warrior *Warrior) registerStances() {
	stanceCD := warrior.NewTimer()
	battleStanceAura := warrior.registerBattleStanceAura()
	defensiveStanceAura := warrior.registerDefensiveStanceAura()
	berserkerStanceAura := warrior.registerBerserkerStanceAura()
	// DefenseType per stance's SpellCategories row: Battle Stance (2457) and Berserker Stance (2458)
	// are Melee; Defensive Stance (71) has no row (None).
	warrior.BattleStance = warrior.makeStanceSpell(BattleStance, SpellMaskBattleStance, core.DefenseTypeMelee, battleStanceAura, stanceCD)
	warrior.DefensiveStance = warrior.makeStanceSpell(DefensiveStance, SpellMaskDefensiveStance, core.DefenseTypeNone, defensiveStanceAura, stanceCD)
	warrior.BerserkerStance = warrior.makeStanceSpell(BerserkerStance, SpellMaskBerserkerStance, core.DefenseTypeMelee, berserkerStanceAura, stanceCD)

	switch warrior.DefaultStance {
	case proto.WarriorStance_WarriorStanceBattle:
		core.MakePermanent(warrior.BattleStance.RelatedSelfBuff)
	case proto.WarriorStance_WarriorStanceDefensive:
		core.MakePermanent(warrior.DefensiveStance.RelatedSelfBuff)
	case proto.WarriorStance_WarriorStanceBerserker:
		core.MakePermanent(warrior.BerserkerStance.RelatedSelfBuff)
	}
}
