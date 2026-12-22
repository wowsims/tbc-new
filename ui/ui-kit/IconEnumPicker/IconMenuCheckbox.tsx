import { Menu } from '@base-ui/react/menu';
import { Icon } from '@ui-kit/Icon';
import type { ReactNode } from 'react';

export interface IconMenuCheckboxProps {
	checked: boolean;
	onCheckedChange: (checked: boolean) => void;
	children: ReactNode;
}

/** A menu row drawn as an xs checkbox beside its label, which ticks and unticks without closing the menu. */
export const IconMenuCheckbox = ({ checked, onCheckedChange, children }: IconMenuCheckboxProps) => (
	<Menu.CheckboxItem
		checked={checked}
		onCheckedChange={onCheckedChange}
		className="flex min-h-6 interactive items-center gap-2 px-2 py-1 text-xs leading-(--text-xs--line-height) text-white outline-none hover:bg-surface-hover data-highlighted:bg-surface-hover">
		<span aria-hidden className="ui-boolean-picker-input inline-flex items-center justify-center" data-size="xs" data-checked={checked ? '' : undefined}>
			<Menu.CheckboxItemIndicator className="ui-boolean-picker-indicator">
				<Icon name="check" className="text-primary-foreground" />
			</Menu.CheckboxItemIndicator>
		</span>
		{children}
	</Menu.CheckboxItem>
);
