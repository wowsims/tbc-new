import {
	APLAction,
	APLActionItemSwap_SwapSet as ItemSwapSet,
	APLValueAutoAttackType,
	APLValueAutoSwingTime_SwingType as AutoSwingType,
	APLValueCompare_ComparisonOperator as ComparisonOperator,
	APLValueEclipsePhase,
	APLValueIsExecutePhase,
	APLValueIsExecutePhase_ExecutePhaseThreshold as ExecutePhaseThreshold,
	APLValueMath_MathOperator as MathOperator,
} from '@generated/proto/apl';
import { ActionID, Stat } from '@generated/proto/common';
import { ShamanTotems_TotemType as TotemType } from '@generated/proto/shaman';
import { WarlockOptions_CurseOptions as CurseOptions } from '@generated/proto/warlock';
import { getEnumValues } from '@sim/utils/collections';
import { describe, expect, it, vi } from 'vitest';

import {
	actionFieldConfig,
	actionIdFieldConfig,
	actionListFieldConfig,
	autoSwingTypeFieldConfig,
	autoTypeFieldConfig,
	booleanFieldConfig,
	comparisonOperatorFieldConfig,
	curseTypeFieldConfig,
	eclipseTypeFieldConfig,
	executePhaseThresholdFieldConfig,
	groupNameFieldConfig,
	groupReferenceVariablesFieldConfig,
	itemSwapSetFieldConfig,
	makeUseDotBaseValueCheckbox,
	mathOperatorFieldConfig,
	minIcdInput,
	mobTypeFieldConfig,
	numberFieldConfig,
	placeholderNameFieldConfig,
	potionSlotFieldConfig,
	reactionTimeCheckbox,
	statTypeFieldConfig,
	stringFieldConfig,
	totemTypeFieldConfig,
	unitFieldConfig,
	valueFieldConfig,
	valueListFieldConfig,
	variableNameFieldConfig,
} from './field_descriptors';
import { newKindImpl, resolveField } from './field_specs';
import { valueKinds } from './value_kinds';

vi.mock('@i18n/config', () => ({ default: { t: (key: string) => key } }));

describe('resolveField kinds', () => {
	it('resolves the fixed-enum descriptor types to kind enum', () => {
		const descriptors = [
			eclipseTypeFieldConfig('f'),
			curseTypeFieldConfig('f'),
			autoTypeFieldConfig('f'),
			autoSwingTypeFieldConfig('f'),
			statTypeFieldConfig('f'),
			itemSwapSetFieldConfig('f'),
			potionSlotFieldConfig('f'),
			comparisonOperatorFieldConfig('f'),
			mathOperatorFieldConfig('f'),
			executePhaseThresholdFieldConfig('f'),
			totemTypeFieldConfig('f'),
			mobTypeFieldConfig('f'),
		];
		for (const descriptor of descriptors) {
			expect(resolveField(descriptor).kind).toBe('enum');
		}
	});

	it('resolves minIcd to a number field named minIcdSeconds', () => {
		const spec = resolveField(minIcdInput);
		expect(spec.kind).toBe('number');
		expect(spec.field).toBe('minIcdSeconds');
	});

	it('resolves the two alias checkboxes to kind boolean with their own field names', () => {
		expect(resolveField(reactionTimeCheckbox())).toMatchObject({ kind: 'boolean', field: 'includeReactionTime' });
		expect(resolveField(makeUseDotBaseValueCheckbox())).toMatchObject({ kind: 'boolean', field: 'useBaseValue' });
	});

	it('resolves variableName and groupName to rotationName over their own source', () => {
		expect(resolveField(variableNameFieldConfig('f'))).toMatchObject({ kind: 'rotationName', source: 'variables' });
		expect(resolveField(groupNameFieldConfig('f'))).toMatchObject({ kind: 'rotationName', source: 'groups' });
	});

	it('resolves the remaining descriptor types to their own kind', () => {
		expect(resolveField(actionIdFieldConfig('f', 'spells')).kind).toBe('actionId');
		expect(resolveField(unitFieldConfig('f', 'targets')).kind).toBe('unit');
		expect(resolveField(booleanFieldConfig('f')).kind).toBe('boolean');
		expect(resolveField(numberFieldConfig('f', false)).kind).toBe('number');
		expect(resolveField(stringFieldConfig('f')).kind).toBe('string');
		expect(resolveField(placeholderNameFieldConfig('f')).kind).toBe('placeholderName');
		expect(resolveField(groupReferenceVariablesFieldConfig('f', 'g')).kind).toBe('groupVariables');
		expect(resolveField(valueFieldConfig('f')).kind).toBe('value');
		expect(resolveField(valueListFieldConfig('f')).kind).toBe('valueList');
		expect(resolveField(actionFieldConfig('f')).kind).toBe('action');
		expect(resolveField(actionListFieldConfig('f')).kind).toBe('actionList');
	});
});

describe('resolveField newValue defaults', () => {
	it('defaults simple kinds to their empty value', () => {
		expect(resolveField(booleanFieldConfig('f')).newValue()).toBe(false);
		expect(resolveField(numberFieldConfig('f', false)).newValue()).toBe(0);
		expect(resolveField(stringFieldConfig('f')).newValue()).toBe('');
		expect(resolveField(variableNameFieldConfig('f')).newValue()).toBe('');
		expect(resolveField(groupNameFieldConfig('f')).newValue()).toBe('');
		expect(resolveField(placeholderNameFieldConfig('f')).newValue()).toBe('');
		expect(resolveField(unitFieldConfig('f', 'targets')).newValue()).toBeUndefined();
		expect(resolveField(groupReferenceVariablesFieldConfig('f', 'g')).newValue()).toEqual([]);
		expect(resolveField(valueListFieldConfig('f')).newValue()).toEqual([]);
		expect(resolveField(actionListFieldConfig('f')).newValue()).toEqual([]);
		expect(resolveField(minIcdInput).newValue()).toBe(0);
		expect(resolveField(reactionTimeCheckbox()).newValue()).toBe(false);
		expect(resolveField(makeUseDotBaseValueCheckbox()).newValue()).toBe(false);
	});

	it('defaults actionId to a fresh empty ActionID', () => {
		expect(resolveField(actionIdFieldConfig('f', 'spells')).newValue()).toEqual(ActionID.create());
	});

	it('defaults value to a fresh APLValue carrying its own uuid', () => {
		const { newValue } = resolveField(valueFieldConfig('f'));
		const value = newValue();
		expect(value.uuid.value.length).toBeGreaterThan(0);
		expect(newValue().uuid.value).not.toBe(value.uuid.value);
	});

	it('defaults action to an empty action', () => {
		expect(resolveField(actionFieldConfig('f')).newValue()).toEqual(APLAction.create());
	});

	it('defaults eclipseType to LunarPhase', () => {
		expect(resolveField(eclipseTypeFieldConfig('f')).newValue()).toBe(APLValueEclipsePhase.LunarPhase);
	});

	it('defaults the remaining enum kinds to their documented member', () => {
		expect(resolveField(curseTypeFieldConfig('f')).newValue()).toBe(CurseOptions.Agony);
		expect(resolveField(autoTypeFieldConfig('f')).newValue()).toBe(APLValueAutoAttackType.AnyAuto);
		expect(resolveField(autoSwingTypeFieldConfig('f')).newValue()).toBe(AutoSwingType.MainHand);
		expect(resolveField(statTypeFieldConfig('f')).newValue()).toBe(0);
		expect(resolveField(itemSwapSetFieldConfig('f')).newValue()).toBe(ItemSwapSet.Swap1);
		expect(resolveField(comparisonOperatorFieldConfig('f')).newValue()).toBe(ComparisonOperator.OpEq);
		expect(resolveField(mathOperatorFieldConfig('f')).newValue()).toBe(MathOperator.OpAdd);
		expect(resolveField(executePhaseThresholdFieldConfig('f')).newValue()).toBe(ExecutePhaseThreshold.E20);
		expect(resolveField(totemTypeFieldConfig('f')).newValue()).toBe(TotemType.Water);
	});
});

describe('resolveField label precedence', () => {
	it('lets booleanFieldConfig label win over options.label', () => {
		const descriptor = booleanFieldConfig('f', 'Explicit Label', { label: 'Options Label' });
		expect(resolveField(descriptor).label).toBe('Explicit Label');
	});

	it('reads label and labelTooltip off descriptor.options for other field types', () => {
		const unit = resolveField(unitFieldConfig('f', 'targets', { label: 'Unit Label', labelTooltip: 'Unit Tooltip' }));
		expect(unit.label).toBe('Unit Label');
		expect(unit.labelTooltip).toBe('Unit Tooltip');

		const number = resolveField(numberFieldConfig('f', false, { label: 'Number Label', labelTooltip: 'Number Tooltip' }));
		expect(number.label).toBe('Number Label');
		expect(number.labelTooltip).toBe('Number Tooltip');
	});
});

describe('resolveField actionId defaultUnitRef', () => {
	it('defaults to self when the descriptor gives no defaultUnitRef', () => {
		const spec = resolveField(actionIdFieldConfig('f', 'spells'));
		expect(spec.kind).toBe('actionId');
		if (spec.kind === 'actionId') expect(spec.defaultUnitRef).toBe('self');
	});

	it('keeps an explicit defaultUnitRef', () => {
		const spec = resolveField(actionIdFieldConfig('f', 'spells', undefined, 'currentTarget'));
		if (spec.kind === 'actionId') expect(spec.defaultUnitRef).toBe('currentTarget');
	});
});

describe('resolveField statType table', () => {
	it('leads with value -1 and then covers every Stat enum member in order', () => {
		const spec = resolveField(statTypeFieldConfig('f'));
		if (spec.kind !== 'enum') throw new Error('expected enum kind');
		expect(spec.table.options[0].value).toBe(-1);
		expect(spec.table.options.slice(1).map(option => option.value)).toEqual(getEnumValues(Stat));
	});
});

describe('newKindImpl', () => {
	it('sets action-id fields and leaves the rest to the pickers', () => {
		const impl = newKindImpl({
			newValue: () => ({}),
			fields: [actionIdFieldConfig('spellId', 'castable_spells'), valueFieldConfig('lhs'), unitFieldConfig('target', 'targets')],
		})() as Record<string, unknown>;
		expect(impl).toEqual({ spellId: ActionID.create() });
	});

	it('keeps an action id the kind already set', () => {
		const spellId = ActionID.create({ rawId: { oneofKind: 'spellId', spellId: 1 } });
		const impl = newKindImpl({ newValue: () => ({ spellId }), fields: [actionIdFieldConfig('spellId', 'castable_spells')] })();
		expect(impl).toEqual({ spellId });
	});

	it('sets unset enum fields to the default their picker writes', () => {
		const impl = newKindImpl({
			newValue: () => ({ swapSet: ItemSwapSet.Unknown, threshold: ExecutePhaseThreshold.Unknown }),
			fields: [itemSwapSetFieldConfig('swapSet'), executePhaseThresholdFieldConfig('threshold')],
		})();
		expect(impl).toEqual({ swapSet: ItemSwapSet.Swap1, threshold: ExecutePhaseThreshold.E20 });
	});

	// The threshold picker never fills an unset threshold (a loaded one is a removed band), so a new
	// Is Execute Phase gets its 20% here, before the first sim request.
	it('creates Is Execute Phase at 20%', () => {
		const impl = newKindImpl(valueKinds.isExecutePhase)() as APLValueIsExecutePhase;
		expect(impl.threshold).toBe(ExecutePhaseThreshold.E20);
	});
});
