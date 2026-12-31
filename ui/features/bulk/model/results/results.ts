import { applySavedSettings } from '@features/settings/model/saved_settings';
import type { PrecisionMetric } from '@generated/proto/api';
import { ItemSlot } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { BulkGearSetup, BulkPlayerSettingsSetup, BulkRankedResult, BulkResults, BulkRotationSetup, BulkTalentSetup, TopGearResult } from '@sim/bulk/types';
import type { Gear } from '@sim/proto/gear';
import type { IndividualSimHost } from '@sim/sim_host';
import { batch } from '@sim/state/batch';
import { BULK_RANKING_TOP_RESULT_ITERATIONS } from '@sim/wasm/bulk_sim/constants_auto_gen';
import { toastManager, type ToastOptions } from '@ui-kit/Toast';

import { bonusStatsKey, builtGearKey } from '../builds/gear_setups';
import { rotationKey } from '../builds/rotations';
import { settingsContentKey } from '../builds/settings_entries';
import type { DropsBaseline } from '../run/baseline';
import type { CoreBulkSimResult } from '../run/core_sim';
import { metricLead } from './row_metrics';
import { buildTieChains } from './tie_chains';

export interface BulkFinishedRequest {
	/** Sims the live gear as its baseline: a Gear-mode request, and in Builds the ticked Current bundle's first request. */
	reference: boolean;
	talents: BulkTalentSetup;
	rotation: BulkRotationSetup;
	/** Null in Gear mode. */
	settings: BulkPlayerSettingsSetup | null;
	/**
	 * Null in Gear mode. In Builds, the gear setup each sent candidate stands for, by candidate index, and null for the
	 * live gear the reference request sends for the gem pre-pass to regem.
	 */
	setups: ReadonlyArray<BulkGearSetup | null> | null;
	/** Set in Drops, whose request sims the worn gear in other gems as its baseline. */
	baseline?: DropsBaseline;
	result: CoreBulkSimResult;
}

export type BulkEquipped = 'gear' | 'build';

// Empty for a Gear-mode row and for one under the current settings, which send none.
const settingsKey = ({ settings }: Pick<BulkRankedResult, 'settings'>): string => (settings?.settings ? settingsContentKey(settings.settings) : '');

export const bulkResultKey = (result: BulkRankedResult): string =>
	[
		builtGearKey(result.gear),
		result.gearSetup ? bonusStatsKey(result.gearSetup.bonusStats) : '',
		result.talents.talentsString,
		rotationKey(result.rotation),
		settingsKey(result),
	].join('|');

interface NamedRow {
	row: TopGearResult;
	gearSetup: BulkGearSetup | null;
}

const RING_SLOTS = [ItemSlot.ItemSlotFinger1, ItemSlot.ItemSlotFinger2];

// `gear` with the ring enchants `own` holds: a request without Enchanting sends none. Both hold the same rings, so each
// enchant goes back on the ring it came from.
const withRingEnchantsOf = (gear: Gear, own: Gear): Gear =>
	RING_SLOTS.reduce((built, slot) => {
		const item = built.getEquippedItem(slot);
		return item ? built.withEquippedItem(slot, item.withEnchant(own.getEquippedItem(slot)?.enchant ?? null)) : built;
	}, gear);

// A Builds row by the candidate it ranks: the setup it stands for, in the gear the setup holds with the gems the gem
// pre-pass gave it. The live gear the reference request sends to be regemmed stands for no setup.
const namedBySetup = (row: TopGearResult, setups: ReadonlyArray<BulkGearSetup | null>, currentGear: Gear): NamedRow[] => {
	const index = row.candidateIndex ?? -1;
	if (index < 0 || index >= setups.length) return [];
	const gearSetup = setups[index];
	if (!gearSetup) return [{ row: { ...row, gear: withRingEnchantsOf(row.gear, currentGear) }, gearSetup: null }];
	const { ownGear } = gearSetup;
	if (!ownGear) return [{ row, gearSetup }];
	const asSent = builtGearKey(row.gear) === builtGearKey(gearSetup.gear);
	return [{ row: { ...row, gear: asSent ? ownGear : withRingEnchantsOf(row.gear, ownGear) }, gearSetup }];
};

// A reference request comes first, and its reference value is the current gear's row every delta is measured against, in
// Drops in the gems the baseline was simmed with. The backend's paired errors are against that request's own baseline, so
// rows from any other request keep only their gear, value and names, and their ties fall back to the unpaired test. With no reference
// request every row is such a row, and the best one is the reference. With gear setups, a row stands for the setup of
// the candidate it ranks and carries the gear that setup holds, so it keys, compares and equips alike under every
// encounter whatever ring enchants the request's professions sent; a regemmed row keeps its new gems. Any other request's
// baseline is one of its candidates, a row like them, and none when the stat constraints kept none. The ranking keeps the
// `topResults` best rows besides the current gear's, every row at 0. Best is by `metric`, the one every request ranked on,
// so DTPS and TMI keep the lowest. The constraint counts are the requests' summed: in
// Builds a gear setup is a bundle's gear set.
export const rankEncounterResults = (requests: readonly BulkFinishedRequest[], currentGear: Gear, topResults: number, metric: PrecisionMetric): BulkResults => {
	const currentKey = builtGearKey(currentGear);
	const [first] = requests;
	const current: BulkRankedResult | null = first.reference
		? {
				gear: first.baseline?.gear ?? currentGear,
				dpsMetrics: first.result.referenceDpsMetrics,
				otherMetrics: first.result.referenceOtherMetrics,
				talents: first.talents,
				rotation: first.rotation,
				gearSetup: null,
				settings: first.settings,
			}
		: null;
	const pool = requests.flatMap(({ reference, talents, rotation, settings, setups, result }): BulkRankedResult[] => {
		const named = (row: TopGearResult): NamedRow[] => {
			if (setups) return namedBySetup(row, setups, currentGear);
			return builtGearKey(row.gear) === currentKey ? [] : [{ row, gearSetup: null }];
		};
		const candidates = result.topGearResults.flatMap(named);
		if (reference) return candidates.map(({ row, gearSetup }) => ({ ...row, talents, rotation, gearSetup, settings }));
		const baseline = setups && result.baseline ? namedBySetup(result.baseline, setups, currentGear) : [];
		return [...baseline, ...candidates].map(({ row, gearSetup }) => ({
			gear: row.gear,
			dpsMetrics: row.dpsMetrics,
			talents,
			rotation,
			gearSetup,
			settings,
		}));
	});
	const bestFirst = (a: BulkRankedResult, b: BulkRankedResult) => metricLead(b.dpsMetrics.avg - a.dpsMetrics.avg, metric);
	const best = pool.sort(bestFirst).slice(0, topResults || pool.length);
	const ranked = current ? [...best, current].sort(bestFirst) : best;
	const iterations = Math.max(1, Math.min(...requests.map(({ result }) => result.iterations || BULK_RANKING_TOP_RESULT_ITERATIONS)));
	return {
		metric,
		chains: buildTieChains(ranked, current, iterations),
		originalGearResults: current ?? ranked[0],
		referenceIsCurrent: current !== null,
		currentGear,
		iterations,
		skippedByConstraints: requests.reduce((sum, { result }) => sum + result.skippedByConstraints, 0),
		checkedByConstraints: requests.reduce((sum, { result }) => sum + result.checkedByConstraints, 0),
		baselineGems: first.baseline?.gems,
	};
};

// A row no gear setup stands for applies the gear only: a Gear-mode row, and the Builds reference row, which is the live
// setup. Any other Builds row applies its talents, rotation and its gear setup's bonus stats too. A row run under the
// current settings leaves the settings alone.
const equipBulkResult = (host: IndividualSimHost<any>, result: BulkRankedResult): BulkEquipped => {
	const { player } = host;
	const { gearSetup, talents, settings } = result;
	if (!gearSetup) {
		player.setGear(result.gear);
		return 'gear';
	}
	batch(() => {
		player.setGear(result.gear);
		player.setTalentsString(talents.talentsString);
		player.setAplRotation(result.rotation.rotation);
		player.setBonusStats(gearSetup.bonusStats);
		if (settings?.settings) applySavedSettings(host, settings.settings);
	});
	return 'build';
};

const equippedToast = (equipped: BulkEquipped): string =>
	equipped === 'build' ? i18n.t('bulk_tab.results.build_equipped') : i18n.t('bulk_tab.results.gear_equipped');

// Applies the row and toasts what it applied, as `toast` builds the toast from that text when given.
export const equipAndToast = (host: IndividualSimHost<any>, result: BulkRankedResult, toast?: (text: string) => Omit<ToastOptions, 'variant'>): string => {
	const text = equippedToast(equipBulkResult(host, result));
	return toastManager.add({ variant: 'success', ...(toast ? toast(text) : { body: text }) });
};

// What Equip does on a Gear or Builds result row.
export const equipAndAnnounce = (host: IndividualSimHost<any>, result: BulkRankedResult, onActivateTab: (id: string) => void) => {
	onActivateTab('gear-tab');
	equipAndToast(host, result);
};
