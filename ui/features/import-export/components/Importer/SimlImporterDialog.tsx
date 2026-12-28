import i18n from '@i18n/config';

import { SIML_IMPORTER, SIML_ROTATION_IMPORTER } from '../../importers';
import { importerDialog } from './ImporterDialog';

/** Any SIML file: a full setup, or the part of one that an uploaded file's name says it holds. */
export const SimlImporterDialog = importerDialog(
	SIML_IMPORTER,
	<>
		<p>{i18n.t('import.siml.description')}</p>
		<p>{i18n.t('import.siml.instructions')}</p>
	</>,
);

/** A rotation, read as an x.apl.siml whatever the uploaded file is named. */
export const SimlRotationImporterDialog = importerDialog(
	SIML_ROTATION_IMPORTER,
	<>
		<p>{i18n.t('import.siml_rotation.description')}</p>
		<p>{i18n.t('import.siml_rotation.instructions')}</p>
	</>,
);
