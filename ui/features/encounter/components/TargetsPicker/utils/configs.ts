import type { BooleanPickerConfig } from '@features/inputs/components/ConnectedBooleanPicker';
import type { ChoiceFieldConfig } from '@features/inputs/components/ConnectedChoiceField';
import type { NumberFieldConfig } from '@features/inputs/components/ConnectedTextField';
import { Class, InputType, MobType, SpellSchool, Stat, Target as TargetProto, TargetInput } from '@generated/proto/common';
import i18n from '@i18n/config';
import { getClassI18nKey } from '@i18n/entity_mapping';
import {
	tankIndexOptions,
	translateClass,
	translateMobType,
	translateSpellSchool,
	translateStat,
	translateTargetInputLabel,
	translateTargetInputTooltip,
} from '@i18n/localization';
import { CREATURE_ARMOR_BY_CLASS } from '@sim/constants/creature_armor';
import type { Encounter } from '@sim/raid/encounter';
import { subscribeEncounterField } from '@sim/state/subscriptions';
import { distinct } from '@sim/utils/collections';
import { randomUUID } from '@sim/utils/misc';

import { trackEvent, type TrackEventProps } from '../../../../../tracking/utils';
import { targetFlag } from '../../../model/target_flags';

const mobTypeEnumValues = [
	MobType.MobTypeUnknown,
	MobType.MobTypeBeast,
	MobType.MobTypeDemon,
	MobType.MobTypeDragonkin,
	MobType.MobTypeElemental,
	MobType.MobTypeGiant,
	MobType.MobTypeHumanoid,
	MobType.MobTypeMechanical,
	MobType.MobTypeUndead,
].map(value => ({ name: translateMobType(value), value }));

const spellSchoolValues = [
	SpellSchool.SpellSchoolPhysical,
	SpellSchool.SpellSchoolArcane,
	SpellSchool.SpellSchoolFire,
	SpellSchool.SpellSchoolFrost,
	SpellSchool.SpellSchoolHoly,
	SpellSchool.SpellSchoolNature,
	SpellSchool.SpellSchoolShadow,
].map(value => ({ name: translateSpellSchool(value), value }));

const targetId = (targetIndex: number, name: string) => `target-${targetIndex}-picker-${name}`;

const equalTargetsIgnoreInputs = (target1: TargetProto | undefined, target2: TargetProto | undefined): boolean => {
	if (!!target1 !== !!target2) return false;
	if (!target1) return true;
	const modTarget2 = TargetProto.clone(target2!);
	modTarget2.targetInputs = target1.targetInputs;
	return TargetProto.equals(target1, modTarget2);
};

export interface TargetFieldContext {
	encounter: Encounter;
	targetIndex: number;
	getTarget: () => TargetProto;
}

const onTargets = (encounter: Encounter) => () => subscribeEncounterField(encounter, 'targets');

interface TargetField<T> {
	name: string;
	/** The field's locale key. */
	key: string;
	/** The tracking label, `key` when left out. */
	label?: string;
	get: (target: TargetProto) => T;
	set: (target: TargetProto, value: T) => void;
}

const targetField = <T extends number | boolean>(
	{ encounter, targetIndex, getTarget }: TargetFieldContext,
	{ name, key, label = key, get, set }: TargetField<T>,
) => ({
	id: targetId(targetIndex, name),
	label: i18n.t(`settings_tab.encounter.${key}.label`),
	labelTooltip: i18n.t(`settings_tab.encounter.${key}.tooltip`),
	storeSubscribe: onTargets(encounter),
	getValue: () => get(getTarget()),
	setValue: (_: null, newValue: T) => {
		trackEvent({ action: 'settings', category: 'targets', label, value: newValue });
		encounter.modifyTarget(targetIndex, target => set(target, newValue));
	},
});

// A preset's path names its raid before the boss, and half the grid cuts the boss off.
const PRESET_PATH_CLASSES = ['col-span-full'];

export const npcConfig = ({ encounter, targetIndex, getTarget }: TargetFieldContext): ChoiceFieldConfig<null> => {
	const presetTargets = encounter.sim.db.getAllPresetTargets();
	return {
		id: targetId(targetIndex, 'npc'),
		label: i18n.t('settings_tab.encounter.npc.label'),
		labelTooltip: i18n.t('settings_tab.encounter.npc.tooltip'),
		extraClassNames: PRESET_PATH_CLASSES,
		values: [{ name: i18n.t('common.custom'), value: -1 }].concat(presetTargets.map((preset, index) => ({ name: preset.path, value: index }))),
		storeSubscribe: onTargets(encounter),
		getValue: () => presetTargets.findIndex(preset => equalTargetsIgnoreInputs(getTarget(), preset.target)),
		setValue: (_: null, newValue: number) => {
			if (newValue === -1) return;
			const preset = presetTargets[newValue];
			trackEvent({ action: 'settings', category: 'targets', label: 'preset', value: preset.target?.name || preset.path });
			encounter.applyPresetTarget(preset, targetIndex);
		},
	};
};

export const aiConfig = ({ encounter, targetIndex, getTarget }: TargetFieldContext): ChoiceFieldConfig<null> => {
	const presetTargets = encounter.sim.db.getAllPresetTargets();
	const byNpcId = distinct(presetTargets, (a, b) => a.target?.id === b.target?.id);
	return {
		id: targetId(targetIndex, 'ai'),
		label: i18n.t('settings_tab.encounter.ai.label'),
		labelTooltip: i18n.t('settings_tab.encounter.ai.tooltip'),
		extraClassNames: PRESET_PATH_CLASSES,
		values: [{ name: i18n.t('common.none'), value: 0 }].concat(byNpcId.map(preset => ({ name: preset.path, value: preset.target!.id }))),
		storeSubscribe: onTargets(encounter),
		getValue: () => getTarget().id,
		setValue: (_: null, newValue: number) => {
			encounter.modifyTarget(targetIndex, target => {
				target.id = newValue;
				trackEvent({ action: 'settings', category: 'targets', label: 'ai', value: target.name });
				target.targetInputs = (presetTargets.find(preset => target.id === preset.target?.id)?.target?.targetInputs || []).map(input =>
					TargetInput.clone(input),
				);
			});
		},
	};
};

export const levelConfig = ({ encounter, targetIndex, getTarget }: TargetFieldContext): ChoiceFieldConfig<null> => ({
	id: targetId(targetIndex, 'level'),
	label: i18n.t('settings_tab.encounter.level'),
	values: [73, 72, 71, 70, 68].map(value => ({ name: String(value), value })),
	storeSubscribe: onTargets(encounter),
	getValue: () => getTarget().level,
	setValue: (_: null, newValue: number) => {
		trackEvent({ action: 'settings', category: 'targets', label: 'level', value: newValue });
		encounter.modifyTarget(targetIndex, target => {
			target.level = newValue;
			setCreatureArmor(target);
		});
	},
});

const unitClassOf = (target: TargetProto) => (CREATURE_ARMOR_BY_CLASS[target.unitClass] ? target.unitClass : Class.ClassWarrior);

/** The armor a creature of the target's level and class has. */
const setCreatureArmor = (target: TargetProto) => {
	const armor = CREATURE_ARMOR_BY_CLASS[unitClassOf(target)]?.[target.level];
	if (armor !== undefined) target.stats[Stat.StatArmor] = armor;
};

const unitClassValues = Object.keys(CREATURE_ARMOR_BY_CLASS).map(key => {
	const value = Number(key) as Class;
	return { name: translateClass(getClassI18nKey(value)), value };
});

export const unitClassConfig = (context: TargetFieldContext): ChoiceFieldConfig<null> => ({
	...targetField(context, {
		name: 'unit-class',
		key: 'unit_class',
		get: unitClassOf,
		set: (target, value: number) => {
			// A warrior stays unset, so a preset target still reads as that preset.
			target.unitClass = value === Class.ClassWarrior ? Class.ClassUnknown : value;
			setCreatureArmor(target);
		},
	}),
	values: unitClassValues,
});

export const mobTypeConfig = (context: TargetFieldContext): ChoiceFieldConfig<null> => ({
	...targetField(context, {
		name: 'mob-type',
		key: 'mob_type',
		get: target => target.mobType,
		set: (target, value) => {
			target.mobType = value;
		},
	}),
	values: mobTypeEnumValues,
});

export const tankIndexConfig = (context: TargetFieldContext): ChoiceFieldConfig<null> => ({
	...targetField(context, {
		name: 'tanked-by',
		key: 'tanked_by',
		label: 'tank_index',
		get: target => target.tankIndex,
		set: (target, value) => {
			target.tankIndex = value;
		},
	}),
	values: tankIndexOptions(),
});

export const statConfig = ({ encounter, targetIndex, getTarget }: TargetFieldContext, stat: Stat, label = translateStat(stat)) =>
	({
		id: `target-${targetIndex}-picker-stats-${stat}`,
		label,
		storeSubscribe: onTargets(encounter),
		getValue: () => getTarget().stats[stat],
		setValue: (_: null, newValue: number) => {
			encounter.modifyTarget(targetIndex, target => {
				target.stats[stat] = newValue;
			});
		},
	}) satisfies NumberFieldConfig<null>;

interface NumberField extends TargetField<number> {
	float?: boolean;
}

const NUMBER_FIELDS: Array<NumberField> = [
	{
		name: 'swing-speed',
		key: 'swing_speed',
		float: true,
		get: target => target.swingSpeed,
		set: (target, value) => {
			target.swingSpeed = value;
		},
	},
	{
		name: 'min-base-damage',
		key: 'min_base_damage',
		get: target => target.minBaseDamage,
		set: (target, value) => {
			target.minBaseDamage = value;
		},
	},
	{
		name: 'damage-spread',
		key: 'damage_spread',
		float: true,
		get: target => target.damageSpread,
		set: (target, value) => {
			target.damageSpread = value;
		},
	},
];

export const numberConfigs = (context: TargetFieldContext): Array<NumberFieldConfig<null>> =>
	NUMBER_FIELDS.map(field => ({ ...targetField(context, field), float: field.float }));

interface BooleanField extends TargetField<boolean> {
	enabledWhen?: (target: TargetProto) => boolean;
}

const BOOLEAN_FIELDS: Array<BooleanField> = [
	{
		...targetFlag('dual_wield'),
		name: 'dual-wield',
		set: (target, value) => {
			target.dualWield = value;
		},
	},
	{
		name: 'dw-miss-penalty',
		key: 'dual_wield_penalty',
		get: target => target.dualWieldPenalty,
		set: (target, value) => {
			target.dualWieldPenalty = value;
		},
		enabledWhen: target => target.dualWield,
	},
	{
		...targetFlag('parry_haste'),
		name: 'parry-haste',
		set: (target, value) => {
			target.parryHaste = value;
		},
	},
	{
		...targetFlag('can_crush'),
		name: 'can-crush',
		set: (target, value) => {
			target.canCrush = value;
		},
	},
];

const booleanConfig = (context: TargetFieldContext, field: BooleanField): BooleanPickerConfig<null> => ({
	...targetField(context, field),
	layout: 'inline',
	size: 'xs',
	reverse: true,
	...(field.enabledWhen ? { enableWhen: () => field.enabledWhen!(context.getTarget()) } : {}),
});

export const booleanConfigs = (context: TargetFieldContext): Array<BooleanPickerConfig<null>> => BOOLEAN_FIELDS.map(field => booleanConfig(context, field));

export const bleedImmuneConfig = (context: TargetFieldContext): BooleanPickerConfig<null> =>
	booleanConfig(context, {
		...targetFlag('bleed_immune'),
		name: 'bleed-immune',
		set: (target, value) => {
			target.bleedImmune = value;
		},
	});

export const spellSchoolConfig = (context: TargetFieldContext): ChoiceFieldConfig<null> => ({
	...targetField(context, {
		name: 'spell-school',
		key: 'spell_school',
		get: target => target.spellSchool,
		set: (target, value) => {
			target.spellSchool = value;
		},
	}),
	values: spellSchoolValues,
});

export const targetInputConfig = (encounter: Encounter, targetIndex: number, inputIndex: number, input: TargetInput) => {
	const getTargetInput = () => encounter.getTarget(targetIndex)!.targetInputs[inputIndex] || TargetInput.create();
	const tracking: TrackEventProps = { action: 'settings', category: 'targets', label: input.label };
	const write =
		<T>(apply: (target: TargetInput, value: T) => void) =>
		(_: null, newValue: T) => {
			trackEvent({ ...tracking, value: newValue as string | number | boolean });
			encounter.modifyTarget(targetIndex, target => {
				const draft = target.targetInputs[inputIndex];
				if (draft) apply(draft, newValue);
			});
		};
	const shared = {
		id: randomUUID(),
		label: translateTargetInputLabel(input.label),
		labelTooltip: translateTargetInputTooltip(input.label, input.tooltip),
		storeSubscribe: () => subscribeEncounterField(encounter, 'targets'),
	};

	if (input.inputType === InputType.Number) {
		return {
			kind: 'number' as const,
			config: {
				...shared,
				float: true,
				getValue: () => getTargetInput().numberValue,
				setValue: write<number>((draft, value) => {
					draft.numberValue = value;
				}),
			} satisfies NumberFieldConfig<null>,
		};
	}
	if (input.inputType === InputType.Bool) {
		return {
			kind: 'boolean' as const,
			config: {
				...shared,
				layout: 'inline',
				size: 'xs',
				reverse: true,
				getValue: () => getTargetInput().boolValue,
				setValue: write<boolean>((draft, value) => {
					draft.boolValue = value;
				}),
			} satisfies BooleanPickerConfig<null>,
		};
	}
	if (input.inputType === InputType.Enum) {
		return {
			kind: 'enum' as const,
			config: {
				...shared,
				labelTooltip: undefined,
				values: input.enumOptions.map((option, index) => ({ value: index, name: option })),
				getValue: () => getTargetInput().enumValue,
				setValue: write<number>((draft, value) => {
					draft.enumValue = value;
				}),
			} satisfies ChoiceFieldConfig<null>,
		};
	}
	return { kind: 'none' as const };
};
