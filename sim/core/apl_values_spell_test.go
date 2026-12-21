package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
)

// The fake warrior's sim against a level 73 target, with register run while the environment constructs, so it can
// register spells and auras. The rotation reads the warrior's spells and current target.
func setupFakeRageRotationWith(register func(char *Character)) (*Simulation, *FakeRageWarrior, *APLRotation) {
	return setupFakeRageRotationFrom(fakeRageSimRequest(), register)
}

func setupFakeRageRotationFrom(request *proto.RaidSimRequest, register func(char *Character)) (*Simulation, *FakeRageWarrior, *APLRotation) {
	sim := setupFakeRageSimFrom(request)
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	sim.Environment.State = Constructed
	register(&fw.Character)
	sim.Environment.State = Finalized
	return sim, fw, &APLRotation{unit: &fw.Unit}
}
