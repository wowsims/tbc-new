package database

import (
	"database/sql"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/tools/database/overrides"
)

// Set by gen_spelldata -everyClassSpell: roots the store at every spell of a class family as well,
// for an export of the game files' class spells. The export renders no hand trigger, so it states
// what the game files state.
var EveryClassSpell bool

// Selects nothing unless EveryClassSpell is set.
func everyClassSpellQuery() string {
	if !EveryClassSpell {
		return `SELECT SpellID FROM SpellClassOptions WHERE 0`
	}
	return `SELECT DISTINCT SpellID FROM SpellClassOptions WHERE SpellClassSet BETWEEN 3 AND 11`
}

// The spells a rank reads its numbers off by name. A rank that states no amount of its own keeps it
// on a same-name sibling (Frenzied Regeneration's heal is on 22845), so the store carries those
// too: same name, same rank subtext, a shared class bit, and taught by a skill line rather than
// merely existing.
//
// One pass over everything already reached is enough: the relation is the name and subtext, so a
// sibling's siblings are the ones already in hand.
func siblingSpells(db *sql.DB, ids []int32) (map[int32][]int32, error) {
	list := make([]string, len(ids))
	for i, id := range ids {
		list[i] = strconv.Itoa(int(id))
	}

	siblings := map[int32][]int32{}
	err := eachRow(db, `
		SELECT DISTINCT a.Spell, b.Spell
		FROM SkillLineAbility a
		JOIN SkillLineAbility b ON b.Spell != a.Spell AND (a.ClassMask & b.ClassMask) != 0
		JOIN SpellName na ON na.ID = a.Spell
		JOIN SpellName nb ON nb.ID = b.Spell AND nb.Name_lang = na.Name_lang
		JOIN Spell sa ON sa.ID = a.Spell
		JOIN Spell sb ON sb.ID = b.Spell AND sb.NameSubtext_lang = sa.NameSubtext_lang
		WHERE a.Spell IN (`+strings.Join(list, ", ")+`)
		ORDER BY b.Spell`, func(rows *sql.Rows) error {
		var of, id int32
		if err := rows.Scan(&of, &id); err != nil {
			return err
		}
		siblings[of] = append(siblings[of], id)
		return nil
	})
	return siblings, err
}

// The hand-kept extra spells, added to the captured roots while the store is rendered rather than
// while the game files tables are read, so an entry added without a regeneration shows up as a row the
// committed store lacks.
func withExtraIDs(t *spellTables, roots []int32) ([]int32, error) {
	extras := make([]int32, 0, len(overrides.ExtraSpells))
	for _, extra := range overrides.ExtraSpells {
		if extra.Reason == "" {
			return nil, fmt.Errorf("the extra spell %d states no reason", extra.SpellID)
		}
		// Dropped like any other unnamed id, but said out loud: it was written down on purpose.
		if _, named := t.Names[extra.SpellID]; !named {
			fmt.Fprintf(progress, "spelldata: extra spell %d is no spell in the game files, so the store does not carry it\n",
				extra.SpellID)
		}
		extras = append(extras, extra.SpellID)
	}

	return namedIDs(t, roots, extras), nil
}

// The ids of every list that this build names as a spell, deduped and in search order. An id no
// SpellName row carries is not a spell here: ItemEffect keeps rows for spells the game files dropped,
// and following one would put an empty row in the store.
func namedIDs(t *spellTables, lists ...[]int32) []int32 {
	set := map[int32]bool{}
	for _, list := range lists {
		for _, id := range list {
			if _, named := t.Names[id]; named {
				set[id] = true
			}
		}
	}
	return slices.Sorted(maps.Keys(set))
}

// Every spell the roots reach: what an effect triggers, what an actionbar override swaps in, what a
// hand link names, and what a tooltip's $<id> token points at. A spell the sim registers reads its
// numbers off those, so the store carries them all.
func reachableSpells(t *spellTables, roots []int32) []int32 {
	seen := map[int32]bool{}
	queue := make([]int32, 0, len(roots))
	for _, id := range roots {
		if !seen[id] {
			seen[id] = true
			queue = append(queue, id)
		}
	}

	for len(queue) > 0 {
		id := queue[0]
		queue = queue[1:]

		for _, next := range spellEdges(t, id) {
			if seen[next] {
				continue
			}
			if _, named := t.Names[next]; !named {
				continue
			}
			seen[next] = true
			queue = append(queue, next)
		}
	}
	return slices.Sorted(maps.Keys(seen))
}

// A_OVERRIDE_ACTIONBAR_SPELLS states the spell it swaps in as its base points, the way
// overrideReplacements reads it.
func spellEdges(t *spellTables, id int32) []int32 {
	var next []int32
	for _, e := range t.Effects[id] {
		if e.TriggerID > 0 {
			next = append(next, e.TriggerID)
		}
		if e.Aura == dbcenums.A_OVERRIDE_ACTIONBAR_SPELLS && e.value() > 0 {
			next = append(next, int32(e.value()))
		}
	}
	next = append(next, handTriggered(id)...)
	return append(next, t.referencedIDs(id)...)
}

// The spells a server-side handler casts off this one, which the game files do not state.
func handTriggered(id int32) []int32 {
	var ids []int32
	for _, link := range overrides.HandTriggers {
		if link.Spell == id {
			ids = append(ids, link.Triggers)
		}
	}
	return ids
}

func parseSpellID(s string) int32 {
	id, err := strconv.Atoi(s)
	if err != nil {
		return 0
	}
	return int32(id)
}
