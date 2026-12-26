import { ImportProblems } from '@features/import-export/importers/types';
import { SETTINGS_GROUPS } from '@features/settings/model/settings_groups';
import { EquipmentSpec, Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { Database } from '@sim/proto/database';
import { itemsNamedIn } from '@sim/settings/stored_items';
import type { IndividualSimHost } from '@sim/sim_host';

import { type ImportPlan, type ImportPlanSources, planImport } from './import_plan';
import { SAVED_DATA_TYPE_RULES, specFromName, specFullName } from './saved_data_types';
import { decodeSavedData, type SavedDataExport, SavedDataTextError, type SavedDataType } from './transfer_text';

const MAX_IMPORT_ENTRIES = 500;

const t = (key: string, options: Record<string, unknown> = {}) => i18n.t(`saved_data_transfer.${key}`, options);

const refusal = (key: string, options?: Record<string, unknown>) => new ImportProblems(t(`refused.${key}`, options), []);

const decodeOrRefuse = async (text: string): Promise<SavedDataExport> => {
	try {
		return await decodeSavedData(text);
	} catch (error) {
		throw error instanceof SavedDataTextError ? refusal(error.problem) : error;
	}
};

export const readSavedDataImport = async <T>(
	text: string,
	host: IndividualSimHost<any>,
	type: SavedDataType,
	sources: Omit<ImportPlanSources<T>, 'check'>,
	signal: AbortSignal,
): Promise<ImportPlan<T>> => {
	const data = await decodeOrRefuse(text);
	// A settings text holds every group, and a group panel's codec reads its own part of an entry.
	const isWholeSettings = data.type === 'settings' && SETTINGS_GROUPS.some(group => group === type);
	if (data.type !== type && !isWholeSettings) throw refusal('wrong_type', { found: t(`types.${data.type}`), wanted: t(`types.${type}`) });

	const { specLocked, check } = SAVED_DATA_TYPE_RULES[type];
	if (specLocked && data.spec !== Spec[host.player.getSpec()]) {
		const spec = specFromName(data.spec);
		throw spec === undefined ? refusal('unknown_spec') : refusal('other_spec', { spec: specFullName(spec) });
	}
	if (Object.keys(data.entries).length > MAX_IMPORT_ENTRIES) throw refusal('too_large');

	// Without them a set loads with empty slots, and the autosave stores those.
	const items = itemsNamedIn(data.entries);
	if (items.length) await Database.loadLeftoversIfNecessary(EquipmentSpec.create({ items }));

	signal.throwIfAborted();
	const plan = planImport<T>(data.entries, {
		...sources,
		check: check && (entry => check(entry, host)),
	});
	if (!plan.rows.length) throw refusal(plan.unreadable ? 'none_readable' : 'empty');
	return plan;
};
