import { ConsumesSpec } from '@generated/proto/common';

// The item of each stone, oil and poison that settings before version 17 name by the spell that applies it. No imbue
// the database ships has one of these ids, so an id from after it is never taken for one from before.
const IMBUE_ITEMS: Readonly<Record<number, number>> = {
	25122: 20749, // Brilliant Wizard Oil
	25123: 20748, // Brilliant Mana Oil
	26891: 21927, // Instant Poison VII
	27186: 22054, // Deadly Poison VII
	27188: 22055, // Wound Poison V
	28017: 22522, // Superior Wizard Oil
	28891: 23122, // Consecrated Sharpening Stone
	28898: 23123, // Blessed Wizard Oil
	29453: 23529, // Adamantite Sharpening Stone
	34340: 28421, // Adamantite Weightstone
};

// The same for the explosives. The flame turret never did anything.
const EXPLOSIVE_ITEMS: Readonly<Record<number, number>> = {
	15239: 11566, // Crystal Charge
	30216: 23736, // Fel Iron Bomb
	30217: 23737, // Adamantite Grenade
	30526: 0, // Gnomish Flame Turret
};

// The potions of `pot_id` by the pick they fill now. One on no list is an offensive potion.
const RESOURCE_POTIONS = [18253, 22832, 22850, 28101, 31677, 32948, 33935, 34440];
const DEFENSIVE_POTIONS = [22829, 22841, 22842, 22844, 22845, 22846, 22847, 22849, 28100, 31676, 32763, 32905, 32947, 33934];
// The sleep potions, whose stun the sim never had, and potions that did nothing.
const DROPPED_POTIONS = [20002, 20004, 22826, 22836, 22871, 30793, 32840, 32844, 32845, 32846, 32847];

// The scrolls, the sappers and the race's and profession's herbs in the order migrateConsumes and the presets list them.
const EXTRA_ORDER = [27498, 27503, 27499, 27501, 27500, 23827, 10646, 22710, 5206];

/**
 * The extra ids in the one order the player keeps them in, so equal picks compare as equal. Of two ranks of one scroll the
 * sim applies the first, which is the one with the higher id.
 */
export const orderedExtraIds = (ids: ReadonlyArray<number>): Array<number> => {
	const place = (id: number) => (EXTRA_ORDER.includes(id) ? EXTRA_ORDER.indexOf(id) : EXTRA_ORDER.length);
	return [...ids].sort((a, b) => place(a) - place(b) || b - a);
};

/**
 * Brings the consumes of settings saved before version 17 to today's fields. It goes by what the consumes hold, since
 * a saved settings entry states no version, and leaves today's alone.
 */
export const migrateConsumes = (consumes: ConsumesSpec): ConsumesSpec => {
	const extraIds = [...consumes.extraIds];
	const pick = (on: boolean, itemId: number) => on && !extraIds.includes(itemId) && extraIds.push(itemId);
	pick(consumes.scrollAgi, 27498);
	pick(consumes.scrollStr, 27503);
	pick(consumes.scrollInt, 27499);
	pick(consumes.scrollSpi, 27501);
	pick(consumes.scrollArm, 27500);
	pick(consumes.superSapper, 23827);
	pick(consumes.goblinSapper, 10646);
	pick(consumes.bloodthistle, 22710);
	pick(consumes.boglingRoot, 5206);

	const potion = DROPPED_POTIONS.includes(consumes.potId) ? 0 : consumes.potId;
	const potions = { resourcePotId: consumes.resourcePotId, defensivePotId: consumes.defensivePotId, offensivePotId: consumes.offensivePotId };
	if (potion) {
		const field = RESOURCE_POTIONS.includes(potion) ? 'resourcePotId' : DEFENSIVE_POTIONS.includes(potion) ? 'defensivePotId' : 'offensivePotId';
		potions[field] ||= potion;
	}

	const imbue = (id: number) => IMBUE_ITEMS[id] ?? id;
	return {
		...consumes,
		...potions,
		extraIds: orderedExtraIds(extraIds),
		explosiveId: EXPLOSIVE_ITEMS[consumes.explosiveId] ?? consumes.explosiveId,
		mhImbueId: imbue(consumes.mhImbueId),
		ohImbueId: imbue(consumes.ohImbueId),
		swapMhImbueId: imbue(consumes.swapMhImbueId),
		swapOhImbueId: imbue(consumes.swapOhImbueId),
		potId: 0,
		superSapper: false,
		goblinSapper: false,
		scrollAgi: false,
		scrollStr: false,
		scrollInt: false,
		scrollSpi: false,
		scrollArm: false,
		nightmareSeed: false,
		bloodthistle: false,
		boglingRoot: false,
	};
};
