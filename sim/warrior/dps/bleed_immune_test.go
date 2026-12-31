package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// Deep Wounds misses a bleed-immune target in full and leaves no Dot, which Blood Frenzy then has nothing
// to time its debuff by.
func TestArmsAgainstABleedImmuneTarget(t *testing.T) {
	target := core.FreshDefaultTargetConfig()
	target.BleedImmune = true
	result := runArms(t, &proto.Encounter{Duration: 120, Targets: []*proto.Target{target}}, 20, func(player *proto.Player) {
		player.Consumables = DefaultConsumables
		player.Rotation = core.GetAplRotation("../../../ui/specs/warrior/dps/apls", "arms").Rotation
	})
	if result.RaidMetrics.Dps.Avg <= 0 {
		t.Fatal("the warrior dealt no damage")
	}
}
