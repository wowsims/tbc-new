package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A piece the class cannot use does not count toward its set.
func TestSetBonusCountsOnlyPiecesTheClassCanUse(t *testing.T) {
	const setName = "Test Raiment"
	saved := sets
	sets = []*ItemSet{{ID: 990900, Name: setName, Bonuses: map[int32]ApplySetBonus{2: func(Agent, *Aura) {}}}}
	t.Cleanup(func() { sets = saved })

	piece := Item{SetName: setName, SetID: 990900, ClassAllowlist: []proto.Class{proto.Class_ClassPaladin}}
	var equipment Equipment
	equipment[proto.ItemSlot_ItemSlotHead] = piece
	equipment[proto.ItemSlot_ItemSlotChest] = piece
	if !equipment.getSetBonuses(proto.Class_ClassPaladin).ContainsBonus(setName, 2) {
		t.Error("a paladin in a paladin set has no 2-piece bonus")
	}
	if equipment.getSetBonuses(proto.Class_ClassWarrior).ContainsBonus(setName, 2) {
		t.Error("a warrior in a paladin set has its 2-piece bonus")
	}
}
