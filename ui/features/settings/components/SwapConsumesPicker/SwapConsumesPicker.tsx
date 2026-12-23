import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import { Database } from '@sim/proto/database';
import { useMemo } from 'react';

import { ImbueRow } from '../ConsumesPicker';
import { consumeConfigs } from '../ConsumesPicker/utils';

export const SwapConsumesPicker = () => {
	const player = usePlayer() as Player<any>;
	const configs = useMemo(() => consumeConfigs(player, Database.getSync()), [player]);

	return <ImbueRow player={player} imbues={[configs.swapMhImbue, configs.swapOhImbue]} testId="consumes-swap-imbue" />;
};
