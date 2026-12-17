package database

import (
	"regexp"

	"github.com/wowsims/tbc/sim/core"
)

// The tooltip readers the spell store's hints are baked with (spelldata_hints.go), Forever's as they
// stand at 8d9d574f44 (tools/database/gen_effects.go). They are kept apart from the item effect
// generator's own matchers in gen_effects.go, whose TBC wording differs, under a store prefix, so the
// store's hints do not move when the item generator's do.

// "Often", "sometimes" and "occasionally" are how a tooltip says its proc has a rate the game files do not
// state. "No more often than" states a cooldown instead.
var storeRateWordMatcher = regexp.MustCompile(`(?i)\b(often|sometimes|occasionally)\b`)
var storeCooldownWordingMatcher = regexp.MustCompile(`(?i)more often than`)

// A critical strike named as the trigger. The first clause reads the wording that puts something
// after the crit ("critical strikes have a"), which is why the character after it may not open "by",
// "for" or "chance": those three are how a tooltip states a magnitude instead. The second reads the
// trigger stated from the caster's side, "your critical strikes", where the plural is what separates
// it from the magnitudes: those all read "critical strike chance", "critical strike damage" or
// "critical strike rating", in the singular. Some tooltips capitalize the term.
var storeCritMatcher = regexp.MustCompile(`critical ([^\s]+|damage,?)( chance)? [^fbc]|[Yy]our [a-z ]{0,20}[Cc]ritical [Ss]trikes`)
var storePureHealMatcher = regexp.MustCompile(`healing spells`)

// A trigger clause restricted to spells with a damage component: "your damaging spells", "damage
// spells", "Your next 5 damage or healing spells", "abilities that deal damage".
var storeDamageTriggerMatcher = regexp.MustCompile(`(?i)\bdamaging\b|\bdamage (or healing )?spells?\b|\bdeals? damage\b`)
var storeHasHealMatcher = regexp.MustCompile(`heal(ing)?[^,]`)
var storeHasGenericMatcher = regexp.MustCompile(`a spell`)

// A trigger condition stated as an attack outcome the mask has no bit for. Deliberately matches the
// condition clause rather than the words themselves: "increases your dodge rating" is a stat on
// hundreds of items, while "when one of your spells is resisted" is a trigger. "After you dodge" is
// not in here because the only spells wording it that way are Counterattack's, where it gates the
// button rather than a proc. A miss is not in here either: the one spell naming one, 456394, means its
// own attack missing rather than an attack on it.
var storeOutcomeConditionMatcher = regexp.MustCompile(`(?i)when .{0,60}?(is|are) resisted|((each|every) time|when|whenever) you (dodge|parry)|after a (dodge|parry)`)

// The wearer blocking, named as the trigger: "every time you block", "after a block" on the
// Battlegear of Wrath parry (23548) and "Chance on block" on Krol'dok Resolve (1324298). The decoder
// gives the listener the block off the row, while a dodge or a parry taken stays the caller's, so the
// block is its own hint. A clause naming a dodge or a parry beside the block would read as the block
// alone. No spell words one that way.
var storeBlockConditionMatcher = regexp.MustCompile(`(?i)((each|every) time|when|whenever) you block|after a block|\bon (a )?block\b`)

// The wearer's own attack dodged or parried, named as the trigger: Recovery's "when you are Parried
// or Dodged". The same words also state a magnitude ("reduces the chance for your attacks to be
// dodged or parried"), so only the condition clause counts.
var storeAttackAvoidedMatcher = regexp.MustCompile(`(?i)((each|every) time|when|whenever) (you are|your (melee )?attacks? (is|are)) (dodged|parried)((,? or|,) (dodged|parried))*`)
var storeAttackDodgedMatcher = regexp.MustCompile(`(?i)dodged`)
var storeAttackParriedMatcher = regexp.MustCompile(`(?i)parried`)

func storeAttackAvoidedHints(tooltip string) core.ProcHint {
	var hints core.ProcHint
	for _, clause := range storeAttackAvoidedMatcher.FindAllString(tooltip, -1) {
		if storeAttackDodgedMatcher.MatchString(clause) {
			hints |= core.ProcHintAttackDodged
		}
		if storeAttackParriedMatcher.MatchString(clause) {
			hints |= core.ProcHintAttackParried
		}
	}
	return hints
}

// A tooltip stating that the effect only happens sometimes: "a chance to", "Chance on hit", "Chance on
// harmful spell cast". Where the data pairs that with a 100% rate, the real rate is the one thing the
// data does not carry.
var storeStatedChanceMatcher = regexp.MustCompile(`(?i)chance (to|of|when|on)|has a chance`)

// What a sentence names as feeding the proc. A clause stating a chance says nothing about a rate
// unless it also says what the chance is rolled on or what it does: Force Reactive Disk's "This also
// has a chance of damaging the shield" is the shield's durability, in a sentence of its own, and the
// -ing is what keeps it apart from the damage a proc deals.
var storeProcTriggerClauseMatcher = regexp.MustCompile(`(?i)melee|ranged|attack|swing|strike|cast|spell|whenever|each time|on hit|block|weapon|damage\b`)

// A chance that is the magnitude rather than the rate: "increases the critical effect chance of your
// Lesser Healing Wave", "Chance to trigger Overload increased by an additional 5%". The word the
// effect modifies sits within a clause of the chance either way.
var storeIncreasedChanceMatcher = regexp.MustCompile(`(?i)increase[sd]?[^.]{0,40}?chance|chance[^.]{0,30}?increase[sd]?`)

// "Has a chance" states the rate even in a sentence that also states a magnitude: Argent Defender's
// 17350 "Has a chance when struck in combat to increase your chance to block".
var storeHasAChanceMatcher = regexp.MustCompile(`(?i)\bhas a chance\b`)

// Where one statement ends and the next begins. Crude on purpose: an abbreviation or a decimal
// splits a sentence in two, and neither changes which half carries the trigger.
var storeSentenceBreak = regexp.MustCompile(`[.!?](?:\s|$)|\r?\n`)

// Whether the tooltip says the effect only happens sometimes and leaves the rate unsaid. A stated
// chance is read from the sentence that states the trigger rather than from the whole text:
// "increases your critical strike chance" is a magnitude on hundreds of spells, and a chance in a
// sentence that names nothing the proc fires on is about something else entirely.
func storeTooltipStatesAnUnknownRate(description string) bool {
	for _, sentence := range storeSentenceBreak.Split(description, -1) {
		if !storeStatedChanceMatcher.MatchString(sentence) {
			continue
		}
		if !storeProcTriggerClauseMatcher.MatchString(sentence) {
			continue
		}
		if storeIncreasedChanceMatcher.MatchString(sentence) && !storeHasAChanceMatcher.MatchString(sentence) {
			continue
		}

		return true
	}

	return storeRateWordMatcher.MatchString(description) &&
		storeRateWordMatcher.MatchString(storeCooldownWordingMatcher.ReplaceAllString(description, ""))
}

// Wording that names the cast itself as the trigger rather than the spell landing:
// "each time you cast a spell", "chance on successful spellcast", "chance on spell cast".
var storeCastTriggerMatcher = regexp.MustCompile(`(?i)you cast|on spell ?cast|spellcast`)

// A trigger clause restricted to one named ability: "Your Moonfire ability", "Your casts of Greater
// Heal", "When you cast Flash of Light". The game files write a conditional list where the item shows
// one name (Eternal Power's "Your casts of $?s2060[Greater Heal]..."), so the "casts of" clause reads
// the possessive alone and leaves what follows to the tooltip renderer. The other two clauses need the
// capital: "when you cast a spell" and "your melee attacks have" name no ability.
var storeNamedAbilityMatcher = regexp.MustCompile(`[Yy]our [A-Z][A-Za-z']*( [A-Z][A-Za-z']*)* (spell|spells|ability|abilities|has|have)` +
	`|[Yy]our casts of` +
	`|[Ww]hen you cast [A-Z]`)

// What core.DecodeProcTypeMask cannot read off the mask: the trigger wording around it. The named
// ability and outcome condition bits are read here as well, for the store's rows, and say nothing
// new to the item generator: BuildSpellProcInfo refuses a tooltip carrying either before it decodes
// anything, so the outcome bit the decode does read never reaches an item.
func storeProcTooltipHints(tooltip string) core.ProcHint {
	var hints core.ProcHint

	if storeCastTriggerMatcher.MatchString(tooltip) {
		hints |= core.ProcHintCastTrigger
	}

	if storeCritMatcher.MatchString(tooltip) {
		hints |= core.ProcHintCrit
	}

	// An unrestricted "a spell" counts as heal evidence too: next to a helpful-spell bit it is the
	// wording of a proc that fires off any spell the character casts, healing included.
	if storeHasHealMatcher.MatchString(tooltip) || storeHasGenericMatcher.MatchString(tooltip) {
		hints |= core.ProcHintHeals
	}

	// "damage or healing spells" names healing spells without being restricted to them.
	if storeDamageTriggerMatcher.MatchString(tooltip) {
		hints |= core.ProcHintDamage
	} else if storePureHealMatcher.MatchString(tooltip) {
		hints |= core.ProcHintPureHeal
	}

	if storeNamedAbilityMatcher.MatchString(tooltip) {
		hints |= core.ProcHintNamedAbility
	}

	if storeOutcomeConditionMatcher.MatchString(tooltip) {
		hints |= core.ProcHintOutcomeTaken
	}
	if storeBlockConditionMatcher.MatchString(tooltip) {
		hints |= core.ProcHintBlocked
	}

	hints |= storeAttackAvoidedHints(tooltip)

	return hints
}
