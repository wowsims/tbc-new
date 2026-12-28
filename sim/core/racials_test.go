package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The rotation's Cast Spell aims at the enemy unless told otherwise.
func TestGiftOfTheNaaruAimedAtAnEnemyHealsTheCaster(t *testing.T) {
	request := fakeSimRequest()
	request.Raid.Parties[0].Players[0].Race = proto.Race_RaceDraenei
	sim := setupFakeSimFrom(request)
	draenei := sim.Raid.Parties[0].Players[0].GetCharacter()

	gift := draenei.GetSpell(ActionID{SpellID: 28880})
	gift.CastForRotation(sim, draenei.CurrentTarget)
	StepFor(t, sim, 2*time.Second-sim.CurrentTime)
	if !gift.Hot(&draenei.Unit).IsActive() {
		t.Fatal("Gift of the Naaru is not on its caster")
	}
}
