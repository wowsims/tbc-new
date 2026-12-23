package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// An item's or enchant's bonus armor is armor for every class, counted once.
func TestBonusArmorIsArmorForEveryClass(t *testing.T) {
	for _, player := range []*proto.Player{
		{Class: proto.Class_ClassWarrior, Race: proto.Race_RaceOrc, Spec: &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}},
		{Class: proto.Class_ClassPaladin, Race: proto.Race_RaceHuman, Spec: &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}},
		{Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}}},
		{Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}}},
		{Class: proto.Class_ClassPriest, Race: proto.Race_RaceHuman, Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{ClassOptions: &proto.PriestOptions{}}}}},
		{Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}},
		{Class: proto.Class_ClassMage, Race: proto.Race_RaceGnome, Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}}},
		{Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc, Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}}},
		{Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: &proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}}}}},
	} {
		t.Run(player.Class.String(), func(t *testing.T) {
			player.Equipment = &proto.EquipmentSpec{}
			raid := core.NewRaid(&proto.Raid{Parties: []*proto.Party{{Players: []*proto.Player{player}}}})
			if got := raid.Parties[0].Players[0].GetCharacter().GetStatDependencyCoeff(stats.BonusArmor, stats.Armor); got != 1 {
				t.Errorf("1 bonus armor gives %v armor, want 1", got)
			}
		})
	}
}
