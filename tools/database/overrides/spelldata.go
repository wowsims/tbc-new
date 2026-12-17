// Package overrides holds what the spell store's generator adds by hand to the game files' rows. TBC's
// lists start empty: Forever's entries name Forever's spells and measurements, and none carries over.
// The numbered .sql files beside this one are gen_db's, not the store's.
package overrides

// A spell the store carries although no class, item, enchant or set bonus reaches it. The generator
// refuses an entry without a reason.
type Extra struct {
	SpellID int32
	Reason  string
	Source  string
}

// The spells the generator adds to the store's roots by hand.
var ExtraSpells = []Extra{}

// A spell a server-side handler casts off another, which no effect of the caster states.
type HandTrigger struct {
	Spell    int32
	Triggers int32
	Reason   string
	Source   string
}

// The trigger edges the generator adds by hand to the store.
var HandTriggers = []HandTrigger{}
