package retribution

import (
	"testing"

	"github.com/wowsims/tbc/sim/common" // imported to get item effects included.
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func init() {
	RegisterRetributionPaladin()
	common.RegisterAllEffects()
}

func TestRetribution(t *testing.T) {
	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{retributionSuite()}))
}

func BenchmarkRetribution(b *testing.B) {
	core.CharacterBenchmark(b, retributionSuite())
}

func retributionSuite() core.CharacterSuiteConfig {
	return core.CharacterSuiteConfig{
		Class:      proto.Class_ClassPaladin,
		Race:       proto.Race_RaceBloodElf,
		OtherRaces: []proto.Race{proto.Race_RaceHuman},
		SpecOptions: core.SpecOptionsCombo{Label: "Default", SpecOptions: &proto.Player_RetributionPaladin{
			RetributionPaladin: &proto.RetributionPaladin{
				Options: &proto.RetributionPaladin_Options{
					ClassOptions: &proto.PaladinOptions{},
				},
			},
		}},
		Consumables: DefaultConsumables,
		Profession1: proto.Profession_Engineering,
		Profession2: proto.Profession_Blacksmithing,
		GearSet:     core.GetGearSet("../../../ui/specs/paladin/retribution/gear_sets", "p1"),
		Talents:     "5-053201-0523005120033125331051",
		Rotation:    core.GetAplRotation("../../../ui/specs/paladin/retribution/apls", "default"),
		ItemFilter: core.ItemFilter{
			WeaponTypes: []proto.WeaponType{
				proto.WeaponType_WeaponTypePolearm,
				proto.WeaponType_WeaponTypeSword,
				proto.WeaponType_WeaponTypeAxe,
				proto.WeaponType_WeaponTypeMace,
			},
			ArmorType: proto.ArmorType_ArmorTypePlate,
			HandTypes: []proto.HandType{proto.HandType_HandTypeTwoHand},
			RangedWeaponTypes: []proto.RangedWeaponType{
				proto.RangedWeaponType_RangedWeaponTypeLibram,
			},
		},
	}
}

var DefaultConsumables = &proto.ConsumesSpec{
	OffensivePotId: 22838, // Haste Potion
	ConjuredId:     12662, // Demonic Rune
	FlaskId:        22854,
	FoodId:         27658,
	ExtraIds: []int32{
		27498, // Scroll of Agility V
		27503, // Scroll of Strength V
		23827, // Super Sapper Charge
		10646, // Goblin Sapper Charge
	},
	ExplosiveId: 23737, // Adamantite Grenade
}
