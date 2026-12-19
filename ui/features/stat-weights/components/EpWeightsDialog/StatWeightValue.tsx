import { stDevToConf90 } from '@sim/utils/math';
import { Icon } from '@ui-kit/Icon';

export interface StatWeightValueProps {
	value: number;
	stdev: number;
	/** The paired samples behind the value. Without any there is no ± to show. */
	samples: number;
	className?: string;
	sign?: 'positive' | 'negative';
}

export const StatWeightValue = ({ value, stdev, samples, className, sign }: StatWeightValueProps) => (
	<>
		<span data-testid="results-avg" className={className} data-sign={sign}>
			{value.toFixed(2)}
		</span>
		{samples > 0 && (
			<span className="text-2xs">
				{'('}
				<Icon name="plus-minus" size="xs" />
				{stDevToConf90(stdev, samples).toFixed(2)}
				{')'}
			</span>
		)}
	</>
);
