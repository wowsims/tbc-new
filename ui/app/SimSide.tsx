import { BULK_TAB_ID, SETTINGS_TAB_ID, TabActivationContext } from '@features/hooks/useActivateTab';
import i18n from '@i18n/config';
import { Icon } from '@ui-kit/Icon';
import { ToggleGroup } from '@ui-kit/ToggleGroup';
import clsx from 'clsx';
import { createContext, type ReactNode, use, useCallback, useState } from 'react';

/** Single sim or Upgrades: the Upgrades side is the batch tab and the Settings tab its strip opens, every other tab is the single sim's. */
export type SimSide = 'single' | 'upgrades';

const SimSideContext = createContext<SimSide>('single');
// The single sim tab the switch returns to, or null with no Upgrades side to switch to.
const SimSingleTabContext = createContext<string | null>(null);

/** What the side keeps beside the open tab: the single sim tab open before the Upgrades side, and whether the Upgrades strip opened Settings. */
export const useSimSideState = () => {
	const [lastSingleId, setLastSingleId] = useState<string | null>(null);
	const [upgradesSettings, setUpgradesSettings] = useState(false);
	const onActivate = useCallback((id: string) => {
		setUpgradesSettings(false);
		if (id !== BULK_TAB_ID) setLastSingleId(id);
	}, []);
	// Settings from the Upgrades strip: the side stays Upgrades, and Single sim does not return to it.
	const onOpenUpgradesSettings = useCallback(() => setUpgradesSettings(true), []);
	const sideOf = (tabId: string | null): SimSide => (tabId === BULK_TAB_ID || (upgradesSettings && tabId === SETTINGS_TAB_ID) ? 'upgrades' : 'single');
	return { lastSingleId, sideOf, onActivate, onOpenUpgradesSettings };
};

export const SimSideProvider = ({ side, singleTabId, children }: { side: SimSide; singleTabId: string | null; children: ReactNode }) => (
	<SimSideContext value={side}>
		<SimSingleTabContext value={singleTabId}>{children}</SimSingleTabContext>
	</SimSideContext>
);

export const useSimSide = () => use(SimSideContext);

/** Renders its children on one side only, and unmounts them on the other. */
export const SimSideOnly = ({ side, children }: { side: SimSide; children: ReactNode }) => (useSimSide() === side ? children : null);

/** Whether `side` is the closed one, for a part that stays mounted on both sides and hides. */
export const useSideHidden = (side: SimSide) => useSimSide() !== side;

// Single sim or Upgrades. The strip leaves the batch tab out, so this switch opens it.
// It sits at the top of the sidebar. In the dock it shrinks to two icons at the start of the tab row.
export const SimSideSwitch = ({ dock = false, className }: { dock?: boolean; className?: string }) => {
	const activate = use(TabActivationContext);
	const side = useSimSide();
	const singleTabId = use(SimSingleTabContext);
	if (!singleTabId) return null;
	const label = (value: SimSide, icon: 'user' | 'cart-plus') =>
		dock ? <Icon name={icon} title={i18n.t(`sim_sides.${value}`)} /> : i18n.t(`sim_sides.${value}`);
	return (
		<ToggleGroup<SimSide>
			className={clsx(dock ? 'mx-2 shrink-0 self-center' : 'flex w-full *:flex-1', className)}
			size="sm"
			aria-label={i18n.t('sim_sides.label')}
			testId="sim-side-switch"
			options={[
				{ value: 'single', label: label('single', 'user') },
				{ value: 'upgrades', label: label('upgrades', 'cart-plus') },
			]}
			value={side}
			onChange={next => activate(next === 'upgrades' ? BULK_TAB_ID : singleTabId)}
		/>
	);
};
