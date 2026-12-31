import i18n from '@i18n/config';
import { Box } from '@ui-kit/Box';
import { Tooltip, tooltipAnchorProps } from '@ui-kit/Tooltip';
import { type ReactNode, useId } from 'react';

import type { DropsSummary } from '../../model/drops/results';
import { formatBulkDps, formatBulkPct } from '../../model/results/format';
import { BulkDpsCell } from '../BulkDpsCell';

/** With no card to farm first, the tile shows a dash beside a best drop. `unit` labels the current gear's value, `currentLabel` names that gear. */
export type DropsSummaryViewProps = DropsSummary & { unit: string; currentLabel: string };

const t = (key: string, options: { count?: number; total?: number } = {}) => i18n.t(`bulk_tab.drops.results.${key}`, options);

interface TileProps {
	title: string;
	testId: string;
	children: ReactNode;
}

const Tile = ({ title, testId, children }: TileProps) => (
	<Box className="grid content-start gap-1" testId={testId}>
		<span className="text-xs text-gray-400">{title}</span>
		{children}
	</Box>
);

const None = () => <span className="text-gray-400">{t('no_upgrade')}</span>;

export const DropsSummaryView = ({ current, bestDrop, farmFirst, unit, currentLabel }: DropsSummaryViewProps) => {
	const tooltipId = useId();
	return (
		<div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
			<Tile title={currentLabel} testId="drops-summary-current">
				<BulkDpsCell avg={current.avg} unit={unit} plusMinus={current.plusMinus} diff={null} />
			</Tile>
			<Tile title={t('best_drop')} testId="drops-summary-best-drop">
				{bestDrop ? (
					<>
						<span className="truncate text-xl font-bold" {...tooltipAnchorProps(tooltipId, bestDrop.name)}>
							{bestDrop.name}
						</span>
						<span className="text-sm">
							<span className="text-success">{formatBulkPct(bestDrop.pct)}</span> {formatBulkDps(bestDrop.value)}
						</span>
					</>
				) : (
					<None />
				)}
			</Tile>
			<Tile title={t('farm_first')} testId="drops-summary-farm-first">
				{farmFirst ? (
					<>
						<span className="truncate text-xl font-bold" {...tooltipAnchorProps(tooltipId, farmFirst.label)}>
							{farmFirst.label}
						</span>
						<span className="text-sm">
							{t('farm_first_upgrades', { count: farmFirst.upgrades, total: farmFirst.total })}
							<span className="text-gray-400"> · {farmFirst.detail}</span>
						</span>
					</>
				) : bestDrop ? (
					<span className="text-xl text-gray-400">—</span>
				) : (
					<None />
				)}
			</Tile>
			<Tooltip id={tooltipId} />
		</div>
	);
};
