import { TristateEffect } from '@generated/proto/common';
import { SavedSettings } from '@generated/proto/ui';
import { useSimHost } from '@sim/context/SimHostContext';
import { fromJsonLenient } from '@sim/proto/lenient_json';
import { migrateConsumes } from '@sim/settings/migrate_consumes';
import type { SavedDataCodec } from '@ui-kit/hooks/useSavedData';
import { useSavedData } from '@ui-kit/hooks/useSavedData';

// `debuffs.improvedSealOfTheCrusader` was a bool before e4d97302e6 made it a TristateEffect. A saved true is the
// improved effect.
const migrateLegacyDebuffs = (json: any): any => {
	const legacy = json?.debuffs?.improvedSealOfTheCrusader;
	if (typeof legacy !== 'boolean') return json;
	return {
		...json,
		debuffs: {
			...json.debuffs,
			improvedSealOfTheCrusader: legacy ? TristateEffect.TristateEffectImproved : TristateEffect.TristateEffectMissing,
		},
	};
};

export const savedSettingsCodec: SavedDataCodec<SavedSettings> = {
	toJson: settings => SavedSettings.toJson(settings),
	fromJson: json => {
		const settings = fromJsonLenient(SavedSettings, migrateLegacyDebuffs(json));
		// An entry states no version, so its consumes are migrated by what they hold.
		if (settings.consumables) settings.consumables = migrateConsumes(settings.consumables);
		return settings;
	},
};

export const useSavedSettings = () => useSavedData(useSimHost().getSavedSettingsStorageKey(), savedSettingsCodec);
