import type { ImportExportIconSpec } from '@features/import-export';
import type { ComponentType } from 'react';

import type { ImportExportDialogProps } from '../import_export';

export interface ImportExportItemProps {
	label: string;
	icon: ImportExportIconSpec;
	dialog: ComponentType<ImportExportDialogProps>;
}

// A declaration, never rendered: `ImportExportMenu` reads these props off its children.
export const ImportExportItem = (_props: ImportExportItemProps): null => null;
