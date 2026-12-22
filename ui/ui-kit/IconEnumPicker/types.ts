import type { ResolvedIcon } from '@ui-kit/Field/types';
import type { GameIconProps } from '@ui-kit/GameIcon';

export enum IconEnumPickerDirection {
	Vertical = 'vertical',
	Horizontal = 'Horizontal',
}

export interface IconEnumOption<T> {
	value: T;
	// One of these should be set.
	// If iconUrl is set, shows that icon as grayscale
	icon?: ResolvedIcon;
	color?: string;
	iconUrl?: string;
	// Text to be displayed on the icon.
	text?: string;
	// Hover tooltip.
	tooltip?: string;
	// The attributes of the site's own spell or item tooltip, spread onto the option's swatch, and onto the trigger's while it is selected.
	tooltipProps?: GameIconProps['tooltip'];
	// A hidden option is left out of the menu, and selecting its value shows as no selection.
	hidden?: boolean;
	// The badge an option would carry once selected, while another selection or setting makes it add nothing, as `IconSwatch` shows it.
	overwrittenTooltip?: string;
	overwrittenPartly?: boolean;
}
