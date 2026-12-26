import { ConnectedNumberListField } from '@features/inputs/components/ConnectedTextField';
import type { ActionID as ActionIdProto } from '@generated/proto/common';
import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import type { ActionId } from '@sim/proto/action_id';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { tooltipAnchorProps } from '@ui-kit/Tooltip';
import { type ReactNode, useMemo } from 'react';

import { ChoiceRow } from '../OptionRows/ChoiceRow';
import { actionPickerConfig, deleteCooldown, timingsPickerConfig } from './utils';

export interface CooldownRowViewProps {
	deleteTooltipId: string;
	onDelete: () => void;
	actionPicker: ReactNode;
	timingsPicker: ReactNode;
}

export const CooldownRowView = ({ deleteTooltipId, onDelete, actionPicker, timingsPicker }: CooldownRowViewProps) => (
	<div className="flex items-center gap-2" data-testid="cooldown-picker">
		<div className="min-w-0 flex-1">{actionPicker}</div>
		{timingsPicker}
		<Button
			variant="unstyled"
			aria-label={i18n.t('rotation_tab.cooldowns.delete_tooltip')}
			className="text-link-danger"
			data-testid="delete-cooldown"
			onClick={onDelete}
			{...tooltipAnchorProps(deleteTooltipId)}>
			<Icon name="xmark" style="base" size="xl" />
		</Button>
	</div>
);

export interface CooldownRowProps {
	index: number;
	id: ActionIdProto | undefined;
	available: ReadonlyArray<ActionId>;
	deleteTooltipId: string;
}

/** A cooldown and the times it is used at. */
export const CooldownRow = ({ index, id, available, deleteTooltipId }: CooldownRowProps) => {
	const player = usePlayer();
	const actionConfig = useMemo(() => actionPickerConfig(available, index, id), [available, index, id]);
	const timingsConfig = useMemo(() => timingsPickerConfig(index), [index]);

	return (
		<CooldownRowView
			deleteTooltipId={deleteTooltipId}
			onDelete={() => deleteCooldown(player, index)}
			actionPicker={<ChoiceRow player={player} config={actionConfig} label={i18n.t('rotation_tab.cooldowns.title')} />}
			timingsPicker={<ConnectedNumberListField modObject={player} config={timingsConfig} />}
		/>
	);
};
