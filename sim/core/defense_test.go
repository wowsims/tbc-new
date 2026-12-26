package core

import (
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

// Each whole point of defense skill gives 0.04% miss, dodge, parry, block and crit immunity. 123 rating is 52 points.
func TestDefenseCountsWholePoints(t *testing.T) {
	for rating, points := range map[float64]float64{
		0:                                     0,
		122:                                   51,
		123:                                   52,
		246:                                   104,
		369:                                   156,
		491:                                   207,
		492:                                   208,
		20*DefenseRatingPerDefenseLevel + 123: 72, // Anticipation 5/5
	} {
		unit := &Unit{}
		unit.stats[stats.DefenseRating] = rating
		if got := unit.GetDefenseReduction() * 100 / MissDodgeParryBlockCritChancePerDefense; math.Round(got) != points {
			t.Errorf("%v defense rating counts as %.0f points, want %v", rating, got, points)
		}
	}
}
