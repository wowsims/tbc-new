import i18n from '@i18n/config';
import { useUiStore } from '@sim/hooks/useUiStore';
import { Button } from '@ui-kit/Button';
import { useState } from 'react';

import { BulkCompareDialog } from '../BulkCompareDialog';

// A power tool: with power tools off there is no button.
export const BulkCompareButton = () => {
	const shown = useUiStore('showPowerTools');
	const [open, setOpen] = useState(false);
	if (!shown) return null;
	return (
		<>
			<Button variant="outline-primary" size="sm" className="justify-self-start" data-testid="bulk-compare-button" onClick={() => setOpen(true)}>
				{i18n.t('bulk_tab.compare.button')}
			</Button>
			<BulkCompareDialog open={open} onOpenChange={setOpen} />
		</>
	);
};
