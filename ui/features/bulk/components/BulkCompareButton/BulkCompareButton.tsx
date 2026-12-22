import i18n from '@i18n/config';
import { useUiStore } from '@sim/hooks/useUiStore';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';
import { useState } from 'react';

import { trackEvent } from '../../../../tracking/utils';
import { useBulkMode } from '../../hooks/useBulkMode';
import { BulkCompareDialog } from '../BulkCompareDialog';

export interface BulkCompareButtonViewProps {
	onOpen: () => void;
}

export const BulkCompareButtonView = ({ onOpen }: BulkCompareButtonViewProps) => (
	<Button variant="outline-primary" size="sm" data-testid="bulk-compare-button" onClick={onOpen}>
		<Icon name="table-cells" className="mr-1" />
		{i18n.t('bulk_tab.compare.button')}
	</Button>
);

export const BulkCompareButton = () => {
	const shown = useUiStore('showPowerTools');
	const { runMode } = useBulkMode();
	const [open, setOpen] = useState(false);
	if (!shown) return null;
	return (
		<>
			<BulkCompareButtonView
				onOpen={() => {
					trackEvent({ action: 'click', category: 'bulk_results', label: 'compare', additionalData: { mode: runMode } });
					setOpen(true);
				}}
			/>
			<BulkCompareDialog open={open} onOpenChange={setOpen} />
		</>
	);
};
