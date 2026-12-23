package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Out of form a druid swings the weapon in hand, also right after a swap. In a form it keeps its paws.
func TestWeaponSwapOutOfForm(t *testing.T) {
	const dagger, stormherald = 28768, 28442

	gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range gear {
		gear[i], swap[i] = &proto.ItemSpec{}, &proto.ItemSpec{}
	}
	gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: dagger}
	swap[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: stormherald}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: DefaultSpecOptions,
			Equipment:      &proto.EquipmentSpec{Items: gear},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: swap},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	cat := sim.Raid.Parties[0].Players[0].(*FeralDruid)

	check := func(when string, held int32, swingSpeed float64) {
		t.Helper()
		if cat.MainHand().ID != held || cat.AutoAttacks.MH().SwingSpeed != swingSpeed {
			t.Errorf("%s: holds %d and swings every %v s, want %d and %v s", when, cat.MainHand().ID, cat.AutoAttacks.MH().SwingSpeed, held, swingSpeed)
		}
	}
	check("Cat Form", dagger, 1)
	cat.ClearForm(sim)
	check("out of form", dagger, 1.8)
	cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	check("swapped out of form", stormherald, 3.8)
	cat.CatFormAura.Activate(sim)
	check("back in Cat Form", stormherald, 1)
	cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
	check("swapped in Cat Form", dagger, 1)
	cat.ClearForm(sim)
	check("out of form again", dagger, 1.8)

	// An iteration that ends out of form in the swap set starts the next one in Cat Form with the first weapon.
	cat.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	check("swapped back out of form", stormherald, 3.8)
	sim.Cleanup()
	sim.Reset()
	check("next iteration", dagger, 1)
}
