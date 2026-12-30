import i18n from '@i18n/config';

export interface EligibleCountProps {
	count: number;
}

export const EligibleCount = ({ count }: EligibleCountProps) => (
	<p className="mb-0" data-testid="upgrades-eligible-count" data-count={count}>
		{i18n.t('upgrades_tab.eligible_count', { ns: 'upgrades', count })}
	</p>
);
