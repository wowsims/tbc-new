package spelldata

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
)

// The decoder of a ProcTypeMask, which Forever keeps in sim/core/proc_types.go beside core.ProcHint. TBC's
// core has no caller for it, and its dbcenums import would link the enum name tables into the wasm sim,
// so it lives here with the resolvers that read it.

// The taken bits that name a direct hit arriving on the character. The two helpful takes are out
// because the sim models neither, and the any-damage take has a rule of its own below.
const procFlagAnyDirectTaken = dbcenums.PROC_FLAG_TAKE_MELEE_SWING |
	dbcenums.PROC_FLAG_TAKE_MELEE_ABILITY |
	dbcenums.PROC_FLAG_TAKE_RANGED_ATTACK |
	dbcenums.PROC_FLAG_TAKE_RANGED_ABILITY |
	dbcenums.PROC_FLAG_TAKE_HARMFUL_ABILITY |
	dbcenums.PROC_FLAG_TAKE_HARMFUL_SPELL

// Every direct melee or ranged hit dealt.
const procFlagAnyAttackDealt = dbcenums.PROC_FLAG_DEAL_MELEE_SWING |
	dbcenums.PROC_FLAG_DEAL_MELEE_ABILITY |
	dbcenums.PROC_FLAG_DEAL_RANGED_ATTACK |
	dbcenums.PROC_FLAG_DEAL_RANGED_ABILITY

// Every direct hit dealt.
const procFlagAnyDirectDealt = procFlagAnyAttackDealt | dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL

// The listener shape a ProcTypeMask describes, in the sim's own terms.
type ProcTypeInfo struct {
	Callback           core.AuraCallback
	ProcMask           core.ProcMask
	HearsCountedSwings bool
	Outcome            core.HitOutcome
	RequireDamageDealt bool
	// The hit must deal damage or come from a spell with a DoT. See ProcTrigger.
	RequireDamageComponent bool
	Unsupported            []string // named bits the decoder does not model, empty when supported
}

// DecodeProcTypeMask reads SpellAuraOptions.ProcTypeMask (two 32-bit words).
//
// core.ProcHintNamedAbility is decoded past: a trigger restricted to one named ability is a shape no
// ProcTypeMask can state, so the caller refuses those spells rather than the decoder. Which
// outcome core.ProcHintOutcomeTaken names is the caller's too, for the same reason. All the decode
// takes from that hint is that the trigger is an outcome carrying no damage.
func DecodeProcTypeMask(mask [2]uint32, hint core.ProcHint) ProcTypeInfo {
	return decodeProcTypeMask(mask, hint, false)
}

func decodeProcTypeMask(mask [2]uint32, hint core.ProcHint, castMaskOnHit bool) ProcTypeInfo {
	info := ProcTypeInfo{RequireDamageDealt: true}
	word := mask[0]

	// White swings, which TBC's core also hears from Heroic Strike and Cleave, registered on the
	// main-hand mask with its auto bit: Windfury Totem's mask procs from those and no other special
	// (EV-0005).
	if word&dbcenums.PROC_FLAG_DEAL_MELEE_SWING != 0 {
		info.ProcMask |= core.ProcMaskMeleeWhiteHit
		info.HearsCountedSwings = true
	}

	if word&dbcenums.PROC_FLAG_DEAL_MELEE_ABILITY != 0 {
		info.ProcMask |= core.ProcMaskMeleeSpecial
	}

	if word&dbcenums.PROC_FLAG_DEAL_RANGED_ATTACK != 0 {
		info.ProcMask |= core.ProcMaskRangedAuto
	}

	if word&dbcenums.PROC_FLAG_DEAL_RANGED_ABILITY != 0 {
		info.ProcMask |= core.ProcMaskRangedSpecial
	}

	if word&(dbcenums.PROC_FLAG_DEAL_HARMFUL_PERIODIC|dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL) != 0 {
		info.ProcMask |= core.ProcMaskSpellDamage
	}

	if word&procFlagAnyDirectTaken != 0 {
		info.Callback |= core.CallbackOnSpellHitTaken

		if word&dbcenums.PROC_FLAG_TAKE_MELEE_SWING != 0 {
			info.ProcMask |= core.ProcMaskMeleeWhiteHit
		}

		if word&dbcenums.PROC_FLAG_TAKE_MELEE_ABILITY != 0 {
			info.ProcMask |= core.ProcMaskMeleeSpecial
		}

		if word&dbcenums.PROC_FLAG_TAKE_RANGED_ATTACK != 0 {
			info.ProcMask |= core.ProcMaskRangedAuto
		}

		if word&dbcenums.PROC_FLAG_TAKE_RANGED_ABILITY != 0 {
			info.ProcMask |= core.ProcMaskRangedSpecial
		}

		if word&dbcenums.PROC_FLAG_TAKE_HARMFUL_SPELL != 0 {
			info.ProcMask |= core.ProcMaskSpellDamage
		}
	}

	if word&dbcenums.PROC_FLAG_TAKE_HARMFUL_PERIODIC != 0 {
		info.Callback |= core.CallbackOnPeriodicDamageTaken
	}

	// Damage of any kind, however it arrived, which is both of the taken callbacks. The bit names
	// damage rather than a hit, so a landed hit dealing none does not count: the default this
	// decode starts from, and no game files mask pairs this bit with one that clears it.
	if word&dbcenums.PROC_FLAG_TAKE_ANY_DAMAGE != 0 {
		info.Callback |= core.CallbackOnSpellHitTaken | core.CallbackOnPeriodicDamageTaken
	}

	// The damage-class-none bit beside the magic one names the same casts a second way and says
	// nothing about the trigger, so the cast question is asked of the mask without it: 0x11000 is
	// the same shape as 0x10000.
	castWord := word &^ dbcenums.PROC_FLAG_DEAL_HARMFUL_ABILITY

	// A mask made of nothing but the spell-cast bits, one of them at least.
	spellCastMask := castWord != 0 &&
		castWord&^(dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL|dbcenums.PROC_FLAG_DEAL_HELPFUL_SPELL) == 0

	// Whether the cast itself is the trigger. A mask of only the harmful-spell bit does not care
	// whether the spell landed: Quagmirran's Eye procs on the cast, a resisted one too (EV-0023).
	// Band of the Eternal Sage states the same mask and procs on the hit, which no column tells apart,
	// so DecodeProcs lists it. Any other spell-bit mask is a cast on the tooltip's word alone.
	castOnly := !castMaskOnHit && spellCastMask && (castWord == dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL || hint.Matches(core.ProcHintCastTrigger))

	// A tooltip naming an outcome is the exception to all of it: a crit is only known once the
	// hit resolves, so those stay on hit-dealt.
	if castOnly && !hint.Matches(core.ProcHintCrit) {
		info.Callback |= core.CallbackOnCastComplete
		info.RequireDamageDealt = false
	} else if word&procFlagAnyDirectDealt != 0 {
		info.Callback |= core.CallbackOnSpellHitDealt

		// A landed hit is enough, damage or none: a landed Sunder Armor procs Dragonspine Trophy,
		// Madness of the Betrayer and Band of the Eternal Champion (EV-0024).
		info.RequireDamageDealt = false
	}

	if word&dbcenums.PROC_FLAG_DEAL_HARMFUL_PERIODIC != 0 {
		info.Callback |= core.CallbackOnPeriodicDamageDealt
	}

	// The cast-successful bit names the cast itself as the trigger, whatever the cast lands on.
	if mask[1]&dbcenums.PROC_FLAG_2_CAST_SUCCESSFUL != 0 {
		info.Callback |= core.CallbackOnCastComplete
		info.RequireDamageDealt = false
	}

	// The helpful-spell bit beside the harmful one is the game files' "any spell", heals included,
	// which the mask states on its own. A helpful bit without the harmful one needs the tooltip's
	// evidence that it is a trigger at all: a heal, or the cast read above.
	helpfulSpells := word&dbcenums.PROC_FLAG_DEAL_HELPFUL_SPELL != 0 &&
		(word&dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL != 0 || hint.Matches(core.ProcHintHeals) || castOnly)

	if helpfulSpells {
		info.RequireDamageDealt = false
		info.ProcMask |= core.ProcMaskSpellHealing

		// Casting the heal is already the trigger above, so adding heal-dealt on top would
		// proc twice for one heal.
		if !info.Callback.Matches(core.CallbackOnCastComplete) {
			info.Callback |= core.CallbackOnHealDealt

			// handle HoTs only with direct heals for now, there are some odd cases with HoT / DoT overlaps
			if word&dbcenums.PROC_FLAG_DEAL_HELPFUL_PERIODIC != 0 {
				info.Callback |= core.CallbackOnPeriodicHealDealt
			}

			// Check if we have periodic damage flag but only heal paired with it
			// This usually indicates a pure heal proc mask
			if word&procFlagAnyDirectDealt == 0 {
				info.Callback &= ^core.CallbackOnPeriodicDamageDealt
				info.Callback &= ^core.CallbackOnSpellHitDealt
				info.ProcMask &= ^core.ProcMaskSpellDamage
			}
		}
	}

	// A mask naming one hand hears that hand's melee hits only. The bit restricts melee and
	// nothing else: a mask pairing it with a spell or ranged bit keeps those hits. Naming both hands
	// is the same as naming neither, so only a mask with exactly one of the two restricts
	// anything.
	switch word & (dbcenums.PROC_FLAG_MAIN_HAND_WEAPON_SWING | dbcenums.PROC_FLAG_OFF_HAND_WEAPON_SWING) {
	case dbcenums.PROC_FLAG_MAIN_HAND_WEAPON_SWING:
		info.ProcMask &= ^core.ProcMaskMeleeOH
	case dbcenums.PROC_FLAG_OFF_HAND_WEAPON_SWING:
		info.ProcMask &= ^core.ProcMaskMeleeMH
	}
	if mask[1]&dbcenums.PROC_FLAG_2_MAIN_HAND_ONLY != 0 {
		info.ProcMask &= ^core.ProcMaskMeleeOH
	}

	// An avoidance outcome (a dodge, a parry, a miss, a full block or a resist) is a hit that
	// landed on nothing, so a listener whose trigger is one hears a hit that dealt no damage.
	// Which of them it is stays the caller's, except a block, which the hint below names: no
	// ProcTypeMask has a bit for any of them.
	avoided := hint.Matches(core.ProcHintOutcomeTaken | core.ProcHintAttackAvoided | core.ProcHintBlocked)
	if avoided {
		info.RequireDamageDealt = false
	}

	// A trigger restricted to spells with a damage component hears a dealt hit that deals damage,
	// and the landed application of a DoT, which deals none. A cast has no hit to read that from,
	// and an avoided attack deals nothing by definition, so neither takes the rule.
	if hint.Matches(core.ProcHintDamage) && info.Callback.Matches(core.CallbackOnSpellHitDealt) && !avoided {
		info.RequireDamageDealt = false
		info.RequireDamageComponent = true
	}

	// An outcome the listener can be given. The crit hint names one, the block hint names the hit
	// taken that the wearer blocked, and so do the two naming the wearer's own attack dodged or
	// parried: the mask itself states which hits arrive, never how they resolved, so everything else
	// listens to a landed hit. A cast has not resolved into a hit at all and takes no outcome.
	switch {
	case info.Callback.Matches(core.CallbackOnCastComplete):
		info.Outcome = core.OutcomeEmpty
	case hint.Matches(core.ProcHintBlocked):
		info.Outcome = core.OutcomeBlock
	case hint.Matches(core.ProcHintAttackAvoided):
		if hint.Matches(core.ProcHintAttackDodged) {
			info.Outcome |= core.OutcomeDodge
		}
		if hint.Matches(core.ProcHintAttackParried) {
			info.Outcome |= core.OutcomeParry
		}
	case hint.Matches(core.ProcHintCrit):
		info.Outcome = core.OutcomeCrit
	default:
		info.Outcome = core.OutcomeLanded
	}

	// A trigger clause naming healing alone takes the damage listeners off, unless the mask states
	// melee or ranged hits dealt and no harmful spell: then the clause speaks for the spells, and the
	// attacks the mask names still trigger, as Teachings of the Furbolgs' "your attacks" next to "your
	// healing spells" does. A mask naming harmful spells too is the game files' any-spell-or-ability
	// mask, which the clause narrows to heals, as Ancestral Healing's does.
	keepsAttacks := word&procFlagAnyAttackDealt != 0 && word&dbcenums.PROC_FLAG_DEAL_HARMFUL_SPELL == 0
	if hint.Matches(core.ProcHintPureHeal) && !keepsAttacks {
		info.Callback &= ^core.CallbackOnSpellHitDealt
		info.Callback &= ^core.CallbackOnPeriodicDamageDealt
	}

	info.Unsupported = unsupportedProcFlags(mask)

	return info
}

// The procs whose mask reads as a cast trigger and that fire on the hit instead: Band of the Eternal
// Sage's 35083 (EV-0023).
var hitTriggersOfACastMask = []int32{35083}

// The listener the spell's own ProcTypeMask and tooltip hint describe, with the listed hit triggers
// moved off the cast.
func (s *Spell) DecodeProcs() ProcTypeInfo {
	return decodeProcTypeMask(s.ProcFlags, s.ProcHint, slices.Contains(hitTriggersOfACastMask, s.ID))
}

// TBC's core has no kill or target-dies callback, so the kill bit and the target-dies bit are named here, where
// Forever decodes them into CallbackOnKill and CallbackOnTargetDies.
var unsupportedProcFlagNames = map[uint32]string{
	dbcenums.PROC_FLAG_KILL:               "KILL",
	dbcenums.PROC_FLAG_HEARTBEAT:          "HEARTBEAT",
	dbcenums.PROC_FLAG_TAKE_HELPFUL_SPELL: "TAKE_HELPFUL_SPELL",
	dbcenums.PROC_FLAG_DEATH:              "DEATH",
	dbcenums.PROC_FLAG_JUMP:               "JUMP",
	dbcenums.PROC_FLAG_ENTER_COMBAT:       "ENTER_COMBAT",
	dbcenums.PROC_FLAG_ENCOUNTER_START:    "ENCOUNTER_START",
	dbcenums.PROC_FLAG_CAST_ENDED:         "CAST_ENDED",
	dbcenums.PROC_FLAG_LOOTED:             "LOOTED",
}

// The bits the shape above says nothing about. The three damage-class-none bits (0x400 and 0x1000
// dealt, 0x800 taken) are left out on purpose: next to real bits they change nothing the decode
// says, and on their own they leave the callback empty, which the caller refuses anyway.
func unsupportedProcFlags(mask [2]uint32) []string {
	// Everything from the death bit up is a state change rather than a hit, and of word 1 the sim
	// models the cast-successful bit and the main-hand restriction alone.
	unsupported := mask[0] & (dbcenums.PROC_FLAG_KILL | dbcenums.PROC_FLAG_HEARTBEAT | dbcenums.PROC_FLAG_TAKE_HELPFUL_SPELL | ^(dbcenums.PROC_FLAG_DEATH - 1))

	var names []string
	for bit := range 32 {
		if unsupported&(1<<bit) == 0 {
			continue
		}

		if name, ok := unsupportedProcFlagNames[1<<bit]; ok {
			names = append(names, name)
		} else {
			names = append(names, fmt.Sprintf("bit %d", bit))
		}
	}

	word1 := mask[1] &^ (dbcenums.PROC_FLAG_2_CAST_SUCCESSFUL | dbcenums.PROC_FLAG_2_MAIN_HAND_ONLY)
	for bit := range 32 {
		if word1&(1<<bit) == 0 {
			continue
		}
		if 1<<bit == dbcenums.PROC_FLAG_2_TARGET_DIES {
			names = append(names, "TARGET_DIES")
		} else {
			names = append(names, fmt.Sprintf("bit %d", 32+bit))
		}
	}

	return names
}
