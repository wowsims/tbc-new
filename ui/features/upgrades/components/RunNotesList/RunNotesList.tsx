import i18n from '@i18n/config';

import type { RunNote } from '../../model/engine/disclosure';
import { noteLabel, noteText } from '../../utils/format';

export interface RunNotesListProps {
	notes: readonly RunNote[];
}

export const RunNotesList = ({ notes }: RunNotesListProps) => (
	<section className="mt-4">
		<p className="mb-1 font-bold">{i18n.t('upgrades_tab.assumptions.notes_title', { ns: 'upgrades', count: notes.length })}</p>
		<dl className="mb-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1" data-testid="upgrades-run-notes">
			{notes.map(note => (
				<div key={`${note.field}|${note.slot ?? ''}|${note.detail}|${note.error ?? ''}`} className="contents">
					<dt className="font-normal text-muted">{noteLabel(note)}</dt>
					<dd className="m-0">{noteText(note.detail)}</dd>
				</div>
			))}
		</dl>
	</section>
);
