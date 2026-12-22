import {
	AddonImporterDialog,
	CLI_EXPORTER,
	exporterDialog,
	IMPORT_EXPORT_ICONS,
	JSON_EXPORTER,
	JsonImporterDialog,
	LINK_EXPORTER,
	PAWN_EP_EXPORTER,
	SIML_EXPORTER,
	SimlImporterDialog,
	SIXTY_UPGRADES_EP_EXPORTER,
	SixtyUpgradesImporterDialog,
	WOWHEAD_GEAR_PLANNER_EXPORTER,
	WowheadImporterDialog,
} from '@features/import-export';
import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { useSimReady } from '@sim/hooks/useSimReady';
import { LINK_DEFAULT_CATEGORIES } from '@sim/state/sim_links';

import { ImportExportKind } from './header/import_export';
import { ImportExportItem, ImportExportMenu } from './header/ImportExportMenu';

// Module scope, because `exporterDialog` builds a component type: called in the render body it would
// build a new one each time and remount the open dialog.
const LinkExporterDialog = exporterDialog(LINK_EXPORTER);
const JsonExporterDialog = exporterDialog(JSON_EXPORTER);
const WowheadExporterDialog = exporterDialog(WOWHEAD_GEAR_PLANNER_EXPORTER);
const SixtyUpgradesExporterDialog = exporterDialog(SIXTY_UPGRADES_EP_EXPORTER);
const PawnExporterDialog = exporterDialog(PAWN_EP_EXPORTER);
const CliExporterDialog = exporterDialog(CLI_EXPORTER);
const SimlExporterDialog = exporterDialog(SIML_EXPORTER);
// The Upgrades side exports the batch selection with the rest, so its JSON and SIML dialogs open with the Batch box ticked.
const BATCH_CATEGORIES = [...LINK_DEFAULT_CATEGORIES, SimSettingCategories.Batch];
const UpgradesJsonExporterDialog = exporterDialog({ ...JSON_EXPORTER, initialCategories: BATCH_CATEGORIES });
const UpgradesSimlExporterDialog = exporterDialog({ ...SIML_EXPORTER, initialCategories: BATCH_CATEGORIES });

export interface SimImportExportProps {
	/** Set on the Upgrades side. */
	upgrades?: boolean;
}

export const SimImportExport = ({ upgrades = false }: SimImportExportProps) => {
	// The menus open from the first frame but every dialog reads the item database, so the entries
	// wait for init exactly as the imperative registration did.
	const ready = useSimReady();

	return (
		<>
			<ImportExportMenu kind={ImportExportKind.Import} icon="download" title={i18n.t('import.title')}>
				{ready && (
					<>
						<ImportExportItem label={i18n.t('import.menu.addon')} icon={IMPORT_EXPORT_ICONS.addon} dialog={AddonImporterDialog} />
						<ImportExportItem
							label={i18n.t('import.menu.sixty_upgrades')}
							icon={IMPORT_EXPORT_ICONS.sixtyUpgrades}
							dialog={SixtyUpgradesImporterDialog}
						/>
						<ImportExportItem label="Wowhead" icon={IMPORT_EXPORT_ICONS.wowhead} dialog={WowheadImporterDialog} />
						<ImportExportItem label="SIML" icon={IMPORT_EXPORT_ICONS.siml} dialog={SimlImporterDialog} />
						<ImportExportItem label="JSON" icon={IMPORT_EXPORT_ICONS.json} dialog={JsonImporterDialog} />
					</>
				)}
			</ImportExportMenu>
			<ImportExportMenu kind={ImportExportKind.Export} icon="right-from-bracket" title={i18n.t('export.title')}>
				{ready && (
					<>
						<ImportExportItem label={i18n.t('export.menu.link')} icon={IMPORT_EXPORT_ICONS.link} dialog={LinkExporterDialog} />
						<ImportExportItem
							label={i18n.t('export.menu.sixty_upgrades_ep')}
							icon={IMPORT_EXPORT_ICONS.sixtyUpgrades}
							dialog={SixtyUpgradesExporterDialog}
						/>
						<ImportExportItem label="Wowhead" icon={IMPORT_EXPORT_ICONS.wowhead} dialog={WowheadExporterDialog} />
						<ImportExportItem label={i18n.t('export.menu.pawn_ep')} icon={IMPORT_EXPORT_ICONS.pawn} dialog={PawnExporterDialog} />
						<ImportExportItem label="SIML" icon={IMPORT_EXPORT_ICONS.siml} dialog={upgrades ? UpgradesSimlExporterDialog : SimlExporterDialog} />
						<ImportExportItem label="JSON" icon={IMPORT_EXPORT_ICONS.json} dialog={upgrades ? UpgradesJsonExporterDialog : JsonExporterDialog} />
						<ImportExportItem label="CLI" icon={IMPORT_EXPORT_ICONS.cli} dialog={CliExporterDialog} />
					</>
				)}
			</ImportExportMenu>
		</>
	);
};
