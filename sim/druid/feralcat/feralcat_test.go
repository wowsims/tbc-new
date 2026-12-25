package feralcat

import (
	"testing"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func init() {
	RegisterFeralCatDruid()
	common.RegisterAllEffects()
}

func TestFeralCat(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{
		{
			Class:      proto.Class_ClassDruid,
			Race:       proto.Race_RaceNightElf,
			OtherRaces: []proto.Race{proto.Race_RaceTauren},

			GearSet: core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_6p"),
			OtherGearSets: []core.GearSetCombo{
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "pre_raid"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_bis_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_bis_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_alt_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_alt_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p2_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p2_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p2_alt_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p2_alt_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p3_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p3_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p4_6p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p4_9p"),
				core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p5"),
			},

			Talents: DefaultTalents,
			OtherTalentSets: []core.TalentsCombo{
				{Label: "Monocat", Talents: MonocatTalents},
			},

			SpecOptions: core.SpecOptionsCombo{Label: "Standard", SpecOptions: DefaultSpecOptions},

			Rotation: core.GetAplRotation("../../../ui/specs/druid/feralcat/apls", "default"),
			OtherRotations: []core.RotationCombo{
				{
					Label: "Simple",
					Rotation: &proto.APLRotation{
						Type: proto.APLRotation_TypeSimple,
					},
				},
			},

			Consumables: DefaultConsumables,

			Profession1: proto.Profession_Engineering,
			Profession2: proto.Profession_Enchanting,

			ItemFilter: core.ItemFilter{
				ArmorType: proto.ArmorType_ArmorTypeLeather,
				WeaponTypes: []proto.WeaponType{
					proto.WeaponType_WeaponTypeDagger,
					proto.WeaponType_WeaponTypeFist,
					proto.WeaponType_WeaponTypeMace,
					proto.WeaponType_WeaponTypeStaff,
				},
				RangedWeaponTypes: []proto.RangedWeaponType{
					proto.RangedWeaponType_RangedWeaponTypeIdol,
				},
			},

			EPReferenceStat: proto.Stat_StatAttackPower,
			StatsToWeigh: []proto.Stat{
				proto.Stat_StatAgility,
				proto.Stat_StatStrength,
				proto.Stat_StatAttackPower,
				proto.Stat_StatFeralAttackPower,
				proto.Stat_StatMeleeHitRating,
				proto.Stat_StatExpertiseRating,
				proto.Stat_StatMeleeCritRating,
				proto.Stat_StatMeleeHasteRating,
				proto.Stat_StatArmorPenetration,
			},
		},
	}))
}

func BenchmarkSimulate(b *testing.B) {
	rsr := &proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:         proto.Class_ClassDruid,
				Race:          proto.Race_RaceNightElf,
				TalentsString: DefaultTalents,
				Equipment:     core.GetGearSet("../../../ui/specs/druid/feralcat/gear_sets", "p1_realistic_6p").GearSet,
				Consumables:   DefaultConsumables,
				Spec:          DefaultSpecOptions,
				Rotation: &proto.APLRotation{
					Type: proto.APLRotation_TypeSimple,
				},
			},
			nil, nil, nil,
		),
		Encounter: &proto.Encounter{
			Duration: 300,
			Targets:  []*proto.Target{core.NewDefaultTarget()},
		},
		SimOptions: core.AverageDefaultSimTestOptions,
	}

	core.RaidBenchmark(b, rsr)
}

const DefaultTalents = "-503032132322105301251-05503301"
const MonocatTalents = "-553002132322105301051-05503301"

var DefaultSpecOptions = &proto.Player_FeralCatDruid{
	FeralCatDruid: &proto.FeralCatDruid{
		Rotation: &proto.FeralCatDruid_Rotation{
			FinishingMove:      proto.FeralCatDruid_Rotation_Rip,
			Biteweave:          true,
			RipMinComboPoints:  5,
			BiteMinComboPoints: 5,
			MangleTrick:        true,
			MaintainFaerieFire: false,
		},
		Options: &proto.FeralCatDruid_Options{},
	},
}

var DefaultConsumables = &proto.ConsumesSpec{
	OffensivePotId:   22838, // Haste Potion
	ConjuredId:       12662, // Demonic Rune
	BattleElixirId:   22831, // Elixir of Major Agility
	GuardianElixirId: 32067, // Elixir of Draenic Wisdom
	FoodId:           27664, // Grilled Mudfish
	MhImbueId:        28421, // Adamantite Weightstone
	ExtraIds: []int32{
		27498, // Scroll of Agility V
		27503, // Scroll of Strength V
		23827, // Super Sapper Charge
		10646, // Goblin Sapper Charge
	},
}
