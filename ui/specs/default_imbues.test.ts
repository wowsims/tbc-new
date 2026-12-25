import { IMBUE_CONFIG_MH, IMBUE_CONFIG_OH } from '@features/settings/model/consumables';
import type { ConsumesSpec } from '@generated/proto/common';
import { expect, it } from 'vitest';

const PRESETS = import.meta.glob<{ DefaultConsumables?: ConsumesSpec }>('./*/*/presets.ts', { eager: true });

// The sim knows an imbue by its item. The id of the spell that puts it on the weapon does nothing.
it("names imbues the pickers offer in every spec's default consumables", () => {
	const offered = [...IMBUE_CONFIG_MH, ...IMBUE_CONFIG_OH].map(({ value }) => value);
	const unknown = Object.entries(PRESETS).flatMap(([file, { DefaultConsumables: consumes }]) =>
		[consumes?.mhImbueId, consumes?.ohImbueId].filter(id => id && !offered.includes(id)).map(id => `${file}: ${id}`),
	);

	expect(unknown).toEqual([]);
});
