// A sim link loaded through the host's own `fromProto` and serialization context, with a real spec's config.
import { SimHostObject } from '@app/individual_sim_ui';
import { ConsumesSpec, Drums, Stat } from '@generated/proto/common';
import { IndividualSimSettings } from '@generated/proto/ui';
import type { SpecDefinition } from '@sim/spec_config';
import { LinkImportPrompt } from '@sim/state/link_import_prompt';
import { encodeLinkHash } from '@sim/state/sim_links';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { memoryEnv } from '@testing/sim/memory_env';
import { loadSettings, STORAGE_KEY } from '@testing/sim/stat_filters';
import { toastManager } from '@ui-kit/Toast';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import protectionWarrior from './warrior/protection/spec';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());

beforeAll(() => serveDatabase());

const settingsOf = async (def: SpecDefinition<any>, mutate: (settings: IndividualSimSettings) => void) => {
	const settings = (await makeIndividualSim({ spec: def.spec, config: def })).host.toProto();
	mutate(settings);
	return settings;
};

// The page of `def` with `link` in its hash over the `saved` autosave, before the load. The host is as its
// constructor leaves it, for what the load reads.
const pageWithLink = async (def: SpecDefinition<any>, link: IndividualSimSettings, categories: string, saved?: IndividualSimSettings) => {
	const env = memoryEnv({ hash: '#' + (await encodeLinkHash(IndividualSimSettings.toBinary(link))), search: `?i=${categories}` });
	if (saved) env.storage.setItem(STORAGE_KEY, IndividualSimSettings.toJsonString(saved));
	const { sim, player } = await makeIndividualSim({ spec: def.spec, config: def, env });
	const host = Object.assign(Object.create(SimHostObject.prototype), {
		simDisabled: false,
		player,
		sim,
		individualConfig: def,
		reforger: null,
		applyDefaults: () => sim.applyDefaults(false, false),
	}) as SimHostObject<any>;
	return { host, player, sim, linkImport: new LinkImportPrompt() };
};

it("keeps a Protection warrior's default tank ref stat under a UI settings link that holds none", async () => {
	const link = await settingsOf(protectionWarrior, settings => {
		settings.settings!.iterations = 1234;
		settings.tankRefStat = 0;
		settings.hasTankRefStat = false;
	});
	const { host, player, linkImport } = await pageWithLink(protectionWarrior, link, 'u');
	player.setRefStat('tankRefStat', Stat.StatStamina);
	loadSettings({ host, player }, linkImport);

	linkImport.getPending()!.resolve([...linkImport.getPending()!.categories]);

	expect(player.getRefStat('tankRefStat')).toBe(Stat.StatStamina);
});

type Page = Awaited<ReturnType<typeof makeIndividualSim>>;

// Loads `settings` over a `stale` tank ref stat through JSON and through binary, as saved settings and links travel.
const expectTankRefStatLoads = ({ player, host }: Page, settings: IndividualSimSettings, stale: Stat, loaded: Stat) => {
	for (const decoded of [
		IndividualSimSettings.fromJsonString(IndividualSimSettings.toJsonString(settings)),
		IndividualSimSettings.fromBinary(IndividualSimSettings.toBinary(settings)),
	]) {
		player.setRefStat('tankRefStat', stale);
		host.fromProto(decoded);
		expect(player.getRefStat('tankRefStat')).toBe(loaded);
	}
};

it("keeps a Protection warrior's Strength tank ref stat through a save and a load", async () => {
	const page = await makeIndividualSim({ spec: protectionWarrior.spec, config: protectionWarrior });
	page.player.setRefStat('tankRefStat', Stat.StatStrength);

	expectTankRefStatLoads(page, page.host.toProto(), Stat.StatStamina, Stat.StatStrength);
});

it("loads an envelope without has flags: no ref stat keeps the player's own, any other stat loads", async () => {
	const page = await makeIndividualSim({ spec: protectionWarrior.spec, config: protectionWarrior });
	const old = IndividualSimSettings.clone(page.host.toProto());
	old.hasDpsRefStat = old.hasHealRefStat = old.hasTankRefStat = false;

	old.tankRefStat = 0;
	expectTankRefStatLoads(page, old, Stat.StatAgility, Stat.StatAgility);

	old.tankRefStat = Stat.StatArmor;
	expectTankRefStatLoads(page, old, Stat.StatStamina, Stat.StatArmor);
});

it('loads nothing into a gear planner from a link that names the encounter alone', async () => {
	const link = await settingsOf(protectionWarrior, settings => {
		settings.player!.talentsString = '05';
		settings.encounter!.duration = 42;
	});
	const { host, player, linkImport } = await pageWithLink(protectionWarrior, link, 'e');
	Object.assign(host, { simDisabled: true });

	loadSettings({ host, player }, linkImport);

	expect(linkImport.getPending()).toBeNull();
	expect(player.getTalentsString()).toBe('');
});

describe('settings from before the party drums moved to the buffs', () => {
	const GREATER_DRUMS_OF_BATTLE: number = 351355;
	const withOldDrums = (settings: IndividualSimSettings) => {
		settings.apiVersion = 6;
		settings.player!.consumables = ConsumesSpec.create({ drumsId: GREATER_DRUMS_OF_BATTLE });
	};
	const loadPage = async (link: IndividualSimSettings, saved?: IndividualSimSettings) => {
		const notice = vi.spyOn(toastManager, 'add').mockReturnValue('');
		notice.mockClear();
		const page = await pageWithLink(protectionWarrior, link, '', saved);
		loadSettings(page, page.linkImport);
		return { ...page, notice, drums: () => page.player.getParty()!.getBuffs().drums };
	};

	it('says nothing while a link waits for its answer, nor when it is cancelled', async () => {
		const { linkImport, notice, drums } = await loadPage(await settingsOf(protectionWarrior, withOldDrums));
		expect(linkImport.getPending()).not.toBeNull();
		expect(notice).not.toHaveBeenCalled();

		linkImport.getPending()!.resolve(null);

		expect(notice).not.toHaveBeenCalled();
		expect(drums()).toBe(Drums.DrumsUnknown);
	});

	it('tells of the move once the link is accepted', async () => {
		const { linkImport, notice, drums } = await loadPage(await settingsOf(protectionWarrior, withOldDrums));

		linkImport.getPending()!.resolve([...linkImport.getPending()!.categories]);

		expect(notice).toHaveBeenCalledOnce();
		expect(drums()).toBe(Drums.LesserDrumsOfBattle);
	});

	it('tells of the move at once for saved settings', async () => {
		const saved = await settingsOf(protectionWarrior, withOldDrums);
		const { notice, drums } = await loadPage(await settingsOf(protectionWarrior, () => {}), saved);

		expect(notice).toHaveBeenCalledOnce();
		expect(drums()).toBe(Drums.LesserDrumsOfBattle);
	});
});
