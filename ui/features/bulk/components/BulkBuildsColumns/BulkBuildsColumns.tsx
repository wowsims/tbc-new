import i18n from '@i18n/config';
import type { ReactNode } from 'react';

import { BuildBundles } from '../BuildBundles';
import { EncounterList } from '../EncounterList';

export interface BulkBuildsColumnsViewProps {
	builds: ReactNode;
	encounters: ReactNode;
}

type Column = keyof BulkBuildsColumnsViewProps;

const COLUMNS: readonly Column[] = ['builds', 'encounters'];

export const BulkBuildsColumnsView = (props: BulkBuildsColumnsViewProps) => (
	<div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-start">
		{COLUMNS.map(column => (
			<div key={column} className="grid content-start gap-4" data-testid={`bulk-builds-column-${column}`}>
				<div className="grid gap-2">
					<h5 className="mb-0">{i18n.t(`bulk_tab.builds.columns.${column}.title`)}</h5>
					<p className="mb-0 text-sm text-gray-400">{i18n.t(`bulk_tab.builds.columns.${column}.hint`)}</p>
				</div>
				{props[column]}
			</div>
		))}
	</div>
);

export const BulkBuildsColumns = () => <BulkBuildsColumnsView builds={<BuildBundles />} encounters={<EncounterList />} />;
