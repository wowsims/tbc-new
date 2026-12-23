package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Both forms hit with the same paw whatever the druid holds, also after a weapon swap in the form. A stone adds its 12
// damage to every swing while its weapon is worn, an enchant for weapon damage adds nothing (EV-0044).
func TestPawDamage(t *testing.T) {
	const pillarOfFerocity, stormherald, dagger = 30883, 28442, 28768
	const sharpeningStone, weightstone = 29453, 34340
	const greaterImpact = 963

	for _, tc := range []struct {
		name                              string
		weapon, enchant, stone, swapStone int32
		stoneDamage, swapStoneDamage      float64
	}{
		{"no weapon", 0, 0, 0, 0, 0, 0},
		{"Weightstone without a weapon", 0, 0, weightstone, 0, 0, 0},
		{"no weapon, a Weightstone on the swap weapon", 0, 0, 0, weightstone, 0, 12},
		{"feral staff", pillarOfFerocity, 0, 0, 0, 0, 0},
		{"feral staff with a Weightstone", pillarOfFerocity, 0, weightstone, 0, 12, 0},
		{"two-handed mace", stormherald, 0, 0, 0, 0, 0},
		{"two-handed mace with a Weightstone", stormherald, 0, weightstone, weightstone, 12, 12},
		{"dagger with a Sharpening Stone", dagger, 0, sharpeningStone, 0, 12, 0},
		{"dagger with a Weightstone, which does not fit", dagger, 0, weightstone, 0, 0, 0},
		{"two-handed mace with Greater Impact", stormherald, greaterImpact, 0, 0, 0, 0},
		{"two-handed mace with Greater Impact and a Weightstone", stormherald, greaterImpact, weightstone, 0, 12, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
			for i := range gear {
				gear[i], swap[i] = &proto.ItemSpec{}, &proto.ItemSpec{}
			}
			gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: tc.weapon, Enchant: tc.enchant}
			swap[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: stormherald, Enchant: tc.enchant}

			sim := core.NewSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: DefaultSpecOptions,
					Equipment:      &proto.EquipmentSpec{Items: gear},
					EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: swap},
					Consumables: &proto.ConsumesSpec{MhImbueId: tc.stone, SwapMhImbueId: tc.swapStone},
					Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			sim.Reset()
			cat := sim.Raid.Parties[0].Players[0].(*FeralDruid)

			check := func(form string, swingSpeed, wantMin, wantMax, wantStone float64) {
				t.Helper()
				paw := cat.AutoAttacks.MH()
				if paw.SwingSpeed != swingSpeed {
					t.Errorf("%s: swing speed %v, want %v", form, paw.SwingSpeed, swingSpeed)
				}
				if !core.WithinToleranceFloat64(wantMin, paw.BaseDamageMin, 1e-9) || !core.WithinToleranceFloat64(wantMax, paw.BaseDamageMax, 1e-9) || paw.StoneDamage != wantStone {
					t.Errorf("%s: %v to %v and %v for the stone, want %v to %v and %v", form, paw.BaseDamageMin, paw.BaseDamageMax, paw.StoneDamage, wantMin, wantMax, wantStone)
				}
			}
			check("Cat Form", 1, 43.84, 65.76, tc.stoneDamage)
			cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			if held := cat.MainHand().ID; held != stormherald {
				t.Fatalf("holds %d after the swap, want %d", held, stormherald)
			}
			check("Cat Form after a swap", 1, 43.84, 65.76, tc.swapStoneDamage)
			cat.BearFormAura.Activate(sim)
			check("Dire Bear Form", 2.5, 109.6, 164.4, tc.swapStoneDamage)
			cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			check("Dire Bear Form after a swap", 2.5, 109.6, 164.4, tc.stoneDamage)
			cat.CatFormAura.Activate(sim)
			cat.TigersFuryAura.Activate(sim)
			check("Cat Form with Tiger's Fury", 1, 83.84, 105.76, tc.stoneDamage)
			cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			check("Cat Form with Tiger's Fury after a swap", 1, 83.84, 105.76, tc.swapStoneDamage)
			cat.TigersFuryAura.Deactivate(sim)
			check("Cat Form after Tiger's Fury", 1, 43.84, 65.76, tc.swapStoneDamage)
			sim.Cleanup()
			sim.Reset()
			check("next iteration", 1, 43.84, 65.76, tc.stoneDamage)
		})
	}
}
