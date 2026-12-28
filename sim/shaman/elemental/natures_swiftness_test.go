package elemental

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Nature's Swiftness has no duration: it stays until the next Nature spell, which it makes instant. Its cooldown
// starts then.
func TestNaturesSwiftness(t *testing.T) {
	const naturesSwiftness, lightningBolt = 16188, 25449
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: elementalOptions,
			TalentsString: "--" + strings.Repeat("0", 12) + "1",
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 100},
	}, simsignals.CreateSignals())
	sim.Reset()
	shaman := sim.Raid.Parties[0].Players[0].GetCharacter()
	bolt := shaman.GetSpell(core.ActionID{SpellID: lightningBolt})

	normal := bolt.CastTime()
	shaman.GetSpell(core.ActionID{SpellID: naturesSwiftness}).Cast(sim, shaman.CurrentTarget)
	if got := bolt.CastTime(); got != 0 || normal == 0 {
		t.Fatalf("Lightning Bolt takes %v under Nature's Swiftness and %v without, want an instant only under it", got, normal)
	}
	for sim.CurrentTime < 10*time.Second {
		sim.Step()
	}
	bolt.Cast(sim, shaman.CurrentTarget)
	if got := shaman.GetSpell(core.ActionID{SpellID: naturesSwiftness}).CD.TimeToReady(sim); got != 3*time.Minute {
		t.Errorf("Nature's Swiftness is ready %v after the instant spell, want 3 minutes", got)
	}
	if got := bolt.CastTime(); got != normal {
		t.Fatalf("the Lightning Bolt after the instant one takes %v, want %v", got, normal)
	}
}

var elementalOptions = &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{
	Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}},
}}
