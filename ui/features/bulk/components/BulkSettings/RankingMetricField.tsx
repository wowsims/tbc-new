import { resultMetricLabel } from '@features/results/model/sim_results';
import i18n from '@i18n/config';
import type { StatSweepMetric } from '@sim/state/sim_store';
import { Field } from '@ui-kit/Field';
import { ToggleGroup } from '@ui-kit/ToggleGroup';

export interface RankingMetricFieldProps {
	options: readonly StatSweepMetric[];
	value: StatSweepMetric;
	disabled: boolean;
	onChange: (metric: StatSweepMetric) => void;
}

const t = (key: string) => i18n.t(`bulk_tab.settings.ranking_metric.${key}`);

export const RankingMetricField = ({ options, value, disabled, onChange }: RankingMetricFieldProps) => (
	<Field role="group" label={t('label')} labelTooltip={t('tooltip')} testId="bulk-ranking-metric-field">
		<ToggleGroup<StatSweepMetric>
			size="sm"
			aria-label={t('label')}
			options={options.map(metric => ({ value: metric, label: resultMetricLabel(metric) }))}
			value={value}
			onChange={onChange}
			disabled={disabled}
			testId="bulk-ranking-metric"
		/>
	</Field>
);
