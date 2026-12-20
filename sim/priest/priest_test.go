package priest

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	RegisterPriest()
	common.RegisterAllEffects()
}

const defaultTalents = "500230013--503250510240103051451"

func TestShadowPriest(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{
		{
			Class:      proto.Class_ClassPriest,
			Race:       proto.Race_RaceTroll,
			OtherRaces: []proto.Race{proto.Race_RaceUndead, proto.Race_RaceDwarf},

			SpecOptions: core.SpecOptionsCombo{
				Label: "Shadow",
				SpecOptions: &proto.Player_DpsPriest{
					DpsPriest: &proto.DpsPriest{
						Options: &proto.DpsPriest_Options{
							ClassOptions: &proto.PriestOptions{
								// Begin the sim already in Shadowform so the opener
								// doesn't spend a GCD casting it.
								PreShadowform: true,
							},
						},
					},
				},
			},

			// Primary gear set — update path when higher phase sets are added.
			GearSet: core.GetGearSet("../../ui/specs/priest/dps/gear_sets", "pre_raid"),
			OtherGearSets: []core.GearSetCombo{
				core.GetGearSet("../../ui/specs/priest/dps/gear_sets", "p3"),
			},

			Talents: defaultTalents,

			// Primary rotation
			Rotation: core.GetAplRotation("../../ui/specs/priest/dps/apls", "default"),

			// Secondary rotation: casts every implemented spell
			OtherRotations: []core.RotationCombo{
				core.GetAplRotation("../../ui/specs/priest/dps/apls", "test"),
			},

			ItemFilter: core.ItemFilter{
				WeaponTypes: []proto.WeaponType{
					proto.WeaponType_WeaponTypeDagger,
					proto.WeaponType_WeaponTypeStaff,
					proto.WeaponType_WeaponTypeMace,
					proto.WeaponType_WeaponTypeOffHand,
				},
				ArmorType: proto.ArmorType_ArmorTypeCloth,
				RangedWeaponTypes: []proto.RangedWeaponType{
					proto.RangedWeaponType_RangedWeaponTypeWand,
				},
				// Blacklist melee enchants that appear on cloth-relevant slots but
				// are never used by casters.
				EnchantBlacklist: []int32{2673, 3225, 3273},
			},
		},
	}))
}

func newSpiritTapSim(t *testing.T, talents string, seed int64) (*core.Simulation, *Priest) {
	t.Helper()
	encounter := core.MakeSingleTargetEncounter(0)
	encounter.Targets = append(encounter.Targets, core.NewDefaultTarget())
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{Class: proto.Class_ClassPriest, Race: proto.Race_RaceTroll,
			Spec:      &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{ClassOptions: &proto.PriestOptions{}}}},
			Equipment: &proto.EquipmentSpec{}, TalentsString: talents}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{}),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{RandomSeed: seed},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(PriestAgent).GetPriest()
}

// Spirit Tap 5/5 comes with every death that is the priest's kill: twice the Spirit, and 50% more of the mana
// regeneration goes on while casting. A death with no kill credit grants nothing.
func TestSpiritTapComesWithACreditedKill(t *testing.T) {
	sim, priest := newSpiritTapSim(t, "--5", 1)
	if priest.Talents.SpiritTap != 5 {
		t.Fatalf("the talent string gives Spirit Tap %d, want 5", priest.Talents.SpiritTap)
	}
	dying := sim.Encounter.AllTargets[0]
	buff := priest.GetAura("Spirit Tap")
	spirit, casting := priest.GetStat(stats.Spirit), priest.PseudoStats.SpiritRegenRateCasting

	dying.Die(sim)
	if buff.IsActive() {
		t.Error("a death with no kill credit put up Spirit Tap")
	}

	dying.Enable(sim)
	dying.DieBy(sim, &priest.Unit)
	if !buff.IsActive() {
		t.Fatal("a credited kill did not put up Spirit Tap 5/5")
	}
	if got := priest.GetStat(stats.Spirit); math.Abs(got-2*spirit) > 1e-6 {
		t.Errorf("Spirit with Spirit Tap = %v, want twice %v", got, spirit)
	}
	if got := priest.PseudoStats.SpiritRegenRateCasting - casting; math.Abs(got-0.5) > 1e-9 {
		t.Errorf("Spirit Tap adds %v to the regeneration while casting, want 0.5", got)
	}
}

// Spirit Tap 1/5 comes with a credited kill at its rank's 20% chance.
func TestSpiritTapRollsItsRanksChance(t *testing.T) {
	sim, priest := newSpiritTapSim(t, "--1", 7)
	dying := sim.Encounter.AllTargets[0]
	buff := priest.GetAura("Spirit Tap")
	const kills = 2000
	procs := 0
	for range kills {
		dying.DieBy(sim, &priest.Unit)
		if buff.IsActive() {
			procs++
			buff.Deactivate(sim)
		}
		dying.Enable(sim)
	}
	if procs < kills*16/100 || procs > kills*24/100 {
		t.Errorf("Spirit Tap 1/5 came with %d of %d credited kills, want about 20%%", procs, kills)
	}
}
