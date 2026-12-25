import type { MeleeCritCapInfo } from '@generated/proto/api';
import i18n from '@i18n/config';
import { formatToPercent } from '@sim/utils/format';
import { NoticeIcon } from '@ui-kit/Notice';
import { Skeleton } from '@ui-kit/Skeleton';
import { TableCell, TableRow } from '@ui-kit/Table';
import { Tooltip } from '@ui-kit/Tooltip';
import { TooltipAnchor } from '@ui-kit/TooltipAnchor';
import { useId } from 'react';

import { TooltipRow } from './TooltipRow';
import { critCapClass, critCapState, meleeCritCapDisplayString } from './utils/stat_display';

export interface CritCapRowProps {
	info: MeleeCritCapInfo;
	pending?: boolean;
}

const percent = (value: number): string => `${value.toFixed(2)}%`;

/** A share the sum adds or takes away. One that rounds to zero has no sign. */
const signedShare = (value: number): string => formatToPercent(value, { minimumFractionDigits: 2, signDisplay: 'exceptZero' });

export const CritCapRow = ({ info, pending }: CritCapRowProps) => {
	const id = useId();
	const state = critCapState(info.delta);
	const distance = percent(Math.abs(info.delta));
	const canRaiseBy = percent(info.remainingExpertise + info.remainingHit);
	return (
		<TableRow testId="character-stats-table-row" className="ui-character-stats-row">
			<TableCell className="ui-character-stats-label">
				{i18n.t('sidebar.character_stats.melee_crit_cap')}
				{state === 'over_by' && !pending && (
					<NoticeIcon level="warning" size="1x" label={i18n.t('common.list_picker.warnings')} className="ml-1">
						{i18n.t('sidebar.character_stats.attack_table.over_cap', { amount: distance })}
					</NoticeIcon>
				)}
			</TableCell>
			<TableCell className="ui-character-stats-value">
				{pending ? (
					<Skeleton />
				) : (
					<>
						<div className="ui-stat-value-link-container">
							<TooltipAnchor tooltipId={id} testId="stat-value-link" className={critCapClass(info.delta)}>
								{`${meleeCritCapDisplayString(info.delta)} `}
							</TooltipAnchor>
						</div>
						<Tooltip
							id={id}
							content={
								<>
									<p>{i18n.t('sidebar.character_stats.attack_table.description')}</p>
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.white_hits')} value={percent(100)} />
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.glancing')} value={signedShare(-info.glancing)} />
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.miss')} value={signedShare(-info.remainingHit)} />
									<TooltipRow
										label={i18n.t('sidebar.character_stats.attack_table.dodge_parry')}
										value={signedShare(-info.remainingExpertise)}
									/>
									{info.block > 0 && (
										<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.block')} value={signedShare(-info.block)} />
									)}
									{info.specOffset !== 0 && (
										<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.proc_crit')} value={signedShare(-info.specOffset)} />
									)}
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.suppression')} value={signedShare(info.suppression)} />
									<hr className="my-2" />
									<TooltipRow
										label={i18n.t('sidebar.character_stats.attack_table.cap')}
										value={percent(info.critCap)}
										className="font-bold"
									/>
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.your_crit')} value={percent(info.critCap + info.delta)} />
									<TooltipRow
										label={i18n.t(`sidebar.character_stats.crit_cap.${state}`)}
										value={distance}
										className={critCapClass(info.delta)}
									/>
									{info.heroicStrikeQueued && (
										<p data-testid="crit-cap-heroic-strike-queued" className="mt-2 mb-0">
											{i18n.t('sidebar.character_stats.attack_table.heroic_strike_queued')}
										</p>
									)}
									{canRaiseBy !== '0.00%' && (
										<p className="mt-2 mb-0">{i18n.t('sidebar.character_stats.attack_table.can_raise_by', { amount: canRaiseBy })}</p>
									)}
								</>
							}
						/>
					</>
				)}
			</TableCell>
		</TableRow>
	);
};
