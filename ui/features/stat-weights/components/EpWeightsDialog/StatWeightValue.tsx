import { stDevToConf90 } from '@sim/utils/math';
import { Icon } from '@ui-kit/Icon';

export interface StatWeightValueProps {
	value: number;
	stdev: number;
	/** The paired samples behind the value. Without any there is no ± to show. */
	iterations: number;
	className?: string;
	sign?: 'positive' | 'negative';
}

export const StatWeightValue = ({ value, stdev, iterations, className, sign }: StatWeightValueProps) => (
	<>
		<span data-testid="results-avg" className={className} data-sign={sign}>
			{value.toFixed(2)}
		</span>
		{iterations > 0 && (
			<>
				{' '}
				<span className="whitespace-nowrap">
					{'('}
					<Icon name="plus-minus" />
					{stDevToConf90(stdev, iterations).toFixed(2)}
					{')'}
				</span>
			</>
		)}
	</>
);
