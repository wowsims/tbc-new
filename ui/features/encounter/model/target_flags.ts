import type { Target as TargetProto } from '@generated/proto/common';

export interface TargetFlag {
	key: 'parry_haste' | 'can_crush' | 'bleed_immune' | 'dual_wield' | 'suppress_dodge';
	get: (target: TargetProto) => boolean;
}

/** In the order the encounter card lists them. */
export const TARGET_FLAGS: ReadonlyArray<TargetFlag> = [
	{ key: 'parry_haste', get: target => target.parryHaste },
	{ key: 'can_crush', get: target => target.canCrush },
	{ key: 'bleed_immune', get: target => target.bleedImmune },
	{ key: 'dual_wield', get: target => target.dualWield },
	{ key: 'suppress_dodge', get: target => target.suppressDodge },
];

export const targetFlag = (key: TargetFlag['key']): TargetFlag => TARGET_FLAGS.find(flag => flag.key === key)!;
