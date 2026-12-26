import type { SettingsCardId, SettingsCardView } from '@features/settings/model/card_summaries';
import i18n from '@i18n/config';
import { useStickyToolbar } from '@ui-kit/hooks/useStickyToolbar';
import { TabNav } from '@ui-kit/TabNav';
import { useEffectEvent, useLayoutEffect, useRef } from 'react';

export interface SettingsTabsProps {
	cards: SettingsCardView[];
	/** The card whose group shows. */
	open: SettingsCardId;
}

/**
 * The settings cards for a phone, as the tabs of a `Tabs.Root` whose value is the open card: their titles in a bar that
 * stays on screen, and under it what the open one sums up.
 */
export const SettingsTabs = ({ cards, open }: SettingsTabsProps) => {
	const { ref, stuck, className } = useStickyToolbar<HTMLDivElement>();
	const summary = useRef<HTMLDivElement>(null);
	const card = cards.find(({ id }) => id === open);

	// The page keeps its scroll position as the groups swap, which would open one past its top.
	const showTop = useEffectEvent(() => {
		if (stuck) summary.current?.scrollIntoView();
	});
	useLayoutEffect(() => showTop(), [open]);

	return (
		<>
			<div ref={ref} className={className} data-testid="settings-tabs" data-stuck={stuck ? '' : undefined}>
				<TabNav
					variant="sim"
					placement="bottom"
					className="h-12 min-w-0 flex-1"
					ariaLabel={i18n.t('settings_tab.cards.label')}
					tabs={cards.map(({ id, title }) => ({ id, label: title }))}
				/>
			</div>
			<div ref={summary} className="ui-settings-summary" data-testid="settings-summary">
				<span className="mr-auto truncate">{card?.lines[0]}</span>
				{card?.tag && <span className="ui-settings-card-tag -my-px max-w-1/2 shrink-0">{card.tag}</span>}
			</div>
		</>
	);
};
