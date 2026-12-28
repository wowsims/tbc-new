package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

// A plain ring no gear set wears, given listeners that count the landed hits they hear by spell.
const listenerRing = 11934

var (
	listeners = map[string]core.ProcTrigger{
		"equip proc":          {ProcMask: core.ProcMaskMelee},                         // As Dragonspine Trophy.
		"can proc from procs": {ProcMask: core.ProcMaskMelee, CanProcFromProcs: true}, // As Flurry.
		"weapon proc":         {IsWeaponProc: true},                                   // As Mongoose.
	}
	heard = map[string]map[core.ActionID]int{}
)

func init() {
	core.AddEffectsToTest = false
	core.NewItemEffect(listenerRing, func(agent core.Agent) {
		for name, config := range listeners {
			counts := map[core.ActionID]int{}
			heard[name] = counts
			config.Name = "Triggered hits test - " + name
			config.Callback = core.CallbackOnSpellHitDealt
			config.Outcome = core.OutcomeLanded
			config.TriggerImmediately = true
			config.Handler = func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
				counts[spell.ActionID]++
			}
			agent.GetCharacter().MakeProcTriggerAura(config)
		}
	})
	core.AddEffectsToTest = true
}

func whirlwindRequest() *proto.RaidSimRequest {
	request := rampageRequest()
	player := request.Raid.Parties[0].Players[0]
	player.Equipment = googleProto.Clone(player.Equipment).(*proto.EquipmentSpec)
	player.Equipment.Items[proto.ItemSlot_ItemSlotFinger2] = &proto.ItemSpec{Id: listenerRing}
	player.Rotation = core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
		{"action": {"castSpell": {"spellId": {"spellId": 1680, "tag": 1}}}}
	]}`)
	return request
}

// Whirlwind's off-hand strike (44949) lacks Not a Proc: an equip proc hears only the main hand, Flurry and weapon procs both.
func TestWhirlwindOffHandHitIsAProc(t *testing.T) {
	result := core.RunRaidSim(whirlwindRequest())
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	for name := range listeners {
		mainHand, offHand := heard[name][core.ActionID{SpellID: 1680, Tag: 1}], heard[name][core.ActionID{SpellID: 1680, Tag: 2}]
		if mainHand == 0 || (offHand > 0) != (name != "equip proc") {
			t.Errorf("%s heard %d main-hand and %d off-hand hits of Whirlwind", name, mainHand, offHand)
		}
	}
}

// Overpower's window is no proc aura of the game files, so the off hand's proc flag leaves it alone.
func TestDodgedWhirlwindOffHandHitOpensOverpower(t *testing.T) {
	sim := core.NewSim(whirlwindRequest(), simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	offHand := warrior.GetSpell(core.ActionID{SpellID: 1680, Tag: 2})

	warrior.OnSpellHitDealt(sim, offHand, &core.SpellResult{Target: sim.GetTargetUnitByIndex(0), Outcome: core.OutcomeDodge})
	if !warrior.HasActiveAura("Overpower Aura") {
		t.Error("a dodged off-hand hit of Whirlwind did not open Overpower")
	}
}

// The off-hand strike's crit starts Flurry, and its hits spend none of the charges.
func TestWhirlwindOffHandHitStartsFlurry(t *testing.T) {
	sim := core.NewSim(whirlwindRequest(), simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	offHand := warrior.GetSpell(core.ActionID{SpellID: 1680, Tag: 2})
	flurry := warrior.GetAura("Flurry")

	for _, outcome := range []core.HitOutcome{core.OutcomeCrit, core.OutcomeHit} {
		warrior.OnSpellHitDealt(sim, offHand, &core.SpellResult{Target: sim.GetTargetUnitByIndex(0), Outcome: outcome})
		if stacks := flurry.GetStacks(); stacks != 3 {
			t.Errorf("Flurry has %d charges after an off-hand %s of Whirlwind, want 3", stacks, outcome)
		}
	}
}
