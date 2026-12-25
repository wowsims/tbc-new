import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { useMemo } from 'react';

import { consumeConfigs } from '../ConsumesPicker/utils';
import { ChoiceRow } from '../OptionRows/ChoiceRow';
import { OptionGrid } from '../OptionRows/OptionRow';

/** The swap weapons' stones, oils and poisons, each a field labelled with its hand, as both hands can offer the same picks. */
export const SwapConsumesPicker = () => {
	const player = usePlayer() as Player<any>;
	const configs = useMemo(() => consumeConfigs(player, Database.getSync()), [player]);

	return (
		<OptionGrid>
			<ChoiceRow player={player} config={configs.swapMhImbue} labelled />
			<ChoiceRow player={player} config={configs.swapOhImbue} labelled />
		</OptionGrid>
	);
};
