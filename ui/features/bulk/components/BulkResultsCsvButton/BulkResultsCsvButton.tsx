import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Input } from '@ui-kit/FormControl';
import { Icon } from '@ui-kit/Icon';
import { downloadString } from '@ui-kit/utils/dom';

import { trackEvent } from '../../../../tracking/utils';
import { useBulkMode } from '../../hooks/useBulkMode';
import { useBulkResults } from '../../hooks/useBulkResults';
import { useOtherMetrics } from '../../hooks/useOtherMetrics';
import { BULK_RESULTS_CSV_FILE_NAME, bulkResultsCsv, bulkResultsCsvFileName } from '../../model/results/results_csv';

export interface BulkResultsCsvButtonViewProps {
	onExport: (fileName: string) => void;
}

// The name field takes the whole footer row so it stays beside its button; Enter in it exports too.
export const BulkResultsCsvButtonView = ({ onExport }: BulkResultsCsvButtonViewProps) => (
	<form
		className="flex min-w-0 basis-full gap-2"
		onSubmit={event => {
			event.preventDefault();
			onExport(String(new FormData(event.currentTarget).get('fileName') ?? ''));
		}}>
		<Input
			type="text"
			size="sm"
			name="fileName"
			className="min-w-0 flex-1"
			aria-label={i18n.t('bulk_tab.results.export_file_name')}
			placeholder={BULK_RESULTS_CSV_FILE_NAME}
		/>
		<Button type="submit" variant="outline-primary" size="sm" data-testid="bulk-results-export-csv">
			<Icon name="download" />
			{i18n.t('bulk_tab.results.export_csv')}
		</Button>
	</form>
);

// Exports every finished encounter of the shown mode's last run. It renders nothing before a run has finished one.
export const BulkResultsCsvButton = () => {
	const results = useBulkResults();
	const { drops, runMode } = useBulkMode();
	const otherMetrics = useOtherMetrics(results?.[0]?.results.metric);
	if (!results) return null;
	return (
		<BulkResultsCsvButtonView
			onExport={fileName => {
				trackEvent({ action: 'click', category: 'bulk_results', label: 'csv_export', additionalData: { mode: runMode } });
				downloadString(bulkResultsCsv(results, { drops, otherMetrics }), bulkResultsCsvFileName(fileName), 'text/csv');
			}}
		/>
	);
};
