import { applyBulkSelection } from '@features/bulk/model/selection';
import { EquipmentSpec } from '@generated/proto/common';
import type { IndividualSimSettings } from '@generated/proto/ui';
import type { SimSettingCategories } from '@sim/constants/sim_settings';
import { Database } from '@sim/proto/database';
import type { IndividualSimHost } from '@sim/sim_host';

/** Loads the leftover items the batch's Combinations picks in an imported file need. */
export const loadBatchLeftovers = async (settings: IndividualSimSettings) => {
	const picks = settings.batch?.combinations?.items;
	if (picks?.length) {
		await Database.loadLeftoversIfNecessary(EquipmentSpec.create({ items: picks }));
	}
};

/** Loads `categories` of an imported file's `settings` over the page, then the batch's selection when the file holds one. */
export const loadImportedSettings = (host: IndividualSimHost<any>, settings: IndividualSimSettings, categories: Array<SimSettingCategories>) => {
	host.fromProto(settings, categories);
	if (settings.batch) applyBulkSelection(host.player, settings.batch);
};
