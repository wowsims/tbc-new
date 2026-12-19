import { translateMobType } from '@i18n/localization';
import type { VersusLog } from '@sim/proto/combat_log';
import { Pill } from '@ui-kit/Pill';

export interface VersusTagProps {
	versus: VersusLog;
}

/** The mob type a hit that took a versus bonus is tagged with. */
export const VersusTag = ({ versus }: VersusTagProps) => (
	<Pill tone="warning" size="xs" rounded="xs" testId="versus-tag">
		{translateMobType(versus.mobType)}
	</Pill>
);
