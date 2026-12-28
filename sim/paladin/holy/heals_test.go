package holy

import (
	"fmt"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The metrics of two paladins, the first of whom casts the given spell whenever it can.
func castingPaladin(t *testing.T, spellID int32, target string) []*proto.UnitMetrics {
	paladin := func(priorityList string) *proto.Player {
		return core.WithSpec(&proto.Player{
			Class:     proto.Class_ClassPaladin,
			Race:      proto.Race_RaceHuman,
			Equipment: &proto.EquipmentSpec{},
			Rotation:  core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [` + priorityList + `]}`),
		}, PlayerOptions)
	}
	raid := core.SinglePlayerRaidProto(paladin(fmt.Sprintf(`{"action": {"castSpell": {"spellId": {"spellId": %d}%s}}}`, spellID, target)), nil, nil, nil)
	raid.Parties[0].Players = append(raid.Parties[0].Players[:1], paladin(""))
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	return result.RaidMetrics.Parties[0].Players
}

// The rotation's Cast Spell aims at the enemy unless told otherwise. A heal goes to the paladin then.
func TestHealsAimedAtAnEnemyHealThePaladin(t *testing.T) {
	for name, spell := range map[string]struct{ cast, heal int32 }{
		"Holy Light":     {27136, 27136},
		"Flash of Light": {27137, 27137},
		"Lay on Hands":   {27154, 27154},
		"Seal of Light":  {27160, 27161},
	} {
		paladin := castingPaladin(t, spell.cast, "")[0]
		healed := map[int32]bool{}
		for _, action := range paladin.Actions {
			if action.Id.GetSpellId() == spell.heal {
				for _, target := range action.Targets {
					if target.Healing > 0 {
						healed[target.UnitIndex] = true
					}
				}
			}
		}
		if len(healed) != 1 || !healed[paladin.UnitIndex] {
			t.Errorf("%s heals the units %v, want the paladin, %d", name, healed, paladin.UnitIndex)
		}
	}
}

// The mana of Lay on Hands counts for the unit that gets it.
func TestLayOnHandsManaCountsForItsTarget(t *testing.T) {
	const layOnHands = 27154
	players := castingPaladin(t, layOnHands, `, "target": {"type": "Player", "index": 1}`)
	for i, want := range []float64{0, 900} {
		gained := 0.0
		for _, resource := range players[i].Resources {
			if resource.Id.GetSpellId() == layOnHands && resource.Type == proto.ResourceType_ResourceTypeMana {
				gained += max(resource.Gain, 0)
			}
		}
		if gained != want {
			t.Errorf("player %d gains %v mana from Lay on Hands, want %v", i, gained, want)
		}
	}
}
