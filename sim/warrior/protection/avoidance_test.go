package protection

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// The sheet shows the avoidance against an attacker of level 70. A boss of level 73 has 0.6% less of each. In the logs,
// warriors parry bosses on 170 of 1601 swings, 10.6%.
func TestABossMeetsTheAvoidanceOfTheSheet(t *testing.T) {
	player := &proto.Player{
		Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: DefaultOptions, TalentsString: DefaultProtectionTalents,
		Equipment: core.GetGearSet("../../../ui/specs/warrior/protection/gear_sets", "p1_bis").GearSet, Consumables: &proto.ConsumesSpec{}, Rotation: &proto.APLRotation{},
	}
	raid := core.SinglePlayerRaidProto(player, nil, nil, nil)
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	encounter := &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}}

	sheet := core.ComputeStats(&proto.ComputeStatsRequest{Raid: raid, Encounter: encounter}).RaidStats.Parties[0].Players[0].FinalStats.PseudoStats
	sim := core.NewSim(&proto.RaidSimRequest{Raid: raid, Encounter: encounter, SimOptions: &proto.SimOptions{RandomSeed: 100}}, simsignals.CreateSignals())
	sim.Reset()
	warrior, boss := sim.Raid.Parties[0].Players[0].GetCharacter(), sim.Encounter.ActiveTargetUnits[0]
	swing, table := boss.AutoAttacks.MHAuto(), boss.AttackTables[warrior.UnitIndex]

	for name, chance := range map[string][2]float64{
		"dodge": {warrior.GetTotalDodgeChanceAsDefender(swing, table), sheet[proto.PseudoStat_PseudoStatDodgePercent]},
		"parry": {warrior.GetTotalParryChanceAsDefender(swing, table), sheet[proto.PseudoStat_PseudoStatParryPercent]},
		"block": {warrior.GetTotalBlockChanceAsDefender(swing, table), sheet[proto.PseudoStat_PseudoStatBlockPercent]},
	} {
		if got, want := chance[0]*100, chance[1]-0.6; math.Abs(got-want) > 1e-6 {
			t.Errorf("%s is %.2f%% against a boss, want %.2f%%", name, got, want)
		}
	}
}
