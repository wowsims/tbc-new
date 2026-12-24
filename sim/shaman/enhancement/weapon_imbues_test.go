package enhancement

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const (
	none        = proto.ShamanImbue_NoImbue
	windfury    = proto.ShamanImbue_WindfuryWeapon
	flametongue = proto.ShamanImbue_FlametongueWeapon
	frostbrand  = proto.ShamanImbue_FrostbrandWeapon
)

type imbues struct{ mainHand, offHand proto.ShamanImbue }

func newImbuedShaman(worn, swapped imbues, partyBuffs *proto.PartyBuffs) (*core.Simulation, *EnhancementShaman) {
	const dragonmaw, dragonstrike = 28438, 28439
	hands := func(weapon int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: weapon}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: weapon}
		return items
	}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
				ClassOptions: &proto.ShamanOptions{ImbueMh: worn.mainHand, ImbueMhSwap: swapped.mainHand},
				ImbueOh:      worn.offHand, ImbueOhSwap: swapped.offHand,
			}}},
			Equipment:      &proto.EquipmentSpec{Items: hands(dragonmaw)},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: hands(dragonstrike)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, partyBuffs, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*EnhancementShaman)
}

// Frostbrand Attack (25501) states 245 to 246 damage at level 70.
func TestFrostbrandDamage(t *testing.T) {
	sim, enh := newImbuedShaman(imbues{mainHand: frostbrand}, imbues{}, nil)
	attack := enh.GetSpell(core.ActionID{SpellID: 8033})
	target := sim.Encounter.ActiveTargetUnits[0]
	for range 200 {
		attack.Cast(sim, target)
	}

	metrics := attack.SpellMetrics[target.UnitIndex]
	hit := (metrics.TotalDamage - metrics.TotalCritDamage) / float64(metrics.Hits)
	if metrics.Hits == 0 || hit < 245 || hit > 246 {
		t.Errorf("%d hits of %v damage on average, want 245 to 246", metrics.Hits, hit)
	}
}

// A weapon holds one temporary enchant, so Windfury Totem works only while the main hand carries no imbue.
func TestMainHandImbueBlocksWindfuryTotem(t *testing.T) {
	for _, tc := range []struct {
		name          string
		worn, swapped imbues
		totem         [3]bool // At the start, after a swap and after the swap back.
	}{
		{"no imbue", imbues{}, imbues{}, [3]bool{true, true, true}},
		{"off hands", imbues{offHand: frostbrand}, imbues{offHand: windfury}, [3]bool{true, true, true}},
		{"Frostbrand, then none", imbues{mainHand: frostbrand}, imbues{}, [3]bool{false, true, false}},
		{"Frostbrand, then only on the off hand", imbues{frostbrand, frostbrand}, imbues{offHand: frostbrand}, [3]bool{false, true, false}},
		{"Windfury, then only on the off hand", imbues{windfury, windfury}, imbues{offHand: windfury}, [3]bool{false, true, false}},
		{"Flametongue, then only on the off hand", imbues{flametongue, flametongue}, imbues{offHand: flametongue}, [3]bool{false, true, false}},
		{"none, then Frostbrand", imbues{}, imbues{mainHand: frostbrand}, [3]bool{true, false, true}},
		{"none, then Windfury", imbues{}, imbues{mainHand: windfury}, [3]bool{true, false, true}},
		{"none, then Flametongue", imbues{}, imbues{mainHand: flametongue}, [3]bool{true, false, true}},
		{"Windfury, then Flametongue", imbues{mainHand: windfury}, imbues{mainHand: flametongue}, [3]bool{false, false, false}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, enh := newImbuedShaman(tc.worn, tc.swapped, &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular})
			totem := func() bool {
				enh.GetAura("Windfury Totem").Activate(sim) // The totem's next pulse.
				return enh.GetAura("Windfury Totem Trigger").IsActive()
			}
			var got [3]bool
			got[0] = totem()
			enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			got[1] = totem()
			enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			got[2] = totem()
			if got != tc.totem {
				t.Errorf("Windfury Totem active: %v, want %v", got, tc.totem)
			}
		})
	}
}
