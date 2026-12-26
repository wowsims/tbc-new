import { Tabs } from '@base-ui/react/tabs';
import type { SettingsCardView } from '@features/settings/model/card_summaries';
import i18n from '@i18n/config';
import type { ResolvedIcon } from '@ui-kit/Field/types';
import { Icon } from '@ui-kit/Icon';
import { resolvedIconStyle } from '@ui-kit/utils/icons';
import { useRef } from 'react';

import { useFittingCount } from './hooks/useFittingCount';

export interface SettingsCardsProps {
	cards: SettingsCardView[];
}

/** One row of icons. Those that do not fit are counted in the last place. */
const CardIcons = ({ icons }: { icons: ReadonlyArray<ResolvedIcon> }) => {
	const row = useRef<HTMLSpanElement>(null);
	const fitting = useFittingCount(row);
	const shown = icons.length > fitting ? Math.max(fitting - 1, 1) : icons.length;
	return (
		<span ref={row} className="ui-settings-card-icons">
			{icons.slice(0, shown).map((icon, index) => (
				<span key={index} className="ui-settings-card-icon" style={resolvedIconStyle(icon)} />
			))}
			{shown < icons.length && <span className="ui-settings-card-more">{i18n.t('settings_tab.cards.more', { count: icons.length - shown })}</span>}
		</span>
	);
};

const CardContent = ({ card }: { card: SettingsCardView }) => (
	<>
		<span className="ui-settings-card-header">
			<span className="ui-settings-card-title">{card.title}</span>
			{card.tag && <span className="ui-settings-card-tag">{card.tag}</span>}
			<Icon name="chevron-right" className="ui-settings-card-chevron" />
		</span>
		{card.lines.map((line, index) => (
			<span key={index} className="ui-settings-card-line">
				{line}
			</span>
		))}
		{card.icons.length > 0 && <CardIcons icons={card.icons} />}
	</>
);

/**
 * A summary card per settings group, as the tabs of a `Tabs.Root` whose value is the open card. From `xxl` up the last
 * card is as wide as the presets column under it, which `TabPanelColumns` gives 1.25 parts to the left column's 4.
 */
export const SettingsCards = ({ cards }: SettingsCardsProps) => (
	<Tabs.List className="ui-settings-cards" aria-label={i18n.t('settings_tab.cards.label')} activateOnFocus>
		{cards.map(card => (
			<Tabs.Tab key={card.id} value={card.id} className="ui-settings-card" data-card={card.id} data-empty={card.empty ? '' : undefined}>
				<CardContent card={card} />
			</Tabs.Tab>
		))}
	</Tabs.List>
);
