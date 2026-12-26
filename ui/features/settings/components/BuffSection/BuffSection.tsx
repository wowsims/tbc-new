import i18n from '@i18n/config';
import { ContentBlock } from '@ui-kit/ContentBlock';
import type { ReactNode } from 'react';

export type BuffSectionKind = 'raid_buffs' | 'party_buffs' | 'debuffs';

export interface BuffSectionProps {
	section: BuffSectionKind;
	empty: boolean;
	filter?: ReactNode;
	children: ReactNode;
}

const BLOCK: Record<BuffSectionKind, string> = {
	raid_buffs: 'buffs-settings',
	party_buffs: 'party-buffs-settings',
	debuffs: 'debuffs-settings',
};

const sectionText = (section: BuffSectionKind): { title: string; tooltip: string } => {
	switch (section) {
		case 'raid_buffs':
			return {
				title: i18n.t('settings_tab.raid_buffs.title'),
				tooltip: i18n.t('settings_tab.raid_buffs.tooltip'),
			};
		case 'party_buffs':
			return {
				title: i18n.t('settings_tab.party_buffs.title'),
				tooltip: i18n.t('settings_tab.party_buffs.tooltip'),
			};
		case 'debuffs':
			return { title: i18n.t('settings_tab.debuffs.title'), tooltip: i18n.t('settings_tab.debuffs.tooltip') };
	}
};

export const BuffSection = ({ section, empty, filter, children }: BuffSectionProps) => {
	const { title, tooltip } = sectionText(section);
	return (
		<ContentBlock
			rootDataAttributes={{ 'data-block': BLOCK[section] }}
			config={{
				header: { title, tooltip, className: 'flex-wrap' },
				withoutBody: empty,
				bodyClassName: 'flex flex-col gap-4',
			}}
			headerChildren={filter && <div className="ml-auto">{filter}</div>}>
			{children}
		</ContentBlock>
	);
};
