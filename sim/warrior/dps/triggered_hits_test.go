package dps

import (
	"testing"
	"time"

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

// A white swing and Heroic Strike use a charge of Flurry whether they land or not, Cleave one per cast. Other abilities use none.
func TestFlurryCharges(t *testing.T) {
	sim, warrior := newTalentsFight("-0000000000000005", 28438, 28438)
	target := sim.Encounter.ActiveTargetUnits[0]
	flurry := warrior.GetAura("Flurry")

	for _, tc := range []struct {
		name     string
		spell    *core.Spell
		outcomes []core.HitOutcome
		want     int32
	}{
		{"a white hit", warrior.AutoAttacks.MHAuto(), []core.HitOutcome{core.OutcomeHit}, 2},
		{"a missed swing", warrior.AutoAttacks.MHAuto(), []core.HitOutcome{core.OutcomeMiss}, 2},
		{"a dodged swing", warrior.AutoAttacks.MHAuto(), []core.HitOutcome{core.OutcomeDodge}, 2},
		{"a parried Heroic Strike", warrior.GetSpell(core.ActionID{SpellID: 29707}), []core.HitOutcome{core.OutcomeParry}, 2},
		{"a Cleave on two targets", warrior.GetSpell(core.ActionID{SpellID: 25231}), []core.HitOutcome{core.OutcomeHit, core.OutcomeHit}, 2},
		{"a Cleave that crits first", warrior.GetSpell(core.ActionID{SpellID: 25231}), []core.HitOutcome{core.OutcomeCrit, core.OutcomeHit}, 3},
		{"a missed Hamstring", warrior.GetSpell(core.ActionID{SpellID: 25212}), []core.HitOutcome{core.OutcomeMiss}, 3},
	} {
		sim.CurrentTime += time.Second
		flurry.Activate(sim)
		flurry.SetStacks(sim, 3)
		for _, outcome := range tc.outcomes {
			warrior.OnSpellHitDealt(sim, tc.spell, &core.SpellResult{Target: target, Outcome: outcome})
		}
		if stacks := flurry.GetStacks(); stacks != tc.want {
			t.Errorf("Flurry has %d of 3 charges after %s, want %d", stacks, tc.name, tc.want)
		}
	}
}
