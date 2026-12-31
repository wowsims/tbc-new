package dps

import (
	"github.com/wowsims/tbc/sim/common"
	_ "github.com/wowsims/tbc/sim/common" // imported to get item effects included.
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"

	"testing"
)

func init() {
	RegisterDpsWarrior()
	common.RegisterAllEffects()
}

func TestDpsWarrior(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{dpsWarriorSuite()}))
}

func BenchmarkDpsWarrior(b *testing.B) {
	fury := dpsWarriorSuite()
	arms := fury
	arms.GearSet = core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms")
	arms.Talents = DefaultArmsTalents
	arms.Rotation = core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "arms")

	b.Run("Fury", func(b *testing.B) { core.CharacterBenchmark(b, fury) })
	b.Run("Arms", func(b *testing.B) { core.CharacterBenchmark(b, arms) })
}

func dpsWarriorSuite() core.CharacterSuiteConfig {
	return core.CharacterSuiteConfig{
		Class:      proto.Class_ClassWarrior,
		Race:       proto.Race_RaceOrc,
		OtherRaces: []proto.Race{proto.Race_RaceHuman},
		GearSet:    core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury"),
		OtherGearSets: []core.GearSetCombo{
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p2_fury"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p2_arms"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p3_fury"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p3_arms"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p4_fury"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p4_arms"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p5_fury"),
			core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p5_arms"),
		},
		Talents: DefaultFuryTalents,
		OtherTalentSets: []core.TalentsCombo{
			{Label: "Arms", Talents: DefaultArmsTalents},
		},
		Consumables:      DefaultConsumables,
		SpecOptions:      core.SpecOptionsCombo{Label: "Fury", SpecOptions: DefaultOptions},
		StartingDistance: 25,
		Profession1:      proto.Profession_Engineering,
		Profession2:      proto.Profession_Blacksmithing,

		Rotation: core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "fury"),
		OtherRotations: []core.RotationCombo{
			core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "arms"),
		},

		ItemFilter: core.ItemFilter{
			ArmorType: proto.ArmorType_ArmorTypeLeather,
			WeaponTypes: []proto.WeaponType{
				proto.WeaponType_WeaponTypeFist,
				proto.WeaponType_WeaponTypeMace,
				proto.WeaponType_WeaponTypeSword,
				proto.WeaponType_WeaponTypeAxe,
			},
			HandTypes: []proto.HandType{
				proto.HandType_HandTypeMainHand,
				proto.HandType_HandTypeOffHand,
				proto.HandType_HandTypeOneHand,
				proto.HandType_HandTypeTwoHand,
			},
		},
	}
}

// Runs an orc Arms warrior in the P1 gear with no raid buffs. change edits the player first and sets the rotation.
func runArms(t *testing.T, encounter *proto.Encounter, iterations int32, change func(*proto.Player)) *proto.RaidSimResult {
	t.Helper()
	player := &proto.Player{
		Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, TalentsString: DefaultArmsTalents, Spec: DefaultOptions,
		Equipment: core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_arms").GearSet,
	}
	change(player)
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{Iterations: iterations, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}
	return result
}

var DefaultOptions = &proto.Player_DpsWarrior{
	DpsWarrior: &proto.DpsWarrior{
		Options: &proto.DpsWarrior_Options{
			ClassOptions: &proto.WarriorOptions{
				DefaultShout:  proto.WarriorShout_WarriorShoutBattle,
				DefaultStance: proto.WarriorStance_WarriorStanceBerserker,
			},
		},
	},
}

var DefaultFuryTalents = "3500501130201-05050005505012050115"
var DefaultArmsTalents = "32005011352010500221-0550000500521203"

var DefaultConsumables = &proto.ConsumesSpec{
	OffensivePotId: 22838, // Haste Potion
	ConjuredId:     22788, // Flame Cap
	FlaskId:        22854,
	FoodId:         27658,
	ExplosiveId:    23737, // Adamantite Grenade
	ExtraIds: []int32{
		27498, // Scroll of Agility V
		27503, // Scroll of Strength V
		23827, // Super Sapper Charge
	},
	OhImbueId: 23529, // Adamantite Sharpening Stone
}
