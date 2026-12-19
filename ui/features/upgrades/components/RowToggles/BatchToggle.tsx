import { useBulkState } from '@features/bulk/hooks/useBulkState';
import { addBulkItem, hasBulkItem, removeBulkItem } from '@features/bulk/model/items';
import { ItemSpec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { useSimHost } from '@sim/context/SimHostContext';
import { Button } from '@ui-kit/Button';
import { Icon } from '@ui-kit/Icon';

export const BatchToggle = ({ itemId, randomSuffix }: { itemId: number; randomSuffix?: number }) => {
	const { player } = useSimHost();
	const spec = ItemSpec.create({ id: itemId, ...(randomSuffix ? { randomSuffix } : {}) });
	const inBatch = useBulkState(() => hasBulkItem(player, spec));

	return (
		<Button
			iconOnly
			aria-label={i18n.t('upgrades_tab.results.batch', { ns: 'upgrades' })}
			aria-pressed={inBatch}
			title={i18n.t(inBatch ? 'upgrades_tab.toggles.batch_remove' : 'upgrades_tab.toggles.batch_add', { ns: 'upgrades' })}
			className="w-8 aria-pressed:text-brand"
			onClick={() => (inBatch ? removeBulkItem : addBulkItem)(player, spec)}>
			<Icon name="arrow-right-arrow-left" size="xl" />
		</Button>
	);
};
