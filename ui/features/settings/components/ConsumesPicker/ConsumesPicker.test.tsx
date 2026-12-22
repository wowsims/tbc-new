import { ConsumableType, ConsumesSpec, Spec, Stat } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { StatFilters, UIDatabase } from '@generated/proto/ui';
import { renderWithHost } from '@testing/react';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { selectionOf } from '@testing/sim/stat_filters';
import { act } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { ConsumesPicker } from './ConsumesPicker';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const consumable = (id: number, type: ConsumableType, stat: Stat) =>
	Consumable.create({ id, name: `Consumable ${id}`, type, stats: Object.assign(new Array<number>(42).fill(0), { [stat]: 35 }) });

const FLASK = consumable(22854, ConsumableType.ConsumableTypeFlask, Stat.StatAttackPower);
const BATTLE_ELIXIR = consumable(22831, ConsumableType.ConsumableTypeBattleElixir, Stat.StatAgility);
const GUARDIAN_ELIXIR = consumable(9088, ConsumableType.ConsumableTypeGuardianElixir, Stat.StatArmor);

beforeAll(() => serveDatabase(UIDatabase.create({ consumables: [FLASK, BATTLE_ELIXIR, GUARDIAN_ELIXIR] })));

const setup = async (consumes: Partial<ConsumesSpec>) => {
	const config = {
		epStats: [Stat.StatAttackPower, Stat.StatAgility, Stat.StatArmor],
		displayStats: [],
		includeBuffDebuffInputs: [],
		excludeBuffDebuffInputs: [],
	};
	const { sim, player, host } = await makeIndividualSim({
		spec: Spec.SpecDpsWarrior,
		config: { autoRotation: () => ({}), presets: { epWeights: [] }, ...config },
	});
	player.setConsumes(ConsumesSpec.create(consumes));
	const { queryByTestId } = renderWithHost(<ConsumesPicker />, host as unknown as Record<string, unknown>);
	const filter = (...stats: Array<Stat>) =>
		act(() => sim.setFilters({ ...sim.getFilters(), statFilters: stats.length ? StatFilters.create({ consumables: selectionOf(...stats) }) : undefined }));
	return { player, filter, flaskShown: () => queryByTestId('consumes-flasks')!.childElementCount > 0 };
};

describe('ConsumesPicker', () => {
	it('keeps the picked elixirs when a stat filter hides the flasks and when it shows them again', async () => {
		const picked = { battleElixirId: BATTLE_ELIXIR.id, guardianElixirId: GUARDIAN_ELIXIR.id };
		const { player, filter, flaskShown } = await setup(picked);
		expect(flaskShown()).toBe(true);

		filter(Stat.StatAgility);
		expect(flaskShown()).toBe(false);
		expect(player.getConsumes()).toMatchObject(picked);

		filter();
		expect(flaskShown()).toBe(true);
		expect(player.getConsumes()).toMatchObject(picked);
	});
});
