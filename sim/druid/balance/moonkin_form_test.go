package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Its passive (24905) gives 400% more armor from items, as Dire Bear Form's does, and attack power of 150% of the level.
func TestMoonkinFormStats(t *testing.T) {
	const thrallsResolve = 12544 // 150 bonus armor.
	player := moonkin("000000000000000001")
	player.Equipment = core.GetGearSet("../../../ui/specs/druid/balance/gear_sets", "p1_a").GearSet
	player.Equipment.Items[proto.ItemSlot_ItemSlotFinger1] = &proto.ItemSpec{Id: thrallsResolve}
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
	items := druid.Equipment.Stats(druid.Spec)
	if items[stats.BonusArmor] == 0 {
		t.Fatal("the gear has no bonus armor")
	}
	before := druid.GetStats()
	druid.MoonkinFormAura.Activate(sim)
	gain := druid.GetStats().Subtract(before)
	if want := 4 * (items[stats.Armor] + items[stats.BonusArmor]); !core.WithinToleranceFloat64(want, gain[stats.Armor], 0.01) {
		t.Errorf("Moonkin Form gives %.1f armor, want %.1f", gain[stats.Armor], want)
	}
	if got := gain[stats.AttackPower]; got != 105 {
		t.Errorf("Moonkin Form gives %v attack power, want 105", got)
	}

	druid.MoonkinFormAura.Deactivate(sim)
	if left := druid.GetStats().Subtract(before); !core.WithinToleranceFloat64(0, left[stats.Armor], 0.01) || left[stats.AttackPower] != 0 {
		t.Errorf("%.1f armor and %v attack power are left after the form", left[stats.Armor], left[stats.AttackPower])
	}
}
