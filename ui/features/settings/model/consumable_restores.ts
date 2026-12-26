import { ResourceType } from '@generated/proto/spell';
import i18n from '@i18n/config';
import type { Restore } from '@sim/settings/consumable_restores';

const RESOURCE_KEYS: Partial<Record<ResourceType, string>> = {
	[ResourceType.ResourceTypeHealth]: 'health',
	[ResourceType.ResourceTypeMana]: 'mana',
	[ResourceType.ResourceTypeRage]: 'rage',
	[ResourceType.ResourceTypeEnergy]: 'energy',
};

/** A restore as a list reads it: "+1800 Health", "+1350–2250 Mana", "+3200 Mana over 24 sec", or a cost as "−600–1000 Health". */
export const restoreText = ({ resource, min, max, seconds, cost }: Restore): string =>
	i18n.t(`settings_tab.rows.${cost ? 'restore_cost' : seconds ? 'restore_over_time' : 'restore'}`, {
		amount: min === max ? min : `${min}–${max}`,
		resource: i18n.t(`settings_tab.rows.resources.${RESOURCE_KEYS[resource]}`),
		seconds,
	});
