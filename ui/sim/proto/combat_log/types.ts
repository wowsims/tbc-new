import type { MobType, SpellSchool, Stat } from '@generated/proto/common';
import type { ResourceType } from '@generated/proto/spell';

import type { ActionId } from '../action_id';
import type { AplEntryPath } from './apl_entry_path';

export class Entity {
	readonly name: string;
	readonly ownerName: string; // Blank if not a pet.

	// Either target index, player index, or owner index depending on what kind
	// of entity this is.
	readonly index: number;

	readonly isTarget: boolean;
	readonly isPet: boolean;

	constructor(name: string, ownerName: string, index: number, isTarget: boolean, isPet: boolean) {
		this.name = name;
		this.ownerName = ownerName;
		this.index = index;
		this.isTarget = isTarget;
		this.isPet = isPet;
	}

	equals(other: Entity) {
		return this.isTarget == other.isTarget && this.isPet == other.isPet && this.index == other.index && this.name == other.name;
	}

	toString(): string {
		if (this.isTarget) {
			return `Target ${this.index + 1}`;
		} else if (this.isPet) {
			return `${this.ownerName} (#${this.index + 1}) - ${this.name}`;
		} else {
			return `${this.name} (#${this.index + 1})`;
		}
	}

	// Parses one or more Entities from a string.
	// Each entity label should be one of:
	//   'Target 1' if a target,
	//   'PlayerName (#1)' if a player, or
	//   'PlayerName (#1) - PetName' if a pet.
	static parseRegex = /\[(Target (\d+))|(([a-zA-Z0-9]+) \(#(\d+)\) - ([a-zA-Z0-9\s:,]+))|(([a-zA-Z0-9\s]+) \(#(\d+)\))\]/g;
	static parseAll(str: string): Array<Entity> {
		return Array.from(str.matchAll(Entity.parseRegex)).map(match => {
			if (match[1]) {
				return new Entity(match[1], '', parseInt(match[2]) - 1, true, false);
			} else if (match[3]) {
				return new Entity(match[6], match[4], parseInt(match[5]) - 1, false, true);
			} else if (match[7]) {
				return new Entity(match[8], '', parseInt(match[9]) - 1, false, false);
			} else {
				throw new Error('Invalid Entity match');
			}
		});
	}
}

// Every token sim/core/flags.go:130 prints, one per damage line. 'critical-block' is the sim's
// BlockedCrit; a suppressed crit is a hit that rolled crit and lost it to the attack table's crit
// suppression, so it gets its own token rather than folding into either.
export const OUTCOMES = ['hit', 'crit', 'suppressed-crit', 'crush', 'miss', 'dodge', 'parry', 'glance', 'block', 'critical-block'] as const;

export type Outcome = (typeof OUTCOMES)[number];

// sim/core/flags.go:156 appends " (25% Resist)" and its 50 and 75 siblings to a glance, crit,
// suppressed crit or hit.
export type PartialResist = 0 | 25 | 50 | 75;

/** Avoidance: the attack never landed, so there is no amount to render and nothing to add to a total. */
const AVOIDED_OUTCOMES: ReadonlyArray<Outcome> = ['miss', 'dodge', 'parry'];
export const isAvoidedOutcome = (outcome: Outcome): boolean => AVOIDED_OUTCOMES.includes(outcome);

/** A critical strike, including the blocked variant — `crit` alone misses `critical-block`. */
const CRITICAL_OUTCOMES: ReadonlyArray<Outcome> = ['crit', 'critical-block'];
export const isCriticalOutcome = (outcome: Outcome): boolean => CRITICAL_OUTCOMES.includes(outcome);

export type DamageEffect = 'damage' | 'healing' | 'shielding';

export type ParsedKind =
	| 'plain'
	| 'damage'
	| 'resource'
	| 'aura'
	| 'aura-stacks'
	| 'major-cooldown'
	| 'cast-began'
	| 'cast-cancelled'
	| 'cast-completed'
	| 'auto-delay'
	| 'spell-queued'
	| 'cast-failed'
	| 'cast-pushback'
	| 'stat-change';

export type DerivedKind = 'dps' | 'threat-group' | 'resource-group' | 'aura-uptime' | 'cast';

export type LogKind = ParsedKind | DerivedKind;

export interface BaseLog {
	readonly kind: LogKind;
	readonly raw: string;

	// Index of this log within the full log output.
	// When comparing timestamps this should be used instead of timestamp, because
	// timestamp is scraped from log text and doesn't have enough precision.
	readonly logIndex: number;

	// Time in seconds from the encounter start. Negative before the pull.
	readonly timestamp: number;

	readonly source: Entity | null;
	readonly target: Entity | null;
	readonly actionId: ActionId | null;
	readonly actionIdAsString: string | null;

	// Not all events have a spell school, so this is null rather than 0.
	readonly spellSchool: SpellSchool | null;
	readonly threat: number;

	// Auras active at this timestamp, filled by populateActiveAuras. Consecutive logs
	// deliberately share one array instance, so never mutate it in place.
	activeAuras: Array<AuraUptimeLog>;
}

export interface PlainLog extends BaseLog {
	readonly kind: 'plain';
}

// One effect of a versus source on a hit, as versusLogTag (sim/core/attack_table_helpers.go) prints it.
export type VersusLogEffect =
	| { readonly kind: 'damage' | 'crit' | 'base' | 'proc_chance'; readonly multiplier: number }
	| { readonly kind: 'proc_only' }
	| { readonly kind: 'stat'; readonly stat: Stat; readonly amount: number };

export interface VersusLogSource {
	readonly actionId: ActionId;
	readonly effect: VersusLogEffect;
}

// The versus bonuses a landed hit took against its target.
export interface VersusLog {
	readonly mobType: MobType;
	readonly sources: ReadonlyArray<VersusLogSource>;
}

export interface DamageLog extends BaseLog {
	readonly kind: 'damage';
	readonly outcome: Outcome;
	// null when the line carries no "for N <effect>" clause at all, which is what a miss, dodge,
	// parry or channel start looks like. Master modelled that as the empty string and its isDamage() reported false
	// for it, so absence has to stay distinguishable from damage.
	readonly effect: DamageEffect | null;
	readonly amount: number;
	readonly resist: PartialResist;
	// Periodic damage. Orthogonal to `outcome` — a tick can crit, and the display only says
	// "Tick" when the outcome is a plain hit.
	readonly tick: boolean;
	// A channel's start that landed for no damage. The channel's ticks deal its damage.
	readonly channelStart: boolean;
	// Absent when the hit took no versus bonus.
	readonly versus?: VersusLog;
}

export interface ResourceLog extends BaseLog {
	readonly kind: 'resource';
	readonly resourceType: ResourceType;
	readonly valueBefore: number;
	readonly valueAfter: number;
	readonly isSpend: boolean;
	readonly total: number;
	// The stretch a mana or energy regen gain covers.
	readonly regen?: RegenStretch;
}

// The sim credits mana and energy regen for a stretch of whole ticks at once and logs it with the ticks
// that show it (2.0235 s apart for mana, 2.0245 s for energy), so the timeline can draw a step per tick. Times are
// in seconds; from is the tick before the first.
export interface RegenStretch {
	readonly from: number;
	readonly to: number;
	readonly amount: number; // The gain before max mana or energy caps it.
	readonly ticks: number;
	readonly firstTick: number;
}

export interface AuraLog extends BaseLog {
	readonly kind: 'aura';
	readonly isGained: boolean;
	readonly isFaded: boolean;
	readonly isRefreshed: boolean;
}

export interface AuraStacksLog extends BaseLog {
	readonly kind: 'aura-stacks';
	readonly oldStacks: number;
	readonly newStacks: number;
}

export interface MajorCooldownLog extends BaseLog {
	readonly kind: 'major-cooldown';
}

export interface CastBeganLog extends BaseLog {
	readonly kind: 'cast-began';
	readonly manaCost: number;
	readonly castTime: number;
	readonly gcd: number;
	readonly effectiveTime: number;
	// The rotation entry that launched the cast, or null when the Casting line names none.
	readonly aplEntryPath: AplEntryPath | null;
}

export interface CastCancelledLog extends BaseLog {
	readonly kind: 'cast-cancelled';
	readonly cancelTime: number;
}

export interface CastCompletedLog extends BaseLog {
	readonly kind: 'cast-completed';
}

// The gap between when an auto attack would have fired and when it did, emitted when it exceeds
// 1ms. Attached to the cast it delayed by buildCastLogs.
export interface AutoDelayLog extends BaseLog {
	readonly kind: 'auto-delay';
	readonly delay: number;
	readonly delayText: string;
	readonly readyAtLogText: string;
	readonly readyAtTooltip: string;
}

export interface SpellQueuedLog extends BaseLog {
	readonly kind: 'spell-queued';
	readonly fireAt: number;
	readonly fireAtText: string;
}

export interface CastFailedLog extends BaseLog {
	readonly kind: 'cast-failed';
	// Names spells of its own, which parseAll resolves in a second pass.
	reason: string;
}

export interface CastPushbackLog extends BaseLog {
	readonly kind: 'cast-pushback';
	readonly pushback: number;
	readonly pushbackText: string;
	readonly isChanneling: boolean;
}

export interface StatChangeLog extends BaseLog {
	readonly kind: 'stat-change';
	readonly isGain: boolean;
	readonly stats: string;
}

export type ParsedLog =
	| PlainLog
	| DamageLog
	| ResourceLog
	| AuraLog
	| AuraStacksLog
	| MajorCooldownLog
	| CastBeganLog
	| CastCancelledLog
	| CastCompletedLog
	| AutoDelayLog
	| SpellQueuedLog
	| CastFailedLog
	| CastPushbackLog
	| StatChangeLog;

export interface DpsLog extends BaseLog {
	readonly kind: 'dps';
	readonly dps: number;
	readonly damageLogs: Array<DamageLog>;
}

export interface ThreatLogGroup extends BaseLog {
	readonly kind: 'threat-group';
	readonly threatBefore: number;
	readonly threatAfter: number;
	readonly logs: Array<CombatLog>;
}

export interface ResourceGroupLog extends BaseLog {
	readonly kind: 'resource-group';
	readonly resourceType: ResourceType;
	readonly valueBefore: number;
	readonly valueAfter: number;
	readonly maxValue: number;
	readonly logs: Array<ResourceLog>;
}

export interface AuraUptimeLog extends BaseLog {
	readonly kind: 'aura-uptime';
	readonly gainedAt: number;
	readonly fadedAt: number;
	readonly stacksChange: Array<AuraStacksLog>;
}

export interface CastLog extends BaseLog {
	readonly kind: 'cast';
	readonly castTime: number;
	readonly gcd: number;
	readonly effectiveTime: number;
	readonly travelTime: number;
	readonly cancelTime: number;
	readonly aplEntryPath: AplEntryPath | null;
	readonly castBeganLog: CastBeganLog;
	readonly castCancelledLog: CastCancelledLog | null;
	readonly castCompletedLog: CastCompletedLog | null;
	readonly autoDelayLog: AutoDelayLog | null;
	readonly delay: number;
	readonly delayText: string;
	readonly readyAtText: string;
	// All damage dealt from the completion of this cast until the completion of the next.
	readonly damageDealtLogs: Array<DamageLog>;
}

export type DerivedLog = DpsLog | ThreatLogGroup | ResourceGroupLog | AuraUptimeLog | CastLog;

export type CombatLog = ParsedLog | DerivedLog;

// Written as standalone predicates rather than methods: negating a `this is X` guard narrows the
// base type to never by the third branch.
export const isDamage = (log: CombatLog): log is DamageLog => log.kind === 'damage';
export const isResource = (log: CombatLog): log is ResourceLog => log.kind === 'resource';
export const isAura = (log: CombatLog): log is AuraLog => log.kind === 'aura';
export const isAuraStacks = (log: CombatLog): log is AuraStacksLog => log.kind === 'aura-stacks';
export const isMajorCooldown = (log: CombatLog): log is MajorCooldownLog => log.kind === 'major-cooldown';
export const isCastBegan = (log: CombatLog): log is CastBeganLog => log.kind === 'cast-began';
export const isCastCancelled = (log: CombatLog): log is CastCancelledLog => log.kind === 'cast-cancelled';
export const isCastCompleted = (log: CombatLog): log is CastCompletedLog => log.kind === 'cast-completed';
export const isAutoDelay = (log: CombatLog): log is AutoDelayLog => log.kind === 'auto-delay';
export const isCastFailed = (log: CombatLog): log is CastFailedLog => log.kind === 'cast-failed';

export function formattedTimestamp(log: BaseLog): string {
	const positiveTimestamp = Math.abs(log.timestamp);
	const minutes = Math.floor(positiveTimestamp / 60);
	const seconds = Math.floor(positiveTimestamp - minutes * 60);
	const milliseconds = ((positiveTimestamp - Math.floor(positiveTimestamp)) * 1000).toFixed();

	const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(milliseconds).padStart(3, '0')}`;
	return log.timestamp < 0 ? `-${formatted}` : formatted;
}
