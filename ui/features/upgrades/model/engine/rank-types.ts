import type { ItemEp } from './candidate-order';
import type { Cutoff } from './cutoff';
import type { Assumptions, RunNote } from './disclosure';
import type { GemEntry } from './gems';
import type { ItemSource, PoolEntry, SimSlotName } from './pool';
import type { GearSource } from './seams/gear-source';
import type { RaidSimRequest, SimRunner } from './seams/sim-runner';
import type { Store } from './seams/store';
import type { SetScreen, SetScreenMode } from './set-screen';
import type { SetThreshold, UnmeasuredReason } from './set-value';
import type { SimItemSpec } from './slots';
import type { CharacterRef, ContentPhase, Race, SpecId } from './types';

export type RankInput = {
	character: CharacterRef;
	spec: SpecId;
	maxPhase: ContentPhase;
	race?: Race;
	iterations?: number;
	seeds?: number[];
	candidateCap?: number;
};

export type Deps = {
	gear: GearSource;
	sim: SimRunner;
	store: Store;
	clock: () => Date;
	raidSimSkeleton: RaidSimRequest;
	epWeights: Readonly<Record<string, number>> | readonly number[];
	itemEp: ItemEp;
	phaseGems?: readonly GemEntry[];
	pool?: readonly PoolEntry[];
	simDatabaseFor?: (equipment: readonly SimItemSpec[]) => Readonly<Record<string, unknown>> | undefined;
	concurrency?: number;
	setScreenMode?: SetScreenMode;
	signal?: AbortSignal;
};

export type Progress =
	| { stage: 'starting' }
	| { stage: 'reading-gear' }
	| { stage: 'composing' }
	| { stage: 'building-pool' }
	| { stage: 'simming'; done: number; total: number; candidateSims?: number }
	| { kind: 'row'; row: RankedItem }
	| { stage: 'ranking' };

export type RankErrorKind = 'meta-unsolvable' | 'sim-failed' | 'internal';

export class RankError extends Error {
	readonly kind: RankErrorKind;

	constructor(kind: RankErrorKind, message: string) {
		super(message);
		this.name = 'RankError';
		this.kind = kind;
	}
}

export type RankedItem = {
	rank: number | null;
	itemId: number;
	name: string;
	randomSuffix?: number;
	slot: PoolEntry['slot'];
	slotChoice?: SimSlotName;
	source: ItemSource;
	sources?: ItemSource[];
	deltaDps: number;
	deltaPct: number;
	se: number;
	seMethod: 'independent' | 'paired-replicate';
	bisTags: Array<'BiS' | 'Alt' | 'Realistic'>;
	curatedSets?: string[];
	bisSets?: string[];
	gemSubstitutions?: Array<{
		itemId: number;
		socketIndex: number;
		from: number;
		to: number;
	}>;
	removedItems?: Array<{ itemId: number; slot: SimSlotName }>;
	owned?: boolean;
	simmed?: false;
	belowCutoff: boolean;
	setContext?: SetContext;
};

export function byBisTagCountThenItemId(a: Pick<RankedItem, 'bisTags' | 'itemId'>, b: Pick<RankedItem, 'bisTags' | 'itemId'>): number {
	const bisTagCountOrder = b.bisTags.length - a.bisTags.length;
	if (bisTagCountOrder !== 0) return bisTagCountOrder;
	return a.itemId - b.itemId;
}

export type SetContext = {
	setId: number;
	setName: string;
	piecesWornBefore: number;
	piecesAfterSwap: number;
	nextThreshold: SetThreshold | null;
	crossesThreshold: boolean;
	singleDeltaDps?: number;
	singleBreaks?: Array<{
		setId: number;
		setName: string;
		threshold: SetThreshold;
		dps?: number;
	}>;
	futureBonuses?: Array<{
		threshold: SetThreshold;
		piecesNeeded: number;
		sameGearDps?: number;
		sameGearSe?: number;
		belowNoise?: true;
		bonusGearDps?: number;
		bonusGearSe?: number;
		bonusOffDps?: number;
		bonusOffSe?: number;
		bonusOff?: Array<{ setId: number; threshold: SetThreshold }>;
		partnerUnmeasured?: 'break-unmeasured';
		breaks?: Array<{
			setId: number;
			setName: string;
			threshold: SetThreshold;
			dps?: number;
		}>;
		pieces?: Array<{ itemId: number; name: string }>;
	}>;
};

export type BrokenSetValue = {
	setId: number;
	setName: string;
	threshold: SetThreshold;
	dps?: number;
	se?: number;
	unmeasured?: 'no-neutral-candidates' | 'sim-failed' | 'repair-failed' | 'dependent-unmeasured';
};

export type WornSetCountEntry = {
	setId: number;
	setName: string;
	count: number;
	dps?: number;
	se?: number;
	unmeasured?: 'sim-failed';
	counted: boolean;
};

export type CrossingCheck = {
	setId: number;
	count: number;
	itemId: number;
	dps?: number;
	se?: number;
	cleared: boolean;
};

export type SetBonusValue = {
	setId: number;
	setName: string;
	threshold: SetThreshold;
	piecesWorn: number;
	addedPieceIds: number[];
	sameGearDps?: number;
	sameGearSe?: number;
	belowNoise?: true;
	unmeasured?: UnmeasuredReason;
};

export type Ranking = {
	cutoff: Cutoff;
	baseline: { dps: number; stdev: number; metaAdjusted: boolean };
	assumptions: Assumptions;
	substitutions: RunNote[];
	items: RankedItem[];
	setBonuses?: SetBonusValue[];
	brokenSetValues?: BrokenSetValue[];
	wornSetLadder?: WornSetCountEntry[];
	crossingChecks?: CrossingCheck[];
	setScreen?: SetScreen;
	complete: true;
};

export type PartialRanking = Omit<Ranking, 'complete'> & { complete: false };
