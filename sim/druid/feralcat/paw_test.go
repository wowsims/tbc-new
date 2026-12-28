package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Both forms hit with the same paw whatever the druid holds, also after a weapon swap in the form. A stone adds its 12
// damage to every swing, an enchant for weapon damage adds nothing (EV-0044).
func TestPawDamage(t *testing.T) {
	const pillarOfFerocity, stormherald, dagger = 30883, 28442, 28768
	const sharpeningStone, weightstone = 29453, 34340
	const greaterImpact = 963

	for _, tc := range []struct {
		name                   string
		weapon, enchant, stone int32
		stoneDamage            float64
	}{
		{"no weapon", 0, 0, 0, 0},
		{"Weightstone without a weapon", 0, 0, weightstone, 0},
		{"feral staff", pillarOfFerocity, 0, 0, 0},
		{"feral staff with a Weightstone", pillarOfFerocity, 0, weightstone, 12},
		{"two-handed mace", stormherald, 0, 0, 0},
		{"two-handed mace with a Weightstone", stormherald, 0, weightstone, 12},
		{"dagger with a Sharpening Stone", dagger, 0, sharpeningStone, 12},
		{"two-handed mace with Greater Impact", stormherald, greaterImpact, 0, 0},
		{"two-handed mace with Greater Impact and a Weightstone", stormherald, greaterImpact, weightstone, 12},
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
					Consumables: &proto.ConsumesSpec{MhImbueId: tc.stone},
					Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			sim.Reset()
			cat := sim.Raid.Parties[0].Players[0].(*FeralDruid)

			check := func(form string, swingSpeed, wantMin, wantMax float64) {
				t.Helper()
				paw := cat.AutoAttacks.MH()
				if paw.SwingSpeed != swingSpeed {
					t.Errorf("%s: swing speed %v, want %v", form, paw.SwingSpeed, swingSpeed)
				}
				if !core.WithinToleranceFloat64(wantMin+tc.stoneDamage, paw.BaseDamageMin, 1e-9) || !core.WithinToleranceFloat64(wantMax+tc.stoneDamage, paw.BaseDamageMax, 1e-9) {
					t.Errorf("%s: %v to %v, want %v to %v", form, paw.BaseDamageMin, paw.BaseDamageMax, wantMin+tc.stoneDamage, wantMax+tc.stoneDamage)
				}
			}
			check("Cat Form", 1, 43.84, 65.76)
			cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			if held := cat.MainHand().ID; held != stormherald {
				t.Fatalf("holds %d after the swap, want %d", held, stormherald)
			}
			check("Cat Form after a swap", 1, 43.84, 65.76)
			cat.BearFormAura.Activate(sim)
			check("Dire Bear Form", 2.5, 109.6, 164.4)
			cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			check("Dire Bear Form after a swap", 2.5, 109.6, 164.4)
		})
	}
}
