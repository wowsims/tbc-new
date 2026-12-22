import { Button, type ButtonVariant } from '@ui-kit/Button';
import { Spinner } from '@ui-kit/Spinner';
import clsx from 'clsx';
import { type MouseEvent, type ReactNode, useContext } from 'react';

import { SidebarDisabledContext } from './sidebar_disabled';

export interface SidebarActionButtonProps {
	children: ReactNode;
	className?: string;
	onClick: (event: MouseEvent<HTMLButtonElement>) => void;
	disabled?: boolean;
	loading?: boolean;
	testId?: string;
	variant?: Extract<ButtonVariant, 'primary' | 'outline-primary' | 'cancel'>;
}

export const SidebarActionButton = ({ children, className, onClick, disabled, loading, testId, variant = 'primary' }: SidebarActionButtonProps) => {
	const sidebarDisabled = useContext(SidebarDisabledContext);

	return (
		<Button
			variant={variant}
			className={clsx('ui-sidebar-action w-full', className)}
			data-testid={testId}
			data-sidebar-action=""
			data-loading={loading ? '' : undefined}
			onClick={onClick}
			disabled={disabled || sidebarDisabled}
			aria-busy={loading || undefined}>
			{children}
			{loading && <Spinner size="xs" className="ui-sidebar-action-spinner" />}
		</Button>
	);
};
