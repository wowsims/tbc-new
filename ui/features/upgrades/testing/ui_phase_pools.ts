import type { PoolEntry } from '../model/engine/pool';

export const headEntry = (itemId: number, zone: string, phase: number, bis = false): PoolEntry => ({
	itemId,
	name: `item ${itemId}`,
	slot: 'head',
	phase,
	source: { kind: 'raid', zone },
	...(bis ? { bisTags: ['BiS'] } : {}),
});

export const phasePoolData = (pools: Record<number, PoolEntry[]>) => ({
	poolFor: (_host: unknown, _presets: unknown, phase: number) => pools[phase] ?? [],
	presetsWithPhase: (_host: unknown, presets: unknown) => presets,
	bisTagPhaseFor: (_host: unknown, _presets: unknown, phase: number) => ({ tagsFromPhase: phase, requestedPhase: phase }),
});
