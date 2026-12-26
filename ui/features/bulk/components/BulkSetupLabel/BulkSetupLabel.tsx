import { SETTINGS_GROUPS } from '@features/settings/model/settings_groups';
import i18n from '@i18n/config';
import { Icon, type IconName } from '@ui-kit/Icon';

const BULK_SETUP_KINDS = ['gear', 'talents', 'rotation', 'settings', ...SETTINGS_GROUPS] as const;

export type BulkSetupKind = (typeof BULK_SETUP_KINDS)[number];

const ICONS: Record<BulkSetupKind, IconName> = {
	gear: 'shirt',
	talents: 'book',
	rotation: 'list-check',
	settings: 'gear',
	character: 'gear',
	consumables: 'gear',
	buffs: 'gear',
};

/**
 * A build's parts by kind, each its name or "Current ..." for the running one. Results name the settings as one part, and a
 * bundle's own list as its three. Null or left out leaves the part out.
 */
export type BulkSetupLabels = Readonly<Partial<Record<BulkSetupKind, string | null>>>;

export interface BulkSetupLabelProps {
	kind: BulkSetupKind;
	/** The setup's name, or "Current ..." for the running one. */
	label: string;
}

// The kind shows as an icon. Screen readers get it as hidden text in front of the name.
export const BulkSetupLabel = ({ kind, label }: BulkSetupLabelProps) => (
	<>
		<Icon name={ICONS[kind]} fixedWidth />
		<span className="sr-only">{i18n.t(`bulk_tab.results.${kind}`)}</span>
		{label}
	</>
);

const givenParts = (labels: BulkSetupLabels): BulkSetupLabelProps[] =>
	BULK_SETUP_KINDS.flatMap(kind => {
		const label = labels[kind] ?? null;
		return label === null ? [] : [{ kind, label }];
	});

// One line per part, for a named build's tooltip and under a Compare set's number.
export const BulkSetupLines = ({ labels }: { labels: BulkSetupLabels }) =>
	givenParts(labels).map(part => (
		<span key={part.kind} className="flex items-center gap-1">
			<BulkSetupLabel {...part} />
		</span>
	));

/** The parts as one line of text, which describes a named build for screen readers. */
export const bulkSetupText = (labels: BulkSetupLabels): string =>
	givenParts(labels)
		.map(({ kind, label }) => `${i18n.t(`bulk_tab.results.${kind}`)} ${label}`)
		.join(', ');
