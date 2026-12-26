import { RaidSimResult } from '@generated/proto/api';
import { MobType, type SpellSchool, Stat } from '@generated/proto/common';

import { ActionId } from '../action_id';
import { stringToResourceType } from '../names';
import { parseAplEntryPath } from './apl_entry_path';
import {
	AuraLog,
	AuraStacksLog,
	AutoDelayLog,
	BaseLog,
	CastBeganLog,
	CastCancelledLog,
	CastCompletedLog,
	CastFailedLog,
	CastPushbackLog,
	DamageLog,
	Entity,
	isCastFailed,
	LogKind,
	MajorCooldownLog,
	Outcome,
	ParsedLog,
	PartialResist,
	PlainLog,
	ResourceLog,
	SpellQueuedLog,
	StatChangeLog,
	VersusLog,
	VersusLogEffect,
} from './types';

// Preamble patterns, hoisted so parseAll does not allocate a fresh RegExp per line.
const TIMESTAMP_PREFIX_REGEX = /(\[[0-9.-]+\]) (\[[0-9a-zA-Z\s\-()#]+\])?(.*)/;
const SPELL_SCHOOL_REGEX = / \(SpellSchool: (-?[0-9]+)\)/;
const THREAT_REGEX = / \(Threat: (-?[0-9]+\.[0-9]+)\)/;
const VERSUS_TAG_REGEX = / \[Versus (\w+): (.*)\]\s*$/;
const VERSUS_ENTRY_REGEX = /^(\{[^}]*\}) (.+)$/;
const VERSUS_MULTIPLIER_REGEX = /^x(\d+(?:\.\d+)?)(?: (crit|base|proc chance))?$/;
const VERSUS_STAT_REGEX = /^([+-]\d+(?:\.\d+)?) (\w+)$/;
const VERSUS_MULTIPLIER_KIND = { crit: 'crit', base: 'base', 'proc chance': 'proc_chance' } as const;
const TIMESTAMP_REGEX = /\[(-?[0-9]+\.[0-9]+)\]\w*(.*)/;

// Groups: 1 = timestamp, 2 = entity bracket, 3 = the rest.
export function matchTimestampPrefix(raw: string): RegExpExecArray | null {
	const captureArr = TIMESTAMP_PREFIX_REGEX.exec(raw);
	return captureArr && captureArr.length == 4 ? captureArr : null;
}

export function rawWithoutTimestamp(raw: string): string {
	const captureArr = matchTimestampPrefix(raw);
	if (!captureArr) return raw;
	return `${captureArr[2] ?? ''}${captureArr[3]}`.trim();
}

export function computeActionIdAsString(actionId: ActionId | null): string | null {
	try {
		return actionId?.toString() || null;
	} catch {
		return null;
	}
}

const OUTCOME_BY_TOKEN: Record<string, Outcome> = {
	Miss: 'miss',
	Dodge: 'dodge',
	Parry: 'parry',
	BlockedCrit: 'critical-block',
	Block: 'block',
	Glance: 'glance',
	Crit: 'crit',
	SuppressedCrit: 'suppressed-crit',
	Crush: 'crush',
	Hit: 'hit',
};

const RESIST_BY_TOKEN: Record<string, PartialResist> = { '25': 25, '50': 50, '75': 75 };

// Go's time.Duration.String() can emit nanosecond-precision strings like "29.999999999s" or
// "33.217000001s". Round these to something readable without disturbing clean values.
const reformatGoDurations = (text: string): string =>
	text.replace(/(\d+m)?(\d+\.\d{3,})(m?s)/g, (_match, minute: string | undefined, value: string, unit: string) => {
		const seconds = parseFloat(value);
		if (unit === 'ms') {
			return `${minute ?? ''}${Math.round(seconds)}ms`;
		}
		return `${minute ?? ''}${seconds.toFixed(2)}s`;
	});

function parseDuration(value: string, unit: string): number {
	const n = parseFloat(value);
	return unit == 'ms' ? n / 1000 : n;
}

function durationText(seconds: number): string {
	return seconds >= 1 ? `${seconds.toFixed(2)}s` : `${Math.round(seconds * 1000)}ms`;
}

// One object is allocated per line and each builder finishes it in place. The obvious shape -
// build a params literal, then spread it into a second literal per kind - allocates twice and
// copies nine fields per line, and measured ~30% slower than master's single constructor call.
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function newLog(
	raw: string,
	logIndex: number,
	timestamp: number,
	source: Entity | null,
	target: Entity | null,
	spellSchool: SpellSchool | null,
	threat: number,
): PendingLog {
	return { kind: 'plain', raw, logIndex, timestamp, source, target, actionId: null, actionIdAsString: null, spellSchool, threat, activeAuras: [] };
}

function parseVersusEffect(text: string): VersusLogEffect | null {
	const multiplier = VERSUS_MULTIPLIER_REGEX.exec(text);
	if (multiplier) {
		const kind = multiplier[2] ? VERSUS_MULTIPLIER_KIND[multiplier[2] as keyof typeof VERSUS_MULTIPLIER_KIND] : 'damage';
		return { kind, multiplier: parseFloat(multiplier[1]) };
	}
	if (text === 'proc only') return { kind: 'proc_only' };
	const stat = VERSUS_STAT_REGEX.exec(text);
	const statId = stat ? (Stat[`Stat${stat[2]}` as keyof typeof Stat] as Stat | undefined) : undefined;
	if (stat && statId !== undefined) return { kind: 'stat', stat: statId, amount: parseFloat(stat[1]) };
	return null;
}

type PendingVersus = {
	mobType: MobType;
	entries: Array<{ key: string; effect: VersusLogEffect }>;
};

// Reads the " [Versus Undead: {ItemID: 1} x1.05; ...]" tag at the end of a damage line
// (versusLogTag, sim/core/attack_table_helpers.go). An entry that does not read is dropped, a header
// that does not read drops the tag.
function parseVersusTag(raw: string, requestId: (logString: string) => string): PendingVersus | null {
	const tag = VERSUS_TAG_REGEX.exec(raw);
	if (!tag) return null;
	const mobType = MobType[`MobType${tag[1]}` as keyof typeof MobType] as MobType | undefined;
	if (mobType === undefined) return null;
	const entries: PendingVersus['entries'] = [];
	for (const part of tag[2].split('; ')) {
		const entry = VERSUS_ENTRY_REGEX.exec(part);
		const effect = entry ? parseVersusEffect(entry[2]) : null;
		if (entry && effect) entries.push({ key: requestId(entry[1]), effect });
	}
	return entries.length > 0 ? { mobType, entries } : null;
}

function buildDamageLog(log: PendingLog, match: RegExpExecArray): DamageLog {
	const out = log as Mutable<DamageLog>;
	out.kind = 'damage';
	out.outcome = OUTCOME_BY_TOKEN[match[3]] ?? 'hit';
	out.effect = match[18] ? (match[18] === 'healing' ? 'healing' : match[18] === 'shielding' ? 'shielding' : 'damage') : null;
	out.amount = match[17] ? parseFloat(match[17]) : 0;
	out.resist = RESIST_BY_TOKEN[match[15]] ?? 0;
	out.tick = Boolean(match[2]) && match[2].includes('tick');
	out.channelStart = Boolean(match[22]);
	// Always assigned, like the other kinds' optional fields, so the key exists either way.
	out.versus = undefined;
	return out;
}

function buildResourceLog(log: PendingLog, match: RegExpExecArray): ResourceLog {
	const resourceType = stringToResourceType(match[3]);
	const out = log as Mutable<ResourceLog>;
	out.kind = 'resource';
	out.resourceType = resourceType;
	out.valueBefore = parseFloat(match[5]);
	out.valueAfter = parseFloat(match[6]);
	out.isSpend = match[1] == 'Spent';
	out.total = match[8] !== undefined ? parseFloat(match[8]) : 0;
	// Always assigned, including when undefined: the parity dump discovers fields with
	// Object.keys, and the old constructor's assignment created the key either way.
	out.regen =
		match[9] !== undefined
			? {
					from: parseFloat(match[10]),
					to: parseFloat(match[11]),
					amount: parseFloat(match[2]),
					ticks: parseInt(match[12]),
					firstTick: parseFloat(match[13]),
				}
			: undefined;
	return out;
}

function buildAuraLog(log: PendingLog, match: RegExpExecArray): AuraLog {
	const event = match[1];
	const out = log as Mutable<AuraLog>;
	out.kind = 'aura';
	out.isGained = event == 'gained';
	out.isFaded = event == 'faded';
	out.isRefreshed = event == 'refreshed';
	return out;
}

function buildAuraStacksLog(log: PendingLog, match: RegExpExecArray): AuraStacksLog {
	const out = log as Mutable<AuraStacksLog>;
	out.kind = 'aura-stacks';
	out.oldStacks = parseInt(match[2]);
	out.newStacks = parseInt(match[3]);
	return out;
}

function buildMajorCooldownLog(log: PendingLog): MajorCooldownLog {
	const out = log as Mutable<MajorCooldownLog>;
	out.kind = 'major-cooldown';
	return out;
}

function buildCastBeganLog(log: PendingLog, match: RegExpExecArray): CastBeganLog {
	const out = log as Mutable<CastBeganLog>;
	out.kind = 'cast-began';
	out.manaCost = parseFloat(match[2]);
	out.castTime = parseDuration(match[3], match[4]);
	out.gcd = parseDuration(match[5], match[6]);
	out.effectiveTime = parseDuration(match[7], match[8]);
	out.aplEntryPath = match[9] ? parseAplEntryPath(match[9]) : null;
	return out;
}

// The "was ready at" stamp keeps the sim's own minute prefix in the log text ("1m2.50s") and is
// flattened to seconds for the tooltip.
function buildAutoDelayLog(log: PendingLog, match: RegExpExecArray): AutoDelayLog {
	const delay = parseDuration(match[2], match[3]);
	const readyAtMinute = match[4];
	const readyAtSeconds = parseFloat(match[5]);
	let readyAtTotal = readyAtSeconds;
	if (readyAtMinute && readyAtMinute.endsWith('m')) {
		readyAtTotal = parseFloat(readyAtMinute.slice(0, -1)) * 60 + readyAtSeconds;
	}
	const out = log as Mutable<AutoDelayLog>;
	out.kind = 'auto-delay';
	out.delay = delay;
	out.delayText = durationText(delay);
	out.readyAtLogText = readyAtTotal >= 1 ? `${readyAtMinute}${readyAtSeconds.toFixed(2)}s` : `${Math.round(readyAtTotal * 1000)}ms`;
	out.readyAtTooltip = durationText(readyAtTotal);
	return out;
}

function buildSpellQueuedLog(log: PendingLog, match: RegExpExecArray): SpellQueuedLog {
	const minutePart = match[2];
	const seconds = parseFloat(match[3]);
	let fireAt = seconds;
	if (minutePart && minutePart.endsWith('m')) {
		fireAt = parseFloat(minutePart.slice(0, -1)) * 60 + seconds;
	} else if (match[4] == 'ms') {
		fireAt = seconds / 1000;
	}
	const out = log as Mutable<SpellQueuedLog>;
	out.kind = 'spell-queued';
	out.fireAt = fireAt;
	out.fireAtText = fireAt >= 1 ? `${minutePart}${seconds.toFixed(2)}s` : `${Math.round(fireAt * 1000)}ms`;
	return out;
}

function buildCastFailedLog(log: PendingLog, match: RegExpExecArray): CastFailedLog {
	const out = log as Mutable<CastFailedLog>;
	out.kind = 'cast-failed';
	out.reason = reformatGoDurations(match[2]);
	return out;
}

function buildCastPushbackLog(log: PendingLog, match: RegExpExecArray): CastPushbackLog {
	const pushback = parseDuration(match[2], match[3]);
	const out = log as Mutable<CastPushbackLog>;
	out.kind = 'cast-pushback';
	out.pushback = pushback;
	out.pushbackText = durationText(pushback);
	out.isChanneling = match[4] == 'channeling';
	return out;
}

function buildCastCancelledLog(log: PendingLog, match: RegExpExecArray): CastCancelledLog {
	let cancelTime = parseFloat(match[2]);
	if (match[3] == 'ms') cancelTime /= 1000;
	const out = log as Mutable<CastCancelledLog>;
	out.kind = 'cast-cancelled';
	out.cancelTime = cancelTime;
	return out;
}

function buildCastCompletedLog(log: PendingLog): CastCompletedLog {
	const out = log as Mutable<CastCompletedLog>;
	out.kind = 'cast-completed';
	return out;
}

function buildStatChangeLog(log: PendingLog, match: RegExpExecArray): StatChangeLog {
	const out = log as Mutable<StatChangeLog>;
	out.kind = 'stat-change';
	out.isGain = match[1] != 'Lost';
	out.stats = match[4];
	return out;
}

function buildPlainLog(log: PendingLog): PlainLog {
	const out = log as Mutable<PlainLog>;
	out.kind = 'plain';
	return out;
}

type LogMatcher = {
	// Literals the pattern requires: a line must contain at least one of them to be worth
	// testing. Skipping a matcher whose guard fails can therefore never skip a match the
	// pattern would have made, which is what keeps this dispatch equivalent to running every
	// pattern in order - it just stops paying for the ones that cannot match. The damage
	// pattern is both the first tried and the most expensive, so guarding it is most of the
	// win. assertGuardsAreNecessary() below checks each literal really is in its pattern.
	guard: Array<string>;
	regex: RegExp;
	// Some patterns match lines they cannot actually build from; those fall through to the
	// next matcher, exactly as the old `parse` chain did by returning null.
	valid?: (match: RegExpExecArray) => boolean;
	// The fragment naming this line's action, e.g. '{SpellID: 48707}'.
	idString: (match: RegExpExecArray) => string;
	build: (log: PendingLog, match: RegExpExecArray) => ParsedLog;
};

// Order is load-bearing: first match wins, and it runs most to least common.
const LOG_MATCHERS: Array<LogMatcher> = [
	{
		guard: ['Miss', 'Hit', 'Crit', 'Crush', 'Glance', 'Dodge', 'Parry', 'Block'],
		// BlockedCrit has to precede Block: the token is matched at one position, so `Block` would
		// take the front of `BlockedCrit` and the optional tail groups would all skip, which reads
		// back as a block with no amount. Crit is safe anywhere in the alternation because a space
		// is required before the token. The resist group is match[15], amount match[17], effect
		// match[18] and the channel start mark match[22].
		regex: /] (.*?) (tick )?((Miss)|(Hit)|(BlockedCrit)|(Crit)|(SuppressedCrit)|(Crush)|(Glance)|(Dodge)|(Parry)|(Block))( \((\d+)% Resist\))?( for (\d+\.\d+) ((damage)|(healing)|(shielding)))?( \(channel start\))?/,
		idString: match => match[1],
		build: (log, match) => buildDamageLog(log, match),
	},
	{
		guard: [' from '],
		// Groups 10 to 13 are a regen gain's stretch: from, to, the number of ticks and the first tick.
		regex: /(Gained|Spent) (\d+\.?\d*) (\S.+?\S) from (.*?) \((\d+\.?\d*) --> (\d+\.?\d*)\)( of (\d+\.?\d*) total)?(, regenerating from (-?\d+\.\d+)s to (-?\d+\.\d+)s in (\d+) ticks from (-?\d+\.\d+)s)?/,
		idString: match => match[4],
		build: (log, match) => buildResourceLog(log, match),
	},
	{
		guard: ['Aura '],
		regex: /Aura ((gained)|(faded)|(refreshed)): (.*)/,
		valid: match => Boolean(match[5]),
		idString: match => match[5],
		build: (log, match) => buildAuraLog(log, match),
	},
	{
		guard: [' stacks: '],
		regex: /(.*) stacks: ([0-9]+) --> ([0-9]+)/,
		valid: match => Boolean(match[1]),
		idString: match => match[1],
		build: (log, match) => buildAuraStacksLog(log, match),
	},
	{
		guard: ['Major cooldown used: '],
		regex: /Major cooldown used: (.*)/,
		idString: match => match[1],
		build: log => buildMajorCooldownLog(log),
	},
	{
		guard: ['Casting '],
		regex: /Casting (.*) \(Cost = (\d+\.?\d*), Cast Time = (\d+\.?\d*)(m?s), GCD = (\d+\.?\d*)(m?s), Effective Time = (\d+\.?\d*)(m?s)\)(?: APL: (.+))?/,
		idString: match => match[1],
		build: (log, match) => buildCastBeganLog(log, match),
	},
	{
		guard: ['Cancelled '],
		regex: /Cancelled (.*) after (\d+\.?\d*)(m?s)/,
		idString: match => match[1],
		build: (log, match) => buildCastCancelledLog(log, match),
	},
	{
		guard: ['Completed cast '],
		regex: /Completed cast (.*)/,
		idString: match => match[1],
		build: log => buildCastCompletedLog(log),
	},
	{
		guard: [' delayed by '],
		regex: /] (.*?) delayed by (\d+\.?\d*)(m?s), was ready at (\d*?m?)(\d+\.?\d*)(m?s)/,
		idString: match => match[1],
		build: (log, match) => buildAutoDelayLog(log, match),
	},
	{
		guard: [' from '],
		regex: /((Gained)|(Lost)) ({.*}) from (fading )?(.*)/,
		idString: match => match[6],
		build: (log, match) => buildStatChangeLog(log, match),
	},
	{
		guard: ['Queueing up '],
		regex: /Queueing up (.*?) to cast at (\d*?m?)(\d+\.?\d*)(m?s)\./,
		idString: match => match[1],
		build: (log, match) => buildSpellQueuedLog(log, match),
	},
	{
		guard: [' failed to cast: '],
		regex: /] (.*?) failed to cast: (.*)/,
		idString: match => match[1],
		build: (log, match) => buildCastFailedLog(log, match),
	},
	{
		guard: [' pushed back '],
		regex: /] (.*?) pushed back (\d+\.?\d*)(m?s) while ((casting)|(channeling))/,
		idString: match => match[1],
		build: (log, match) => buildCastPushbackLog(log, match),
	},
];

const DAMAGE_MATCHER = LOG_MATCHERS[0];

type MatchedLine = { matcher: LogMatcher; match: RegExpExecArray };
type PendingLog = Mutable<Omit<BaseLog, 'kind'>> & { kind: LogKind };
type PendingEntry = { log: PendingLog; matcher: LogMatcher | null; match: RegExpExecArray | null; key: string; versus?: PendingVersus };
type ActionIdRequest = { logString: string; playerIndex: number | undefined };

// The dispatch is only equivalent to trying every pattern in order if each guard literal is
// something its own pattern requires. That is a property of the table, so check it here
// rather than trusting the comment. Necessary, not sufficient: a literal inside an optional
// group would pass this and still not be required, so guards stay hand-reviewed too.
function assertGuardsAreNecessary() {
	for (const matcher of LOG_MATCHERS) {
		for (const literal of matcher.guard) {
			if (!matcher.regex.source.includes(literal)) {
				throw new Error(`Log matcher guard '${literal}' is absent from its pattern ${matcher.regex.source}`);
			}
		}
	}
}

function matchLogLine(raw: string): MatchedLine | null {
	for (const matcher of LOG_MATCHERS) {
		let possible = false;
		for (const literal of matcher.guard) {
			if (raw.includes(literal)) {
				possible = true;
				break;
			}
		}
		if (!possible) continue;
		const match = matcher.regex.exec(raw);
		if (match && (!matcher.valid || matcher.valid(match))) {
			return { matcher, match };
		}
	}
	return null;
}

assertGuardsAreNecessary();

export async function parseAll(result: RaidSimResult): Promise<Array<ParsedLog>> {
	const lines = result.logs.split('\n');
	const pending: Array<PendingEntry> = new Array(lines.length);
	// Resolving an ActionId is the only asynchronous part of parsing, and a fight names
	// on the order of a hundred of them across tens of thousands of lines. Collect the
	// distinct ones while classifying, resolve them in one batch, then build every log
	// synchronously.
	const distinctIds = new Map<string, ActionIdRequest>();
	const requestId = (playerIndex: number | undefined, logString: string): string => {
		const key = `${playerIndex ?? -1}|${logString}`;
		if (!distinctIds.has(key)) distinctIds.set(key, { logString, playerIndex });
		return key;
	};

	for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
		let line = lines[lineIndex];
		const raw = line;
		let spellSchool: SpellSchool | null = null;
		let threat = 0;

		const spellSchoolMatch = SPELL_SCHOOL_REGEX.exec(line);
		if (spellSchoolMatch) {
			spellSchool = parseInt(spellSchoolMatch[1]);
		}

		const threatMatch = THREAT_REGEX.exec(line);
		if (threatMatch) {
			threat = parseFloat(threatMatch[1]);
			line = line.substring(0, threatMatch.index);
		}

		const match = TIMESTAMP_REGEX.exec(line);
		if (!match || !match[1]) {
			pending[lineIndex] = { log: newLog(raw, lineIndex, 0, null, null, spellSchool, threat), matcher: null, match: null, key: '' };
			continue;
		}

		const timestamp = parseFloat(match[1]);
		const remainder = match[2];

		const entities = Entity.parseAll(remainder);
		const source = entities[0] || null;
		const target = entities[1] || null;

		const log = newLog(raw, lineIndex, timestamp, source, target, spellSchool, threat);

		const matched = matchLogLine(raw);
		if (!matched) {
			pending[lineIndex] = { log, matcher: null, match: null, key: '' };
			continue;
		}
		// Keep the key: the build pass needs it, and recomputing it there means a second
		// idString() call and a second string per matched line.
		const key = requestId(source?.index, matched.matcher.idString(matched.match));
		pending[lineIndex] = { log, ...matched, key };
		if (matched.matcher === DAMAGE_MATCHER && raw.includes(' [Versus ')) {
			const versus = parseVersusTag(raw, logString => requestId(source?.index, logString));
			if (versus) pending[lineIndex].versus = versus;
		}
	}

	const keys = [...distinctIds.keys()];
	const resolved = await Promise.all(
		keys.map(key => {
			const { logString, playerIndex } = distinctIds.get(key)!;
			return ActionId.fromLogString(logString).fill(playerIndex);
		}),
	);
	// ActionId is immutable (readonly fields, private constructor), so one resolved
	// instance can be shared by every line that names it.
	const actionIds = new Map<string, ActionId>();
	keys.forEach((key, i) => actionIds.set(key, resolved[i]));

	const logs = pending.map(entry => {
		const actionId = entry.matcher ? actionIds.get(entry.key)! : null;
		entry.log.actionId = actionId;
		entry.log.actionIdAsString = computeActionIdAsString(actionId);
		const built = entry.matcher ? entry.matcher.build(entry.log, entry.match!) : buildPlainLog(entry.log);
		if (entry.versus && built.kind === 'damage') {
			(built as Mutable<DamageLog>).versus = {
				mobType: entry.versus.mobType,
				sources: entry.versus.entries.map(({ key, effect }) => ({ actionId: actionIds.get(key)!, effect })),
			} satisfies VersusLog;
		}
		return built;
	});

	await Promise.all(
		logs.filter(isCastFailed).map(async log => {
			log.reason = (await ActionId.replaceAllInString(log.reason)).replace(/[.!?]$/, '');
		}),
	);

	return logs;
}
