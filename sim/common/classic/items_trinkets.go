package tbc

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

func init() {
	// Hand Of Justice
	core.NewItemEffect(11815, func(agent core.Agent) {
		character := agent.GetCharacter()
		var handOfJusticeSpell *core.Spell

		// Every melee hit that is not a proc itself rolls, whatever the weapon: 331 procs on 29,621 hits without a sword in
		// TBC Anniversary logs.
		procTrigger := character.MakeProcTriggerAura(core.ProcTrigger{
			Name:               "Hand Of Justice",
			ProcMask:           core.ProcMaskMelee,
			ProcChance:         0.013333,
			ICD:                time.Second * 2,
			TriggerImmediately: true,
			Outcome:            core.OutcomeLanded,
			Callback:           core.CallbackOnSpellHitDealt,
			Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				character.AutoAttacks.MaybeReplaceMHSwing(sim, handOfJusticeSpell).Cast(sim, result.Target)
			},
		})

		procTrigger.ApplyOnInit(func(aura *core.Aura, sim *core.Simulation) {
			config := *character.AutoAttacks.MHConfig()
			config.ActionID = config.ActionID.WithTag(11815)
			config.Flags |= core.SpellFlagPassiveSpell
			handOfJusticeSpell = character.GetOrRegisterSpell(config)
		})

		character.ItemSwap.RegisterProc(11815, procTrigger)
	})

}
