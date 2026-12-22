package dps

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const rampage = 30033

// A Fury warrior with the Rampage talent, who only recasts it when it is about to run out.
func rampageRequest() *proto.RaidSimRequest {
	return &proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassWarrior,
				Race:          proto.Race_RaceOrc,
				TalentsString: "33005001302-050500055250120511151",
				Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet,
				Spec:          DefaultOptions,
				Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
					{"action": {
						"condition": {"cmp": {"op": "OpLe", "lhs": {"auraRemainingTime": {"auraId": {"spellId": 30033}}}, "rhs": {"const": {"val": "5s"}}}},
						"castSpell": {"spellId": {"spellId": 30033}}
					}}
				]}`),
			},
			nil, nil, nil,
		),
		Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: 10, RandomSeed: 101, IsTest: true},
	}
}

// Rampage has no cooldown, so a warrior who keeps recasting it has it up for most of the fight.
func TestRampageUptime(t *testing.T) {
	result := core.RunRaidSim(rampageRequest())
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}
	for _, aura := range result.RaidMetrics.Parties[0].Players[0].Auras {
		if aura.Id.GetSpellId() == rampage {
			uptime := aura.UptimeSecondsAvg / 180
			t.Logf("Rampage uptime %0.1f%%", uptime*100)
			if uptime < 0.9 {
				t.Errorf("Rampage is up %0.1f%% of the fight, want over 90%%", uptime*100)
			}
			return
		}
	}
	t.Fatal("no Rampage aura")
}

func TestRampageUsesGlobalCooldown(t *testing.T) {
	sim := core.NewSim(rampageRequest(), simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	target := sim.GetTargetUnitByIndex(0)
	spell := warrior.GetSpell(core.ActionID{SpellID: rampage})

	warrior.AddRage(sim, 100, warrior.RageRefundMetrics)
	warrior.OnSpellHitDealt(sim, warrior.AutoAttacks.MHAuto(), &core.SpellResult{Target: target, Outcome: core.OutcomeCrit})
	if !spell.Cast(sim, target) {
		t.Fatal("could not cast Rampage after a critical hit")
	}
	if gcd := warrior.GCD.TimeToReady(sim); gcd != 1500*time.Millisecond {
		t.Errorf("Rampage starts a global cooldown of %s, want 1.5s", gcd)
	}
}

// A crit late in one iteration must not let the next one open with Rampage.
func TestRampageNeedsACritInTheSameIteration(t *testing.T) {
	sim := core.NewSim(rampageRequest(), simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	target := sim.GetTargetUnitByIndex(0)

	warrior.OnSpellHitDealt(sim, warrior.AutoAttacks.MHAuto(), &core.SpellResult{Target: target, Outcome: core.OutcomeCrit})
	sim.Cleanup()
	sim.Reset()
	// The rage makes the rotation act, and it casts Rampage if it can.
	warrior.AddRage(sim, 100, warrior.RageRefundMetrics)
	if warrior.HasActiveAura("Rampage") {
		t.Error("Rampage was cast before the iteration's first critical hit")
	}
}
