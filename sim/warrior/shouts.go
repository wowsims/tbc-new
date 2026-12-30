package warrior

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

const ShoutExpirationThreshold = time.Second * 3
const solariansSapphireID = 30446

type ShoutHelperConfig struct {
	ActionID           core.ActionID
	RageCost           int32
	SpellMask          int64
	ThreatBonus        float64
	AllyAuras          core.AuraArray
	ExtraCastCondition core.CanCastCondition
	AfterActivate      func(sim *core.Simulation)
}

func (warrior *Warrior) MakeShoutSpellHelper(config ShoutHelperConfig) *core.Spell {
	return warrior.RegisterSpell(core.SpellConfig{
		ActionID:       config.ActionID,
		ClassSpellMask: config.SpellMask,
		SpellSchool:    core.SpellSchoolPhysical,
		Flags:          core.SpellFlagAPL | core.SpellFlagHelpful | core.SpellFlagNoOnDamageDealt,
		ProcMask:       core.ProcMaskEmpty,

		RageCost: core.RageCostOptions{
			Cost: config.RageCost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
		},

		ThreatMultiplier: 1,
		FlatThreatBonus:  config.ThreatBonus,

		ExtraCastCondition: config.ExtraCastCondition,

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			// Assuming full party, thus multiplying by 5
			spell.FlatThreatBonus = core.TernaryFloat64(sim.CurrentTime > 0, config.ThreatBonus*5/float64(sim.Environment.ActiveTargetCount()), 0)
			// Only for the threat, which Forever's shouts lack. As a hit it would set off the target's damage shields, hence the flag.
			spell.CalcAndDealOutcome(sim, target, spell.OutcomeAlwaysHit)
			config.AllyAuras.ActivateAllPlayers(sim)
			if config.AfterActivate != nil {
				config.AfterActivate(sim)
			}
		},

		RelatedAuraArrays: config.AllyAuras.ToMap(),
	})
}

var battleShoutRank = spellData.BattleShout.BySpellID(2048)
var commandingShoutRank = spellData.CommandingShout.BySpellID(469)

func (warrior *Warrior) registerShouts() {
	commandingPresenceMultiplier := spellData.CommandingPresence.MultiplierAt(warrior.Talents.CommandingPresence)

	warrior.registerDemoralizingShout()

	battleShoutAuras := warrior.NewAllyAuraArray(func(unit *core.Unit) *core.Aura {
		aura := core.BattleShoutAura(
			warrior.GetCharacter(),
			warrior.DefaultShout != proto.WarriorShout_WarriorShoutNone,
			warrior.Talents.BoomingVoice,
			commandingPresenceMultiplier,
			warrior.HasBsSolarianSapphire,
			warrior.HasBsT2,
		)
		aura.BuildPhase = core.Ternary(warrior.DefaultShout == proto.WarriorShout_WarriorShoutBattle, core.CharacterBuildPhaseBuffs, core.CharacterBuildPhaseNone)
		return aura
	})

	// The options add their bonus before the pull only. A worn Solarian's Sapphire adds it to every cast.
	battleShoutValue := func(sim *core.Simulation) float64 {
		isPrepull := sim.CurrentTime <= 0
		return core.GetBattleShoutValue(
			warrior.Talents.BoomingVoice,
			commandingPresenceMultiplier,
			(isPrepull && warrior.HasBsSolarianSapphire) || warrior.HasTrinketEquipped(solariansSapphireID),
			isPrepull && warrior.HasBsT2,
		)
	}

	warrior.BattleShout = warrior.MakeShoutSpellHelper(ShoutHelperConfig{
		ActionID:    core.ActionID{SpellID: battleShoutRank.SpellID},
		RageCost:    battleShoutRank.Cost,
		SpellMask:   SpellMaskBattleShout,
		ThreatBonus: 69,
		ExtraCastCondition: func(sim *core.Simulation, _ *core.Unit) bool {
			aura := battleShoutAuras.Get(&warrior.Unit)
			return !aura.IsActive() || aura.ExclusiveEffects[0].Priority <= battleShoutValue(sim)
		},
		AllyAuras: battleShoutAuras,
		AfterActivate: func(sim *core.Simulation) {
			aura := battleShoutAuras.Get(&warrior.Unit)
			effect := aura.ExclusiveEffects[0]
			// Only ever raise it: without a default shout this is the external shout's aura, which can be stronger.
			if value := battleShoutValue(sim); aura.IsActive() && effect.Priority < value {
				effect.SetPriority(sim, value)
			}
		},
	})

	commandingShoutAuras := warrior.NewAllyAuraArray(func(unit *core.Unit) *core.Aura {
		aura := core.CommandingShoutAura(
			warrior.GetCharacter(),
			warrior.DefaultShout != proto.WarriorShout_WarriorShoutNone,
			warrior.Talents.BoomingVoice,
			commandingPresenceMultiplier,
			warrior.T6Tank2P,
		)
		aura.BuildPhase = core.Ternary(warrior.DefaultShout == proto.WarriorShout_WarriorShoutCommanding, core.CharacterBuildPhaseBuffs, core.CharacterBuildPhaseNone)
		return aura
	})

	commandingShoutValue := func() float64 {
		return core.GetCommandingShoutValue(warrior.Talents.BoomingVoice, commandingPresenceMultiplier, warrior.T6Tank2P.IsActive())
	}

	warrior.CommandingShout = warrior.MakeShoutSpellHelper(ShoutHelperConfig{
		ActionID:    core.ActionID{SpellID: commandingShoutRank.SpellID},
		RageCost:    commandingShoutRank.Cost,
		SpellMask:   SpellMaskCommandingShout,
		ThreatBonus: 68,
		ExtraCastCondition: func(sim *core.Simulation, _ *core.Unit) bool {
			aura := commandingShoutAuras.Get(&warrior.Unit)
			return !aura.IsActive() || aura.ExclusiveEffects[0].Priority <= commandingShoutValue()
		},
		AllyAuras: commandingShoutAuras,
		AfterActivate: func(sim *core.Simulation) {
			aura := commandingShoutAuras.Get(&warrior.Unit)
			effect := aura.ExclusiveEffects[0]
			// Renewing the shout does not start its aura again.
			if value := commandingShoutValue(); aura.IsActive() && effect.Priority < value {
				effect.SetPriority(sim, value)
			}
		},
	})
}
