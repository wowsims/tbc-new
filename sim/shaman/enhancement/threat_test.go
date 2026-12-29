package enhancement

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Elemental Precision lowers the threat of Fire, Frost and Nature spells, Spirit Weapons that of melee attacks.
func TestThreatTalentsPerSchool(t *testing.T) {
	const elementalPrecision, spiritWeapons = "000000000000003", "-0000000000001"
	for talents, want := range map[string]struct{ melee, spell float64 }{
		"":                 {1, 1},
		elementalPrecision: {1, 0.9},
		spiritWeapons:      {0.7, 1},
	} {
		sim := core.NewSim(&proto.RaidSimRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
				Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
					ClassOptions: &proto.ShamanOptions{},
				}}},
				TalentsString: talents,
				Equipment:     &proto.EquipmentSpec{},
				Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
			SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
		}, simsignals.CreateSignals())
		sim.Reset()

		shaman := sim.Raid.Parties[0].Players[0].(*EnhancementShaman)
		if got := shaman.AutoAttacks.MHAuto().ThreatMultiplier; !core.WithinToleranceFloat64(want.melee, got, 1e-9) {
			t.Errorf("talents %q: white swing threat x%v, want x%v", talents, got, want.melee)
		}
		if got := shaman.FlameShock.ThreatMultiplier; !core.WithinToleranceFloat64(want.spell, got, 1e-9) {
			t.Errorf("talents %q: Flame Shock threat x%v, want x%v", talents, got, want.spell)
		}
	}
}
