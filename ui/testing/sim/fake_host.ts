import type { IndividualSimHost } from '@sim/sim_host';
import type { StoreSubscribe } from '@sim/state/subscriptions';

// No vitest import here or below: Storybook loads this module in the browser through the story fixtures.

export const noopSubscribe: StoreSubscribe = () => () => {};

export type FakeHostParts = Partial<Record<keyof IndividualSimHost<any>, unknown>>;

/** The `Sim` members `useDisplayMetrics` reads, for a fake sim to spread in: damage on, healing off, threat as given. */
export const displayMetricsSim = ({ threat = false }: { threat?: boolean } = {}) => ({
	getShowDamageMetrics: () => true,
	getShowThreatMetrics: () => threat,
	getShowHealingMetrics: () => false,
	raid: { getPlayer: () => undefined },
});

export const fakeHost = (parts: FakeHostParts = {}): IndividualSimHost<any> =>
	({
		player: { getPlayerSpec: () => ({ isHealingSpec: false }) },
		sim: {},
		disabled: false,
		simDisabled: false,
		config: { className: '', cssScheme: '' },
		individualConfig: {},
		...parts,
	}) as unknown as IndividualSimHost<any>;
