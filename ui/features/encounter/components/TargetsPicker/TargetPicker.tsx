import { ConnectedBooleanPicker } from '@features/inputs/components/ConnectedBooleanPicker';
import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import { ConnectedNumberField } from '@features/inputs/components/ConnectedTextField';
import { SpellSchool, Stat, Target as TargetProto } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateSpellSchool } from '@i18n/localization';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import type { Encounter } from '@sim/raid/encounter';
import { Field } from '@ui-kit/Field';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { FieldSection } from '@ui-kit/FieldSection';
import clsx from 'clsx';
import { type ReactNode, useMemo } from 'react';

import { useShownTargetInputs } from '../../hooks/useShownTargetInputs';
import { TargetInputsPicker } from './TargetInputsPicker';
import {
	aiConfig,
	bleedImmuneConfig,
	booleanConfigs,
	levelConfig,
	mobTypeConfig,
	npcConfig,
	numberConfigs,
	spellSchoolConfig,
	statConfig,
	tankIndexConfig,
	type TargetFieldContext,
	unitClassConfig,
} from './utils/configs';

export interface TargetPickerViewProps {
	/** Who the target is: NPC preset, AI, mob type, level, class and tank. */
	identity: ReactNode;
	/** The target's own input fields, under the identity fields. */
	inputs?: ReactNode;
	/** Immune to Bleeds and the target's own Bool inputs. */
	identityFlags: ReactNode;
	/** Health, armor and, in a threat sim, block value. */
	defenses: ReactNode;
	resistances: ReactNode;
	/** The fields only a threat sim reads. Without them the other two groups share the width. */
	attacks?: ReactNode;
	attackFlags?: ReactNode;
}

const SECTION_TEST_ID = 'target-picker-section';

export const TargetPickerView = ({ identity, inputs, identityFlags, defenses, resistances, attacks, attackFlags }: TargetPickerViewProps) => (
	// Wide enough, the groups sit side by side; on a narrow screen, one under the other.
	<div className="@container">
		<Field testId="target-picker-root" className={clsx('grid grid-cols-1 gap-4', attacks ? '@4xl:grid-cols-3' : '@xl:grid-cols-2')}>
			<FieldSection title={i18n.t('settings_tab.encounter.target')} flags={identityFlags} testId={SECTION_TEST_ID}>
				<FieldGrid>{identity}</FieldGrid>
				{inputs}
			</FieldSection>
			<FieldSection title={i18n.t('settings_tab.encounter.groups.defenses')} testId={SECTION_TEST_ID}>
				<FieldGrid>{defenses}</FieldGrid>
				<span className="text-2xs text-muted">{i18n.t('settings_tab.encounter.groups.resistances')}</span>
				<FieldGrid columns={5} className="gap-1 [&_.ui-field-label]:text-xs">
					{resistances}
				</FieldGrid>
			</FieldSection>
			{attacks && (
				<FieldSection title={i18n.t('settings_tab.encounter.groups.attacks')} flags={attackFlags} testId={SECTION_TEST_ID}>
					<FieldGrid>{attacks}</FieldGrid>
				</FieldSection>
			)}
		</Field>
	</div>
);

const RESISTANCE_SCHOOLS = [
	[Stat.StatArcaneResistance, SpellSchool.SpellSchoolArcane],
	[Stat.StatFireResistance, SpellSchool.SpellSchoolFire],
	[Stat.StatFrostResistance, SpellSchool.SpellSchoolFrost],
	[Stat.StatNatureResistance, SpellSchool.SpellSchoolNature],
	[Stat.StatShadowResistance, SpellSchool.SpellSchoolShadow],
] as const;

export interface TargetPickerProps {
	encounter: Encounter;
	targetIndex: number;
}

export const TargetPicker = ({ encounter, targetIndex }: TargetPickerProps) => {
	const { threat: showThreatMetrics } = useDisplayMetrics(encounter.sim);
	const context = useMemo(
		(): TargetFieldContext => ({
			encounter,
			targetIndex,
			getTarget: () => encounter.getTarget(targetIndex) || TargetProto.create(),
		}),
		[encounter, targetIndex],
	);

	const npc = useMemo(() => npcConfig(context), [context]);
	const ai = useMemo(() => aiConfig(context), [context]);
	const level = useMemo(() => levelConfig(context), [context]);
	const unitClass = useMemo(() => unitClassConfig(context), [context]);
	const mobType = useMemo(() => mobTypeConfig(context), [context]);
	const tankIndex = useMemo(() => tankIndexConfig(context), [context]);
	const defenses = useMemo(
		() => [Stat.StatHealth, Stat.StatArmor, ...(showThreatMetrics ? [Stat.StatBlockValue] : [])].map(stat => statConfig(context, stat)),
		[context, showThreatMetrics],
	);
	const resistances = useMemo(() => RESISTANCE_SCHOOLS.map(([stat, school]) => statConfig(context, stat, translateSpellSchool(school))), [context]);
	const attackPower = useMemo(() => statConfig(context, Stat.StatAttackPower), [context]);
	const numbers = useMemo(() => numberConfigs(context), [context]);
	const booleans = useMemo(() => booleanConfigs(context), [context]);
	const bleedImmune = useMemo(() => bleedImmuneConfig(context), [context]);
	const spellSchool = useMemo(() => spellSchoolConfig(context), [context]);
	const inputs = useShownTargetInputs(encounter, targetIndex);

	return (
		<TargetPickerView
			identity={
				<>
					<ConnectedChoiceField modObject={null} config={npc} />
					<ConnectedChoiceField modObject={null} config={ai} />
					<ConnectedChoiceField modObject={null} config={mobType} />
					<ConnectedChoiceField modObject={null} config={level} />
					<ConnectedChoiceField modObject={null} config={unitClass} />
					{showThreatMetrics && <ConnectedChoiceField modObject={null} config={tankIndex} />}
				</>
			}
			inputs={
				inputs.fields.length > 0 && (
					<FieldGrid columns={2}>
						<TargetInputsPicker encounter={encounter} targetIndex={targetIndex} inputs={inputs.fields} />
					</FieldGrid>
				)
			}
			identityFlags={
				<>
					<ConnectedBooleanPicker modObject={null} config={bleedImmune} />
					<TargetInputsPicker encounter={encounter} targetIndex={targetIndex} inputs={inputs.flags} />
				</>
			}
			defenses={defenses.map(config => (
				<ConnectedNumberField key={config.id} modObject={null} config={config} />
			))}
			resistances={resistances.map(config => (
				<ConnectedNumberField key={config.id} modObject={null} config={config} />
			))}
			attacks={
				showThreatMetrics && (
					<>
						{numbers.map(config => (
							<ConnectedNumberField key={config.id} modObject={null} config={config} />
						))}
						<ConnectedNumberField modObject={null} config={attackPower} />
						<ConnectedChoiceField modObject={null} config={spellSchool} />
					</>
				)
			}
			attackFlags={booleans.map(config => (
				<ConnectedBooleanPicker key={config.id} modObject={null} config={config} />
			))}
		/>
	);
};
