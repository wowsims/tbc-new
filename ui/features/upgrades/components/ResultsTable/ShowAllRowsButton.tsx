import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';

export interface ShowAllRowsButtonProps {
	rowCount: number;
	rowCap: number;
	expanded: boolean;
	onExpandedChange: (expanded: boolean) => void;
}

export const ShowAllRowsButton = ({ rowCount, rowCap, expanded, onExpandedChange }: ShowAllRowsButtonProps) =>
	rowCount > rowCap ? (
		<Button variant="link" size="inline" className="mt-2" data-testid="upgrades-show-all-rows" onClick={() => onExpandedChange(!expanded)}>
			{expanded
				? i18n.t('upgrades_tab.results.show_fewer_rows', { ns: 'upgrades' })
				: i18n.t('upgrades_tab.results.show_all_rows', { ns: 'upgrades', amount: rowCount })}
		</Button>
	) : null;
