package balance

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func TestBalanceOfPowerSheetSpellHit(t *testing.T) {
	sheetSpellHit := func(talents string) float64 {
		player := core.WithSpec(
			&proto.Player{
				Class:         proto.Class_ClassDruid,
				Race:          proto.Race_RaceNightElf,
				Equipment:     &proto.EquipmentSpec{},
				TalentsString: talents,
			},
			&proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{
				Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}},
			}},
		)
		result := core.ComputeStats(&proto.ComputeStatsRequest{
			Raid: core.SinglePlayerRaidProto(player, nil, nil, nil),
		})
		return result.RaidStats.Parties[0].Players[0].FinalStats.PseudoStats[proto.PseudoStat_PseudoStatSpellHitPercent]
	}

	base := sheetSpellHit("")
	for points, want := range map[string]float64{"1": 2, "2": 4} {
		// Balance of Power is the 16th Balance talent.
		if got := sheetSpellHit("000000000000000"+points) - base; got != want {
			t.Errorf("%s points: sheet spell hit +%v, want +%v", points, got, want)
		}
	}
}

func moonkin(talents string) *proto.Player {
	return core.WithSpec(
		&proto.Player{
			Class:         proto.Class_ClassDruid,
			Race:          proto.Race_RaceNightElf,
			Equipment:     &proto.EquipmentSpec{},
			TalentsString: talents,
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		},
		&proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{
			Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}},
		}},
	)
}

func TestDreamstateReadsItsOwnRank(t *testing.T) {
	sheet := func(talents string) []float64 {
		return core.ComputeStats(&proto.ComputeStatsRequest{
			Raid: core.SinglePlayerRaidProto(moonkin(talents), nil, nil, nil),
		}).RaidStats.Parties[0].Players[0].FinalStats.Stats
	}

	base := sheet("")
	for points, share := range map[string]float64{"1": 0.04, "2": 0.07, "3": 0.1} {
		// Dreamstate is the 17th Balance talent.
		got := sheet("0000000000000000" + points)[stats.MP5] - base[stats.MP5]
		if want := base[stats.Intellect] * share; !core.WithinToleranceFloat64(want, got, 0.001) {
			t.Errorf("%s points: %0.3f mana per 5 sec, want %0.3f", points, got, want)
		}
	}
}

// Logged gains are 30% of the attack power at the swing: 297 gives 89, 900 gives 270. The Balance sim swings no
// weapon, so the test hands the talent its hits.
func TestElunesTouchReturnsAttackPower(t *testing.T) {
	player := moonkin("000000000000000001")
	player.Equipment = core.GetGearSet("../../../ui/specs/druid/balance/gear_sets", "p1_a").GearSet
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	druid := sim.Raid.Parties[0].Players[0].(*BalanceDruid)
	druid.SpendMana(sim, druid.CurrentMana()/2, druid.NewManaMetrics(core.ActionID{SpellID: 1}))
	druid.EnableAutoAttacks(druid, core.AutoAttackOptions{MainHand: druid.WeaponFromMainHand(), AutoSwingMelee: true})
	touch := druid.GetAura("Elune's Touch")
	*touch.Dpm = *druid.NewFixedProcChanceManager(1, core.ProcMaskMeleeWhiteHit)

	before := druid.CurrentMana()
	touch.OnSpellHitDealt(touch, sim, &core.Spell{ProcMask: core.ProcMaskMeleeMHAuto},
		&core.SpellResult{Target: druid.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
	core.StepFor(t, sim, core.SpellBatchWindow-sim.CurrentTime)
	if got, want := druid.CurrentMana()-before, druid.GetStat(stats.AttackPower)*0.3; !core.WithinToleranceFloat64(want, got, 0.001) {
		t.Errorf("a proc gave %0.2f mana, want %0.2f, 30%% of the attack power", got, want)
	}
}
