import { ConnectedBooleanPicker } from '@features/inputs/components/ConnectedBooleanPicker';
import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import { ItemSwapPicker } from '@features/item-swap';
import type { ItemSlot } from '@generated/proto/common';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { FieldGrid } from '@ui-kit/FieldGrid';

import { SwapConsumesPicker } from '../SwapConsumesPicker';

export interface OtherSettingsProps {
	inputs: ReadonlyArray<InputConfig<Player<any>>>;
	itemSlots: ReadonlyArray<ItemSlot>;
}

/**
 * The spec's other inputs: the numbers and choices two to a line with their labels above, then the on/off ones, each a
 * box with its label after it, then item swapping.
 */
export const OtherSettings = ({ inputs, itemSlots }: OtherSettingsProps) => {
	const player = usePlayer();
	const fields = inputs.filter(config => config.type !== 'boolean');
	const checks = inputs.flatMap(config => (config.type === 'boolean' ? [config] : []));
	return (
		<>
			{fields.length > 0 && (
				<FieldGrid columns={2}>
					{fields.map(config => (
						<ConnectedInput key={config.id} config={config} />
					))}
				</FieldGrid>
			)}
			{checks.map(config => (
				<ConnectedBooleanPicker key={config.id} modObject={player} config={{ ...config, layout: 'inline' }} />
			))}
			{itemSlots.length > 0 && (
				<ItemSwapPicker itemSlots={itemSlots}>
					<SwapConsumesPicker />
				</ItemSwapPicker>
			)}
		</>
	);
};
