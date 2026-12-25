import i18n from '@i18n/config';
import { Dialog } from '@ui-kit/Dialog';
import type { ReactNode } from 'react';

import type { SourceOption } from '../../model/settings_pool';
import { SourceSection } from '../SourceSection';

export interface SourcesDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	footer?: ReactNode;
	sources: { raids: readonly SourceOption[]; other: readonly SourceOption[] };
	unticked: readonly string[];
	onToggle: (key: string) => void;
	rowTestId: string;
}

export const SourcesDialog = ({ open, onOpenChange, title, footer, sources, unticked, onToggle, rowTestId }: SourcesDialogProps) => (
	<Dialog open={open} onOpenChange={onOpenChange} size="md" bodyGap="gap-3" title={title} footer={footer}>
		<SourceSection
			title={i18n.t('upgrades_tab.settings.sources_section_raids', { ns: 'upgrades' })}
			options={sources.raids}
			unticked={unticked}
			onToggle={onToggle}
			rowTestId={rowTestId}
		/>
		<SourceSection
			title={i18n.t('upgrades_tab.settings.sources_section_other', { ns: 'upgrades' })}
			options={sources.other}
			unticked={unticked}
			onToggle={onToggle}
			rowTestId={rowTestId}
		/>
	</Dialog>
);
