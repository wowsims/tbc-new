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
var ExtraSpells = []Extra{
	{SpellID: 22703, Reason: "Inferno Effect, what the Infernal of Inferno (1122) deals as it lands; the summon names only the creature", Source: "EV-0051"},
	{SpellID: 19483, Reason: "Immolation, the aura of the Infernal of Inferno (1122); its hit 20153 follows as its trigger", Source: "EV-0051"},
}

// A spell a server-side handler casts off another, which no effect of the caster states.
type HandTrigger struct {
	Spell    int32
	Triggers int32
	Reason   string
	Source   string
}

// The trigger edges the generator adds by hand to the store.
var HandTriggers = []HandTrigger{
	{45481, 45479, "Shattered Sun Pendant of Acumen's dummy aura casts it for the Aldor", "34678's tooltip"},
	{45481, 45429, "Shattered Sun Pendant of Acumen's dummy aura casts it for the Scryers", "34678's tooltip"},
	{45482, 45480, "Shattered Sun Pendant of Might's dummy aura casts it for the Aldor", "34679's tooltip"},
	{45482, 45428, "Shattered Sun Pendant of Might's dummy aura casts it for the Scryers", "34679's tooltip"},
	{45483, 45432, "Shattered Sun Pendant of Resolve's dummy aura casts it for the Aldor", "34680's tooltip"},
	{45483, 45431, "Shattered Sun Pendant of Resolve's dummy aura casts it for the Scryers", "34680's tooltip"},
}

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
