package shared

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
)

// A consumable whose on-use spell puts auras on the user that the parser attaches: an elixir, a
// flask, a scroll, food's Well Fed. It is used before the pull and again whenever it runs out, so its
// auras are up for the whole fight. A scroll's stats count apart from the raid buffs that grant the same
// ones: only the strongest does.
func NewSpellDataStatConsumable(itemID int32) {
	core.NewSpellDataConsumableEffect(itemID, func(agent core.Agent) {
		character := agent.GetCharacter()
		consumable := core.GetConsumableByID(itemID)
		itemEffect := consumable.OnUse()

		buffs := consumableBuffs(spelldata.MustFind(itemEffect.BuffId))
		if len(buffs) == 0 {
			panic(fmt.Sprintf("consumable %d (%s): spell %d puts no aura the parser attaches on the user",
				itemID, consumable.Name, itemEffect.BuffId))
		}
		for i, buff := range buffs {
			consumableAura(character, consumable, buff, i, len(buffs))
		}
	})
}

// The consumable's on-use spell and each spell it triggers on the user.
func ConsumableSpells(row *spelldata.Spell) []*spelldata.Spell {
	spells := []*spelldata.Spell{row}
	for i := range row.Effects {
		e := &row.Effects[i]
		if e.TriggerID != 0 && LandsOnTheUser(e) && (e.Type == dbcenums.E_TRIGGER_SPELL || e.Aura == dbcenums.A_PERIODIC_TRIGGER_SPELL) {
			spells = append(spells, e.Trigger())
		}
	}
	return spells
}

// The spells whose auras the consumable puts on its user, less the eating and drinking that only
// last while seated.
func consumableBuffs(row *spelldata.Spell) []*spelldata.Spell {
	return slices.DeleteFunc(ConsumableSpells(row), func(s *spelldata.Spell) bool { return !putsAurasOnTheUser(s) })
}

func putsAurasOnTheUser(s *spelldata.Spell) bool {
	if s == spelldata.Nil || s.WhileSeated() {
		return false
	}
	return slices.ContainsFunc(s.Effects, func(e spelldata.Effect) bool {
		return e.ParsedAura() && LandsOnTheUser(&e)
	})
}

// The user, or the one friendly unit the spell is cast on, which in the sim is the user: a scroll
// states the latter.
func LandsOnTheUser(e *spelldata.Effect) bool {
	return slices.Contains([]dbcenums.ImplicitTarget{dbcenums.TARGET_UNIT_CASTER, dbcenums.TARGET_UNIT_TARGET_ALLY,
		dbcenums.TARGET_UNIT_TARGET_ANY}, e.Target[0])
}

// Why the stat builder cannot put up the auras of the consumable's spells, or nil where it can. Health regen
// in combat is no reason: the sim keeps no such stat, so Elixir of Major Fortitude counts for its health alone.
func StatConsumableUnsupported(row *spelldata.Spell) []string {
	var unsupported []string
	for _, s := range ConsumableSpells(row) {
		for i := range s.Effects {
			e := &s.Effects[i]
			switch {
			case !LandsOnTheUser(e), e.Aura == 0, s.WhileSeated():
			case e.Aura == dbcenums.A_PERIODIC_TRIGGER_SPELL, e.Aura == dbcenums.A_MOD_SCALE, e.Aura == dbcenums.A_MOD_HEALTH_REGEN_IN_COMBAT:
			case !e.ParsedAura():
				unsupported = append(unsupported, fmt.Sprintf("%d applies %v, which the parser does not attach", e.SpellID, e.Aura))
			case e.DieSides > 1:
				unsupported = append(unsupported, fmt.Sprintf("%d rolls its %v amount, which the parser reads as its average", e.SpellID, e.Aura))
			case s.DurationMs <= 0:
				unsupported = append(unsupported, fmt.Sprintf("%d states no duration for its aura", e.SpellID))
			}
		}
	}
	return slices.Compact(unsupported)
}

func consumableAura(character *core.Character, consumable core.Consumable, buff *spelldata.Spell, index int, count int) *core.Aura {
	config := spelldata.AuraConfig(buff, spelldata.Label(consumable.Name), spelldata.Permanent())
	config.ActionID = core.ActionID{ItemID: consumable.Id}
	config.BuildPhase = core.CharacterBuildPhaseConsumes
	if count > 1 {
		config.Label = consumable.Name + " - " + buff.Name
		config.ActionID.Tag = int32(index + 1)
	}

	var opts []spelldata.ParseOpt
	if consumable.Type == proto.ConsumableType_ConsumableTypeScroll {
		opts = append(opts, spelldata.ExclusivePerStat(core.StatBuffCategory))
	}
	aura := character.GetOrRegisterAura(config)
	spelldata.ParseEffects(character, aura, buff, opts...)
	return aura
}
