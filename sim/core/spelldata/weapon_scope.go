package spelldata

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/stats"
)

// How the parse binds an aura WeaponBindable names to the weapon its spell requires in
// SpellEquippedItems.
type WeaponRule uint8

const (
	// The effect gives its stat: the spell names no weapon, names a shield, the aura reaches another unit,
	// or the effect is not an aura WeaponBindable names.
	WeaponRuleNone WeaponRule = iota
	// A mod on the attacks made with a matching weapon.
	WeaponRulePerWeapon
	// The stat on every spell and attack while a matching weapon is in a weapon slot.
	WeaponRuleWhileEquipped
	// A rating mask of ranged bits alone, on a spell that names no weapon: the percent the rating is
	// worth, on ranged-defense attacks. A magic-defense spell on the ranged proc mask, such as Thunder
	// Clap, rolls on the spell tables and takes none of it.
	WeaponRuleRangedRatings
)

// The weapon a scoped effect needs, as SpellEquippedItems states it, and the attacks the scope reaches.
// Forever's core.SpellModConfig carries the Equip fields and gates a mod on them; TBC's has no equip
// gate, so the parse reads the rule and skips the effect, and only the classification is kept here.
type Scope struct {
	core.SpellModConfig
	EquipSubclass, EquipInvType int32
	EquipHand                   core.ProcMask
}

// Whether the scope names no weapon at all.
func (scope Scope) NoWeapon() bool {
	return scope.EquipSubclass == 0 && scope.EquipInvType == 0 && scope.EquipHand == 0
}

const rangedInvTypes int32 = dbcenums.INVTYPE_BIT_RANGED | dbcenums.INVTYPE_BIT_THROWN | dbcenums.INVTYPE_BIT_RANGEDRIGHT

// The rule the parse applies to an effect whose aura WeaponBindable names, and the scope a mod under
// it takes: the proc mask and the weapon, with no class flags, so the mod reaches auto attacks
// whatever family the spell belongs to. The scope is zero under WeaponRuleNone.
//
// A_MOD_HIT_CHANCE and A_MOD_WEAPON_CRIT_PERCENT are per weapon. A_MOD_CRIT_PCT and
// A_MOD_DAMAGE_PERCENT_DONE are per weapon where their weapons are ranged weapons alone, named by
// subclass only, and hold while equipped otherwise. A_MOD_RATING is per weapon where the spell names
// one, and on ranged attacks where its mask holds ranged bits alone. A_MOD_SPELL_HIT_CHANCE and
// A_MOD_THREAT reach no attack in particular, so they hold while equipped wherever the spell names a
// weapon.
func WeaponScope(s *Spell, e *Effect) (WeaponRule, Scope) {
	if !WeaponBindable(e.Aura) {
		return WeaponRuleNone, Scope{}
	}

	scope, scoped := weaponScope(s, e)
	switch {
	case scoped && (e.Aura == dbcenums.A_MOD_SPELL_HIT_CHANCE || e.Aura == dbcenums.A_MOD_THREAT):
		return WeaponRuleWhileEquipped, scope
	case scoped && (e.Aura == dbcenums.A_MOD_CRIT_PCT || e.Aura == dbcenums.A_MOD_DAMAGE_PERCENT_DONE) &&
		(s.EquipSubclass == 0 || s.EquipSubclass&^dbcenums.ITEM_SUBCLASS_MASK_WEAPON_RANGED != 0 || scope.EquipInvType != 0 || scope.EquipHand != 0):
		return WeaponRuleWhileEquipped, scope
	case scoped:
		return WeaponRulePerWeapon, scope
	case e.Aura == dbcenums.A_MOD_RATING && RangedBitsOnly(e.Misc):
		return WeaponRuleRangedRatings, Scope{SpellModConfig: core.SpellModConfig{ProcMask: core.ProcMaskRanged, DefenseType: core.DefenseTypeRanged}}
	}
	return WeaponRuleNone, Scope{}
}

// The schools a melee weapon's while-equipped damage done row gives as a school multiplier: its
// Physical, or every school of its mask when its aura reaches beyond its weapon. The other schools take
// the percent on their melee-defense spells.
func WeaponDamageSchools(s *Spell, e *Effect) core.SpellSchool {
	if s.AuraReachesBeyondItsWeapon() {
		return core.SpellSchool(e.Misc)
	}
	return core.SpellSchool(e.Misc) & core.SpellSchoolPhysical
}

// Whether the aura is a hit, crit, rating, damage done, spell hit or threat aura, the ones WeaponScope
// can bind to a weapon.
func WeaponBindable(aura dbcenums.EffectAuraType) bool {
	switch aura {
	case dbcenums.A_MOD_HIT_CHANCE, dbcenums.A_MOD_WEAPON_CRIT_PERCENT, dbcenums.A_MOD_CRIT_PCT, dbcenums.A_MOD_RATING,
		dbcenums.A_MOD_DAMAGE_PERCENT_DONE, dbcenums.A_MOD_SPELL_HIT_CHANCE, dbcenums.A_MOD_THREAT:
		return true
	}
	return false
}

// Whether a combat rating mask holds ranged bits and no other.
func RangedBitsOnly(mask int32) bool {
	return mask&dbcenums.RATING_MOD_MASK_RANGED != 0 && mask&^dbcenums.RATING_MOD_MASK_RANGED == 0
}

// The ratings a scoped A_MOD_RATING mask names, its ranged bits read as the rating they belong to.
func ScopedRatingStats(mask int32) []stats.Stat {
	return RatingStats(mask | (mask&dbcenums.RATING_MOD_MASK_RANGED)>>1)
}

// The hand ATTR_EX_3_REQ_MAIN_HAND and ATTR_EX_3_REQ_OFF_HAND name, as a melee proc mask.
func RequiredHand(s *Spell) core.ProcMask {
	var hand core.ProcMask
	if s.HasAttr(dbcenums.ATTR_INDEX_EX_3, dbcenums.ATTR_EX_3_REQ_MAIN_HAND) {
		hand |= core.ProcMaskMeleeMH
	}
	if s.HasAttr(dbcenums.ATTR_INDEX_EX_3, dbcenums.ATTR_EX_3_REQ_OFF_HAND) {
		hand |= core.ProcMaskMeleeOH
	}
	return hand
}

// An aura cast at someone else is not bound to the weapon: the requirement is the caster's, for the
// cast.
func weaponScope(s *Spell, e *Effect) (Scope, bool) {
	if s.EquipClass != dbcenums.ITEM_CLASS_WEAPON || e.Target[0] != dbcenums.TARGET_UNIT_CASTER {
		return Scope{}, false
	}

	scope := Scope{EquipSubclass: s.EquipSubclass, EquipInvType: s.EquipInvType, EquipHand: RequiredHand(s)}
	if scope.NoWeapon() {
		return Scope{}, false
	}

	if scope.EquipSubclass&dbcenums.ITEM_SUBCLASS_MASK_WEAPON_RANGED != 0 || scope.EquipInvType&rangedInvTypes != 0 {
		scope.ProcMask |= core.ProcMaskRanged
	}
	if scope.EquipSubclass&^dbcenums.ITEM_SUBCLASS_MASK_WEAPON_RANGED != 0 || scope.EquipInvType&^rangedInvTypes != 0 || scope.EquipHand != 0 {
		scope.ProcMask |= core.ProcMaskMelee
	}
	return scope, true
}
