package elemental

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Two totems that raise the same spells can be worn and in the swap set. Only the worn one counts.
func TestSwapBetweenTotemsOfTheSameKind(t *testing.T) {
	const lightningBolt, earthShock = 25449, 25454
	totem := func(id int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: id}
		return items
	}

	for _, tc := range []struct {
		name                   string
		worn, swap, spell      int32
		wornDamage, swapDamage float64
	}{
		{"Ancestral Guidance and the Void", 32330, 28248, lightningBolt, 85, 55},
		{"the Storm and Communal Lightning", 23199, 186071, lightningBolt, 33, 10},
		{"both Totems of Impact", 27984, 27947, earthShock, 46, 46},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim := core.NewSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: elementalOptions,
					Equipment:      &proto.EquipmentSpec{Items: totem(tc.worn)},
					EnableItemSwap: true,
					ItemSwap:       &proto.ItemSwap{Items: totem(tc.swap)},
					Rotation:       &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{RandomSeed: 100},
			}, simsignals.CreateSignals())
			sim.Reset()
			shaman := sim.Raid.Parties[0].Players[0].GetCharacter()
			spell := shaman.GetSpell(core.ActionID{SpellID: tc.spell})

			if got := spell.BonusBaseDamage; got != tc.wornDamage {
				t.Errorf("%v bonus damage from the worn totem, want %v", got, tc.wornDamage)
			}
			shaman.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			if got := spell.BonusBaseDamage; got != tc.swapDamage {
				t.Errorf("%v bonus damage after the swap, want %v", got, tc.swapDamage)
			}
		})
	}
}
