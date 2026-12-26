package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/stats"
)

// Each whole point of expertise takes a quarter percent off the target's dodge and parry.
func TestExpertiseCountsWholePoints(t *testing.T) {
	const point = ExpertisePerQuarterPercentReduction
	for _, tc := range []struct {
		name   string
		rating []float64
		points float64
	}{
		{"none", nil, 0},
		{"a Human rogue with Weapon Expertise: 10 and 5 points", []float64{10 * point, 5 * point}, 15},
		{"a Human warrior with Defiance: 6 and 5 points", []float64{6 * point, 5 * point}, 11},
		{"a Human paladin with Combat Expertise: 3 and 5 points", []float64{3 * point, 5 * point}, 8},
		{"205 rating", []float64{205}, 52},
		{"a rating short of a point", []float64{204}, 51},
	} {
		t.Run(tc.name, func(t *testing.T) {
			unit := &Unit{}
			for _, rating := range tc.rating {
				unit.stats[stats.ExpertiseRating] += rating
			}
			if got := (&Spell{Unit: unit}).DodgeParrySuppression() * 400; got != tc.points {
				t.Errorf("%v expertise, want %v", got, tc.points)
			}
		})
	}
}
