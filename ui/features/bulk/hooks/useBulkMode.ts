import { useUiStore } from '@sim/hooks/useUiStore';

export const useBulkMode = () => {
	const powerTools = useUiStore('showPowerTools');
	return { powerTools };
};
