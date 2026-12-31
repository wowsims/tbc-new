package tbc

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Registers an item's proc listener under the name and the item's action, live while the item is worn. Two listeners
// on one item need a name each, since core folds a second one under the same label into the first.
func registerItemProc(character *core.Character, itemID int32, name string, trigger core.ProcTrigger) {
	trigger.Name = name
	trigger.ActionID = core.ActionID{ItemID: itemID}
	character.ItemSwap.RegisterProc(itemID, character.MakeProcTriggerAura(trigger))
}

// The item's use on a 2 minute cooldown, for survival: it waits until the wearer is below 40% health.
func registerSurvivalOnUse(character *core.Character, buff *core.StatBuffAura, config core.SpellConfig) *core.Spell {
	config.ProcMask = core.ProcMaskEmpty
	config.Cast.CD = core.Cooldown{
		Timer:    character.NewTimer(),
		Duration: time.Minute * 2,
	}
	spell := character.RegisterSpell(config)
	character.AddMajorCooldown(core.MajorCooldown{
		Spell:    spell,
		Type:     core.CooldownTypeSurvival,
		BuffAura: buff,
		ShouldActivate: func(_ *core.Simulation, character *core.Character) bool {
			return character.CurrentHealthPercent() < 0.4
		},
	})
	return spell
}

// An item whose aura is up from the start of the fight.
func permanentAura(newAura func(*core.Character) *core.Aura) core.ApplyEffect {
	return func(agent core.Agent) { core.MakePermanent(newAura(agent.GetCharacter())) }
}

// A set bonus that raises stats.
func statBonus(bonus stats.Stats) core.ApplySetBonus {
	return func(_ core.Agent, setBonusAura *core.Aura) { setBonusAura.AttachStatsBuff(bonus) }
}

// The same, named to the APL by its spell.
func exposedStatBonus(spellID int32, bonus stats.Stats) core.ApplySetBonus {
	return func(_ core.Agent, setBonusAura *core.Aura) {
		setBonusAura.AttachStatsBuff(bonus).ExposeToAPL(spellID)
	}
}
