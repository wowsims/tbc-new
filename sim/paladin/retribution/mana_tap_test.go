package retribution

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

var arcaneTorrentID = core.ActionID{SpellID: 28730}

// A Blood Elf without a rotation, at half mana, against a target with mana. The function casts Mana Tap until so many
// charges landed.
func newManaTapFight(t *testing.T) (*core.Simulation, *core.Character, func(charges int)) {
	target := core.NewDefaultTarget()
	target.UnitClass = proto.Class_ClassPaladin
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassPaladin, Race: proto.Race_RaceBloodElf, Spec: retributionSuite().SpecOptions.SpecOptions.(*proto.Player_RetributionPaladin),
			Equipment: &proto.EquipmentSpec{}, Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 3600, Targets: []*proto.Target{target}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()

	paladin := sim.Raid.Parties[0].Players[0].GetCharacter()
	paladin.SpendMana(sim, paladin.MaxMana()/2, paladin.NewManaMetrics(core.ActionID{SpellID: 1}))

	manaTap := paladin.GetSpell(core.ActionID{SpellID: 28734})
	if manaTap == nil {
		t.Fatal("a Blood Elf has no Mana Tap")
	}
	metrics := &manaTap.SpellMetrics[paladin.CurrentTarget.UnitIndex]
	return sim, paladin, func(charges int) {
		for want := metrics.Hits + int32(charges); metrics.Hits < want; {
			before := manaTap.RelatedSelfBuff.GetStacks()
			paladin.GCD.Reset()
			manaTap.CD.Reset()
			misses := metrics.Misses
			if !manaTap.Cast(sim, paladin.CurrentTarget) {
				t.Fatal("Mana Tap cannot be cast")
			}
			if metrics.Misses > misses && manaTap.RelatedSelfBuff.GetStacks() != before {
				t.Fatal("a resisted Mana Tap gives a charge")
			}
		}
	}
}

// 10 mana plus 2.16 a level for each charge, three at most, and all of them are used up.
func TestArcaneTorrentGivesManaPerManaTap(t *testing.T) {
	sim, paladin, tap := newManaTapFight(t)
	torrent := paladin.GetSpell(arcaneTorrentID)

	for taps, want := range []float64{0, 161.2, 322.4, 483.6, 483.6} {
		tap(taps)
		paladin.GCD.Reset()
		torrent.CD.Reset()
		before := paladin.CurrentMana()
		if !torrent.Cast(sim, paladin.CurrentTarget) {
			t.Fatalf("%d taps: Arcane Torrent cannot be cast", taps)
		}
		if got := paladin.CurrentMana() - before; !core.WithinToleranceFloat64(want, got, 1e-6) {
			t.Errorf("%d taps give %.1f mana, want %.1f", taps, got, want)
		}
	}
}

func TestManaTapNeedsATargetWithMana(t *testing.T) {
	sim, paladin, _ := newManaTapFight(t)
	manaTap := paladin.GetSpell(core.ActionID{SpellID: 28734})

	paladin.CurrentTarget.CreatureMana = false
	if manaTap.CanCast(sim, paladin.CurrentTarget) || manaTap.Cast(sim, paladin.CurrentTarget) {
		t.Error("cast on a target without mana")
	}
	if !manaTap.CD.IsReady(sim) || !paladin.GCD.IsReady(sim) {
		t.Error("a Mana Tap that cannot be cast starts a cooldown")
	}
	paladin.CurrentTarget.CreatureMana = true
	if !manaTap.Cast(sim, paladin.CurrentTarget) {
		t.Error("not cast on a target with mana")
	}
}

// The automatic cooldowns cast Arcane Torrent only when it gives its mana.
func TestArcaneTorrentWaitsForManaTap(t *testing.T) {
	sim, paladin, tap := newManaTapFight(t)
	torrent := paladin.GetMajorCooldown(arcaneTorrentID)
	metrics := paladin.NewManaMetrics(core.ActionID{SpellID: 1})

	if torrent.TryActivate(sim, paladin) {
		t.Error("cast without a charge")
	}
	tap(1)
	paladin.GCD.Reset()
	half := paladin.CurrentMana()
	paladin.AddMana(sim, paladin.MaxMana(), metrics)
	if torrent.TryActivate(sim, paladin) {
		t.Error("cast at full mana")
	}
	paladin.SpendMana(sim, half, metrics)
	if !torrent.TryActivate(sim, paladin) {
		t.Error("not cast with a charge and mana missing")
	}
}

// Haste shortens the global cooldown of Arcane Torrent but not of Mana Tap.
func TestBloodElfRacialsUseTheGCD(t *testing.T) {
	sim, paladin, tap := newManaTapFight(t)
	paladin.MultiplyCastSpeed(sim, 1.5)

	tap(1)
	if got := paladin.GCD.TimeToReady(sim); got != 1500*time.Millisecond {
		t.Errorf("Mana Tap: %s, want 1.5s", got)
	}
	paladin.GCD.Reset()
	paladin.GetSpell(arcaneTorrentID).Cast(sim, paladin.CurrentTarget)
	if got := paladin.GCD.TimeToReady(sim); got != time.Second {
		t.Errorf("Arcane Torrent: %s, want 1s", got)
	}
}
