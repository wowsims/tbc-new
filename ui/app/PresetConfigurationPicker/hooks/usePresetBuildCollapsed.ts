import { useSimHost } from '@sim/context/SimHostContext';
import type { ContentBlockHeaderCollapsibleProps } from '@ui-kit/ContentBlock';
import { useTypedLocalStorage } from '@ui-kit/hooks/useTypedLocalStorage';

import { PRESET_BUILDS_COLLAPSED_STORAGE_KEY } from '../../storage_keys';

const parseCollapsed = (value: unknown) => value === true;

export const usePresetBuildCollapsed = (): ContentBlockHeaderCollapsibleProps => {
	const host = useSimHost();
	const [collapsed, setCollapsed] = useTypedLocalStorage(host.getStorageKey(PRESET_BUILDS_COLLAPSED_STORAGE_KEY), parseCollapsed);
	return { expanded: !collapsed, onToggle: () => setCollapsed(!collapsed) };
};
