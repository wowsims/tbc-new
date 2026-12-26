package feralbear

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Leader of the Pack holds the idol's 20 crit rating while the idol is worn, or while another druid's idol gives it.
func TestRavenGoddessFollowsTheItemSwap(t *testing.T) {
	const ravenGoddess, ursoc = 32387, 27744
	idol := func(id int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for slot := range items {
			items[slot] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotRanged].Id = id
		return items
	}
	regular, improved := proto.TristateEffect_TristateEffectRegular, proto.TristateEffect_TristateEffectImproved

	for _, c := range []struct {
		name                          string
		worn, swapped                 int32
		fromOthers                    proto.TristateEffect
		wantAtStart, wantAfterTheSwap float64
	}{
		{"worn at the start", ravenGoddess, ursoc, regular, 20, 0},
		{"in the swap set", ursoc, ravenGoddess, regular, 0, 20},
		{"in both sets", ravenGoddess, ravenGoddess, regular, 20, 20},
		{"worn at the start, another druid has one", ravenGoddess, ursoc, improved, 20, 20},
		{"in the swap set, another druid has one", ursoc, ravenGoddess, improved, 20, 20},
	} {
		t.Run(c.name, func(t *testing.T) {
			raid := core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassDruid, Race: proto.Race_RaceNightElf, Spec: DefaultSpecOptions,
				TalentsString: DefaultTalents, Equipment: &proto.EquipmentSpec{Items: idol(c.worn)},
				EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: idol(c.swapped)},
				Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, &proto.PartyBuffs{LeaderOfThePack: c.fromOthers}, nil, nil)
			sim := core.NewSim(&proto.RaidSimRequest{
				Raid:       raid,
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			sim.Reset()
			bear := sim.Raid.Parties[0].Players[0].GetCharacter()

			check := func(step string, want float64) {
				t.Helper()
				if got := bear.GetStat(stats.MeleeCritRating); !core.WithinToleranceFloat64(want, got, 1e-9) {
					t.Errorf("%s: %v crit rating, want %v", step, got, want)
				}
			}
			check("at the start", c.wantAtStart)
			bear.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			check("swapped", c.wantAfterTheSwap)
			bear.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			check("swapped back", c.wantAtStart)
			bear.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			sim.Cleanup()
			sim.Reset()
			check("next iteration", c.wantAtStart)
		})
	}
}
