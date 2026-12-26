import type { MeleeCritCapInfo } from '@generated/proto/api';
import i18n from '@i18n/config';
import { formatToPercent } from '@sim/utils/format';

import { TooltipRow } from './TooltipRow';
import { critCapClass, critCapState, twoDecimalPercent } from './utils/stat_display';

export interface CritCapTooltipBodyProps {
	info: MeleeCritCapInfo;
	/** The hand or hands the cap holds for, as the text names them. */
	hand: string;
}

/** A share the sum adds or takes away. One that rounds to zero has no sign. */
const signedShare = (value: number): string => formatToPercent(value, { minimumFractionDigits: 2, signDisplay: 'exceptZero' });

export const CritCapTooltipBody = ({ info, hand }: CritCapTooltipBodyProps) => {
	const canRaiseBy = twoDecimalPercent(info.remainingExpertise + info.remainingHit);
	return (
		<>
			<p>{i18n.t('sidebar.character_stats.attack_table.description', { hand })}</p>
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.white_hits')} value={twoDecimalPercent(100)} />
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.glancing')} value={signedShare(-info.glancing)} />
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.miss')} value={signedShare(-info.remainingHit)} />
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.dodge_parry')} value={signedShare(-info.remainingExpertise)} />
			{info.block > 0 && <TooltipRow label={i18n.t('sidebar.character_stats.attack_table.block')} value={signedShare(-info.block)} />}
			{info.specOffset !== 0 && <TooltipRow label={i18n.t('sidebar.character_stats.attack_table.proc_crit')} value={signedShare(-info.specOffset)} />}
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.suppression')} value={signedShare(info.suppression)} />
			<hr className="my-2" />
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.cap')} value={twoDecimalPercent(info.critCap)} className="font-bold" />
			<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.your_crit')} value={twoDecimalPercent(info.critCap + info.delta)} />
			<TooltipRow
				label={i18n.t(`sidebar.character_stats.crit_cap.${critCapState(info.delta)}`)}
				value={twoDecimalPercent(Math.abs(info.delta))}
				className={critCapClass(info.delta)}
			/>
			{info.heroicStrikeQueued && (
				<p data-testid="crit-cap-heroic-strike-queued" className="mt-2 mb-0">
					{i18n.t('sidebar.character_stats.attack_table.heroic_strike_queued')}
				</p>
			)}
			{canRaiseBy !== '0.00%' && <p className="mt-2 mb-0">{i18n.t('sidebar.character_stats.attack_table.can_raise_by', { amount: canRaiseBy })}</p>}
		</>
	);
};
