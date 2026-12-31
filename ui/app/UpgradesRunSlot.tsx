import { BulkSettings, type BulkSettingsDock } from '@features/bulk/components/BulkSettings';
import { createContext, type ReactNode, use, useLayoutEffect, useState } from 'react';

// The Upgrades run panel reads the Builds plan and the Drops setup the batch tab body provides, and those read the host,
// which the shell's first render has not got. So the sidebar or the dock registers the element the panel goes in, and the
// tab body portals the panel there under its providers.
interface UpgradesRunSlot {
	element: HTMLElement;
	/** The dock's bar and sheet, or null in the sidebar. */
	dock: BulkSettingsDock | null;
}

const ElementContext = createContext<HTMLElement | null>(null);
// Apart from the element, so a change to the dock's layout re-renders the panel and leaves the tab body alone.
const DockContext = createContext<BulkSettingsDock | null>(null);
const RegisterContext = createContext<(slot: UpgradesRunSlot | null) => void>(() => {});

export const UpgradesRunSlotProvider = ({ children }: { children: ReactNode }) => {
	const [slot, setSlot] = useState<UpgradesRunSlot | null>(null);
	return (
		<RegisterContext value={setSlot}>
			<ElementContext value={slot?.element ?? null}>
				<DockContext value={slot?.dock ?? null}>{children}</DockContext>
			</ElementContext>
		</RegisterContext>
	);
};

/** The element the run panel goes in, or null with neither the sidebar nor the dock mounted. */
export const useUpgradesRunSlot = () => use(ElementContext);

export const UpgradesRunPanel = () => <BulkSettings dock={use(DockContext)} />;

/** A ref callback for the element that holds the run panel. */
export const useUpgradesRunSlotRef = (dock: BulkSettingsDock | null) => {
	const register = use(RegisterContext);
	const [element, setElement] = useState<HTMLElement | null>(null);
	useLayoutEffect(() => {
		if (!element) return;
		register({ element, dock });
		return () => register(null);
	}, [register, element, dock]);
	return setElement;
};
