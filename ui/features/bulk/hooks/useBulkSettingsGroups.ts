import { useSimHost } from '@sim/context/SimHostContext';
import { parseStringArray, useLocalStorageState } from '@ui-kit/hooks/useLocalStorageState';

const STORAGE_SUFFIX = '__bulkSettingsGroups';

export const BULK_SETTINGS_GROUP = {
	enchants: 'enchants',
	options: 'options',
	freezes: 'freezes',
	reforge: 'reforge',
} as const;

const DEFAULT_OPEN_GROUPS: string[] = [BULK_SETTINGS_GROUP.options];

export const useBulkSettingsGroups = () =>
	useLocalStorageState<string[]>(useSimHost().getStorageKey(STORAGE_SUFFIX), parseStringArray, () => DEFAULT_OPEN_GROUPS);
