import type { Env } from '@sim/state/env';
import { fakeHost, type FakeHostParts } from '@sim/testing';

export const memoryStorage = (initial: Record<string, string> = {}): Env['storage'] & { entries: Map<string, string> } => {
	const entries = new Map(Object.entries(initial));
	return {
		entries,
		getItem: key => entries.get(key) ?? null,
		setItem: (key, value) => void entries.set(key, value),
		removeItem: key => void entries.delete(key),
	};
};

export const flushPromises = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

export const fakeTabHost = (parts: FakeHostParts = {}) => {
	const sim = (parts.sim ?? {}) as { env?: Partial<Env>; waitForInit?: () => Promise<void> };
	sim.env ??= { storage: memoryStorage() };
	sim.waitForInit ??= () => Promise.resolve();
	const player = { sim, ...(parts.player as object | undefined) };
	return fakeHost({ getStorageKey: (part: string) => `__upgrades_test${part}`, individualConfig: { presets: { gear: [] } }, ...parts, player, sim });
};
