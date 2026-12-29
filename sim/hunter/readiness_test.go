package hunter

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A hunter without a pet at the start of a fight against the given number of targets.
func newReadinessFight(talents string, targets int) (*core.Simulation, *Hunter) {
	encounter := &proto.Encounter{Duration: 60}
	for range targets {
		encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{
				ClassOptions: &proto.HunterOptions{PetType: proto.HunterOptions_PetNone},
			}}},
			TalentsString: talents,
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*Hunter)
}

const readinessTalents = "--00000000000000000000001"

// A hunter without a pet has no Kill Command for Readiness to look at or to reset.
func TestReadinessWithoutPet(t *testing.T) {
	sim, hunter := newReadinessFight(readinessTalents, 1)

	if hunter.Readiness.CanCast(sim, hunter.CurrentTarget) {
		t.Error("Readiness can be cast with nothing on cooldown")
	}
	hunter.RapidFire.CD.Use(sim)
	if !hunter.Readiness.CanCast(sim, hunter.CurrentTarget) {
		t.Fatal("Readiness cannot be cast with Rapid Fire on cooldown")
	}
	hunter.Readiness.Cast(sim, hunter.CurrentTarget)
	if !hunter.RapidFire.IsReady(sim) {
		t.Error("Readiness left Rapid Fire on cooldown")
	}
}

// Aimed Shot needs its talent, and Readiness resets it.
func TestReadinessResetsAimedShot(t *testing.T) {
	if _, hunter := newReadinessFight(readinessTalents, 1); hunter.AimedShot != nil {
		t.Error("a hunter without the talent has Aimed Shot")
	}
	sim, hunter := newReadinessFight("-0000001"+readinessTalents[1:], 1)
	hunter.AimedShot.CD.Use(sim)
	if !hunter.Readiness.CanCast(sim, hunter.CurrentTarget) {
		t.Fatal("Readiness cannot be cast with Aimed Shot on cooldown")
	}
	hunter.Readiness.Cast(sim, hunter.CurrentTarget)
	if !hunter.AimedShot.IsReady(sim) {
		t.Error("Readiness left Aimed Shot on cooldown")
	}
}

// Multi-Shot hits three targets at most.
func TestMultiShotTargets(t *testing.T) {
	for targets, want := range map[int]int{1: 1, 2: 2, 3: 3, 6: 3} {
		sim, hunter := newReadinessFight("", targets)
		sim.PrePull()
		sim.Step()
		for range 50 {
			hunter.MultiShot.SkipCastAndApplyEffects(sim, hunter.CurrentTarget)
			for i, end := 0, sim.CurrentTime+100*time.Millisecond; i < 1000 && sim.CurrentTime < end; i++ {
				sim.Step()
			}
		}
		got := 0
		for _, metrics := range hunter.MultiShot.SpellMetrics {
			if metrics.Hits+metrics.Crits > 0 {
				got++
			}
		}
		if got != want {
			t.Errorf("%d targets: Multi-Shot hits %d, want %d", targets, got, want)
		}
	}
}
