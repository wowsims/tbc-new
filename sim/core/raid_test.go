package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// NewParty skips empty slots, so the player after one still gets its own buffs and rotation.
func TestPlayerAfterAnEmptyPartySlotGetsItsOwnConfig(t *testing.T) {
	request := fakeRageSimRequest()
	party := request.Raid.Parties[0]
	party.Players[0].Buffs = &proto.IndividualBuffs{BlessingOfKings: true}
	party.Players[0].Rotation.PriorityList = []*proto.APLListItem{{Action: changeTargetTo(0)}}
	party.Players = append([]*proto.Player{{}}, party.Players...)
	sim := setupFakeRageSimFrom(request)
	char := sim.Raid.Parties[0].Players[0].GetCharacter()
	if char.PartyIndex != 1 {
		t.Fatalf("player sits at party slot %d, want 1", char.PartyIndex)
	}
	if char.GetAura("Blessing of Kings") == nil {
		t.Error("the player after an empty slot did not get the buffs from its own config")
	}
	if char.Rotation == nil || len(char.Rotation.priorityList) != 1 {
		t.Error("the player after an empty slot did not get the rotation from its own config")
	}
}
