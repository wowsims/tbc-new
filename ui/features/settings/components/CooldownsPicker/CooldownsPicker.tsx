import i18n from '@i18n/config';
import { usePlayer } from '@sim/context/SimHostContext';
import { useActionIds } from '@sim/hooks/useActionIds';
import { useAplRotation } from '@sim/hooks/useAplRotation';
import { Tooltip } from '@ui-kit/Tooltip';
import { useId } from 'react';

import { useAvailableCooldowns } from '../../hooks/useAvailableCooldowns';
import { AddSlot } from '../OptionRows/OptionRow';
import { CooldownRow } from './CooldownRow';
import { setCooldown } from './utils';

export const CooldownsPicker = () => {
	const player = usePlayer();
	const deleteTooltipId = useId();

	const cooldowns = useAplRotation(() => player.getSimpleCooldowns().cooldowns);
	const available = useAvailableCooldowns();
	const icons = useActionIds(available);

	return (
		<div className="flex flex-col gap-2">
			{cooldowns.map(({ id }, index) => (
				<CooldownRow key={index} index={index} id={id} available={available} deleteTooltipId={deleteTooltipId} />
			))}
			<AddSlot
				label={i18n.t('rotation_tab.cooldowns.add')}
				options={available.map((_, index) => ({
					label: icons[index]?.name ?? '',
					icon: icons[index],
					href: icons[index]?.href,
				}))}
				onAdd={index => setCooldown(player, cooldowns.length, available[index].toProto())}
			/>
			<Tooltip id={deleteTooltipId} content={i18n.t('rotation_tab.cooldowns.delete_tooltip')} />
		</div>
	);
};
