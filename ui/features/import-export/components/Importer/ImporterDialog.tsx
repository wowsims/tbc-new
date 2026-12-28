import type { ComponentType, ReactNode } from 'react';

import type { ImporterDefinition } from '../../importers';
import { Importer } from './Importer';
import type { ImporterDialogProps } from './types';

export const importerDialog = (definition: ImporterDefinition, description: ReactNode): ComponentType<ImporterDialogProps> => {
	const ImporterDialog = ({ open, onOpenChange }: ImporterDialogProps) => (
		<Importer open={open} onOpenChange={onOpenChange} {...definition}>
			{description}
		</Importer>
	);
	ImporterDialog.displayName = `ImporterDialog(${definition.title})`;
	return ImporterDialog;
};
