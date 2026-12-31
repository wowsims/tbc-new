package druid

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
)

var insectSwarmRank = spellData.InsectSwarm.BySpellID(27013)
var insectSwarmTick = insectSwarmRank.Periodic.(shared.SpellDataPeriodic)

func (druid *Druid) registerInsectSwarmSpell() {
	druid.InsectSwarm = druid.RegisterSpell(Humanoid|Moonkin, core.SpellConfig{
		SpellID:        insectSwarmRank.SpellID,
		SpellSchool:    insectSwarmRank.SpellSchool,
		DefenseType:    insectSwarmRank.DefenseType,
		ProcMask:       core.ProcMaskSpellDamage,
		ClassSpellMask: DruidSpellInsectSwarm,
		Flags:          core.SpellFlagAPL | core.SpellFlagBinary,

		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		MaxRange:         insectSwarmRank.MaxRange,

		ManaCost: core.ManaCostOptions{
			FlatCost: insectSwarmRank.Cost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: insectSwarmRank.GCD,
			},
		},

		Dot: insectSwarmTick.DotConfig(core.Aura{Label: "Insect Swarm"}),

		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndApplyDot(sim, target, spell.OutcomeMagicHit)
		},
	})
}
