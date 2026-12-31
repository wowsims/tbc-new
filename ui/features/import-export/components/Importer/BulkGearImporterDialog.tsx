import i18n from '@i18n/config';

import { BULK_GEAR_IMPORTER } from '../../importers';
import { importerDialog } from './ImporterDialog';

export const BulkGearImporterDialog = importerDialog(
	BULK_GEAR_IMPORTER,
	<>
		<p>{i18n.t('bulk_tab.import_modal.description_line1')}</p>
		<p>{i18n.t('bulk_tab.import_modal.description_line2')}</p>
	</>,
);
