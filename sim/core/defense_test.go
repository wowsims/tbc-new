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

// A level 73 boss misses with 4.4%, and with 0.04% more for each point. 2654 boss swings on tanks of known gear in the logs
// fit 0.0375% per point (95% range 0.02 to 0.055).
func TestDefenseMakesEnemiesMiss(t *testing.T) {
	tank := &Unit{}
	table := &AttackTable{BaseMissChance: 0.044}
	tank.stats[stats.DefenseRating] = 331 // 139 points, 489 defense skill
	if got, want := tank.GetTotalChanceToBeMissedAsDefender(table), 0.044+139*0.0004; math.Abs(got-want) > 1e-9 {
		t.Errorf("an enemy misses with a chance of %.4f, want %.4f", got, want)
	}
}
