package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Four pieces of Nordrassil Regalia raise the Starfire of each druid whose Moonfire is on the target, and of no other.
func TestTwoDruidsWithNordrassilRegalia(t *testing.T) {
	regalia := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range regalia {
		regalia[i] = &proto.ItemSpec{}
	}
	for slot, id := range map[proto.ItemSlot]int32{
		proto.ItemSlot_ItemSlotChest: 30231, proto.ItemSlot_ItemSlotHands: 30232,
		proto.ItemSlot_ItemSlotHead: 30233, proto.ItemSlot_ItemSlotLegs: 30234,
	} {
		regalia[slot] = &proto.ItemSpec{Id: id}
	}
	player := func() *proto.Player {
		player := moonkin("00000001") // With Insect Swarm.
		player.Equipment = &proto.EquipmentSpec{Items: regalia}
		return player
	}
	raid := core.SinglePlayerRaidProto(player(), nil, nil, nil)
	raid.Parties[0].Players = append(raid.Parties[0].Players[:1], player())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()

	bonus := func(player int) float64 {
		druid := sim.Raid.Parties[0].Players[player].(*BalanceDruid)
		table := druid.AttackTables[druid.CurrentTarget.UnitIndex]
		if table.DamageDoneByCasterMultiplier == nil {
			return 1
		}
		return table.DamageDoneByCasterMultiplier(sim, druid.Starfire[0].Spell, table)
	}
	check := func(when string, first, second float64) {
		t.Helper()
		if bonus(0) != first || bonus(1) != second {
			t.Errorf("%s: Starfire deals %v and %v times the damage, want %v and %v", when, bonus(0), bonus(1), first, second)
		}
	}
	dot := func(player int) *core.Dot {
		druid := sim.Raid.Parties[0].Players[player].(*BalanceDruid)
		return druid.Moonfire.RelatedDotSpell.Dot(druid.CurrentTarget)
	}
	check("no Moonfire", 1, 1)
	dot(1).Apply(sim)
	check("the second druid's Moonfire", 1, 1.1)
	dot(0).Apply(sim)
	check("both Moonfires", 1.1, 1.1)
	dot(1).Deactivate(sim)
	check("the first druid's Moonfire", 1.1, 1)

	swarm := sim.Raid.Parties[0].Players[0].(*BalanceDruid).InsectSwarm.Dot(dot(0).Unit)
	swarm.Apply(sim)
	dot(0).Deactivate(sim)
	check("the first druid's Insect Swarm after their Moonfire", 1.1, 1)
	dot(0).Apply(sim)
	swarm.Deactivate(sim)
	check("the first druid's Moonfire after their Insect Swarm", 1.1, 1)
	dot(0).Deactivate(sim)
	check("neither", 1, 1)
}
