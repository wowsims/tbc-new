import { formatToNumber } from '@sim/utils/format';
import clsx from 'clsx';

import { formatBulkDps, formatBulkPct } from '../../model/results/format';

export interface DropsGainTextProps {
	/** The gain in percent of the value it is measured against. */
	pct: number;
	/** The value the gain reaches. */
	value: number;
	/** The gain's 95% margin in percent. Absent or 0 leaves it out. */
	marginPct?: number;
	/** `muted` greys the gain, as one that does not clear its margin reads. */
	tone?: 'positive' | 'muted';
}

/** A Drops gain as "+2.50% ±0.25 769.00": the gain, its margin, and the value it reaches. */
export const DropsGainText = ({ pct, value, marginPct = 0, tone = 'positive' }: DropsGainTextProps) => (
	<span>
		<span className={clsx('font-bold', tone === 'positive' ? 'text-success' : 'text-gray-400')}>{formatBulkPct(pct)}</span>{' '}
		{marginPct > 0 && (
			<>
				<span className="text-xs text-gray-400" data-testid="drops-gain-margin">
					±{formatToNumber(marginPct, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
				</span>{' '}
			</>
		)}
		<span className="text-xs text-gray-400">{formatBulkDps(value)}</span>
	</span>
);
