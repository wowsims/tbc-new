import type { MeleeCritCapInfo } from '@generated/proto/api';
import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Skeleton } from '@ui-kit/Skeleton';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { useId } from 'react';

import { TooltipRow } from './TooltipRow';
import { critCapClass } from './utils/stat_display';

export interface CritCapRowProps {
	// Absent until the sim has sent the stats, which the row skeletons for.
	info?: MeleeCritCapInfo;
	text: string;
	pending?: boolean;
}

export const CritCapRow = ({ info, text, pending }: CritCapRowProps) => {
	const id = useId();
	return (
		<tr data-testid="character-stats-table-row" className="ui-character-stats-row">
			<td className="ui-character-stats-label">{i18n.t('sidebar.character_stats.melee_crit_cap')}</td>
			<td className="ui-character-stats-value">
				{pending || !info ? (
					<Skeleton />
				) : (
					<>
						<div className="ui-stat-value-link-container">
							<Button variant="unstyled" data-testid="stat-value-link" className={critCapClass(info.delta)} {...tooltipAnchorProps(id)}>
								{`${text} `}
							</Button>
						</div>
						<Tooltip
							id={id}
							content={
								<div>
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.glancing')} value={`${info.glancing.toFixed(2)}%`} />
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.suppression')} value={`${info.suppression.toFixed(2)}%`} />
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.to_hit_cap')} value={`${info.remainingHit.toFixed(2)}%`} />
									{info.heroicStrikeQueued && (
										<div data-testid="crit-cap-heroic-strike-queued" className="text-sm text-muted">
											{i18n.t('sidebar.character_stats.attack_table.heroic_strike_queued')}
										</div>
									)}
									<TooltipRow
										label={i18n.t('sidebar.character_stats.attack_table.to_exp_cap')}
										value={`${info.remainingExpertise.toFixed(2)}%`}
									/>
									{info.block > 0 && (
										<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.block')} value={`${info.block.toFixed(2)}%`} />
									)}
									{info.specOffset !== 0 && (
										<TooltipRow
											label={i18n.t('sidebar.character_stats.attack_table.spec_offsets')}
											value={`${info.specOffset.toFixed(2)}%`}
										/>
									)}
									<TooltipRow label={i18n.t('sidebar.character_stats.attack_table.final_crit_cap')} value={`${info.critCap.toFixed(2)}%`} />
									<hr />
									<TooltipRow
										label={i18n.t('sidebar.character_stats.attack_table.can_raise_by')}
										value={`${(info.remainingExpertise + info.remainingHit).toFixed(2)}%`}
									/>
								</div>
							}
						/>
					</>
				)}
			</td>
		</tr>
	);
};
