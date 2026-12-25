import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import { ConnectedNumberField } from '@features/inputs/components/ConnectedTextField';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { useDisplayMetrics } from '@sim/hooks/useDisplayMetrics';
import { useStoreField } from '@sim/hooks/useStoreField';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import type { Encounter } from '@sim/raid/encounter';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { FieldSection } from '@ui-kit/FieldSection';
import { type ReactNode, useMemo } from 'react';

import { targetsSummaryText } from '../../model/encounter_card';
import { presetEncounterCard } from '../EncounterCard';
import { EncounterOptions } from '../EncounterOptions';
import { durationConfigs, executeConfigs, minBaseDamageConfig, numAlliesConfig, presetEncounterConfig } from './utils/configs';

export interface EncounterPickerViewProps {
	duration: ReactNode;
	execute: ReactNode;
	preset: ReactNode;
	allies?: ReactNode;
	minBaseDamage?: ReactNode;
	targetInputs: ReactNode;
}

export const EncounterPickerView = ({ duration, execute, preset, allies, minBaseDamage, targetInputs }: EncounterPickerViewProps) => (
	// Wide enough, the timing sits beside the targets.
	<div className="@container" data-testid="encounter-picker-root">
		<div className="grid gap-x-section gap-y-4 @xl:grid-cols-2">
			<FieldSection title={i18n.t('settings_tab.encounter.groups.timing')} testId="encounter-timing">
				<FieldGrid columns={2}>
					{duration}
					{execute}
				</FieldGrid>
			</FieldSection>
			<FieldSection title={i18n.t('settings_tab.encounter.groups.targets')}>
				{preset}
				{(allies || minBaseDamage) && (
					<FieldGrid columns={2}>
						{allies}
						{minBaseDamage}
					</FieldGrid>
				)}
			</FieldSection>
			{targetInputs}
		</div>
	</div>
);

export const EncounterPicker = () => {
	const host = useSimHost();
	const encounter = host.sim.encounter;
	const player = host.player;
	const { damage: showDamage } = useDisplayMetrics(host.sim);

	const duration = useMemo(() => durationConfigs(), []);
	const execute = useMemo(() => executeConfigs(), []);
	const preset = useMemo(() => presetEncounterConfig(encounter), [encounter]);
	const allies = useMemo(() => numAlliesConfig(), []);
	const showAllies = useStoreSubscribe(useStoreField('itemSwap')!, () => player.shouldEnableTargetDummies());
	const minBaseDamage = useMemo(() => minBaseDamageConfig(), []);
	const presetCard = useMemo(() => presetEncounterCard(encounter), [encounter]);

	return (
		<EncounterPickerView
			duration={duration.map(config => (
				<ConnectedNumberField key={config.id} modObject={encounter} config={config} />
			))}
			execute={execute.map(config => (
				<ConnectedNumberField key={config.id} modObject={encounter} config={config} />
			))}
			preset={
				<div className="flex w-full flex-col gap-1">
					<ConnectedChoiceField modObject={encounter} config={preset} renderOptionTooltip={presetCard} />
					{showDamage && <TargetsSummary encounter={encounter} />}
				</div>
			}
			allies={
				player.canEnableTargetDummies() &&
				!player.getPlayerSpec().isHealingSpec &&
				showAllies && <ConnectedNumberField modObject={host.sim.raid} config={allies} />
			}
			minBaseDamage={player.getPlayerSpec().isTankSpec && <ConnectedNumberField modObject={encounter} config={minBaseDamage} />}
			targetInputs={<EncounterOptions encounter={encounter} />}
		/>
	);
};

const TargetsSummary = ({ encounter }: { encounter: Encounter }) => {
	const targets = useStoreSubscribe(useStoreField('encounter:targets')!, () => encounter.toProto().targets);
	return (
		<span className="text-xs text-muted" data-testid="encounter-targets-summary">
			{targetsSummaryText(targets)}
		</span>
	);
};
