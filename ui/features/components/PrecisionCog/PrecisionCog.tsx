import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { Popover } from '@ui-kit/Popover';
import type { ReactNode } from 'react';

export interface PrecisionCogProps {
	disabled: boolean;
	testId: string;
	/** The run's precision fields, which the cog opens in a popover. */
	children: ReactNode;
}

export const PrecisionCog = ({ disabled, testId, children }: PrecisionCogProps) => (
	<Popover
		side="right"
		align="start"
		backdrop
		triggerRender={<Button variant="primary" className="shrink-0" />}
		triggerTestId={testId}
		triggerProps={{ 'aria-label': i18n.t('sidebar.precision.settings'), disabled }}
		trigger={<Icon name="gear" />}>
		{children}
	</Popover>
);
