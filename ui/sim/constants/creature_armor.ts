import { Class } from '@generated/proto/common';

/**
 * A creature's armor at each level the target editor offers, for each class a target can take: what most TBC creatures
 * of that level and class have. The game files state no creature stats. Level 73 is the preset bosses' (sim/encounters).
 */
export const CREATURE_ARMOR_BY_CLASS: Partial<Record<Class, Partial<Record<number, number>>>> = {
	[Class.ClassWarrior]: { 68: 6192, 70: 6792, 71: 7089, 72: 7387, 73: 7685 },
	[Class.ClassPaladin]: { 68: 4995, 70: 5474, 71: 5714, 72: 5954, 73: 6193 },
};
