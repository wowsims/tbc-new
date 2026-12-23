import { Class, EquipmentSpec, ItemSpec, Race } from '@generated/proto/common';
import { getEligibleItemSlots } from '@sim/proto/items';
import { nameToClass, nameToRace } from '@sim/proto/names';
import { talentSpellIdsToTalentString } from '@sim/talents/factory';
import { toastManager } from '@ui-kit/Toast';

import { finishIndividualImport } from './finish_individual_import';
import type { ImporterDefinition } from './types';

const removedSuffixesBody = (itemNames: string[]) => (
	<div>
		<p>Sixty Upgrades currently exports the wrong Random Suffixes. We have removed the random suffix on the following item(s):</p>
		<ul>
			{itemNames.map((itemName, index) => (
				<li key={index}>
					<strong>{itemName}</strong>
				</li>
			))}
		</ul>
	</div>
);

// Sixty Upgrades sends the spells Primal Fury's ranks teach (16958, 16961), not the talent's own spell IDs.
const TALENT_SPELL_ID_ALIASES: Record<number, number> = { 16958: 37116, 16961: 37117 };

export const SIXTY_UPGRADES_IMPORTER: ImporterDefinition = {
	title: 'Sixty Upgrades Import',
	allowFileUpload: true,
	onImport: async (host, data) => {
		let importJson: any | null;
		try {
			importJson = JSON.parse(data);
		} catch {
			throw new Error('Please use a valid Sixty Upgrades export.');
		}

		const missingItems: number[] = [];
		const missingEnchants: number[] = [];

		const charClass = nameToClass((importJson?.character?.gameClass as string) || '');
		if (charClass == Class.ClassUnknown) {
			throw new Error('Could not parse Class!');
		}

		const race = nameToRace((importJson?.character?.race as string) || '');
		if (race == Race.RaceUnknown) {
			throw new Error('Could not parse Race!');
		}

		let talentsStr = '';
		if (importJson?.talents?.length > 0) {
			const talentIds = (importJson.talents as any[]).map(talentJson => TALENT_SPELL_ID_ALIASES[talentJson.spellId] ?? talentJson.spellId);
			talentsStr = talentSpellIdsToTalentString(charClass, talentIds);
		}

		let hasRemovedRandomSuffix = false;
		const modifiedItemNames: string[] = [];
		const equipmentSpec = EquipmentSpec.create();
		(importJson.items as any[]).forEach(itemJson => {
			const itemSpec = ItemSpec.create();
			itemSpec.id = itemJson.id;
			const dbItem = host.sim.db.getItemById(itemSpec.id);

			if (!dbItem) {
				missingItems.push(itemSpec.id);
				return;
			}

			if (itemJson.enchant?.id) {
				const slots = getEligibleItemSlots(dbItem);
				const enchant = slots.flatMap(slot => host.sim.db.getEnchants(slot)).some(enchant => enchant.effectId == itemJson.enchant.id);
				if (enchant) {
					itemSpec.enchant = itemJson.enchant.id;
				} else {
					missingEnchants.push(itemJson.enchant.id);
				}
			}
			if (itemJson.gems) {
				itemSpec.gems = (itemJson.gems as any[]).filter(gemJson => gemJson?.id).map(gemJson => gemJson.id);
			}

			// As long as 60U exports the wrong suffixes we should inform the user that they need to manually add them.
			if (itemJson.suffixId) {
				hasRemovedRandomSuffix = true;
				modifiedItemNames.push(itemJson.name);
			}
			equipmentSpec.items.push(itemSpec);
		});

		await finishIndividualImport(host, {
			charClass,
			race,
			equipmentSpec,
			talentsStr,
			professions: [],
			missingEnchants,
			missingItems,
		});

		if (hasRemovedRandomSuffix && modifiedItemNames.length) {
			toastManager.add({ variant: 'warning', body: removedSuffixesBody(modifiedItemNames), delay: 8000 });
		}
	},
};
