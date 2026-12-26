import type { UIEnchant as Enchant } from '@generated/proto/ui';
import { useActionIdTooltip } from '@sim/hooks/useActionIdTooltip';
import { ActionId } from '@sim/proto/action_id';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { useMemo } from 'react';

import { useEnchantDescription } from '../../hooks/useEnchantDescription';
import { enchantActionId } from '../../model/item_data';

export interface EnchantLabelProps {
	className: string;
	testId?: string;
	enchant?: Enchant | null;
	onActivate?: () => void;
	tooltipId?: string;
}

export const EnchantLabel = ({ className, testId, enchant, onActivate, tooltipId }: EnchantLabelProps) => {
	const description = useEnchantDescription(enchant);

	// The page the icon beside it opens, not the spell the enchant grants.
	const actionId = useMemo(() => (enchant ? enchantActionId(enchant) : undefined), [enchant]);

	const tooltip = useActionIdTooltip(actionId);

	const href = actionId ? (actionId.spellId ? ActionId.makeSpellUrl(actionId.spellId) : ActionId.makeItemUrl(actionId.itemId)) : undefined;

	if (!enchant) return null;

	return (
		<GameAnchor className={className} testId={testId} href={href} onActivate={onActivate} data-whtticon="false" data-tooltip-id={tooltipId} {...tooltip}>
			{description}
		</GameAnchor>
	);
};
