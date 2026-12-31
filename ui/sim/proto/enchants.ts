import { UIEnchant as Enchant } from '@generated/proto/ui';

import { onceUnlessFailed } from '../utils/misc';

const fetchEnchantDescriptions = onceUnlessFailed(() =>
	fetch('/tbc/assets/enchants/descriptions.json')
		.then(response => response.json())
		.then(json => {
			const descriptionsMap: Record<number, string> = {};
			for (const idStr in json) {
				descriptionsMap[parseInt(idStr)] = json[idStr];
			}
			return descriptionsMap;
		}),
);

export async function getEnchantDescription(enchant: Enchant): Promise<string> {
	const descriptionsMap = await fetchEnchantDescriptions();
	return descriptionsMap[enchant.effectId] || enchant.name;
}

// Returns a string uniquely identifying the enchant.
export function getUniqueEnchantString(enchant: Enchant): string {
	return enchant.effectId + '-' + enchant.type;
}
