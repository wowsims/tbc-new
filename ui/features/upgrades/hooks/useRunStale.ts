import { usePlayer, useSim } from '@sim/context/SimHostContext';
import { useStoreSubscribe } from '@sim/hooks/useStoreSubscribe';
import { subscribeSimChange } from '@sim/state/subscriptions';

import { inputsSignature, pageInputsSignature } from '../model/run_inputs';
import type { RunSettings } from '../model/run_state';
import { selectSettledSignature, useUpgradesStore } from './useUpgradesStore';

export function useRunStale(settings: RunSettings): boolean {
	const sim = useSim();
	const player = usePlayer();
	const liveKey = useStoreSubscribe(subscribeSimChange(sim), () => pageInputsSignature(sim, player));
	const settledSignature = useUpgradesStore(selectSettledSignature);
	return settledSignature !== undefined && inputsSignature({ liveKey, settings }) !== settledSignature;
}
