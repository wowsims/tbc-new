// The real panel over the real optimizer model and its ReforgeSettings: each control has to reach the store.
import { createReforgeOptimizer } from '@features/reforge/model/reforge_optimizer';
import { toDefaultUnitStatValue } from '@features/reforge/model/utils';
import { OpenEpWeightsContext } from '@features/stat-weights/hooks/useEpWeightsDialog';
import { StatCapType } from '@generated/proto/api';
import { APLRotation } from '@generated/proto/apl';
import { ItemQuality, ItemSlot, Stat } from '@generated/proto/common';
import i18n from '@i18n/config';
import { translateItemQuality, translateSlotName } from '@i18n/localization';
import { Phase } from '@sim/constants/other';
import { SimHostProvider } from '@sim/context/SimHostContext';
import { StatCap, Stats, UnitStat } from '@sim/proto/stats';
import { makeIndividualSim, serveDatabase } from '@testing/sim/individual_sim';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PortalContainerContext } from '@ui-kit/hooks/usePortalContainer';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ReforgePanel } from './ReforgePanel';

vi.mock('@sim/workers/worker_pool', async () => (await import('@testing/sim/worker_pool')).idleWorkerPool());
vi.mock('../../../../tracking/utils', () => ({ trackEvent: vi.fn(), trackPageView: vi.fn() }));

const CRIT = UnitStat.fromStat(Stat.StatMeleeCritRating);
const SPELL_HASTE = UnitStat.fromStat(Stat.StatSpellHasteRating);
const MELEE_HASTE = UnitStat.fromStat(Stat.StatMeleeHasteRating);

const DEFAULTS = {
	statCaps: new Stats().withUnitStat(SPELL_HASTE, 50),
	epWeights: new Stats(),
	softCapBreakpoints: [StatCap.fromStat(Stat.StatMeleeHasteRating, { capType: StatCapType.TypeThreshold, breakpoints: [100, 200], postCapEPs: [0] })],
};

const CONFIG = {
	autoRotation: () => APLRotation.create(),
	epStats: [],
	presets: { epWeights: [] },
	displayStats: [CRIT, SPELL_HASTE, MELEE_HASTE],
};

beforeAll(() => serveDatabase());
afterEach(() => window.localStorage.clear());

const openPanel = async () => {
	const { sim, player, host } = await makeIndividualSim({ config: CONFIG });
	const model = createReforgeOptimizer(sim, player, {
		defaults: DEFAULTS as never,
		epStats: [],
		enableBreakpointLimits: true,
		statSelectionPresets: [{ unitStat: SPELL_HASTE, presets: new Map([['Raid', 5]]) }],
	});
	const rootElem = document.body.appendChild(document.createElement('div'));
	const openEpWeights = vi.fn();
	Object.assign(host, { rootElem, getSavedEPWeightsStorageKey: () => 'test__savedEPWeights' });
	const user = userEvent.setup();

	render(
		<PortalContainerContext value={rootElem}>
			<SimHostProvider host={host}>
				<OpenEpWeightsContext value={openEpWeights}>
					<ReforgePanel model={model} />
				</OpenEpWeightsContext>
			</SimHostProvider>
		</PortalContainerContext>,
	);
	await user.click(screen.getByTestId('suggest-reforges-button-settings'));

	const byId = (id: string) => document.getElementById(`reforge-optimizer-${id}`)!;
	const click = (id: string) => user.click(byId(id));
	const pick = async (id: string, option: string) => {
		await user.click(byId(id));
		await user.click(screen.getByRole('option', { name: option }));
	};
	const openGroup = (name: string) => user.click(screen.getByRole('button', { name: i18n.t(`sidebar.buttons.suggest_reforges.${name}`) }));
	// The stat cap table is there only while custom EP values are on.
	const useCustom = () => click('enable-custom-ep-weights');
	const critName = CRIT.getShortName(player.getClass());
	const hasteName = SPELL_HASTE.getShortName(player.getClass());
	const meleeHasteName = MELEE_HASTE.getShortName(player.getClass());

	return { user, model, settings: model.settings, openEpWeights, byId, click, pick, openGroup, useCustom, critName, hasteName, meleeHasteName };
};

describe('ReforgePanel controls', () => {
	it('turns the custom EP values on', async () => {
		const { settings, useCustom } = await openPanel();

		await useCustom();

		expect(settings.useCustomEPValues).toBe(true);
	});

	it('saves a typed stat cap percentage as rating', async () => {
		const { user, settings, byId, useCustom, critName } = await openPanel();
		await useCustom();

		await user.type(byId(`${critName}-percentage`), '10');
		await user.tab();

		const rating = toDefaultUnitStatValue(10, CRIT);
		expect(rating).not.toBe(10);
		expect(settings.statCaps.getUnitStat(CRIT)).toBeCloseTo(rating);
	});

	it('saves a picked stat cap preset as rating', async () => {
		const { settings, pick, useCustom, hasteName } = await openPanel();
		await useCustom();

		await pick(`${hasteName}-presets`, 'Raid - 5.00%');

		expect(settings.statCaps.getUnitStat(SPELL_HASTE)).toBeCloseTo(toDefaultUnitStatValue(5, SPELL_HASTE));
	});

	it('saves the undershoot flag of a stat', async () => {
		const { settings, click, useCustom, critName } = await openPanel();
		await useCustom();

		await click(`${critName}-undershoot`);

		expect(settings.undershootCaps.getUnitStat(CRIT)).toBe(1);
	});

	it('puts the stat caps back on the defaults', async () => {
		const { user, settings, useCustom } = await openPanel();
		await useCustom();
		settings.setStatCaps(new Stats().withUnitStat(CRIT, 30));

		await user.click(screen.getByTestId('reforge-reset-stat-caps'));

		expect(settings.statCaps.equals(DEFAULTS.statCaps)).toBe(true);
	});

	it('turns the soft cap breakpoints off', async () => {
		const { settings, click } = await openPanel();

		await click('enable-soft-cap-breakpoints');

		expect(settings.useSoftCapBreakpoints).toBe(false);
	});

	it('saves a breakpoint limit', async () => {
		const { settings, pick, meleeHasteName } = await openPanel();

		const limit = `${MELEE_HASTE.convertDefaultUnitsToPercent(200)!.toFixed(2)}%`;
		await pick(`${meleeHasteName}-breakpoint-limit`, limit);

		expect(settings.breakpointLimits.getUnitStat(MELEE_HASTE)).toBe(200);
	});

	it('turns the frozen item slots on', async () => {
		const { settings, click } = await openPanel();

		await click('freeze-item-slots');

		expect(settings.freezeItemSlots).toBe(true);
	});

	it('freezes the slot ticked and no other', async () => {
		const { settings, user, click } = await openPanel();
		await click('freeze-item-slots');

		await user.click(screen.getByRole('checkbox', { name: translateSlotName(ItemSlot.ItemSlotHead) }));

		expect([...settings.frozenItemSlots]).toEqual([ItemSlot.ItemSlotHead]);
	});

	it('disables unique gems', async () => {
		const { settings, click } = await openPanel();

		await click('disable-unique-gems');

		expect(settings.disableUniqueGems).toBe(true);
	});

	it('saves the max gem phase', async () => {
		const { settings, pick } = await openPanel();

		await pick('max-gem-phase', i18n.t(`common.phases.${Phase.Phase1}`));

		expect(settings.getMaxGemPhase()).toBe(Phase.Phase1);
	});

	it('saves the max gem quality', async () => {
		const { settings, pick } = await openPanel();

		await pick('max-gem-quality', translateItemQuality(ItemQuality.ItemQualityRare));

		expect(settings.getMaxGemQuality()).toBe(ItemQuality.ItemQualityRare);
	});

	it('opens the EP weights editor and closes the settings', async () => {
		const { user, openEpWeights } = await openPanel();

		await user.click(screen.getByTestId('reforge-edit-weights'));

		expect(openEpWeights).toHaveBeenCalledTimes(1);
		expect(screen.queryByTestId('reforge-edit-weights')).toBeNull();
	});
});
