import i18n from '@i18n/config';
import { Button } from '@ui-kit/Button';
import { useId, useState } from 'react';

import { hiddenOfferedSourcesOf, offeredSourceKeys, type ViewSourceOptions, withOfferedSourcesHidden } from '../../model/results_view';
import { SourcesDialog } from '../SourcesDialog';

export interface ViewSourcesButtonProps {
	options: ViewSourceOptions;
	hidden: readonly string[];
	onToggle: (key: string) => void;
	onSetHidden: (keys: readonly string[]) => void;
}

export const ViewSourcesButton = ({ options, hidden, onToggle, onSetHidden }: ViewSourcesButtonProps) => {
	const [open, setOpen] = useState(false);
	const summaryId = useId();
	const offered = offeredSourceKeys(options);
	const hiddenCount = hiddenOfferedSourcesOf(options, hidden).length;
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
			<Button variant="secondary" data-testid="upgrades-view-sources-button" aria-describedby={summaryId} onClick={() => setOpen(true)}>
				{i18n.t('upgrades_tab.view.filter_by_source', { ns: 'upgrades' })}
			</Button>
			<p className="mb-0 text-sm text-muted" id={summaryId} data-testid="upgrades-view-sources-summary">
				{hiddenCount === 0
					? i18n.t('upgrades_tab.view.sources_summary_none', { ns: 'upgrades' })
					: i18n.t('upgrades_tab.view.sources_summary', { ns: 'upgrades', n: hiddenCount, m: offered.length })}
			</p>
			<SourcesDialog
				open={open}
				onOpenChange={setOpen}
				title={i18n.t('upgrades_tab.view.filter_by_source', { ns: 'upgrades' })}
				footer={
					<div className="flex gap-2">
						<Button variant="secondary" onClick={() => onSetHidden([])}>
							{i18n.t('upgrades_tab.view.sources_show_all', { ns: 'upgrades' })}
						</Button>
						<Button variant="secondary" onClick={() => onSetHidden(withOfferedSourcesHidden(hidden, offered))}>
							{i18n.t('upgrades_tab.view.sources_hide_all', { ns: 'upgrades' })}
						</Button>
					</div>
				}
				sources={options}
				unticked={hidden}
				onToggle={onToggle}
				rowTestId="upgrades-view-source-row"
			/>
		</div>
	);
};
