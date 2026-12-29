package paladin

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	// Tome of the Lightbringer
	// Your Judgement ability also increases your shield block value by 186 for 5 sec.
	core.NewItemEffect(32368, func(agent core.Agent) {
		paladin := agent.(PaladinAgent).GetPaladin()

		procAura := paladin.NewTemporaryStatsAura(
			"Bulwark of the Lightbringer",
			core.ActionID{SpellID: 41043},
			stats.Stats{stats.BlockValue: 186},
			time.Second*5)

		aura := paladin.MakeProcTriggerAura(core.ProcTrigger{
			Name:            "Tome of the Lightbringer",
			MetricsActionID: core.ActionID{SpellID: 41042},
			Callback:        core.CallbackOnCastComplete, // A resisted judgement gives it, too: 41 of 57 in logs.
			ClassSpellMask:  SpellMaskAllJudgements,

			Handler: func(sim *core.Simulation, _ *core.Spell, _ *core.SpellResult) {
				procAura.Activate(sim)
			},
		})

		paladin.ItemSwap.RegisterProc(32368, aura)
	})

	// Tome of Fiery Redemption
	core.NewItemEffect(30447, func(agent core.Agent) {
		paladin := agent.(PaladinAgent).GetPaladin()

		procAura := paladin.NewTemporaryStatsAura(
			"Blessing of Righteousness",
			core.ActionID{SpellID: 37198},
			stats.Stats{stats.SpellDamage: 290},
			time.Second*15)

		aura := paladin.MakeProcTriggerAura(core.ProcTrigger{
			Name:             "Tome of Fiery Redemption",
			CanProcFromProcs: true, // 37197 carries the bit.
			MetricsActionID:  core.ActionID{SpellID: 37197},
			Callback:         core.CallbackOnCastComplete,
			ClassSpellMask:   SpellMaskCanProcTome,
			ProcChance:       0.15,
			ICD:              time.Second * 45,

			ExtraCondition: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) bool {
				return sim.CurrentTime >= 0 &&
					!spell.SpellSchool.Matches(core.SpellSchoolPhysical) &&
					(!spell.Matches(SpellMaskAllSeals) || spell.Flags.Matches(core.SpellFlagAPL))
			},

			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				procAura.Activate(sim)
			},
		})

		paladin.ItemSwap.RegisterProc(30447, aura)
	})
}
