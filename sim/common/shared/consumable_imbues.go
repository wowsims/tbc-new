package shared

import (
	"fmt"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A temporary enchant consumable. Core puts the enchant on each weapon the spec names it for and its masks
// take. The equip spells named are the enchant's: their auras are parsed onto an aura per hand, since each
// weapon carries its own copy. The flat weapon damage counts for every weapon of the wearer.
func NewSpellDataTemporaryEnchant(itemID int32, equipSpellIDs ...int32) {
	core.NewSpellDataConsumableEffect(itemID, func(agent core.Agent) {
		RegisterTemporaryEnchant(agent.GetCharacter(), core.GetConsumableByID(itemID), func(character *core.Character, aura *core.Aura) {
			for _, spellID := range equipSpellIDs {
				parseEquipSpell(character, aura, spelldata.MustFind(spellID))
			}
		})
	})
}

func parseEquipSpell(character *core.Character, aura *core.Aura, row *spelldata.Spell) {
	var skipped []spelldata.ParseOpt
	if row.FirstAura(dbcenums.A_MOD_DAMAGE_DONE) != spelldata.NilEffect {
		for i := range row.Effects {
			if row.Effects[i].Aura == dbcenums.A_MOD_HEALING_DONE {
				skipped = append(skipped, spelldata.SkipEffects(int32(i+1)))
			}
		}
	}
	spelldata.ParseEffects(character, aura, row, skipped...)
	for i := range row.Effects {
		// The Sharpening Stone's crit rating is for melee attacks alone, and core's one crit rating reaches
		// ranged attacks too, so its share is taken back off them.
		if e := &row.Effects[i]; e.Aura == dbcenums.A_MOD_RATING && e.Misc&dbcenums.RATING_MOD_CRIT_MELEE != 0 && e.Misc&dbcenums.RATING_MOD_CRIT_RANGED == 0 {
			aura.AttachStatBuff(stats.RangedCritPercent, -e.Average()/core.PhysicalCritRatingPerCritPercent)
		}
	}
}

// Registers the enchant's effects on one aura per melee hand that carries it, in the main set or the item
// swap set, up while the weapon in that hand carries the enchant.
func RegisterTemporaryEnchant(character *core.Character, consumable core.Consumable, attach func(character *core.Character, aura *core.Aura)) {
	enchant := consumable.TemporaryEnchant
	if enchant == nil {
		return
	}
	for _, slot := range []proto.ItemSlot{proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand} {
		worn := character.Equipment[slot].HasTempEnchant(enchant.EffectID)
		if !worn && !character.ItemSwap.GetUnequippedItemBySlot(slot).HasTempEnchant(enchant.EffectID) {
			continue
		}

		aura := character.RegisterAura(core.Aura{
			Label:      fmt.Sprintf("%s (%s)", consumable.Name, core.Ternary(slot == proto.ItemSlot_ItemSlotMainHand, "Main Hand", "Off Hand")),
			ActionID:   core.ActionID{ItemID: consumable.Id}.WithHand(slot),
			Duration:   core.NeverExpires,
			BuildPhase: core.Ternary(worn, core.CharacterBuildPhaseConsumes, core.CharacterBuildPhaseNone),
		})
		attach(character, aura)
		if damage := enchant.WeaponDamage; damage != 0 {
			aura.ApplyOnGain(func(_ *core.Aura, _ *core.Simulation) { character.AddWeaponStoneDamage(damage) })
			aura.ApplyOnExpire(func(_ *core.Aura, _ *core.Simulation) { character.AddWeaponStoneDamage(-damage) })
		}
		if worn {
			core.MakePermanent(aura)
		}
		character.ItemSwap.RegisterEnchantProcWithSlots(enchant.EffectID, aura, []proto.ItemSlot{slot})
	}
}

// Why the parser cannot attach the auras of a temporary enchant's equip spell, or nil where it can.
func EquipSpellUnsupported(row *spelldata.Spell) []string {
	if row == spelldata.Nil {
		return []string{"the equip spell has no row in the store"}
	}
	var unsupported []string
	for i := range row.Effects {
		if e := &row.Effects[i]; e.Aura != 0 && !e.ParsedAura() {
			unsupported = append(unsupported, fmt.Sprintf("%d applies %v, which the parser does not attach", row.ID, e.Aura))
		}
	}
	return unsupported
}
