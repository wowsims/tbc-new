import { ACTION_ID_SET } from './action_id_sets';
import { UNIT_SET } from './unit_sets';

export type DEFAULT_UNIT_REF = 'self' | 'currentTarget';

export interface FieldOptions {
	label?: string;
	labelTooltip?: string;
	/** Text that runs long, such as a schedule's list of times: the field gets a wide input under its label. */
	wide?: boolean;
}

// The DOM-free half of an APL picker field: which proto field it edits, how to
// label it, and a `type` tag naming the picker the view should build for it.
type FieldDescriptorPayloads = {
	// Rendered by AplField and its `fields/`.
	actionId: { field: string; actionIdSet: ACTION_ID_SET; unitRefField?: string; defaultUnitRef?: DEFAULT_UNIT_REF; options?: FieldOptions };
	unit: { field: string; unitSet: UNIT_SET; options?: FieldOptions };
	boolean: { field: string; label?: string; options?: FieldOptions };
	number: { field: string; float: boolean; options?: FieldOptions };
	string: { field: string; options?: FieldOptions };
	variableName: { field: string; options?: FieldOptions };
	placeholderName: { field: string; options?: FieldOptions };
	groupName: { field: string; options?: FieldOptions };
	groupReferenceVariables: { field: string; groupNameField: string; options?: FieldOptions };
	eclipseType: { field: string };
	curseType: { field: string };
	autoType: { field: string };
	autoSwingType: { field: string };
	statType: { field: string };
	itemSwapSet: { field: string };
	potionSlot: { field: string };
	minIcd: object;
	reactionTime: object;
	useDotBaseValue: object;
	// Rendered by ValuePicker (they nest an APL value).
	comparisonOperator: { field: string };
	mathOperator: { field: string };
	executePhaseThreshold: { field: string };
	totemType: { field: string };
	mobType: { field: string };
	value: { field: string; options?: FieldOptions };
	valueList: { field: string };
	// Rendered by ActionPicker (they nest an APL action).
	action: { field: string };
	actionList: { field: string };
};

type Descriptor<K extends keyof FieldDescriptorPayloads> = { type: K } & FieldDescriptorPayloads[K];

export type APLFieldDescriptor = { [K in keyof FieldDescriptorPayloads]: Descriptor<K> }[keyof FieldDescriptorPayloads];

/** Everything an APL *value* kind may use — i.e. no action pickers. */
export type ValueFieldDescriptor = Exclude<APLFieldDescriptor, Descriptor<'action' | 'actionList'>>;

export function actionIdFieldConfig(
	field: string,
	actionIdSet: ACTION_ID_SET,
	unitRefField?: string,
	defaultUnitRef?: DEFAULT_UNIT_REF,
	options?: FieldOptions,
): Descriptor<'actionId'> {
	return { type: 'actionId', field, actionIdSet, unitRefField, defaultUnitRef, options };
}

export function unitFieldConfig(field: string, unitSet: UNIT_SET, options?: FieldOptions): Descriptor<'unit'> {
	return { type: 'unit', field, unitSet, options };
}

export function booleanFieldConfig(field: string, label?: string, options?: FieldOptions): Descriptor<'boolean'> {
	return { type: 'boolean', field, label, options };
}

export function numberFieldConfig(field: string, float: boolean, options?: FieldOptions): Descriptor<'number'> {
	return { type: 'number', field, float, options };
}

export function stringFieldConfig(field: string, options?: FieldOptions): Descriptor<'string'> {
	return { type: 'string', field, options };
}

export function variableNameFieldConfig(field: string, options?: FieldOptions): Descriptor<'variableName'> {
	return { type: 'variableName', field, options };
}

export function placeholderNameFieldConfig(field: string, options?: FieldOptions): Descriptor<'placeholderName'> {
	return { type: 'placeholderName', field, options };
}

export function groupNameFieldConfig(field: string, options?: FieldOptions): Descriptor<'groupName'> {
	return { type: 'groupName', field, options };
}

export function groupReferenceVariablesFieldConfig(field: string, groupNameField: string, options?: FieldOptions): Descriptor<'groupReferenceVariables'> {
	return { type: 'groupReferenceVariables', field, groupNameField, options };
}

export function eclipseTypeFieldConfig(field: string): Descriptor<'eclipseType'> {
	return { type: 'eclipseType', field };
}

export function curseTypeFieldConfig(field: string): Descriptor<'curseType'> {
	return { type: 'curseType', field };
}

export function autoTypeFieldConfig(field: string): Descriptor<'autoType'> {
	return { type: 'autoType', field };
}

export function autoSwingTypeFieldConfig(field: string): Descriptor<'autoSwingType'> {
	return { type: 'autoSwingType', field };
}

function statTypeFieldConfig(field: string): Descriptor<'statType'> {
	return { type: 'statType', field };
}

/** What a kind with three stat types starts with, none picked, and the fields that pick them. */
export const NO_STAT_TYPES = { statType1: -1, statType2: -1, statType3: -1 };
export const STAT_TYPE_FIELDS = [statTypeFieldConfig('statType1'), statTypeFieldConfig('statType2'), statTypeFieldConfig('statType3')];

export function itemSwapSetFieldConfig(field: string): Descriptor<'itemSwapSet'> {
	return { type: 'itemSwapSet', field };
}

export function potionSlotFieldConfig(field: string): Descriptor<'potionSlot'> {
	return { type: 'potionSlot', field };
}

export const minIcdInput: Descriptor<'minIcd'> = { type: 'minIcd' };

export function reactionTimeCheckbox(): Descriptor<'reactionTime'> {
	return { type: 'reactionTime' };
}

export function makeUseDotBaseValueCheckbox(): Descriptor<'useDotBaseValue'> {
	return { type: 'useDotBaseValue' };
}

export function comparisonOperatorFieldConfig(field: string): Descriptor<'comparisonOperator'> {
	return { type: 'comparisonOperator', field };
}

export function mathOperatorFieldConfig(field: string): Descriptor<'mathOperator'> {
	return { type: 'mathOperator', field };
}

export function executePhaseThresholdFieldConfig(field: string): Descriptor<'executePhaseThreshold'> {
	return { type: 'executePhaseThreshold', field };
}

export function totemTypeFieldConfig(field: string): Descriptor<'totemType'> {
	return { type: 'totemType', field };
}

export function mobTypeFieldConfig(field: string): Descriptor<'mobType'> {
	return { type: 'mobType', field };
}

export function valueFieldConfig(field: string, options?: FieldOptions): Descriptor<'value'> {
	return { type: 'value', field, options };
}

export function valueListFieldConfig(field: string): Descriptor<'valueList'> {
	return { type: 'valueList', field };
}

export function actionFieldConfig(field: string): Descriptor<'action'> {
	return { type: 'action', field };
}

export function actionListFieldConfig(field: string): Descriptor<'actionList'> {
	return { type: 'actionList', field };
}
