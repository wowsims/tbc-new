export enum SimSettingCategories {
	Gear = 0,
	Talents,
	Rotation,
	Consumes,
	Miscellaneous, // Spec-specific settings, Distance from target, tank status, etc
	External, // Buffs and debuffs
	Encounter,
	UISettings, // # iterations, EP weights, filters, etc
	Batch, // The batch tab's selection, which only a JSON or SIML file carries
}

/** Whether an import or export limited to `categories` takes in `category`. No list, or an empty one, takes in every category. */
export const coversCategory = (categories: SimSettingCategories[] | undefined, category: SimSettingCategories): boolean =>
	!categories || categories.length == 0 || categories.includes(category);

export const SIM_CATEGORY_KEYS: Map<SimSettingCategories, string> = (() => {
	const map = new Map();
	// Use single-letter abbreviations since these will be included in sim links.
	map.set(SimSettingCategories.Gear, 'g');
	map.set(SimSettingCategories.Talents, 't');
	map.set(SimSettingCategories.Rotation, 'r');
	map.set(SimSettingCategories.Consumes, 'c');
	map.set(SimSettingCategories.Miscellaneous, 'm');
	map.set(SimSettingCategories.External, 'x');
	map.set(SimSettingCategories.Encounter, 'e');
	map.set(SimSettingCategories.UISettings, 'u');
	// A link never carries the batch, so one that names it loads nothing for it.
	map.set(SimSettingCategories.Batch, 'b');
	return map;
})();

// The category each key in SIM_CATEGORY_KEYS stands for.
export const SIM_CATEGORY_OF_KEY: Map<string, SimSettingCategories> = new Map([...SIM_CATEGORY_KEYS].map(([category, key]) => [key, category]));
