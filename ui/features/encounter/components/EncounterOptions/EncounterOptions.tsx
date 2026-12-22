import i18n from '@i18n/config';
import type { Encounter } from '@sim/raid/encounter';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { FieldSection } from '@ui-kit/FieldSection';

import { useShownTargetInputs } from '../../hooks/useShownTargetInputs';
import { TargetInputsPicker } from '../TargetsPicker';

export interface EncounterOptionsProps {
	encounter: Encounter;
}

export const EncounterOptions = ({ encounter }: EncounterOptionsProps) => {
	const { fields, flags } = useShownTargetInputs(encounter, 0);
	if (!fields.length && !flags.length) return null;

	return (
		<FieldSection
			title={i18n.t('settings_tab.encounter.groups.target_options', { name: encounter.getTargets()[0].name })}
			flags={flags.length > 0 ? <TargetInputsPicker encounter={encounter} targetIndex={0} inputs={flags} /> : undefined}
			testId="encounter-options">
			{fields.length > 0 && (
				<FieldGrid columns={2}>
					<TargetInputsPicker encounter={encounter} targetIndex={0} inputs={fields} />
				</FieldGrid>
			)}
		</FieldSection>
	);
};
