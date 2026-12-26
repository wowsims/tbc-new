package stats

import (
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
)

// Batch stat constraints (BulkSettings.stat_constraints) are read in two places: the gem
// optimizer, which turns them into rows of its model, and the batch sim's final-stats check. Both
// take the stat a constraint targets and the comparison it makes from here.

// BulkStatConstraintUnitStat returns the Stat or PseudoStat a batch stat constraint targets. A
// constraint with no target returns false; both readers skip it.
func BulkStatConstraintUnitStat(constraint *proto.BulkStatConstraint) (UnitStat, bool) {
	switch target := constraint.GetUnitStat().(type) {
	case *proto.BulkStatConstraint_Stat:
		return UnitStatFromStat(Stat(target.Stat)), true
	case *proto.BulkStatConstraint_PseudoStat:
		return UnitStatFromPseudoStat(target.PseudoStat), true
	}
	return 0, false
}

// Adding a racial's points and taking them off again, or a multiplier, can leave a stat this little off the number the
// sheet shows.
const statConstraintTolerance = 1e-6

func BulkStatConstraintPasses(op proto.BulkStatConstraintOp, value float64, threshold float64) bool {
	switch op {
	case proto.BulkStatConstraintOp_BulkStatConstraintOpGreaterThan:
		return value > threshold+statConstraintTolerance
	case proto.BulkStatConstraintOp_BulkStatConstraintOpGreaterThanOrEqual:
		return value >= threshold-statConstraintTolerance
	case proto.BulkStatConstraintOp_BulkStatConstraintOpLessThanOrEqual:
		return value <= threshold+statConstraintTolerance
	case proto.BulkStatConstraintOp_BulkStatConstraintOpLessThan:
		return value < threshold-statConstraintTolerance
	}
	return false
}

// ValueFromStatsProto reads this stat out of a stats proto, 0 when the array is too short.
func (s UnitStat) ValueFromStatsProto(p *proto.UnitStats) float64 {
	if s.IsStat() {
		if s.StatIdx() < len(p.GetStats()) {
			return p.Stats[s.StatIdx()]
		}
	} else if s.PseudoStatIdx() < len(p.GetPseudoStats()) {
		return p.PseudoStats[s.PseudoStatIdx()]
	}
	return 0
}

// BulkStatConstraintValue returns the number the stats panel shows for the stat, which a constraint
// compares, out of the values value reads: expertise rating without the points a weapon racial adds to
// the stat, block value with its multiplier, and a school's damage with the spell damage of every school.
// Mirrors constraintStatValue in ui/sim/bulk/stat_constraints.ts.
func BulkStatConstraintValue(unitStat UnitStat, value func(UnitStat) float64) float64 {
	switch {
	case unitStat.EqualsStat(ExpertiseRating):
		return value(UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatMainHandExpertiseRating))
	case unitStat.EqualsStat(BlockValue):
		return value(unitStat) * value(UnitStatFromPseudoStat(proto.PseudoStat_PseudoStatBlockValueMultiplier))
	case IsSchoolDamage(unitStat):
		return value(unitStat) + value(UnitStatFromStat(SpellDamage))
	}
	return value(unitStat)
}

// Whether the stat is one school's own damage.
func IsSchoolDamage(unitStat UnitStat) bool {
	return unitStat.IsStat() && slices.Contains(schoolDamageStats, Stat(unitStat.StatIdx()))
}

var schoolDamageStats = []Stat{ArcaneDamage, FireDamage, FrostDamage, HolyDamage, NatureDamage, ShadowDamage}
