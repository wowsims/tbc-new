import type { Env } from '@sim/state/env';

import { isRecord } from '../utils/is_record';
import type { ExportFlavor } from './export';
import { SORT_COLUMN_IDS } from './results_columns';
import { NO_VIEW_TOGGLES } from './results_view';
import { SAVED_VERSION } from './saved_entry';
import { createUpgradesStore, type InitialSettings, type RestoredTab, type ResultsSort, type UpgradesState, type UpgradesStore } from './upgrades_store';

type Storage = Env['storage'];
type Settings = UpgradesState['settings'];

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(entry => typeof entry === 'string');
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const EXPORT_FLAVORS: readonly ExportFlavor[] = ['token', 'gear'];

const FIELD_CHECKS: { [K in keyof Settings]-?: (value: unknown) => boolean } = {
	excludedSources: isStringList,
	selectedSetKeys: isStringList,
	prune: value => typeof value === 'boolean',
	iterations: isCount,
	defaultsFor: value => typeof value === 'string',
};

const restoredSettings = (saved: unknown): Partial<Settings> | undefined => {
	if (!isRecord(saved)) return undefined;
	const settings: Record<string, unknown> = {};
	for (const [field, check] of Object.entries(FIELD_CHECKS)) {
		if (check(saved[field])) settings[field] = saved[field];
	}
	return settings as Partial<Settings>;
};

const restoredView = (saved: unknown): RestoredTab['view'] => {
	if (!isRecord(saved)) return undefined;
	const view: Record<string, boolean> = {};
	for (const toggle of Object.keys(NO_VIEW_TOGGLES)) {
		if (typeof saved[toggle] === 'boolean') view[toggle] = saved[toggle];
	}
	return view;
};

const restoredSort = (saved: unknown): ResultsSort | undefined => {
	if (!Array.isArray(saved) || saved.length > 1) return undefined;
	const valid = saved.every(entry => isRecord(entry) && (SORT_COLUMN_IDS as readonly unknown[]).includes(entry.id) && typeof entry.desc === 'boolean');
	return valid ? saved.map(({ id, desc }) => ({ id, desc })) : undefined;
};

function readSavedTab(storage: Storage, key: string): RestoredTab {
	let saved: unknown;
	try {
		const raw = storage.getItem(key);
		if (raw === null) return {};
		saved = JSON.parse(raw);
	} catch {
		return {};
	}
	if (!isRecord(saved) || saved.version !== SAVED_VERSION) return {};
	return {
		settings: restoredSettings(saved.settings),
		sort: restoredSort(saved.sort),
		view: restoredView(saved.view),
		hiddenSources: isStringList(saved.hiddenSources) ? saved.hiddenSources : undefined,
		exportFlavour: EXPORT_FLAVORS.find(flavor => flavor === saved.exportFlavour),
	};
}

const SAVED_PARTS = ['settings', 'sort', 'view', 'hiddenSources', 'exportFlavour'] as const satisfies readonly (keyof UpgradesState)[];

const savedTabOf = ({ settings, sort, view, hiddenSources, exportFlavour }: UpgradesState) => ({
	version: SAVED_VERSION,
	settings,
	sort,
	view,
	hiddenSources,
	exportFlavour,
});

export function openSavedUpgradesStore(initial: InitialSettings, storage: Storage, key: string): UpgradesStore {
	const saved = readSavedTab(storage, key);
	const store = createUpgradesStore(initial, saved);
	store.subscribe((state, previous) => {
		if (SAVED_PARTS.every(part => state[part] === previous[part])) return;
		try {
			storage.setItem(key, JSON.stringify(savedTabOf(state)));
		} catch {}
	});
	return store;
}
