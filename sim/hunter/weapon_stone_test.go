package hunter

import (
	"math/rand/v2"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	sharpeningStone, weightstone           = 23529, 28421
	slicer, foolsBane, cleaver, sunfuryBow = 28295, 28657, 28308, 28772 // a sword, a mace, an axe and a bow
)

func weaponSlots(mainHand, offHand, ranged int32) []*proto.ItemSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
	items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
	items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: ranged}
	return items
}

// A hunter at the start of an iteration, with an item swap set if there is one.
func stoneTestHunter(worn, swapped []*proto.ItemSpec, consumables *proto.ConsumesSpec) (*core.Simulation, *Hunter) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
			Equipment:      &proto.EquipmentSpec{Items: worn},
			EnableItemSwap: swapped != nil, ItemSwap: &proto.ItemSwap{Items: swapped},
			Consumables: consumables,
			Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*Hunter)
}

// A Sharpening Stone's 14 crit rating is for melee attacks alone. A Weightstone's counts for ranged attacks too. Neither
// counts on a weapon it does not fit.
func TestWeaponStoneCrit(t *testing.T) {
	crit := func(mainHand, offHand, mainHandStone, offHandStone int32) (melee, ranged float64) {
		_, hunter := stoneTestHunter(weaponSlots(mainHand, offHand, 0), nil, &proto.ConsumesSpec{MhImbueId: mainHandStone, OhImbueId: offHandStone})
		sheet := hunter.GetPseudoStatsProto()
		return sheet[proto.PseudoStat_PseudoStatMeleeCritPercent], sheet[proto.PseudoStat_PseudoStatRangedCritPercent]
	}

	const stone = 14 / core.PhysicalCritRatingPerCritPercent
	for _, tc := range []struct {
		name                        string
		mainHand, offHand           int32
		mainHandStone, offHandStone int32
		wantMelee, wantRanged       float64
	}{
		{"Sharpening Stone", slicer, 0, sharpeningStone, 0, stone, 0},
		{"Weightstone", foolsBane, 0, weightstone, 0, stone, stone},
		{"two Weightstones", foolsBane, foolsBane, weightstone, weightstone, 2 * stone, 2 * stone},
		{"one of each", slicer, foolsBane, sharpeningStone, weightstone, 2 * stone, stone},
		{"Sharpening Stone on a mace", foolsBane, 0, sharpeningStone, 0, 0, 0},
		{"Weightstone on a sword", slicer, 0, weightstone, 0, 0, 0},
		{"Sharpening Stone on an empty off hand", slicer, 0, 0, sharpeningStone, 0, 0},
	} {
		bareMelee, bareRanged := crit(tc.mainHand, tc.offHand, 0, 0)
		melee, ranged := crit(tc.mainHand, tc.offHand, tc.mainHandStone, tc.offHandStone)
		if melee, ranged := melee-bareMelee, ranged-bareRanged; !core.WithinToleranceFloat64(tc.wantMelee, melee, 1e-9) || !core.WithinToleranceFloat64(tc.wantRanged, ranged, 1e-9) {
			t.Errorf("%s: %v%% melee crit and %v%% ranged crit, want %v%% and %v%%", tc.name, melee, ranged, tc.wantMelee, tc.wantRanged)
		}
	}
}

// A stone stays on its weapon. While that weapon is worn, its 12 damage counts for all three weapons and its crit for the
// hunter, and an item swap takes both away or brings the other set's.
func TestWeaponStonesWithAnItemSwap(t *testing.T) {
	both := weaponSlots(foolsBane, foolsBane, sunfuryBow)
	for _, tc := range []struct {
		name          string
		swapped       []*proto.ItemSpec
		consumables   *proto.ConsumesSpec
		worn, swapsTo float64 // The stones on the weapons worn in each set.
	}{
		{"on the main hand", both, &proto.ConsumesSpec{MhImbueId: sharpeningStone}, 1, 0},
		{"on both hands", both, &proto.ConsumesSpec{MhImbueId: sharpeningStone, OhImbueId: sharpeningStone}, 2, 0},
		{"on the swap set's main hand", both, &proto.ConsumesSpec{SwapMhImbueId: weightstone}, 0, 1},
		{"on both sets", both, &proto.ConsumesSpec{MhImbueId: sharpeningStone, SwapMhImbueId: weightstone, SwapOhImbueId: weightstone}, 1, 2},
		{"on a swap weapon it does not fit", both, &proto.ConsumesSpec{SwapMhImbueId: sharpeningStone}, 0, 0},
		{"on the off hand that a swap of the main hand keeps", weaponSlots(foolsBane, slicer, 0), &proto.ConsumesSpec{OhImbueId: sharpeningStone, SwapOhImbueId: sharpeningStone}, 1, 1},
		{"on the off hand that a two-hander takes away", weaponSlots(28442, 0, 0), &proto.ConsumesSpec{OhImbueId: sharpeningStone}, 1, 0},
	} {
		for _, prepull := range []bool{false, true} {
			bareSim, bare := stoneTestHunter(weaponSlots(slicer, cleaver, sunfuryBow), tc.swapped, &proto.ConsumesSpec{})
			sim, hunter := stoneTestHunter(weaponSlots(slicer, cleaver, sunfuryBow), tc.swapped, tc.consumables)
			if prepull {
				sim.CurrentTime = -5 * time.Second
			}
			check := func(step string, stones float64) {
				t.Helper()
				for hand, weapon := range map[string]*core.Weapon{"main hand": hunter.AutoAttacks.MH(), "off hand": hunter.AutoAttacks.OH(), "bow": hunter.AutoAttacks.Ranged()} {
					if weapon.StoneDamage != 12*stones {
						t.Errorf("%s, prepull %v, %s: the %s hits for %v more, want %v", tc.name, prepull, step, hand, weapon.StoneDamage, 12*stones)
					}
				}
				want := bare.GetStat(stats.MeleeCritRating) + 14*stones
				if got := hunter.GetStat(stats.MeleeCritRating); !core.WithinToleranceFloat64(want, got, 1e-9) {
					t.Errorf("%s, prepull %v, %s: %v crit rating, want %v", tc.name, prepull, step, got, want)
				}
			}

			swap := func(to proto.APLActionItemSwap_SwapSet) {
				hunter.ItemSwap.SwapItems(sim, to, false)
				bare.ItemSwap.SwapItems(bareSim, to, false)
			}

			check("iteration start", tc.worn)
			swap(proto.APLActionItemSwap_Swap1)
			check("swapped", tc.swapsTo)
			swap(proto.APLActionItemSwap_Main)
			check("swapped back", tc.worn)
			swap(proto.APLActionItemSwap_Swap1)
			for _, sim := range []*core.Simulation{sim, bareSim} {
				sim.Cleanup()
				sim.Reset()
			}
			check("next iteration", tc.worn)
		}
	}
}

// Whatever the swaps and iterations before, a weapon in hand is the one its item builds, with 12 damage for each stone worn.
func TestWeaponsStayWholeThroughSwaps(t *testing.T) {
	sim, hunter := stoneTestHunter(weaponSlots(slicer, cleaver, sunfuryBow), weaponSlots(foolsBane, 0, 0),
		&proto.ConsumesSpec{MhImbueId: sharpeningStone, OhImbueId: sharpeningStone, SwapMhImbueId: weightstone})
	random := rand.New(rand.NewPCG(1, 2))
	for step := range 200 {
		switch random.IntN(3) {
		case 0:
			hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
		case 1:
			hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
		case 2:
			sim.Cleanup()
			sim.Reset()
		}

		stones := 0.0
		for _, item := range []*core.Item{hunter.MainHand(), hunter.OffHand()} {
			if item.TempEnchant != 0 {
				stones++
			}
		}
		for i, pair := range [][2]core.Weapon{
			{*hunter.AutoAttacks.MH(), hunter.WeaponFromMainHand()},
			{*hunter.AutoAttacks.OH(), hunter.WeaponFromOffHand()},
			{*hunter.AutoAttacks.Ranged(), hunter.loadRangedWeapon()},
		} {
			got, want := pair[0], pair[1]
			want.StoneDamage = 12 * stones
			if got != want {
				t.Fatalf("step %d, weapon %d with %v stones worn: %+v, want %+v", step, i, stones, got, want)
			}
		}
	}
}
