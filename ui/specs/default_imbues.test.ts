import { ConsumableType, type ConsumesSpec } from '@generated/proto/common';
import { loadRealDatabase } from '@testing/sim/real_database';
import { expect, it } from 'vitest';

const PRESETS = import.meta.glob<{ DefaultConsumables?: ConsumesSpec }>('./*/*/presets.ts', { eager: true });

// The sim knows an imbue by its item. The id of the spell that puts it on the weapon does nothing.
it("names imbues the pickers offer in every spec's default consumables", async () => {
	const offered = (await loadRealDatabase()).getConsumablesByType(ConsumableType.ConsumableTypeImbue).map(({ id }) => id);
	const unknown = Object.entries(PRESETS).flatMap(([file, { DefaultConsumables: consumes }]) =>
		[consumes?.mhImbueId, consumes?.ohImbueId].filter(id => id && !offered.includes(id)).map(id => `${file}: ${id}`),
	);

	expect(unknown).toEqual([]);
});
