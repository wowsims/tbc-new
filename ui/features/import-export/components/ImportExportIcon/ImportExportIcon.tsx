import { Icon } from '@ui-kit/Icon';
import type { ReactNode } from 'react';

import type { ImportExportIconSpec } from '../../icons';

export interface ImportExportIconProps {
	icon: ImportExportIconSpec;
}

// Every glyph and logo fills the same square, so a column of them lines up.
export const ImportExportIcon = ({ icon }: ImportExportIconProps) =>
	'image' in icon ? <img src={icon.image} className="size-4 shrink-0 object-contain" alt="" /> : <Icon name={icon.name} className="size-4 shrink-0" />;

/** A dialog title led by its source's icon, the size the menu shows it at. */
export const ImportExportTitle = ({ title, icon }: { title: ReactNode; icon?: ImportExportIconSpec }) =>
	icon ? (
		<span className="flex items-center gap-2">
			<ImportExportIcon icon={icon} />
			{title}
		</span>
	) : (
		title
	);
