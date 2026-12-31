package dbc

import (
	"maps"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
	"github.com/wowsims/tbc/tools/database/overrides"
)

// What a spell tooltip calls the creatures an effect counts against, each also read with a plural s.
// A name that holds another comes first, so "Earth Elementals" is no Elemental. TBC keeps mob types
// only: the creature groups Forever names (Naga, Satyrs, Trolls, ...) are still read, so they end or
// carry a run of names as they do there, but they name no mob type.
var tooltipTargetNames = []struct {
	name string
	mob  proto.MobType
}{
	{name: "earth elemental"},
	{name: "fire elemental"},
	{name: "mountain giant"},
	{name: "undead", mob: proto.MobType_MobTypeUndead},
	{name: "demon", mob: proto.MobType_MobTypeDemon},
	{name: "beast", mob: proto.MobType_MobTypeBeast},
	{name: "dragonkin", mob: proto.MobType_MobTypeDragonkin},
	{name: "elemental", mob: proto.MobType_MobTypeElemental},
	{name: "giant", mob: proto.MobType_MobTypeGiant},
	{name: "humanoid", mob: proto.MobType_MobTypeHumanoid},
	{name: "mechanical", mob: proto.MobType_MobTypeMechanical},
	{name: "naga"},
	{name: "satyr"},
	{name: "aquatic"},
	{name: "swine"},
	{name: "plant"},
	{name: "troll"},
	{name: "orc"},
	{name: "ogre"},
	{name: "wolves"},
	{name: "wolf"},
	{name: "worgen"},
	{name: "murloc"},
	{name: "furbolg"},
	{name: "dwarves"},
	{name: "dwarf"},
	{name: "dinosaur"},
	{name: "serpentine"},
	{name: "elves"},
	{name: "elf"},
}

// The words a tooltip puts before the creatures an effect counts against.
var tooltipTargetLead = regexp.MustCompile(`\b(?:against|damage to|when fighting|versus|there is an?|if attacking an?|when you kill an?)\s+`)

// A sentence that opens with the creatures: "Undead take 2 times as much damage".
var tooltipTargetSentence = regexp.MustCompile(`(?:^|[.!]\s+)`)
var tooltipTargetVerb = regexp.MustCompile(`^(?:targets |enemies )?(?:take|that strike)\b`)
var tooltipTargetSkip = regexp.MustCompile(`^(?:(?:all|the|and|or)\b|,)\s*`)

// The run of names at the start of lowered text, joined by "and", "or" and commas, the mob types
// among them, and the text after it. The run ends at the first other word, so "undead have a chance
// to summon a fire elemental" names the Undead alone.
func tooltipNameRun(rest string) (mobTypes []proto.MobType, after string) {
	for {
		if skip := tooltipTargetSkip.FindString(rest); skip != "" {
			rest = rest[len(skip):]
			continue
		}
		matched := false
		for _, target := range tooltipTargetNames {
			tail, found := strings.CutPrefix(rest, target.name)
			if !found {
				continue
			}
			tail = strings.TrimPrefix(tail, "s")
			if tail != "" && tail[0] >= 'a' && tail[0] <= 'z' {
				continue
			}
			if target.mob != proto.MobType_MobTypeUnknown {
				mobTypes = append(mobTypes, target.mob)
			}
			rest, matched = strings.TrimLeft(tail, " "), true
			break
		}
		if !matched {
			return mobTypes, rest
		}
	}
}

// The mob types a tooltip states a bonus against: the names after a lead, and the names that open a
// sentence about what they take or do. "Only works against Beasts" limits an effect and states no
// bonus, so it names none.
func tooltipTargets(tooltip string) []proto.MobType {
	var mobTypes []proto.MobType
	lower := strings.ToLower(tooltip)
	for _, lead := range tooltipTargetLead.FindAllStringIndex(lower, -1) {
		if strings.HasSuffix(lower[:lead[0]], "only works ") {
			continue
		}
		mobs, _ := tooltipNameRun(lower[lead[1]:])
		mobTypes = append(mobTypes, mobs...)
	}
	for _, start := range tooltipTargetSentence.FindAllStringIndex(lower, -1) {
		if mobs, after := tooltipNameRun(lower[start[1]:]); tooltipTargetVerb.MatchString(after) {
			mobTypes = append(mobTypes, mobs...)
		}
	}
	return mobTypes
}

// The mob types an item's effects state a bonus against, which the gear picker filters by: the mob
// types a versus aura counts against, and those a tooltip names. Every item effect row counts,
// whatever triggers it, with each spell its trigger chain reaches; that includes an equip spell
// MergeItemEffectsForAllStates folded into the item's mob type stats. A spell that only works against
// a mob type (a stun, a charm) states no bonus against it.
//
// After WoWSims Forever #944 (3633d376a8) ItemEffectTypes, without its areas and creature groups.
func ItemMobTypes(itemID int32) []proto.MobType {
	var mobTypes []proto.MobType
	w := newChainWalker()
	var visit func(spellID int)
	visit = func(spellID int) {
		if w.visited[spellID] {
			return
		}
		effects := w.effects(spellID)
		mobTypes = append(mobTypes, tooltipTargets(dbcInstance.Spells[spellID].Description)...)
		for _, effect := range effects {
			if spelldata.IsVersusAura(dbcenums.EffectAuraType(effect.EffectAura)) && len(effect.EffectMiscValues) > 0 {
				mobTypes = append(mobTypes, spelldata.MobTypes(int32(effect.EffectMiscValues[0]))...)
			}
			if effect.EffectTriggerSpell != 0 {
				visit(effect.EffectTriggerSpell)
			}
		}
	}
	for _, itemEffect := range dbcInstance.ItemEffectsByParentID[int(itemID)] {
		visit(itemEffect.SpellID)
	}
	slices.Sort(mobTypes)
	return slices.Compact(mobTypes)
}

// The stats an item's effects grant the wearer or an ally, which the gear picker's stat filter counts. Every
// spell an effect reaches counts, through a trigger whatever its condition, a periodic trigger, a $<id> token
// in a description or an overrides.HandTriggers link. An equip spell MergeItemEffectsForAllStates folds into the
// item's own stats adds none. A debuff, a removed aura and a set bonus add none, and neither does a stat
// ParseStatEffect does not read.
func ItemEffectStats(item *proto.UIItem) []proto.Stat {
	granted := map[proto.Stat]bool{}

	ilvl := int(item.GetScalingOptions()[0].GetIlvl())
	w := newChainWalker()
	var visit func(spellID int, collect bool)
	visit = func(spellID int, collect bool) {
		if w.visited[spellID] {
			return
		}
		spell := dbcInstance.Spells[spellID]
		for _, effect := range w.effects(spellID) {
			if collect {
				for stat, value := range effectGrantedStats(effect, spell.ScalesWithItemLevel(), ilvl).ToProtoMap() {
					if value > 0 {
						granted[proto.Stat(stat)] = true
					}
				}
			}
			if effect.EffectTriggerSpell != 0 && effect.EffectType != E_REMOVE_AURA {
				visit(effect.EffectTriggerSpell, true)
			}
		}
		for _, link := range overrides.HandTriggers {
			if int(link.Spell) == spellID {
				visit(int(link.Triggers), true)
			}
		}
		for _, match := range descriptionSpellRef.FindAllStringSubmatch(spell.Description, -1) {
			referenced, _ := strconv.Atoi(match[1])
			visit(referenced, true)
		}
	}
	for _, itemEffect := range dbcInstance.ItemEffectsByParentID[int(item.Id)] {
		folded := itemEffect.TriggerType == ITEM_SPELLTRIGGER_ON_EQUIP &&
			len(buildBaseStatScalingProps(resolveStatsSpell(itemEffect.SpellID), itemEffect.SpellID).Stats) > 0
		visit(itemEffect.SpellID, !folded)
	}

	return slices.Sorted(maps.Keys(granted))
}

// The stats one effect puts on its caster or an ally: an aura, a party or raid aura included. A periodic trigger
// adds none, so the spell it casts counts only where the walk finds its own targets friendly.
func effectGrantedStats(effect SpellEffect, scalesWithIlvl bool, ilvl int) stats.Stats {
	switch effect.EffectType {
	case E_APPLY_AURA:
	case E_APPLY_AREA_AURA_PARTY, E_APPLY_AREA_AURA_RAID:
		// ParseStatEffect reads a main stat, spell power and regen off E_APPLY_AURA alone.
		effect.EffectType = E_APPLY_AURA
	default:
		return stats.Stats{}
	}
	if effect.HitsAnEnemy() || effect.EffectAura == A_PERIODIC_TRIGGER_SPELL {
		return stats.Stats{}
	}
	effectStats, _ := effect.ParseStatEffect(scalesWithIlvl, ilvl)
	return effectStats
}
