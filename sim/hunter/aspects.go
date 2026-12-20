package hunter

import (
	"math"
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

var aspectOfTheHawkRank = spellData.AspectOfTheHawk.BySpellID(27044)

func (hunter *Hunter) registerAspectOfTheHawkSpell() {
	actionID := core.ActionID{SpellID: aspectOfTheHawkRank.SpellID}

	hunter.AspectOfTheHawkAura = hunter.applySharedAspectConfig(hunter.RegisterAura(core.Aura{
		Label:      "Aspect of the Hawk",
		ActionID:   actionID,
		BuildPhase: core.CharacterBuildPhaseBase,
	}).AttachStatBuff(stats.RangedAttackPower, shared.SpellDataMin(aspectOfTheHawkRank.Direct)))

	hunter.AspectOfTheHawk = hunter.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ClassSpellMask: HunterSpellAspectOfTheHawk,
		Flags:          core.SpellFlagAPL,

		ManaCost: core.ManaCostOptions{
			FlatCost: aspectOfTheHawkRank.Cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: aspectOfTheHawkRank.GCD,
			},
			IgnoreHaste: true,
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			spell.RelatedSelfBuff.Activate(sim)
		},

		RelatedSelfBuff: hunter.AspectOfTheHawkAura,
	})
}

func (hunter *Hunter) registerAspectOfTheViper() {
	actionID := core.ActionID{SpellID: 34074}

	// Aspect of the Viper restores its mana in one lump every 5 s from its application, apart from the regen
	// ticks (EV-0031).
	var lumps *core.PendingAction
	hunter.AspectOfTheViperAura = hunter.applySharedAspectConfig(hunter.RegisterAura(core.Aura{
		Label:    "Aspect of the Viper",
		ActionID: actionID,
		OnGain: func(_ *core.Aura, sim *core.Simulation) {
			lumps = core.StartPeriodicAction(sim, core.PeriodicActionOptions{
				Period:   time.Second * 5,
				Priority: core.ActionPriorityRegen,
				OnAction: hunter.aspectOfTheViperLump,
			})
		},
		OnExpire: func(_ *core.Aura, sim *core.Simulation) {
			lumps.Cancel(sim)
		},
	}))

	hunter.AspectOfTheViper = hunter.RegisterSpell(core.SpellConfig{
		ActionID:       actionID,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ClassSpellMask: HunterSpellAspectOfTheViper,
		Flags:          core.SpellFlagAPL,

		ManaCost: core.ManaCostOptions{
			FlatCost: 40,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				// Aspect of the Viper has no generated row - it carries no "Rank N" subtext, so the
				// ladder discovery never sees it. See the not-generated list at the head of
				// spell_data_auto_gen.go.
				GCD: core.GCDDefault,
			},
			IgnoreHaste: true,
		},

		ApplyEffects: func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
			spell.RelatedSelfBuff.Activate(sim)
		},

		RelatedSelfBuff: hunter.AspectOfTheViperAura,
	})
}

func (hunter *Hunter) registerAspects() {
	hunter.registerAspectOfTheHawkSpell()
	hunter.registerAspectOfTheViper()
}

func (hunter *Hunter) applySharedAspectConfig(aura *core.Aura) *core.Aura {
	aura.Duration = core.NeverExpires
	aura.NewExclusiveEffect("Aspect", true, core.ExclusiveEffect{})
	return aura
}

// One lump of Aspect of the Viper's mana, more the lower the mana is at the lump.
func (hunter *Hunter) aspectOfTheViperLump(sim *core.Simulation) {
	// https://wowpedia.fandom.com/wiki/Aspect_of_the_Viper?oldid=1458832
	currentMana := hunter.CurrentManaPercent()
	if currentMana >= 100 {
		return
	}

	percentMana := math.Max(0.2, math.Min(0.9, currentMana))
	scaling := 22.0/35.0*(0.9-percentMana) + 0.11
	if hunter.GronnStalker2PcAura.IsActive() {
		scaling += 0.05
	}

	bonusPer5Seconds := hunter.GetStat(stats.Intellect)*scaling + 0.35*70
	hunter.AddMana(sim, bonusPer5Seconds, hunter.AspectOfTheViper.Cost.ResourceCostImpl.(*core.ManaCost).ResourceMetrics)
}
