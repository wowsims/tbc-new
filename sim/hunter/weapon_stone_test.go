package hunter

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A Sharpening Stone's 14 crit rating is for melee attacks alone. A Weightstone's counts for ranged attacks too.
func TestWeaponStoneCrit(t *testing.T) {
	const sharpeningStone, weightstone = 29453, 34340
	crit := func(mainHandStone, offHandStone int32) (melee, ranged float64) {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
				Equipment:   &proto.EquipmentSpec{},
				Consumables: &proto.ConsumesSpec{MhImbueId: mainHandStone, OhImbueId: offHandStone},
				Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1},
		}, simsignals.CreateSignals())
		sim.Reset()
		hunter := sim.Raid.Parties[0].Players[0].(*Hunter)
		melee = hunter.GetStat(stats.PhysicalCritPercent)
		return melee, melee + hunter.GetStat(stats.RangedCritPercent)
	}

	bareMelee, bareRanged := crit(0, 0)
	const stone = 14 / core.PhysicalCritRatingPerCritPercent
	for _, tc := range []struct {
		name                        string
		mainHandStone, offHandStone int32
		wantMelee, wantRanged       float64
	}{
		{"Sharpening Stone", sharpeningStone, 0, stone, 0},
		{"Weightstone", weightstone, 0, stone, stone},
		{"two Weightstones", weightstone, weightstone, 2 * stone, 2 * stone},
		{"one of each", sharpeningStone, weightstone, 2 * stone, stone},
	} {
		melee, ranged := crit(tc.mainHandStone, tc.offHandStone)
		if melee, ranged := melee-bareMelee, ranged-bareRanged; !core.WithinToleranceFloat64(tc.wantMelee, melee, 1e-9) || !core.WithinToleranceFloat64(tc.wantRanged, ranged, 1e-9) {
			t.Errorf("%s: %v%% melee crit and %v%% ranged crit, want %v%% and %v%%", tc.name, melee, ranged, tc.wantMelee, tc.wantRanged)
		}
	}
}

// A stone adds its 12 damage to every weapon, and an item swap that builds the weapons anew keeps it, before the pull too.
func TestWeaponStonesWithAnItemSwap(t *testing.T) {
	const sharpeningStone, weightstone = 29453, 34340
	const slicer, cleaver, sunfuryBow = 28295, 28308, 28772
	const planarEdge, decapitator, serpentSpineLongbow = 28431, 28767, 30105

	equip := func(mainHand, offHand, ranged int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
		items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: ranged}
		return items
	}

	type damage struct{ mainHand, offHand, ranged float64 }
	// The least damage of the three weapons at the start of an iteration, after a swap and after the swap back.
	weaponDamage := func(mainHandStone, offHandStone int32, prepull bool) (steps [3]damage) {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
				Equipment:      &proto.EquipmentSpec{Items: equip(slicer, cleaver, sunfuryBow)},
				EnableItemSwap: true,
				ItemSwap:       &proto.ItemSwap{Items: equip(planarEdge, decapitator, serpentSpineLongbow)},
				Consumables:    &proto.ConsumesSpec{MhImbueId: mainHandStone, OhImbueId: offHandStone},
				Rotation:       &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1},
		}, simsignals.CreateSignals())
		hunter := sim.Raid.Parties[0].Players[0].(*Hunter)
		read := func(wantMainHand int32) damage {
			if held := hunter.MainHand().ID; held != wantMainHand {
				t.Fatalf("holds %d, want %d", held, wantMainHand)
			}
			return damage{hunter.AutoAttacks.MH().BaseDamageMin, hunter.AutoAttacks.OH().BaseDamageMin, hunter.AutoAttacks.Ranged().BaseDamageMin}
		}

		sim.Reset()
		if prepull {
			sim.CurrentTime = -5 * time.Second
		}
		steps[0] = read(slicer)
		hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
		steps[1] = read(planarEdge)
		hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
		steps[2] = read(slicer)
		return steps
	}

	for _, prepull := range []bool{false, true} {
		bare := weaponDamage(0, 0, prepull)
		for _, tc := range []struct {
			name                        string
			mainHandStone, offHandStone int32
			want                        float64
		}{
			{"stone on the main hand", sharpeningStone, 0, 12},
			{"stone on the off hand", 0, weightstone, 12},
			{"a stone on both hands", sharpeningStone, weightstone, 24},
		} {
			stoned := weaponDamage(tc.mainHandStone, tc.offHandStone, prepull)
			for i, step := range []string{"iteration start", "swapped", "swapped back"} {
				got := damage{stoned[i].mainHand - bare[i].mainHand, stoned[i].offHand - bare[i].offHand, stoned[i].ranged - bare[i].ranged}
				if want := (damage{tc.want, tc.want, tc.want}); got != want {
					t.Errorf("%s, prepull %v, %s: the stone adds %v to the main hand, off hand and ranged weapon, want %v", tc.name, prepull, step, got, want)
				}
			}
		}
	}
}
