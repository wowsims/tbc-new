package simsignals_test

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/warrior/dps"
)

func init() {
	dps.RegisterDpsWarrior()
	common.RegisterAllEffects()
}

// Reads progress to the final message, whose error has to be the abort. A run aborted whileRunning gets its abort at
// its first progress message, so its sim is under way.
func expectAbort(t *testing.T, progress chan *proto.ProgressMetrics, requestId string, whileRunning bool, final func(*proto.ProgressMetrics) (*proto.ErrorOutcome, bool)) {
	t.Helper()
	timeout := time.After(2 * time.Minute)
	for {
		select {
		case message := <-progress:
			if failed, done := final(message); done {
				if failed.GetType() != proto.ErrorOutcomeType_ErrorOutcomeAborted {
					t.Fatalf("the run ended with %v, where the abort was expected", failed)
				}
				return
			}
			if whileRunning {
				simsignals.AbortById(requestId)
			}
		case <-timeout:
			t.Fatal("the run sent no final result")
		}
	}
}

func raidFinal(message *proto.ProgressMetrics) (*proto.ErrorOutcome, bool) {
	return message.FinalRaidResult.GetError(), message.FinalRaidResult != nil
}

func weightsFinal(message *proto.ProgressMetrics) (*proto.ErrorOutcome, bool) {
	return message.FinalWeightResult.GetError(), message.FinalWeightResult != nil
}

// The counts are far above what a run finishes before its abort arrives.
func TestAbort(t *testing.T) {
	player := core.WithSpec(&proto.Player{
		Class:         proto.Class_ClassWarrior,
		Race:          proto.Race_RaceOrc,
		Equipment:     core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet,
		Rotation:      core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "fury").Rotation,
		TalentsString: "3500501130201-05050005505012050115",
		Buffs:         core.FullIndividualBuffs,
	}, &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{
		Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{
			DefaultShout:  proto.WarriorShout_WarriorShoutBattle,
			DefaultStance: proto.WarriorStance_WarriorStanceBerserker,
		}},
	}})

	rsr := &proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs),
		Encounter: &proto.Encounter{
			Duration: 180,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: &proto.SimOptions{
			Iterations: 10000000,
			IsTest:     true,
			RandomSeed: 123,
		},
	}

	t.Run("RunRaidSimAsync", func(t *testing.T) {
		progress := make(chan *proto.ProgressMetrics, 10)
		reqId := "uniqueidlol"
		core.RunRaidSimAsync(rsr, progress, reqId)
		simsignals.AbortById(reqId)
		simsignals.AbortById(reqId)
		simsignals.AbortById(reqId)
		expectAbort(t, progress, reqId, false, raidFinal)
	})

	t.Run("RunRaidSimConcurrentAsync", func(t *testing.T) {
		reqId := "qwer"
		progress := make(chan *proto.ProgressMetrics, 10)
		core.RunRaidSimConcurrentAsync(rsr, progress, reqId)
		simsignals.AbortById(reqId)
		expectAbort(t, progress, reqId, false, raidFinal)
	})

	t.Run("RunRaidSimConcurrentAsync-Delayed", func(t *testing.T) {
		reqId := "asdf"
		progress := make(chan *proto.ProgressMetrics, 10)
		core.RunRaidSimConcurrentAsync(rsr, progress, reqId)
		expectAbort(t, progress, reqId, true, raidFinal)
	})

	t.Run("StatWeightsAsync", func(t *testing.T) {
		swr := &proto.StatWeightsRequest{
			Player:     player,
			RaidBuffs:  core.FullRaidBuffs,
			PartyBuffs: core.FullPartyBuffs,
			Debuffs:    core.FullDebuffs,
			Encounter:  core.MakeSingleTargetEncounter(0),
			SimOptions: &proto.SimOptions{
				Iterations: 10000000,
				IsTest:     true,
				RandomSeed: 101,
			},

			StatsToWeigh: []proto.Stat{
				proto.Stat_StatAgility,
				proto.Stat_StatAttackPower,
				proto.Stat_StatMeleeHitRating,
				proto.Stat_StatExpertiseRating,
			},
			EpReferenceStat:  proto.Stat_StatAttackPower,
			HpsReferenceStat: proto.Stat_StatAttackPower.Enum(),
		}

		reqId := "asdfstats"
		progress := make(chan *proto.ProgressMetrics, 10)
		core.StatWeightsAsync(swr, progress, reqId)
		expectAbort(t, progress, reqId, true, weightsFinal)
	})
}
