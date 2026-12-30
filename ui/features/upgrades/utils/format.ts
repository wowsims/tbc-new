import { ItemSlot } from '@generated/proto/common';
import { DungeonDifficulty } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translateSlotName } from '@i18n/localization';
import { difficultyNames } from '@sim/proto/names';
import { formatDurationSeconds, formatToNumber } from '@sim/utils/format';
import type { ProgressTrackerProgress } from '@ui-kit/ProgressTrackerDialog';

import { noteFirstLine } from '../model/assumptions';
import type { RunNote } from '../model/engine/disclosure';
import type { ItemSource } from '../model/engine/pool';
import type { RankedItem } from '../model/engine/rank';
import type { SimOrderName } from '../model/engine/slots';
import { ZONELESS_SOURCE_KEYS } from '../model/engine/view';
import type { SortLabels } from '../model/results_columns';
import { effectiveSlot } from '../model/results_view';
import type { RunActivity, RunProgressView } from '../model/run_progress';
import { type SourcedEntry, sourcesOf, zonelessSourceKey } from '../model/settings_pool';
import { shownTenths } from '../model/shown_figure';

const ONE_DECIMAL = { minimumFractionDigits: 1, maximumFractionDigits: 1 };

export const formatDps = (dps: number): string => formatToNumber(dps, ONE_DECIMAL);

export const formatSeconds = (ms: number): string => formatToNumber(ms / 1000, { ...ONE_DECIMAL, useGrouping: false });

export const formatDelta = (deltaDps: number, cutoffDps?: number): string =>
	i18n.t('upgrades_tab.results.delta_dps_value', {
		ns: 'upgrades',
		delta: `${deltaDps > 0 ? '+' : ''}${formatDps(shownTenths(deltaDps, cutoffDps) / 10)}`,
	});

const ITEM_SLOT_BY_SIM_SLOT: Record<SimOrderName, ItemSlot> = {
	head: ItemSlot.ItemSlotHead,
	neck: ItemSlot.ItemSlotNeck,
	shoulder: ItemSlot.ItemSlotShoulder,
	back: ItemSlot.ItemSlotBack,
	chest: ItemSlot.ItemSlotChest,
	wrist: ItemSlot.ItemSlotWrist,
	hands: ItemSlot.ItemSlotHands,
	waist: ItemSlot.ItemSlotWaist,
	legs: ItemSlot.ItemSlotLegs,
	feet: ItemSlot.ItemSlotFeet,
	finger1: ItemSlot.ItemSlotFinger1,
	finger2: ItemSlot.ItemSlotFinger2,
	trinket1: ItemSlot.ItemSlotTrinket1,
	trinket2: ItemSlot.ItemSlotTrinket2,
	mainhand: ItemSlot.ItemSlotMainHand,
	offhand: ItemSlot.ItemSlotOffHand,
	ranged: ItemSlot.ItemSlotRanged,
};

export const simSlotLabel = (slot: SimOrderName): string => translateSlotName(ITEM_SLOT_BY_SIM_SLOT[slot]);

export const slotLabel = (row: Pick<RankedItem, 'slot' | 'slotChoice'>): string => simSlotLabel(effectiveSlot(row));

const kindLabel = (kind: string): string => (kind in ZONELESS_SOURCE_KEYS ? i18n.t(`upgrades_tab.sources.${kind}`, { ns: 'upgrades' }) : kind);

const KIND_BY_SOURCE_KEY = new Map(Object.entries(ZONELESS_SOURCE_KEYS).map(([kind, key]) => [key, kind]));

export const sourceKeyLabel = (key: string): string => {
	const kind = KIND_BY_SOURCE_KEY.get(key);
	return kind === undefined ? key : kindLabel(kind);
};

export const sourceLabel = (source: ItemSource): string => ('zone' in source ? source.zone : kindLabel(source.kind));

const DETAIL_SEPARATOR = ' · ';

const joinDetail = (...parts: (string | undefined)[]): string => parts.filter(part => part !== undefined).join(DETAIL_SEPARATOR);

const TOKEN_DIFFICULTY = difficultyNames.get(DungeonDifficulty.DifficultyNormal);

const HEROIC_DIFFICULTY = difficultyNames.get(DungeonDifficulty.DifficultyHeroic);

export const sourceDetail = (source: ItemSource): string => {
	switch (source.kind) {
		case 'token':
			return joinDetail(`${source.zone} (${TOKEN_DIFFICULTY})`, source.boss);
		case 'raid':
			return joinDetail(source.heroic ? `${source.zone} (${HEROIC_DIFFICULTY})` : source.zone, source.boss);
		case 'heroic':
			return joinDetail(kindLabel(source.kind), source.dungeon);
		case 'rep':
			return joinDetail(source.faction, source.standing);
		case 'pvp':
			return joinDetail(kindLabel(source.kind), i18n.t(`upgrades_tab.source_detail.${source.via}`, { ns: 'upgrades' }));
		default:
			return sourceLabel(source);
	}
};

export const NO_BREAK_SPACE = '\u00a0';

const DIFFICULTY_MARKS = [...new Set(difficultyNames.values())].map(name => ` (${name})`);

export const keepMarkWithZone = (text: string): string => DIFFICULTY_MARKS.reduce((out, mark) => out.replaceAll(mark, NO_BREAK_SPACE + mark.slice(1)), text);

export const zoneWithMark = (zone: string, difficulty: DungeonDifficulty): string =>
	keepMarkWithZone(`${zone} (${difficultyNames.get(difficulty) ?? 'Unknown'})`);

const ownSourceKey = (source: ItemSource): string => ('zone' in source ? source.zone : zonelessSourceKey(source.kind));

export const rowNamesHiddenSource = (row: SourcedEntry, hidden: readonly string[]): boolean =>
	hidden.length > 0 && sourcesOf(row).some(source => hidden.includes(ownSourceKey(source)));

const shownSourceOf = (row: SourcedEntry, hidden: readonly string[]): ItemSource =>
	sourcesOf(row).find(source => !hidden.includes(ownSourceKey(source))) ?? row.sources?.[0] ?? row.source;

export const rowSourceDetail = (row: SourcedEntry, hidden: readonly string[] = []): string => sourceDetail(shownSourceOf(row, hidden));

export const sortLabelsFor = (hiddenSources: readonly string[]): SortLabels<Pick<RankedItem, 'slot' | 'slotChoice'> & SourcedEntry> => ({
	slot: slotLabel,
	source: row => rowSourceDetail(row, hiddenSources),
});

export const noteLabel = (note: RunNote): string =>
	note.slot ? i18n.t('upgrades_tab.assumptions.note_in_slot', { ns: 'upgrades', field: note.field, slot: simSlotLabel(note.slot) }) : note.field;

export const noteText = (detail: string): string => noteFirstLine(detail).line;

export const describeRunError = (): string => i18n.t('upgrades_tab.status.error', { ns: 'upgrades' });

export type ProgressStage = Exclude<RunProgressView['stage'], 'simming'> | Exclude<RunActivity, 'preparing'>;

export const progressStageOf = (view: RunProgressView | null): ProgressStage => {
	if (!view) return 'starting';
	if (view.activity !== 'preparing') return view.activity;
	return view.stage === 'simming' ? 'candidates' : view.stage;
};

const PROGRESS_KEYS = {
	starting: 'upgrades_tab.progress.starting',
	'reading-gear': 'upgrades_tab.progress.reading_gear',
	composing: 'upgrades_tab.progress.composing',
	'building-pool': 'upgrades_tab.progress.building_pool',
	candidates: 'upgrades_tab.run_progress.phase_candidates',
	'set-bonuses': 'upgrades_tab.run_progress.phase_set_bonuses',
	replication: 'upgrades_tab.run_progress.phase_replication',
	ranking: 'upgrades_tab.progress.ranking',
} as const satisfies Record<ProgressStage, string>;

export const progressLabel = (stage: ProgressStage): string => i18n.t(PROGRESS_KEYS[stage], { ns: 'upgrades' });

export const progressBarOf = (view: RunProgressView): ProgressTrackerProgress =>
	view.activity === 'set-bonuses' ? {} : { current: view.done, total: view.total };

export const timeLeftText = (view: RunProgressView): string | undefined =>
	view.shownRemainingMs === undefined || (view.activity !== 'candidates' && view.activity !== 'replication')
		? undefined
		: i18n.t('upgrades_tab.run_progress.time_left', { ns: 'upgrades', time: formatDurationSeconds(Math.max(1, Math.ceil(view.shownRemainingMs / 1000))) });
