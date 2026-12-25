import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { useSim } from '../context/SimHostContext';
import { encounterMobTypes } from '../raid/encounter';
import type { EncounterSlice } from '../state/sim_store';

export type EncounterStoreField = keyof EncounterSlice;

export const useEncounterStore = <F extends EncounterStoreField>(field: F): EncounterSlice[F] => {
	const sim = useSim();
	return useStore(sim.store, s => s.encounter[field]);
};

export const useEncounterMobTypes = () => {
	const sim = useSim();
	return useStore(
		sim.store,
		useShallow(s => encounterMobTypes(s.encounter)),
	);
};
