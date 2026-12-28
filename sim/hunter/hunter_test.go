package hunter

import (
	"github.com/wowsims/tbc/sim/common"
	_ "github.com/wowsims/tbc/sim/common" // imported to get item effects included.
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"

	"testing"
)

func init() {
	RegisterHunter()
	common.RegisterAllEffects()
}

func TestHunter(t *testing.T) {
	weaveRotation := core.GetAplRotation("../../ui/specs/hunter/dps/apls", "default")
	weaveRotation.Label = "weave"

	turretRotation := core.GetAplRotation("../../ui/specs/hunter/dps/apls", "default").Rotation
	turretRotation.ValueVariables[2] = &proto.APLValueVariable{
		Name: "Melee weave",
		Value: &proto.APLValue{
			Value: &proto.APLValue_Const{
				Const: &proto.APLValueConst{
					Val: "false",
				},
			},
		},
	}

	core.RunTestSuite(t, t.Name(), core.FullCharacterTestSuiteGenerator([]core.CharacterSuiteConfig{
		{
			Class:      proto.Class_ClassHunter,
			Race:       proto.Race_RaceOrc,
			OtherRaces: []proto.Race{proto.Race_RaceNightElf},
			GearSet:    core.GetGearSet("../../ui/specs/hunter/dps/gear_sets/phase_2/bm", "2h_6p"),
			Talents:    DefaultBMTalents,
			OtherTalentSets: []core.TalentsCombo{
				{Label: "SV", Talents: DefaultSVTalents},
			},
			Consumables:      DefaultConsumables,
			SpecOptions:      core.SpecOptionsCombo{Label: "Default", SpecOptions: DefaultOptions},
			StartingDistance: 7,
			Profession1:      proto.Profession_Engineering,
			Profession2:      proto.Profession_Blacksmithing,

			Rotation: weaveRotation,
			OtherRotations: []core.RotationCombo{
				{Label: "Turret", Rotation: turretRotation},
			},

			ItemFilter: core.ItemFilter{
				ArmorType: proto.ArmorType_ArmorTypeMail,
				RangedWeaponTypes: []proto.RangedWeaponType{
					proto.RangedWeaponType_RangedWeaponTypeBow,
					proto.RangedWeaponType_RangedWeaponTypeCrossbow,
					proto.RangedWeaponType_RangedWeaponTypeGun,
				},
				WeaponTypes: []proto.WeaponType{
					proto.WeaponType_WeaponTypeAxe,
					proto.WeaponType_WeaponTypeDagger,
					proto.WeaponType_WeaponTypeFist,
					proto.WeaponType_WeaponTypePolearm,
					proto.WeaponType_WeaponTypeStaff,
					proto.WeaponType_WeaponTypeSword,
				},
				HandTypes: []proto.HandType{
					proto.HandType_HandTypeMainHand,
					proto.HandType_HandTypeOffHand,
					proto.HandType_HandTypeOneHand,
					proto.HandType_HandTypeTwoHand,
				},
			},
		},
	}))
}

// A sim, not yet reset, of an orc hunter with no rotation against one target, with an item swap set if there is one.
// change edits the player first.
func newHunterSim(worn, swapped []*proto.ItemSpec, change func(*proto.Player)) (*core.Simulation, *Hunter) {
	player := &proto.Player{
		Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: DefaultOptions,
		Equipment:      &proto.EquipmentSpec{Items: worn},
		EnableItemSwap: swapped != nil, ItemSwap: &proto.ItemSwap{Items: swapped},
		Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
	}
	change(player)
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	return sim, sim.Raid.Parties[0].Players[0].(*Hunter)
}

var DefaultOptions = &proto.Player_Hunter{
	Hunter: &proto.Hunter{
		Options: &proto.Hunter_Options{
			ClassOptions: &proto.HunterOptions{
				Ammo:             proto.HunterOptions_AdamantiteStinger,
				PetSingleAbility: false,
				PetType:          proto.HunterOptions_Ravager,
				PetUptime:        100.0,
				QuiverBonus:      proto.HunterOptions_Speed15,
			},
		},
	},
}

var DefaultBMTalents = "512002005250122431051-0505201205"
var DefaultSVTalents = "502-0550201205-333200022003223005103"

var DefaultConsumables = &proto.ConsumesSpec{
	OffensivePotId:   22838, // Haste Potion
	ConjuredId:       12662, // Demonic Rune
	BattleElixirId:   22831, // Elixir of Major Agility
	GuardianElixirId: 22840, // Elixir of Major Mageblood
	FoodId:           27659, // Warp Burger
	ExplosiveId:      23737, // Adamantite Grenade
	PetFoodId:        33874, // Kibler's Bits
	PetScrollAgi:     true,
	PetScrollStr:     true,
	ExtraIds: []int32{
		27498, // Scroll of Agility V
		27503, // Scroll of Strength V
		23827, // Super Sapper Charge
		10646, // Goblin Sapper Charge
	},
}
