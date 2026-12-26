import type { IconPickerConfig } from '@features/inputs/configs';
import type { Player } from '@sim/player/player';
import { patchKeyed } from '@sim/state/sim_store';

type StoryInput = Pick<IconPickerConfig<Player<any>, any>, 'actionId' | 'states' | 'improvedId' | 'rankLabels'> & { label: string };

const optionsOf = ({ sim, storeKey }: Player<any>) => sim.store.getState().players[storeKey].specOptions as Record<string, unknown>;

/** An icon input that keeps its level under its label in the `specOptions` of the player `withSimHost` builds. */
export const storyIconInput = (input: StoryInput, initial = 0): IconPickerConfig<Player<any>, any> => ({
	...input,
	storeField: 'specOptions',
	getValue: player => optionsOf(player)[input.label] ?? initial,
	setValue: (player, level) =>
		patchKeyed(player.sim.store, 'players', player.storeKey, { specOptions: { ...optionsOf(player), [input.label]: level } }, ['specOptions']),
});
