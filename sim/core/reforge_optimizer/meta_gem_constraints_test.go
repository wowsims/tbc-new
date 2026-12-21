package reforgeoptimizer

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

func TestPrismaticGemCountsForEveryMetaColor(t *testing.T) {
	red, yellow, blue := metaGemActivationColorContribution(proto.GemColor_GemColorPrismatic)
	if red != 1 || yellow != 1 || blue != 1 {
		t.Fatalf("prismatic contribution = %d/%d/%d, want 1/1/1", red, yellow, blue)
	}

	// A Void Sphere alone already satisfies a meta needing one gem of each colour, so the
	// optimizer has nothing left to ask for.
	equipment := core.Equipment{}
	equipment[0] = core.Item{Gems: []core.Gem{{ID: 22459, Color: proto.GemColor_GemColorPrismatic}}}
	counts := metaGemColorCounts(equipment)
	for _, color := range []proto.GemColor{proto.GemColor_GemColorRed, proto.GemColor_GemColorYellow, proto.GemColor_GemColorBlue} {
		if got := metaGemCountForColor(counts, color); got != 1 {
			t.Errorf("color %v count = %d, want 1", color, got)
		}
	}

	coeffs := map[string]float64{}
	addMetaGemColorCoefficients(coeffs, proto.GemColor_GemColorPrismatic, proto.GemColor_GemColorUnknown, proto.GemColor_GemColorUnknown)
	for _, color := range []proto.GemColor{proto.GemColor_GemColorRed, proto.GemColor_GemColorYellow, proto.GemColor_GemColorBlue} {
		if coeffs[gemColorKey(color)] != 1 {
			t.Errorf("coefficient for %v = %v, want 1", color, coeffs[gemColorKey(color)])
		}
	}
}
