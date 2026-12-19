import i18n from '@i18n/config';

export type BulkSetupKind = 'gear' | 'talents' | 'rotation' | 'settings';

const BULK_SETUP_KINDS: readonly BulkSetupKind[] = ['gear', 'talents', 'rotation', 'settings'];

/** A build's four parts by kind, each its name or "Current ..." for the running one. Null leaves the part out. */
export type BulkSetupLabels = Readonly<Record<BulkSetupKind, string | null>>;

export interface BulkSetupLabelProps {
	kind: BulkSetupKind;
	/** The setup's name, or "Current ..." for the running one. */
	label: string;
}

// The kind shows as a muted word in front of the name.
export const BulkSetupLabel = ({ kind, label }: BulkSetupLabelProps) => (
	<>
		<span className="text-muted">{i18n.t(`bulk_tab.results.${kind}`)}</span> {label}
	</>
);

// One line per part, for a named build's tooltip and under a Compare set's number.
export const BulkSetupLines = ({ labels }: { labels: BulkSetupLabels }) =>
	BULK_SETUP_KINDS.map(kind => {
		const label = labels[kind];
		return (
			label !== null && (
				<span key={kind} className="block">
					<BulkSetupLabel kind={kind} label={label} />
				</span>
			)
		);
	});

/** The parts as one line of text, which describes a named build. */
export const bulkSetupText = (labels: BulkSetupLabels): string =>
	BULK_SETUP_KINDS.flatMap(kind => (labels[kind] === null ? [] : [`${i18n.t(`bulk_tab.results.${kind}`)} ${labels[kind]}`])).join(', ');
