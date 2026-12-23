package hunter

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Every ranged weapon an item swap puts on shoots with the ammo's 43 damage per second, but for Thori'dal, which needs none.
func TestAmmoWithAnItemSwap(t *testing.T) {
	type bow struct {
		id              int32
		min, max, speed float64
		noAmmo          bool
	}
	sunfuryBow := bow{id: 28772, min: 169, max: 314, speed: 2.9}
	serpentSpineLongbow := bow{id: 30105, min: 217, max: 327, speed: 3}
	thoridal := bow{id: ThoridalTheStarsFuryItemID, min: 356, max: 524, speed: 2.7, noAmmo: true}

	equip := func(ranged bow) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: ranged.id}
		return items
	}

	for _, tc := range []struct {
		name          string
		worn, swapped bow
	}{
		{"two bows", sunfuryBow, serpentSpineLongbow},
		{"to Thori'dal", sunfuryBow, thoridal},
		{"from Thori'dal", thoridal, sunfuryBow},
	} {
		for _, prepull := range []bool{false, true} {
			sim := core.NewSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(&proto.Player{
					Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
					Equipment:      &proto.EquipmentSpec{Items: equip(tc.worn)},
					EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: equip(tc.swapped)},
					Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
				}, nil, nil, nil),
				Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
				SimOptions: &proto.SimOptions{Iterations: 1},
			}, simsignals.CreateSignals())
			hunter := sim.Raid.Parties[0].Players[0].(*Hunter)
			check := func(when string, want bow) {
				t.Helper()
				ammo := core.TernaryFloat64(want.noAmmo, 0, 43*want.speed)
				got := hunter.AutoAttacks.Ranged()
				if !core.WithinToleranceFloat64(ammo, hunter.AmmoDamageBonus, 1e-9) {
					t.Errorf("%s, prepull %v, %s: the ammo adds %v, want %v", tc.name, prepull, when, hunter.AmmoDamageBonus, ammo)
				}
				if !core.WithinToleranceFloat64(want.min+ammo, got.BaseDamageMin, 1e-9) || !core.WithinToleranceFloat64(want.max+ammo, got.BaseDamageMax, 1e-9) {
					t.Errorf("%s, prepull %v, %s: %v to %v, want %v to %v", tc.name, prepull, when, got.BaseDamageMin, got.BaseDamageMax, want.min+ammo, want.max+ammo)
				}
			}

			sim.Reset()
			if prepull {
				sim.CurrentTime = -5 * time.Second
			}
			check("iteration start", tc.worn)
			hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			check("swapped", tc.swapped)
			hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			check("swapped back", tc.worn)
		}
	}
}
