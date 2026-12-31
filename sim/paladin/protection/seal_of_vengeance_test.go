package protection

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Every application of Holy Vengeance deals the full 150 damage over 15 sec plus its spell power
// share, so a tick at N stacks is N times a tick at one stack.
func TestHolyVengeanceTickScalesWithStacks(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassPaladin,
				Race:          proto.Race_RaceBloodElf,
				TalentsString: DefaultProtectionTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet,
				Spec:          DefaultOptions,
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	paladin := sim.Raid.Parties[0].Players[0].GetCharacter()
	dot := paladin.GetSpell(core.ActionID{SpellID: 31803}).Dot(sim.GetTargetUnitByIndex(0))

	dot.Apply(sim)
	dot.SetStacks(sim, 1)
	dot.TakeSnapshot(sim)
	oneStack := dot.SnapshotBaseDamage
	if oneStack <= 30 {
		t.Fatalf("one stack snapshots %0.3f, want more than the 30 base (the gear set has spell power)", oneStack)
	}

	for _, stacks := range []int32{2, 5} {
		dot.SetStacks(sim, stacks)
		dot.TakeSnapshot(sim)
		if want := oneStack * float64(stacks); !core.WithinToleranceFloat64(want, dot.SnapshotBaseDamage, 0.001) {
			t.Fatalf("%d stacks snapshot %0.3f, want %0.3f (%d x one stack)", stacks, dot.SnapshotBaseDamage, want, stacks)
		}
	}
}

// An application that lands is dealt like one that misses, so auras hear it and the log shows it.
func TestHolyVengeanceDealsLandedApplications(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassPaladin,
				Race:          proto.Race_RaceBloodElf,
				TalentsString: DefaultProtectionTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet,
				Spec:          DefaultOptions,
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	target := sim.GetTargetUnitByIndex(0)
	spell := sim.Raid.Parties[0].Players[0].GetCharacter().GetSpell(core.ActionID{SpellID: 31803})
	dot := spell.Dot(target)
	landed := int32(0)
	dot.OnSpellHitTaken = func(_ *core.Aura, _ *core.Simulation, dealt *core.Spell, result *core.SpellResult) {
		if dealt == spell && result.Landed() {
			landed++
		}
	}

	for range 10 {
		spell.SkipCastAndApplyEffects(sim, target)
	}
	if hits := spell.SpellMetrics[target.UnitIndex].Hits; hits == 0 || landed != hits {
		t.Errorf("%d of %d landed applications dealt", landed, hits)
	}
}

// 20 procs a minute with the weapon in hand, also after a swap to a slower one.
func TestSealOfVengeanceProcRateFollowsTheWeapon(t *testing.T) {
	const stormherald = 28442 // 3.8 speed

	gear := core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet
	swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range swap {
		swap[i] = &proto.ItemSpec{}
	}
	swap[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: stormherald}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassPaladin, Race: proto.Race_RaceBloodElf, Spec: DefaultOptions,
			TalentsString: DefaultProtectionTalents, Equipment: gear,
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: swap},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()

	paladin := sim.Raid.Parties[0].Players[0].GetCharacter()
	seal := paladin.GetAura("Seal of Vengeance" + paladin.Label)
	check := func(when string) {
		t.Helper()
		speed := paladin.AutoAttacks.MH().SwingSpeed
		if got, want := seal.Dpm.Chance(core.ProcMaskMeleeMHAuto, sim), 20*speed/60; !core.WithinToleranceFloat64(want, got, 0.0001) {
			t.Errorf("%s: %0.3f chance at %0.1f speed, want %0.3f", when, got, speed, want)
		}
	}
	check("first weapon")
	paladin.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	if speed := paladin.AutoAttacks.MH().SwingSpeed; speed != 3.8 {
		t.Fatalf("swings every %0.1f s after the swap, want 3.8", speed)
	}
	check("swapped")
}

// Judgement releases Seal of Vengeance on a target without Holy Vengeance too: it deals its spell power share, and each
// stack adds the same on top. In one logged fight a paladin's judgements are worth 100, 229, 489 and 748, in other fights
// also 359 and 618: 129.6 for each stack.
func TestJudgementOfVengeanceWithoutStacks(t *testing.T) {
	enemy := core.NewDefaultTarget()
	enemy.Level = core.CharacterLevel // No partial resists.
	damage := func(stacks int32) float64 {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassPaladin, Race: proto.Race_RaceBloodElf, Spec: DefaultOptions,
				Equipment: core.GetGearSet("../../../ui/specs/paladin/protection/gear_sets", "p2").GearSet,
				Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{enemy}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		}, simsignals.CreateSignals())
		sim.Reset()

		paladin := sim.Raid.Parties[0].Players[0].GetCharacter()
		paladin.AutoAttacks.CancelAutoSwing(sim)
		target := paladin.CurrentTarget
		if stacks > 0 {
			dot := paladin.GetSpell(core.ActionID{SpellID: 31803}).Dot(target)
			dot.Apply(sim)
			dot.SetStacks(sim, stacks)
		}
		judgementOfVengeance := paladin.GetSpell(core.ActionID{SpellID: 31804})
		judgementOfVengeance.BonusHitPercent, judgementOfVengeance.BonusCritPercent = 100, -100
		paladin.GetSpell(core.ActionID{SpellID: 31801}).Cast(sim, target)
		paladin.GetSpell(core.ActionID{SpellID: 20271}).Cast(sim, target)
		core.StepTo(sim, core.SpellBatchWindow+time.Millisecond)
		return judgementOfVengeance.SpellMetrics[target.UnitIndex].TotalDamage
	}

	none, one, five := damage(0), damage(1), damage(5)
	if none <= 0 {
		t.Fatalf("%.1f damage without stacks, want the spell power share", none)
	}
	if want := none + 5*(one-none); !core.WithinToleranceFloat64(want, five, 0.01) {
		t.Errorf("%.1f damage without stacks, %.1f with one, %.1f with five, want %.1f", none, one, five, want)
	}
}
