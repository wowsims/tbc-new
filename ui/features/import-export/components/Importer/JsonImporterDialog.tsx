import i18n from '@i18n/config';

import { JSON_IMPORTER } from '../../importers';
import { importerDialog } from './ImporterDialog';

export const JsonImporterDialog = importerDialog(
	JSON_IMPORTER,
	<>
		<p>{i18n.t('import.json.description')}</p>
		<p>{i18n.t('import.json.instructions')}</p>
	</>,
);
