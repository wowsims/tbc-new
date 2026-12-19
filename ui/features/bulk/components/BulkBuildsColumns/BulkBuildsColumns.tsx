import i18n from '@i18n/config';

import { BuildBundles } from '../BuildBundles';
import { EncounterList } from '../EncounterList';

const COLUMNS = [
	{ column: 'builds', body: <BuildBundles /> },
	{ column: 'encounters', body: <EncounterList /> },
] as const;

// Builds mode's setup pane: the bundles to rank and the encounters to rank them in.
export const BulkBuildsColumns = () => (
	<div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
		{COLUMNS.map(({ column, body }) => (
			<div key={column} className="grid content-start gap-4 border border-border p-4" data-testid={`bulk-builds-column-${column}`}>
				<div className="grid gap-2">
					<h5 className="mb-0">{i18n.t(`bulk_tab.builds.columns.${column}.title`)}</h5>
					<p className="mb-0 text-sm">{i18n.t(`bulk_tab.builds.columns.${column}.hint`)}</p>
				</div>
				{body}
			</div>
		))}
	</div>
);
