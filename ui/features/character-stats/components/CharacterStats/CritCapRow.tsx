import type { MeleeCritCapInfo } from '@generated/proto/api';
import i18n from '@i18n/config';
import { NoticeIcon } from '@ui-kit/Notice';
import { Skeleton } from '@ui-kit/Skeleton';
import { TableCell, TableRow } from '@ui-kit/Table';
import { Tooltip } from '@ui-kit/Tooltip';
import { TooltipAnchor } from '@ui-kit/TooltipAnchor';
import { useId } from 'react';

import { CritCapTooltipBody } from './CritCapTooltipBody';
import { critCapClass, critCapState, meleeCritCapDisplayString, twoDecimalPercent } from './utils/stat_display';

export interface CritCapRowProps {
	info: MeleeCritCapInfo;
	/** Given only for a dual wielder. A hand gets a line of its own once anything in the two tables differs. */
	offHandInfo?: MeleeCritCapInfo;
	pending?: boolean;
}

/** Equal but for rounding: each hand adds up its own mods, so equal sums can end a rounding step apart. */
const sameTable = (a: MeleeCritCapInfo, b: MeleeCritCapInfo): boolean =>
	(Object.keys(a) as (keyof MeleeCritCapInfo)[]).every(key => Math.abs(Number(a[key]) - Number(b[key])) < 1e-6);

export const CritCapRow = ({ info, offHandInfo, pending }: CritCapRowProps) => {
	const mainHandId = useId();
	const offHandId = useId();
	const hands: { info: MeleeCritCapInfo; id: string; hand: string; prefix?: string }[] =
		offHandInfo && !sameTable(info, offHandInfo)
			? [
					{
						info,
						id: mainHandId,
						hand: i18n.t('sidebar.character_stats.attack_table.main_hand'),
						prefix: i18n.t('sidebar.character_stats.hands.main'),
					},
					{
						info: offHandInfo,
						id: offHandId,
						hand: i18n.t('sidebar.character_stats.attack_table.off_hand'),
						prefix: i18n.t('sidebar.character_stats.hands.off'),
					},
				]
			: [{ info, id: mainHandId, hand: i18n.t(`sidebar.character_stats.attack_table.${offHandInfo ? 'both_hands' : 'main_hand'}`) }];
	const overCap = hands.filter(({ info }) => critCapState(info.delta) === 'over_by');
	return (
		<TableRow testId="character-stats-table-row" className="ui-character-stats-row">
			<TableCell className="ui-character-stats-label">
				{i18n.t('sidebar.character_stats.melee_crit_cap')}
				{overCap.length > 0 && !pending && (
					<NoticeIcon level="warning" size="1x" label={i18n.t('common.list_picker.warnings')} className="ml-1">
						{overCap.map(({ info, id, hand }) => (
							<p key={id} className="last:mb-0">
								{i18n.t('sidebar.character_stats.attack_table.over_cap', { amount: twoDecimalPercent(info.delta), hand })}
							</p>
						))}
					</NoticeIcon>
				)}
			</TableCell>
			<TableCell className="ui-character-stats-value">
				{pending ? (
					<Skeleton />
				) : (
					<>
						<div className="ui-stat-value-link-container">
							{hands.map(({ info, id, prefix }) => (
								<span key={id}>
									{prefix && <span className="font-normal">{prefix} </span>}
									<TooltipAnchor tooltipId={id} testId="stat-value-link" className={critCapClass(info.delta)}>
										{meleeCritCapDisplayString(info.delta)}
									</TooltipAnchor>
								</span>
							))}
						</div>
						{hands.map(({ info, id, hand }) => (
							<Tooltip key={id} id={id} content={<CritCapTooltipBody info={info} hand={hand} />} />
						))}
					</>
				)}
			</TableCell>
		</TableRow>
	);
};
