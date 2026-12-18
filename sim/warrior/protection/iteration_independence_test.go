package protection

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func iterationIndependenceRequest(seed int64, iterations int32) *proto.RaidSimRequest {
	player := core.WithSpec(&proto.Player{
		Class:           proto.Class_ClassWarrior,
		Race:            proto.Race_RaceOrc,
		Equipment:       core.GetGearSet("../../../ui/specs/warrior/protection/gear_sets", "p1_bis").GearSet,
		Rotation:        core.GetAplRotation("../../../ui/specs/warrior/protection/apls", "default").Rotation,
		TalentsString:   DefaultProtectionTalents,
		Profession1:     proto.Profession_Engineering,
		Buffs:           core.FullTankIndividualBuffs,
		HealingModel:    &proto.HealingModel{Hps: 1500, CadenceSeconds: 0.3, CadenceVariation: 0.64, AbsorbFrac: 0.015, BurstWindow: 6, InspirationUptime: 0.25},
		InFrontOfTarget: true,
		ReactionTimeMs:  100,
	}, DefaultOptions)
	raid := core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs)
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	return &proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: iterations, RandomSeed: seed, IsTest: true, SaveAllValues: true},
	}
}

// Guards that an iteration's threat does not depend on how many iterations ran before it: the rage and mana gain threat
// used to come from a run total minus the total at the iteration's start, which lost low bits once the total was large.
func TestThreatPerIterationIndependentOfEarlierIterations(t *testing.T) {
	const seed, n = 101, 150
	unsplit := core.RunRaidSim(iterationIndependenceRequest(seed, n)).RaidMetrics.Parties[0].Players[0].Threat.AllValues
	for i := 0; i < n; i++ {
		fresh := core.RunRaidSim(iterationIndependenceRequest(seed+int64(i), 1)).RaidMetrics.Parties[0].Players[0].Threat.AllValues[0]
		if unsplit[i] != fresh {
			t.Errorf("iteration %d threat = %v in a run of %d, %v in a run started at it", i, unsplit[i], n, fresh)
		}
	}
}
