//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// An enchant's flat weapon damage raises both ends of the damage of the weapon it is on, and only that weapon's, also
// after the weapon was swapped out and back in.
func TestEnchantWeaponDamage(t *testing.T) {
	const slicer, bow = 28295, 28772
	hunter := &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}}

	type hand struct{ min, max float64 }
	for _, tc := range []struct {
		name                       string
		mhEnchant, ohEnchant       int32
		rangedEnchant              int32
		wantMH, wantOH, wantRanged hand
	}{
		{"none", 0, 0, 0, hand{189, 285}, hand{189, 285}, hand{169, 314}},
		{"Superior Striking on the off hand", 0, 1897, 0, hand{189, 285}, hand{194, 290}, hand{169, 314}},
		{"Major Striking on both hands", 963, 963, 0, hand{196, 292}, hand{196, 292}, hand{169, 314}},
		{"Khorium Scope", 0, 0, 2723, hand{189, 285}, hand{189, 285}, hand{181, 326}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			for i := range gear {
				gear[i], swap[i] = &proto.ItemSpec{}, &proto.ItemSpec{}
			}
			gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: slicer, Enchant: tc.mhEnchant}
			gear[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: slicer, Enchant: tc.ohEnchant}
			gear[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: bow, Enchant: tc.rangedEnchant}
			swap[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: slicer, Enchant: 1897}
			swap[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: slicer, Enchant: 963}
			swap[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: bow, Enchant: 2722}

			sim := core.NewSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: hunter,
					Equipment:      &proto.EquipmentSpec{Items: gear},
					EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: swap},
					Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			sim.Reset()
			character := sim.Raid.Parties[0].Players[0].GetCharacter()

			check := func(when string, wantMH, wantOH, wantRanged hand) {
				t.Helper()
				for _, w := range []struct {
					hand   string
					weapon *core.Weapon
					want   hand
				}{
					{"main hand", character.AutoAttacks.MH(), wantMH},
					{"off hand", character.AutoAttacks.OH(), wantOH},
					{"ranged", character.AutoAttacks.Ranged(), wantRanged},
				} {
					if got := (hand{w.weapon.BaseDamageMin, w.weapon.BaseDamageMax}); got != w.want {
						t.Errorf("%s: %s %v, want %v", when, w.hand, got, w.want)
					}
				}
			}
			check("at the start", tc.wantMH, tc.wantOH, tc.wantRanged)
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			check("swapped", hand{194, 290}, hand{196, 292}, hand{179, 324})
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			check("swapped back", tc.wantMH, tc.wantOH, tc.wantRanged)
		})
	}
}
