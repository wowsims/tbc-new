package hunter

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const sunfuryBowID, serpentSpineLongbowID = 28772, 30105

func rangedOnly(ranged int32) []*proto.ItemSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: ranged}
	return items
}

// A hunter that wears one ranged weapon and swaps to another one.
func swappingHunter(worn, swapped int32, talents string, quiver proto.HunterOptions_QuiverBonus) (*core.Simulation, *Hunter) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, TalentsString: talents,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{
				Ammo: proto.HunterOptions_AdamantiteStinger, QuiverBonus: quiver,
			}}}},
			Equipment:      &proto.EquipmentSpec{Items: rangedOnly(worn)},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: rangedOnly(swapped)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	return sim, sim.Raid.Parties[0].Players[0].(*Hunter)
}

// Hawk Eye's 6 yards belong to the hunter, so every ranged weapon an item swap puts on has them.
func TestHawkEyeWithAnItemSwap(t *testing.T) {
	sim, hunter := swappingHunter(sunfuryBowID, serpentSpineLongbowID, DefaultSVTalents, proto.HunterOptions_QuiverNone)
	want := HunterBaseMaxRange + 2*float64(hunter.Talents.HawkEye)
	if hunter.Talents.HawkEye == 0 {
		t.Fatal("the talents have no Hawk Eye")
	}
	check := func(when string) {
		t.Helper()
		if got := hunter.AutoAttacks.Ranged().MaxRange; got != want {
			t.Errorf("%s: Auto Shot reaches %v yards, want %v", when, got, want)
		}
	}

	sim.Reset()
	check("iteration start")
	hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	check("swapped")
	hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
	check("swapped back")
}

// Thori'dal brings its own 15% haste in place of the quiver's, and Auto Shot fires at the haste of the bow in hand.
func TestQuiverHasteWithAnItemSwap(t *testing.T) {
	speed := map[int32]float64{sunfuryBowID: 2.9, ThoridalTheStarsFuryItemID: 2.7}
	for _, tc := range []struct {
		name          string
		worn, swapped int32
	}{
		{"from Thori'dal", ThoridalTheStarsFuryItemID, sunfuryBowID},
		{"to Thori'dal", sunfuryBowID, ThoridalTheStarsFuryItemID},
	} {
		for quiver, haste := range map[proto.HunterOptions_QuiverBonus]float64{
			proto.HunterOptions_QuiverNone: 1, proto.HunterOptions_Speed10: 1.1, proto.HunterOptions_Speed15: 1.15,
		} {
			for _, at := range []time.Duration{-5 * time.Second, 0, 5 * time.Second} {
				sim, hunter := swappingHunter(tc.worn, tc.swapped, "", quiver)
				check := func(when string, held int32) {
					t.Helper()
					want := core.TernaryFloat64(held == ThoridalTheStarsFuryItemID, 1.15, haste)
					if got := hunter.TotalRangedHasteMultiplier(); !core.WithinToleranceFloat64(want, got, 1e-9) {
						t.Errorf("%s, %s, swap at %s, %s: ranged haste %v, want %v", tc.name, quiver, at, when, got, want)
					}
					if got, want := hunter.AutoAttacks.RangedSwingSpeed(), core.DurationFromSeconds(speed[held]/want); got != want {
						t.Errorf("%s, %s, swap at %s, %s: a shot every %s, want %s", tc.name, quiver, at, when, got, want)
					}
				}

				for range 2 {
					sim.Reset()
					check("iteration start", tc.worn)
					sim.CurrentTime = at
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
					check("swapped", tc.swapped)
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
					check("swapped back", tc.worn)
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
					sim.Cleanup()
				}
			}
		}
	}
}
