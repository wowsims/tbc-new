import { IMBUE_CONFIG_MH, IMBUE_CONFIG_OH } from '@features/settings/model/consumables';
import type { ConsumesSpec } from '@generated/proto/common';
import { expect, it } from 'vitest';

const PRESETS = import.meta.glob<{ DefaultConsumables?: ConsumesSpec }>('./*/*/presets.ts', { eager: true });

// The sim knows an imbue by the spell that puts it on the weapon. An item id does nothing.
it("names imbues the pickers offer in every spec's default consumables", () => {
	const offered = [...IMBUE_CONFIG_MH, ...IMBUE_CONFIG_OH].map(({ config }) => config.value);
	const unknown = Object.entries(PRESETS).flatMap(([file, { DefaultConsumables: consumes }]) =>
		[consumes?.mhImbueId, consumes?.ohImbueId].filter(id => id && !offered.includes(id)).map(id => `${file}: ${id}`),
	);

	expect(unknown).toEqual([]);
});
