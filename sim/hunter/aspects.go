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
	hunter.AspectOfTheHawkAura = hunter.applySharedAspectConfig(hunter.RegisterAura(core.Aura{
		Label:      "Aspect of the Hawk",
		ActionID:   core.ActionID{SpellID: aspectOfTheHawkRank.SpellID},
		BuildPhase: core.CharacterBuildPhaseBase,
	}).AttachStatBuff(stats.RangedAttackPower, shared.SpellDataMin(aspectOfTheHawkRank.Direct)))

	hunter.AspectOfTheHawk = hunter.registerAspectSpell(hunter.AspectOfTheHawkAura, HunterSpellAspectOfTheHawk, aspectOfTheHawkRank.Cost, aspectOfTheHawkRank.GCD)
}

func (hunter *Hunter) registerAspectOfTheViper() {
	// Aspect of the Viper restores its mana in one lump every 5 s from its application, apart from the regen
	// ticks (EV-0031).
	var lumps *core.PendingAction
	hunter.AspectOfTheViperAura = hunter.applySharedAspectConfig(hunter.RegisterAura(core.Aura{
		Label:    "Aspect of the Viper",
		ActionID: core.ActionID{SpellID: 34074},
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

	// The cost and the global cooldown are written out: Aspect of the Viper has no generated row - it carries no
	// "Rank N" subtext, so the ladder discovery never sees it. See the not-generated list at the head of
	// spell_data_auto_gen.go.
	hunter.AspectOfTheViper = hunter.registerAspectSpell(hunter.AspectOfTheViperAura, HunterSpellAspectOfTheViper, 40, core.GCDDefault)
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

// The cast that puts an aspect up.
func (hunter *Hunter) registerAspectSpell(aura *core.Aura, classMask int64, cost int32, gcd time.Duration) *core.Spell {
	return hunter.RegisterSpell(core.SpellConfig{
		ActionID:       aura.ActionID,
		SpellSchool:    core.SpellSchoolNature,
		DefenseType:    core.DefenseTypeMagic,
		ClassSpellMask: classMask,
		Flags:          core.SpellFlagAPL,

		ManaCost: core.ManaCostOptions{
			FlatCost: cost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: gcd,
			},
			IgnoreHaste: true,
		},

		ApplyEffects:    aura.ActivateOnCast,
		RelatedSelfBuff: aura,
	})
}

// One lump of Aspect of the Viper's mana, more the lower the mana is at the lump.
func (hunter *Hunter) aspectOfTheViperLump(sim *core.Simulation) {
	// https://wowpedia.fandom.com/wiki/Aspect_of_the_Viper?oldid=1458832
	currentMana := hunter.CurrentManaPercent()

	percentMana := math.Max(0.2, math.Min(0.9, currentMana))
	scaling := 22.0/35.0*(0.9-percentMana) + 0.11
	if hunter.GronnStalker2PcAura.IsActive() {
		scaling += 0.05
	}

	bonusPer5Seconds := hunter.GetStat(stats.Intellect)*scaling + 0.35*70
	hunter.AddMana(sim, bonusPer5Seconds, hunter.AspectOfTheViper.Cost.ResourceCostImpl.(*core.ManaCost).ResourceMetrics)
}
