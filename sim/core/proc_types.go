package core

// What the mask alone cannot say, read off the spell's tooltip by the caller. The mask states
// which hits reach the listener. The wording around it states the trigger condition and, for the
// helpful bits, whether they mean anything at all.
type ProcHint uint16

const (
	// The tooltip names the cast itself as the trigger: "each time you cast a spell".
	ProcHintCastTrigger ProcHint = 1 << iota
	// The tooltip names a critical strike as the trigger.
	ProcHintCrit
	// The tooltip's trigger clause names healing, or an unrestricted "a spell". Either is the
	// evidence that a helpful-spell bit without the harmful one carries a real trigger rather than
	// a leftover.
	ProcHintHeals
	// The tooltip restricts the trigger to healing spells.
	ProcHintPureHeal
	// The trigger clause names one ability: "Your Moonfire ability".
	ProcHintNamedAbility
	// The trigger clause states an attack outcome the mask has no bit for: a resist, a dodge or a
	// parry.
	ProcHintOutcomeTaken
	// The trigger clause names the wearer's own attack being dodged: "when you are Parried or
	// Dodged".
	ProcHintAttackDodged
	// The same for the wearer's own attack being parried.
	ProcHintAttackParried
	// The trigger clause restricts the proc to spells with a damage component: "your damaging
	// spells".
	ProcHintDamage
	// The trigger clause names the wearer blocking: "every time you block". A blocked hit is an
	// outcome the listener can be given, so the decoder names it.
	ProcHintBlocked
)

// The wearer's own attack landing on nothing, which the decoder turns into the outcome it names.
const ProcHintAttackAvoided = ProcHintAttackDodged | ProcHintAttackParried

// Returns whether there is any overlap between the given hints.
func (h ProcHint) Matches(other ProcHint) bool {
	return (h & other) != 0
}
