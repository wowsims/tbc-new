package restoration

import (
	"testing"

	"github.com/wowsims/tbc/sim/common"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func init() {
	RegisterRestorationShaman()
	common.RegisterAllEffects()
}

// Stats-only suite: this spec is a gear planner, it has no healing rotation.
// Pins the final character stats for each gear preset so the passives stay covered. The empty APL
// rotation and the fake prepull (no SkipRotation) make it exercise a full environment reset, the
// path the UI's stats request takes.
func TestRestorationShaman(t *testing.T) {
	var generators []core.TestGenerator
	for _, gearSet := range []string{"preraid", "p3"} {
		player := core.WithSpec(
			&proto.Player{
				Class:         proto.Class_ClassShaman,
				Race:          proto.Race_RaceDraenei,
				Equipment:     core.GetGearSet("../../../ui/specs/shaman/restoration/gear_sets", gearSet).GearSet,
				Consumables:   FullConsumes,
				Buffs:         core.FullIndividualBuffs,
				TalentsString: StandardTalents,
				Profession1:   proto.Profession_Leatherworking,
				Profession2:   proto.Profession_Enchanting,
				Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			},
			PlayerOptions,
		)
		generators = append(generators, &core.SingleCharacterStatsTestGenerator{
			Name: gearSet,
			Request: &proto.ComputeStatsRequest{
				Raid: core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs),
			},
		})
	}
	core.RunTestSuite(t, t.Name(), generators)
}

// Elemental Warding 8/0/53, wowhead's TBC raid build.
var StandardTalents = "5003--55035051355310510321"

var FullConsumes = &proto.ConsumesSpec{
	ResourcePotId: 22832, // Super Mana Potion
	FlaskId:       22853, // Flask of Mighty Restoration
	FoodId:        27666, // Golden Fish Sticks
}

var PlayerOptions = &proto.Player_RestorationShaman{
	RestorationShaman: &proto.RestorationShaman{
		Options: &proto.RestorationShaman_Options{
			ClassOptions: &proto.ShamanOptions{},
		},
	},
}
