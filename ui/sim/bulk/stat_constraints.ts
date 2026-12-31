import { BulkStatConstraint, BulkStatConstraintOp } from '@generated/proto/api';
import { PseudoStat, Stat, UnitStats } from '@generated/proto/common';

// Pure batch-sim stat constraint logic. Kept free of UI and i18n imports so it
// is shared by the wasm batch pipeline and the picker (features/bulk/components/BulkStatConstraints).

export const newStatConstraint = (): BulkStatConstraint =>
	BulkStatConstraint.create({
		unitStat: { oneofKind: 'stat', stat: Stat.StatStamina },
		op: BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual,
		value: 0,
	});

// Adding a racial's points and taking them off again, or a multiplier, can leave a stat this little off the number the
// sheet shows. Mirrors statConstraintTolerance in sim/core/stats/stat_constraint.go.
const TOLERANCE = 1e-6;

// Evaluates a single constraint against a stat value.
export const statConstraintPasses = (constraint: BulkStatConstraint, statValue: number): boolean => {
	switch (constraint.op) {
		case BulkStatConstraintOp.BulkStatConstraintOpGreaterThan:
			return statValue > constraint.value + TOLERANCE;
		case BulkStatConstraintOp.BulkStatConstraintOpGreaterThanOrEqual:
			return statValue >= constraint.value - TOLERANCE;
		case BulkStatConstraintOp.BulkStatConstraintOpLessThanOrEqual:
			return statValue <= constraint.value + TOLERANCE;
		case BulkStatConstraintOp.BulkStatConstraintOpLessThan:
			return statValue < constraint.value - TOLERANCE;
	}
};

const SCHOOL_DAMAGE_STATS = [
	Stat.StatArcaneDamage,
	Stat.StatFireDamage,
	Stat.StatFrostDamage,
	Stat.StatHolyDamage,
	Stat.StatNatureDamage,
	Stat.StatShadowDamage,
];

// The number the stats panel shows for the constrained Stat or PseudoStat, out of a final-stats proto as returned by
// the server's compute-stats API: expertise rating without the points a weapon racial adds to the stat, block value
// with its multiplier, and a school's damage with the spell damage of every school. Mirrors BulkStatConstraintValue in
// sim/core/stats/stat_constraint.go.
export const constraintStatValue = (constraint: BulkStatConstraint, finalStats: UnitStats): number => {
	const statOf = (stat: Stat) => finalStats.stats[stat] ?? 0;
	const pseudoStatOf = (pseudoStat: PseudoStat) => finalStats.pseudoStats[pseudoStat] ?? 0;
	switch (constraint.unitStat.oneofKind) {
		case 'stat': {
			const { stat } = constraint.unitStat;
			if (stat === Stat.StatExpertiseRating) return pseudoStatOf(PseudoStat.PseudoStatMainHandExpertiseRating);
			if (stat === Stat.StatBlockValue) return statOf(stat) * pseudoStatOf(PseudoStat.PseudoStatBlockValueMultiplier);
			return SCHOOL_DAMAGE_STATS.includes(stat) ? statOf(stat) + statOf(Stat.StatSpellDamage) : statOf(stat);
		}
		case 'pseudoStat':
			return pseudoStatOf(constraint.unitStat.pseudoStat);
		default:
			return 0;
	}
};

// A constraint with no stat set (not producible from the UI) is skipped, as on the server and in
// the gem optimizer.
export const finalStatsPassConstraints = (constraints: BulkStatConstraint[], finalStats: UnitStats): boolean =>
	constraints.every(
		constraint => constraint.unitStat.oneofKind === undefined || statConstraintPasses(constraint, constraintStatValue(constraint, finalStats)),
	);
