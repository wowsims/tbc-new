import { Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { MISSING_ENCHANT_EFFECTS, MISSING_ITEM_EFFECTS } from '@sim/constants/missing_effects_auto_gen';
import type { ReactNode } from 'react';

export type ItemNoticeData = {
	// SpecUnknown is used as default and should always be present.
	// A falsy value disables the notice for that spec.
	[Spec.SpecUnknown]: ReactNode;
} & Record<number, ReactNode>;

const MissingRandomSuffixWarning = () => <p className="mb-0">{i18n.t('gear_tab.item_notices.missing_random_suffix')}</p>;

export const MISSING_RANDOM_SUFFIX_WARNING = <MissingRandomSuffixWarning />;

const BestRandomSuffixInfo = () => <p className="mb-0">{i18n.t('gear_tab.item_notices.best_random_suffix')}</p>;

export const BEST_RANDOM_SUFFIX_INFO = <BestRandomSuffixInfo />;

const MissingEffectNotice = ({ effectKind, tooltips }: { effectKind: 'item' | 'enchant'; tooltips: string[] }) => (
	<>
		<p className="font-bold">
			{effectKind === 'item' ? i18n.t('gear_tab.item_notices.missing_effect.item_listed') : i18n.t('gear_tab.item_notices.missing_effect.enchant_listed')}
		</p>
		<ul>
			{tooltips
				.filter(tooltip => !!tooltip)
				.map(tooltip => (
					<li key={tooltip}>{tooltip}</li>
				))}
		</ul>
	</>
);

const missingEffectNotice = (effectKind: 'item' | 'enchant', tooltips: string[]): ItemNoticeData => ({
	[Spec.SpecUnknown]: <MissingEffectNotice effectKind={effectKind} tooltips={tooltips} />,
});

export const ITEM_NOTICES = new Map<number, ItemNoticeData>(
	[...MISSING_ITEM_EFFECTS].map(([itemID, tooltips]): [number, ItemNoticeData] => [itemID, missingEffectNotice('item', tooltips)]),
);

/** By enchant effect id. */
export const ENCHANT_NOTICES = new Map<number, ItemNoticeData>(
	[...MISSING_ENCHANT_EFFECTS].map(([effectID, tooltips]): [number, ItemNoticeData] => [effectID, missingEffectNotice('enchant', tooltips)]),
);
