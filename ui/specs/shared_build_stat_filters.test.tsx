import { createLink } from '@features/import-export/exporters/link';
import { ConsumesPicker } from '@features/settings/components/ConsumesPicker';
import { StatOptionIcons } from '@features/settings/components/StatOptionIcons';
import { BUFFS_CONFIG, PARTY_BUFFS_CONFIG, PowerWordFortitude } from '@features/settings/model/buffs_debuffs';
import { relevantStatOptions, statOptionScope } from '@features/settings/model/stat_options';
import { shownStats } from '@features/stat-filters/model/stat_filters';
import { ConsumableType, ConsumesSpec, Stat, TristateEffect } from '@generated/proto/common';
import { Consumable } from '@generated/proto/db';
import { IndividualSimSettings, StatFilters, UIDatabase } from '@generated/proto/ui';
import { SimSettingCategories } from '@sim/constants/sim_settings';
import { ActionId } from '@sim/proto/action_id';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { getEnumValues } from '@sim/utils/collections';
import { renderWithHost } from '@testing/react';
import { filled } from '@testing/sim/hooks';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { acceptAll, loadSettings, selectionOf, STORAGE_KEY } from '@testing/sim/stat_filters';
import { waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import warrior from './warrior/dps/spec';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

const MAJOR_AGILITY = Consumable.create({
	id: 22831,
	name: 'Elixir of Major Agility',
	type: ConsumableType.ConsumableTypeBattleElixir,
	stats: Object.assign(new Array<number>(42).fill(0), { [Stat.StatAgility]: 35 }),
});

// Strength only, so the Stamina raid buff and the Agility elixir are both hidden.
const viewerStatFilters = StatFilters.create({ buffs: selectionOf(Stat.StatStrength), consumables: selectionOf(Stat.StatStrength) });

const warriorSim = (env = memoryEnv()) => makeIndividualSim({ spec: warrior.spec, config: warrior, env });

beforeAll(() => serveDatabase(UIDatabase.create({ consumables: [MAJOR_AGILITY] })));

describe('a shared build', () => {
	it("arrives picked where the viewer's stat filters hide it, offered as kept, and runs", async () => {
		const sender = await warriorSim();
		sender.sim.raid.setBuffs({ ...sender.sim.raid.getBuffs(), powerWordFortitude: TristateEffect.TristateEffectImproved });
		sender.player.setConsumes(ConsumesSpec.create({ battleElixirId: MAJOR_AGILITY.id }));
		sender.sim.setFilters({ ...sender.sim.getFilters(), statFilters: StatFilters.create({ buffs: selectionOf(Stat.StatStamina) }) });
		const link = new URL(await createLink(sender.host, getEnumValues(SimSettingCategories) as Array<SimSettingCategories>));

		const autosave = await warriorSim();
		autosave.sim.setFilters({ ...autosave.sim.getFilters(), statFilters: viewerStatFilters });
		const env = memoryEnv({ hash: link.hash, search: link.search });
		env.storage.setItem(STORAGE_KEY, IndividualSimSettings.toJsonString(autosave.host.toProto()));
		const viewer = await warriorSim(env);
		const linkImport = new LinkImportPrompt();
		loadSettings(viewer, linkImport);
		acceptAll(linkImport);

		expect(StatFilters.equals(viewer.sim.getFilters().statFilters!, viewerStatFilters)).toBe(true);
		const buffStats = shownStats(viewer.sim.getFilters(), 'buffs', statOptionScope([...BUFFS_CONFIG, ...PARTY_BUFFS_CONFIG], warrior));
		const shown = new Set(buffStats.map(stat => stat.getStat()));
		expect(shown.has(Stat.StatStamina)).toBe(false);

		vi.spyOn(ActionId.prototype, 'fill').mockImplementation(function (this: ActionId) {
			return Promise.resolve(filled(this, String(this.spellId || this.itemId), 'icon.jpg'));
		});
		const { container } = renderWithHost(
			<>
				<StatOptionIcons options={relevantStatOptions(BUFFS_CONFIG, warrior, shown)} />
				<ConsumesPicker />
			</>,
			viewer.host as unknown as Record<string, unknown>,
		);
		const swatch = (selector: string) =>
			waitFor(() => {
				const anchor = container.querySelector(selector);
				expect(anchor).not.toBeNull();
				return anchor!;
			});

		const buff = await swatch(`a[href="${ActionId.makeSpellUrl(PowerWordFortitude.actionId.spellId)}"]`);
		expect(buff.hasAttribute('data-active')).toBe(true);
		expect(buff.parentElement!.hasAttribute('data-kept')).toBe(true);
		const elixir = await swatch(`a[href="${ActionId.makeItemUrl(MAJOR_AGILITY.id)}"]`);
		expect(elixir.parentElement!.hasAttribute('data-kept')).toBe(true);

		const request = viewer.sim.makeRaidSimRequest();
		expect(request.raid!.buffs!.powerWordFortitude).toBe(TristateEffect.TristateEffectImproved);
		expect(request.raid!.parties[0].players[0].consumables!.battleElixirId).toBe(MAJOR_AGILITY.id);
	});
});
