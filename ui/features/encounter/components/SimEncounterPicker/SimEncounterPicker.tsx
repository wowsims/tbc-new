import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';

import { usePickableEncounters } from '../../hooks/usePickableEncounters';
import { formatEncounterSummary, isLoadedEncounter } from '../../model/encounter_list';
import { ConnectedEncounterCard } from '../EncounterCard';
import { EncounterChoice, type EncounterChoiceProps } from '../EncounterChoice';

const CUSTOM = -1;

export interface SimEncounterPickerViewProps {
	/** The block's test id, which the select's and the summary's ids are built from. Two pickers on one page each take their own. */
	id?: string;
	/** The spec's preset encounters, then the saved ones. */
	names: readonly string[];
	/** The index in `names` of the first encounter the live one equals, or -1 when none does, which shows Custom. */
	picked: number;
	summary: string;
	onPick(index: number): void;
	renderOptionTooltip?: EncounterChoiceProps<number>['renderOptionTooltip'];
}

export const SimEncounterPickerView = ({ id = 'sim-encounter', names, picked, summary, onPick, renderOptionTooltip }: SimEncounterPickerViewProps) => (
	<EncounterChoice
		id={id}
		className="gap-0"
		label={i18n.t('sidebar.encounter.label')}
		labelTooltip={i18n.t('sidebar.encounter.tooltip')}
		options={[
			...(picked === CUSTOM ? [{ value: CUSTOM, label: i18n.t('common.custom') }] : []),
			...names.map((name, index) => ({ value: index, label: name })),
		]}
		value={picked}
		summary={summary}
		renderOptionTooltip={renderOptionTooltip}
		onChange={index => index !== CUSTOM && onPick(index)}
	/>
);

export const SimEncounterPicker = ({ id }: Pick<SimEncounterPickerViewProps, 'id'>) => {
	const { sim } = useSimHost();
	const { current, encounters } = usePickableEncounters();

	return (
		<SimEncounterPickerView
			id={id}
			names={encounters.map(({ name }) => name)}
			picked={encounters.findIndex(({ encounter }) => isLoadedEncounter(encounter, current))}
			summary={formatEncounterSummary(current)}
			onPick={index => sim.encounter.fromProto(encounters[index].encounter)}
			renderOptionTooltip={({ value }) => {
				const entry = encounters[value];
				return entry && <ConnectedEncounterCard {...entry} />;
			}}
		/>
	);
};
