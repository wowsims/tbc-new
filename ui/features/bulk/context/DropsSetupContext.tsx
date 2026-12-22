import type { ItemSpec } from '@generated/proto/common';
import { usePlayer } from '@sim/context/SimHostContext';
import { createContext, type ReactNode, useContext, useMemo } from 'react';

import { type DropsSetupState, useDropsSetupRead } from '../hooks/useDropsSetupRead';
import { dropsSelectedItemSpecs, dropsTwoHanderSkipped } from '../model/drops/items';

interface DropsSetupValue extends DropsSetupState {
	/** The items a run sends, by ascending id: the selected items, a random-suffix one with its best suffix. */
	selected: readonly ItemSpec[];
	/** The selected items a worn two-hander skips. */
	twoHanderSkipped: number;
	sourcesSelected: boolean;
}

// Outside Drops mode, until the database is loaded and with no provider above.
const EMPTY: DropsSetupValue = {
	tree: [],
	selectedKeys: new Set(),
	list: { items: [], hands: { canDualWield: false, splitsOffHand: false } },
	names: { zone: () => null, npc: () => null, faction: () => null },
	selected: [],
	twoHanderSkipped: 0,
	sourcesSelected: false,
};

const DropsSetupContext = createContext<DropsSetupValue>(EMPTY);

// Built once for the Setup pane, the Results pane and the run card. The equip toast renders outside the tab and has one of
// its own. The element stays in every mode, so a Gear↔Drops switch remounts nothing under it.
export const DropsSetupProvider = ({ children }: { children?: ReactNode }) => {
	const player = usePlayer();
	const setup = useDropsSetupRead();
	// The setup is rebuilt on every gear change, so the gear its list was built from is the live one.
	const value = useMemo(
		() =>
			setup
				? {
						...setup,
						selected: dropsSelectedItemSpecs(setup.list),
						twoHanderSkipped: dropsTwoHanderSkipped(setup.list, player.getGear(), player.getPlayerSpec()),
						sourcesSelected: setup.selectedKeys.size > 0,
					}
				: EMPTY,
		[setup, player],
	);
	return <DropsSetupContext value={value}>{children}</DropsSetupContext>;
};

export const useDropsSetup = (): DropsSetupValue => useContext(DropsSetupContext);
