import { BulkStatConstraint, BulkStatConstraintOp } from '@generated/proto/api';
import { PseudoStat, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { newStatConstraint } from '@sim/bulk/stat_constraints';
import { usePlayer } from '@sim/context/SimHostContext';
import { Button } from '@ui-kit/Button';
import { ChoiceField } from '@ui-kit/ChoiceField';
import { Input } from '@ui-kit/FormControl';
import { Icon } from '@ui-kit/Icon';
import { useEffect, useId, useState } from 'react';

import { useBulkState } from '../../hooks/useBulkState';
import { setBulkStatConstraints } from '../../model/gear/settings';
import {
	constraintUnitStat,
	SELECTABLE_STATS,
	STAT_CONSTRAINT_OPS,
	statConstraintLabel,
	statConstraintOpLabel,
	unitStatFromOptionValue,
	unitStatOptionValue,
	withConstraintUnitStat,
} from '../../model/gear/stat_constraint_options';

/**
 * The batch's stat constraints: one row per constraint, each a stat, an operator and a threshold,
 * e.g. Fire Res > 175. Only combinations whose final stats satisfy every row are simmed. The rows
 * live in the bulk slice; this component owns no state.
 */
/**
 * A constraint's threshold. The field keeps its own draft text: a number field reports an empty
 * value both while it is cleared and while it holds only "-", so an empty or partial entry is left
 * as typed instead of being saved as 0, and leaving the field with one reverts to the saved value.
 * A valid number is saved as it is typed: a value left pending until blur would be saved under a
 * click on Simulate, and the combination refresh that follows disables the button.
 */
const ConstraintValueInput = ({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) => {
	const [draft, setDraft] = useState(String(value));
	// Follow the saved value when it changes from outside the field, e.g. an earlier row removed.
	useEffect(() => setDraft(current => (current.trim() !== '' && Number(current) === value ? current : String(value))), [value]);

	return (
		<Input
			className="w-20"
			type="number"
			aria-label={label}
			step="any"
			value={draft}
			onChange={event => {
				const text = event.currentTarget.value;
				setDraft(text);
				const parsed = Number(text);
				if (text.trim() !== '' && Number.isFinite(parsed)) onCommit(parsed);
			}}
			onBlur={() => setDraft(current => (current.trim() !== '' && Number.isFinite(Number(current)) ? current : String(value)))}
		/>
	);
};

export const BulkStatConstraints = () => {
	const player = usePlayer();
	const constraints = useBulkState(slice => slice.statConstraints);
	const playerClass = player.getClass();
	const hintId = useId();

	const replace = (idx: number, constraint: BulkStatConstraint) =>
		setBulkStatConstraints(
			player,
			constraints.map((current, i) => (i === idx ? constraint : current)),
		);
	const statOptions = SELECTABLE_STATS.map(option => ({
		value: unitStatOptionValue(option),
		label: statConstraintLabel(option, playerClass),
		tooltip: option.getFullName(playerClass),
	}));

	return (
		<div>
			<h6 className="mb-2" data-testid="bulk-stat-constraints">
				{i18n.t('bulk_tab.settings.stat_constraints.label')}
			</h6>
			<div className="mb-2 text-ui">{i18n.t('bulk_tab.settings.stat_constraints.tooltip')}</div>
			{!constraints.length && <div className="mb-2 text-ui text-muted">{i18n.t('bulk_tab.settings.stat_constraints.empty')}</div>}
			<div className="mb-2 grid gap-1">
				{constraints.map((constraint, idx) => {
					const unitStat = constraintUnitStat(constraint);
					const isCritReduction = unitStat.isPseudoStat() && unitStat.getPseudoStat() === PseudoStat.PseudoStatReducedCritTakenPercent;
					const hint = isCritReduction
						? i18n.t('bulk_tab.settings.stat_constraints.crit_reduction_hint')
						: unitStat.equalsStat(Stat.StatDefenseRating)
							? i18n.t('bulk_tab.settings.stat_constraints.defense_hint')
							: unitStat.getFullName(playerClass);
					// The closed stat dropdown is as wide as the selected name. When the column is too narrow for all
					// four controls, the operator, value and remove button wrap together to a second line,
					// indented: the row is padded and only the dropdown is pulled back to the edge.
					return (
						<div key={idx} className="flex flex-wrap items-center gap-1 pl-4" data-testid="bulk-stat-constraints-row">
							<div className="-ml-4 max-w-[calc(100%+1rem)]" title={hint}>
								<ChoiceField
									className="w-auto min-w-0 contain-none"
									ariaLabel={i18n.t('bulk_tab.settings.stat_constraints.label')}
									aria-describedby={`${hintId}-${idx}`}
									options={statOptions}
									value={unitStatOptionValue(unitStat)}
									onChange={value => replace(idx, withConstraintUnitStat(constraint, unitStatFromOptionValue(value)))}
								/>
								<span id={`${hintId}-${idx}`} className="sr-only">
									{hint}
								</span>
							</div>
							<div className="flex items-center gap-1">
								<ChoiceField
									className="w-auto min-w-0 contain-none"
									ariaLabel={i18n.t('bulk_tab.settings.stat_constraints.operator')}
									options={STAT_CONSTRAINT_OPS.map(op => ({ value: op, label: statConstraintOpLabel(op) }))}
									value={constraint.op}
									onChange={(op: BulkStatConstraintOp) => replace(idx, BulkStatConstraint.create({ ...constraint, op }))}
								/>
								<ConstraintValueInput
									label={i18n.t('bulk_tab.settings.stat_constraints.value')}
									value={constraint.value}
									onCommit={value => replace(idx, BulkStatConstraint.create({ ...constraint, value }))}
								/>
								<Button
									variant="link-danger"
									iconOnly
									title={i18n.t('bulk_tab.settings.stat_constraints.remove')}
									aria-label={i18n.t('bulk_tab.settings.stat_constraints.remove')}
									onClick={() =>
										setBulkStatConstraints(
											player,
											constraints.filter((_, i) => i !== idx),
										)
									}>
									<Icon name="xmark" />
								</Button>
							</div>
						</div>
					);
				})}
			</div>
			<Button
				variant="secondary"
				size="sm"
				data-testid="bulk-stat-constraints-add"
				onClick={() => setBulkStatConstraints(player, [...constraints, newStatConstraint()])}>
				<Icon name="plus" />
				{i18n.t('bulk_tab.settings.stat_constraints.add')}
			</Button>
		</div>
	);
};
