import { savedGroupCodec } from '@features/settings/model/saved_settings_codec';
import { savedGroupStorageKey, type SettingsGroup } from '@features/settings/model/settings_groups';
import { useSimHost } from '@sim/context/SimHostContext';
import { useSavedData } from '@ui-kit/hooks/useSavedData';

export const useSavedGroup = (group: SettingsGroup) => useSavedData(savedGroupStorageKey(useSimHost(), group), savedGroupCodec(group));
