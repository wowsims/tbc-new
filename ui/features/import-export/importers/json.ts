import { EquipmentSpec } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { Database } from '@sim/proto/database';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { parseLegacySettingsJson } from '@sim/state/legacy_settings';
import { individualSimSettingsCategories } from '@sim/state/serialization';
import { withViewerStatFilters } from '@sim/state/stat_filter_sharing';

import { IMPORT_EXPORT_ICONS } from '../icons';
import { loadBatchLeftovers, loadImportedSettings, nothingForPage } from './load_imported_settings';
import { requireClass } from './require_class';
import type { ImporterDefinition } from './types';

export const JSON_IMPORTER: ImporterDefinition = {
	title: i18n.t('import.json.title'),
	icon: IMPORT_EXPORT_ICONS.json,
	allowFileUpload: true,
	onImport: async (host, data) => {
		let proto: IndividualSimSettings;
		try {
			proto = fromJsonLenient(IndividualSimSettings, parseLegacySettingsJson(data) as never);
		} catch {
			throw new Error(i18n.t('import.json.error_invalid_json'));
		}
		const categories = individualSimSettingsCategories(proto);
		// A file from a page names its class. One written by hand may not.
		if (proto.player?.class) requireClass(host, proto.player.class, categories);
		const { equipment, itemSwap } = proto.player ?? {};
		await Database.loadLeftoversIfNecessary(EquipmentSpec.create({ items: [...(equipment?.items ?? []), ...(itemSwap?.items ?? [])] }));
		await loadBatchLeftovers(proto);
		// An empty list reads as every category, so an export that carries none is refused rather than applied.
		if (!categories.length) throw new Error(i18n.t('import.json.error_nothing_to_import'));
		if (nothingForPage(host, categories)) throw new Error(i18n.t('import.json.error_nothing_here'));
		loadImportedSettings(host, withViewerStatFilters(proto, host.sim), categories);
	},
};
