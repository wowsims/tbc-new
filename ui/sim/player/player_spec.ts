import { Spec } from '@generated/proto/common';

import { CURRENT_PHASE, LaunchStatus, Phase } from '../constants/other';
import type { SpecClasses } from '../proto/spec_types';
import { wowheadIconUrl } from '../proto/wowhead';
import { isSpecDualWieldCapable } from './classes/capabilities';
import type { IconSize } from './player_class';

export type SimStatus = {
	phase: Phase;
	status: LaunchStatus;
};

export interface PlayerSpec<SpecType extends Spec> {
	/**
	 * Index of this spec's talent tree within its class's `ui/sim/talents/trees/<class>.json`,
	 * NOT an ordinal over the class's specs. Two specs that share a tree share an index --
	 * druid's cat and bear both point at Feral Combat -- and an index is skipped where a tree
	 * has no spec of its own, as with warrior's Fury. `spec_index.test.ts` pins the mapping.
	 */
	readonly specIndex: number;
	readonly specID: SpecType;
	readonly classID: SpecClasses<SpecType>;
	readonly friendlyName: string;
	// Root-relative path of this spec's sim page (see getSpecSitePath).
	readonly simLink: string;
	// Launch phase/status shown in the sim dropdown and on the landing page.
	readonly launch: SimStatus;

	readonly isTankSpec: boolean;
	readonly isHealingSpec: boolean;
	readonly isRangedDpsSpec: boolean;
	readonly isMeleeDpsSpec: boolean;

	readonly canDualWield: boolean;

	getIcon(size: IconSize): string;
}

type PlayerSpecDefinition<SpecType extends Spec> = Pick<PlayerSpec<SpecType>, 'specIndex' | 'specID' | 'classID' | 'friendlyName' | 'simLink'> &
	Partial<Pick<PlayerSpec<SpecType>, 'isTankSpec' | 'isHealingSpec' | 'isRangedDpsSpec' | 'isMeleeDpsSpec'>> & {
		status: LaunchStatus;
		icon: string;
	};

export const definePlayerSpec = <SpecType extends Spec>({ status, icon, ...spec }: PlayerSpecDefinition<SpecType>): PlayerSpec<SpecType> => ({
	isTankSpec: false,
	isHealingSpec: false,
	isRangedDpsSpec: false,
	isMeleeDpsSpec: false,
	...spec,
	canDualWield: isSpecDualWieldCapable(spec.specID),
	launch: { phase: CURRENT_PHASE, status },
	getIcon: size => wowheadIconUrl(icon, size),
});
