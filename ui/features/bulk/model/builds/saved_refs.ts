import i18n from '@i18n/config';
import type { IndividualSimHost } from '@sim/sim_host';
import { type SavedDataCodec, savedDataEntries } from '@ui-kit/hooks/useSavedData';

export interface SavedRef {
	name: string;
	preset: boolean;
	group?: string; // Only gear set refs carry one, empty or missing when ungrouped.
	phase?: number; // Only gear preset refs carry one, 0 or missing for none.
}

export const sameRef = (a: SavedRef, b: SavedRef) =>
	a.name === b.name && a.preset === b.preset && (a.group ?? '') === (b.group ?? '') && (a.phase ?? 0) === (b.phase ?? 0);

/**
 * The item `ref` names. A gear preset ref stored before refs carried a phase has none, and it names the one preset of its
 * name and group in any phase. When presets of that name and group sit in two phases it names none, so the bundle shows
 * the part missing until a preset is picked again: picking the first would run gear the user may never have chosen.
 */
export const findByRef = <T>(items: readonly T[], ref: SavedRef, refOf: (item: T) => SavedRef): T | undefined => {
	const exact = items.find(item => sameRef(refOf(item), ref));
	if (exact !== undefined || !ref.preset || ref.phase) return exact;
	const anyPhase = items.filter(item => sameRef({ ...refOf(item), phase: 0 }, ref));
	return anyPhase.length === 1 ? anyPhase[0] : undefined;
};

export const holdsRef = (refs: readonly SavedRef[], ref: SavedRef) => refs.some(item => sameRef(item, ref));

/** A ref's name, with its group and its phase when it has them. */
export const refName = ({ name, group, phase }: SavedRef): string => {
	const phaseName = phase ? i18n.t(`common.phase_names.${phase}`) : '';
	if (group && phaseName) return i18n.t('bulk_tab.results.grouped_phased_gear_set', { name, group, phase: phaseName });
	if (group) return i18n.t('bulk_tab.results.grouped_gear_set', { name, group });
	return phaseName ? i18n.t('bulk_tab.results.phased_gear_set', { name, phase: phaseName }) : name;
};

// The checked refs, rebuilt from every pickable ref in list order, so the stored order follows the list, a ref the list
// shows no row for keeps its state, and refs to deleted entries go.
export const checkedRefsAfter = <R extends SavedRef>(stored: readonly R[], ref: R, checked: boolean, pickable: readonly R[]): R[] =>
	pickable.filter(item => (sameRef(item, ref) ? checked : holdsRef(stored, item)));

// Each proto object is keyed once, so a list that shows again keys only the entries it has not seen.
export const keyedOnce = <T extends object>(key: (value: T) => string): ((value: T) => string) => {
	const keys = new WeakMap<T, string>();
	return value => {
		if (!keys.has(value)) keys.set(value, key(value));
		return keys.get(value)!;
	};
};

// The record a Saved panel writes under `key`, read with the panel's own codec, so an entry the panel lists is
// pickable here too.
export const storedSavedData = <T>(host: IndividualSimHost<any>, key: string, codec: SavedDataCodec<T>): Array<{ name: string; data: T }> => {
	let record: unknown;
	try {
		record = JSON.parse(host.sim.env.storage.getItem(key) ?? '{}');
	} catch {
		return [];
	}
	return savedDataEntries(record, codec);
};
