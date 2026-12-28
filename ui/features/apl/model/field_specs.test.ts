import {
	APLActionItemSwap_SwapSet as ItemSwapSet,
	APLValueIsExecutePhase,
	APLValueIsExecutePhase_ExecutePhaseThreshold as ExecutePhaseThreshold,
} from '@generated/proto/apl';
import { ActionID } from '@generated/proto/common';
import { describe, expect, it, vi } from 'vitest';

import {
	actionIdFieldConfig,
	autoSwingTypeFieldConfig,
	autoTypeFieldConfig,
	booleanFieldConfig,
	comparisonOperatorFieldConfig,
	curseTypeFieldConfig,
	eclipseTypeFieldConfig,
	executePhaseThresholdFieldConfig,
	groupNameFieldConfig,
	itemSwapSetFieldConfig,
	makeUseDotBaseValueCheckbox,
	mathOperatorFieldConfig,
	mobTypeFieldConfig,
	potionSlotFieldConfig,
	reactionTimeCheckbox,
	statTypeFieldConfig,
	totemTypeFieldConfig,
	unitFieldConfig,
	valueFieldConfig,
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

	it('resolves the two alias checkboxes to kind boolean with their own field names', () => {
		expect(resolveField(reactionTimeCheckbox())).toMatchObject({ kind: 'boolean', field: 'includeReactionTime' });
		expect(resolveField(makeUseDotBaseValueCheckbox())).toMatchObject({ kind: 'boolean', field: 'useBaseValue' });
	});

	it('resolves variableName and groupName to rotationName over their own source', () => {
		expect(resolveField(variableNameFieldConfig('f'))).toMatchObject({ kind: 'rotationName', source: 'variables' });
		expect(resolveField(groupNameFieldConfig('f'))).toMatchObject({ kind: 'rotationName', source: 'groups' });
	});
});

describe('resolveField newValue defaults', () => {
	it('defaults value to a fresh APLValue carrying its own uuid', () => {
		const { newValue } = resolveField(valueFieldConfig('f'));
		const value = newValue();
		expect(value.uuid.value.length).toBeGreaterThan(0);
		expect(newValue().uuid.value).not.toBe(value.uuid.value);
	});
});

describe('resolveField label precedence', () => {
	it('lets booleanFieldConfig label win over options.label', () => {
		const descriptor = booleanFieldConfig('f', 'Explicit Label', { label: 'Options Label' });
		expect(resolveField(descriptor).label).toBe('Explicit Label');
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
