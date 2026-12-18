// Package overrides holds what the spell store's generator adds by hand to the game files' rows.
// Forever's entries name Forever's spells and measurements, and none carries over, so TBC's lists hold
// only what TBC's own logs show. The numbered .sql files beside this one are gen_db's, not the store's.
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

// A proc whose ProcChance column reads as no roll, 100 or 101, with no tooltip wording of a rate, that
// rolls a chance on each eligible hit in game. The generator stores it as owing a procs-per-minute
// rate, which the caller supplies, and refuses an entry without a reason or on a row that no longer
// reads as no roll.
type RateOwed struct {
	SpellID int32
	Reason  string
	Source  string
}

// The procs that owe a rate although their columns read as none.
var RatesOwed = []RateOwed{
	{34774, "Dragonspine Trophy rolls a chance on each eligible hit, the first one after its cooldown too", "EV-0021"},
	{35080, "Band of the Eternal Champion rolls a chance on each eligible hit, the first one after its cooldown too", "EV-0021"},
	{41434, "The Twin Blades of Azzinoth roll a chance on each eligible hit, the first one after their cooldown too", "EV-0021"},
	{40475, "Madness of the Betrayer rolls a chance on each eligible hit", "EV-0021"},
}
