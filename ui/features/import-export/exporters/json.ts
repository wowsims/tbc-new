import { bulkSelectionOf } from '@features/bulk/model/selection';
import { IndividualSimSettings } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import type { IndividualSimHost } from '@sim/sim_host';
import { LINK_DEFAULT_CATEGORIES } from '@sim/state/sim_links';
import { withoutStatFilters } from '@sim/state/stat_filter_sharing';
import { jsonStringifyWithFlattenedPaths } from '@sim/utils/json';

import { IMPORT_EXPORT_ICONS } from '../icons';
import { selectedCategories } from './categories';
import type { ExporterDefinition } from './types';

/** The settings a JSON or SIML export writes. The state layer never writes the batch, so neither links nor the saved settings carry it. */
export const exportedSettings = (host: IndividualSimHost<any>, exportCategories: Array<SimSettingCategories>): IndividualSimSettings => {
	const settings = withoutStatFilters(host.toProto(exportCategories));
	if (exportCategories.includes(SimSettingCategories.Batch)) {
		settings.batch = bulkSelectionOf(host.player);
	}
	return settings;
};

export const createSettingsJson = (host: IndividualSimHost<any>, exportCategories?: Array<SimSettingCategories>): string => {
	if (!exportCategories) {
		exportCategories = LINK_DEFAULT_CATEGORIES;
	}

	return jsonStringifyWithFlattenedPaths(IndividualSimSettings.toJson(exportedSettings(host, exportCategories)), 2, (value, path) => {
		if (['stats', 'pseudoStats', 'itemSwap'].includes(path[path.length - 1])) {
			return true;
		}

		if (['player', 'equipment', 'items'].every((v, i) => path[i] == v) || ['batch', 'combinations', 'items'].every((v, i) => path[i] == v)) {
			return path.length > 3;
		}

		if (path[0] == 'batch' && path[1] == 'enchantPresets' && path[4] == 'slots') {
			return path.length > 5;
		}

		if (path[0] == 'batch' && path[2] == 'excludedItemIds') {
			return true;
		}

		if (path[0] == 'player' && path[1] == 'rotation' && ['prepullActions', 'priorityList', 'groups', 'valueVariables'].includes(path[2])) {
			return path.length > 3;
		}

		return false;
	});
};

export const JSON_EXPORTER: ExporterDefinition = {
	title: i18n.t('export.json.title'),
	icon: IMPORT_EXPORT_ICONS.json,
	allowDownload: true,
	selectCategories: true,
	selectBatch: true,
	getData: (host, categories) => createSettingsJson(host, selectedCategories(categories)),
};
