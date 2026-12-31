package dbc

import (
	"slices"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

type Consumable struct {
	Id                       int             // Item ID
	Name                     string          // Item name
	ItemLevel                int             // Item level
	RequiredLevel            int             // Required level to use
	ClassId                  int             // Item class ID (should be 0 for consumables)
	SubClassId               ConsumableClass // Item subclass ID
	IconFileDataID           int             // Icon file data ID
	SpellCategoryID          int             // Spell category ID
	SpellCategoryFlags       int             // Spell category flags
	ItemEffects              []int           // Item effect IDs
	ElixirType               int
	Duration                 int // In milliseconds
	CooldownDuration         int // In milliseconds
	CategoryCooldownDuration int // In milliseconds
	ClassMask                int
	RequiredSkill            int
	RequiredSkillRank        int
	TemporaryEnchant         TemporaryEnchant
}

// The SpellItemEnchantment row a consumable's temporary enchant applies, by its three slots. ID is 0 when
// the consumable enchants nothing.
type TemporaryEnchant struct {
	ID      int
	Effects [3]int
	Points  [3]int
	Args    [3]int
}

// The equip spells of the enchant, less the ones that give the weapon its flat damage.
func (t TemporaryEnchant) EquipSpells() []int32 {
	var spells []int32
	for slot, effect := range t.Effects {
		if effect == ITEM_ENCHANTMENT_EQUIP_SPELL && equipSpellWeaponDamage(t.Args[slot]) == 0 {
			spells = append(spells, int32(t.Args[slot]))
		}
	}
	return spells
}

func (t TemporaryEnchant) ToProto() *proto.SimEnchant {
	enchant := &proto.SimEnchant{EffectId: int32(t.ID)}
	granted := stats.Stats{}
	for slot, effect := range t.Effects {
		switch effect {
		case ITEM_ENCHANTMENT_DAMAGE:
			enchant.WeaponDamage += float64(t.Points[slot])
		case ITEM_ENCHANTMENT_EQUIP_SPELL:
			enchant.WeaponDamage += equipSpellWeaponDamage(t.Args[slot])
			for _, se := range dbcInstance.SpellEffectsInOrder(t.Args[slot]) {
				if stat, ok := se.ParseStatEffect(false, 0); ok && equipSpellWeaponDamage(t.Args[slot]) == 0 {
					granted.AddInplace(&stat)
				}
			}
		}
	}
	if granted != (stats.Stats{}) {
		enchant.Stats = granted.ToProtoArray()
	}
	return enchant
}

// The flat physical damage the equip spell adds, 0 where it does anything else: the Adamantite stones' 45793.
func equipSpellWeaponDamage(spellID int) float64 {
	effects := dbcInstance.SpellEffectsInOrder(spellID)
	if len(effects) != 1 || effects[0].EffectAura != A_MOD_DAMAGE_DONE || SpellSchool(effects[0].EffectMiscValues[0]) != PHYSICAL {
		return 0
	}
	return float64(effects[0].EffectBasePoints + effects[0].EffectDieSides)
}

func (c *Consumable) ToMap() map[string]any {
	return map[string]any{
		"Id":                 c.Id,
		"Name":               c.Name,
		"ItemLevel":          c.ItemLevel,
		"RequiredLevel":      c.RequiredLevel,
		"ClassId":            c.ClassId,
		"SubClassId":         c.SubClassId,
		"IconFileDataID":     c.IconFileDataID,
		"SpellCategoryID":    c.SpellCategoryID,
		"SpellCategoryFlags": c.SpellCategoryFlags,
		"ItemEffects":        c.ItemEffects,
	}
}

// ToProto converts the Consumable to a proto representation.
func (c *Consumable) ToProto() *proto.Consumable {
	onUses := c.OnUseEffects()
	enchantSpell := temporaryEnchantSpell(onUses)
	category := onUseCategory(onUses)
	consumable := &proto.Consumable{
		Id:                       int32(c.Id),
		Type:                     c.consumableType(enchantSpell != nil, category),
		Stats:                    c.GetStatModifiers().ToProtoArray(),
		Name:                     c.Name,
		BuffsMainStat:            false, // Todo: Should be food currently, might be more in MoP, figure out how to tell
		BuffDuration:             int32(c.Duration / 1000),
		CooldownDuration:         int32(c.CooldownDuration / 1000),
		CategoryCooldownDuration: int32(c.CategoryCooldownDuration / 1000),
		CategoryId:               category,
		EffectIds:                c.GetNonStatEffectIds(),
		Lvl:                      int32(c.ItemLevel),
		ItemEffects:              onUses,
		ClassAllowlist:           GetClassesFromClassMask(c.ClassMask),
		RequiredProfession:       GetProfession(c.RequiredSkill),
	}
	// A required level of 1 requires nothing.
	if c.RequiredLevel > 1 {
		consumable.Lvl = int32(c.RequiredLevel)
	}
	if consumable.RequiredProfession != proto.Profession_ProfessionUnknown {
		consumable.ReqProfRank = int32(c.RequiredSkillRank)
	}
	if enchantSpell != nil && c.TemporaryEnchant.ID != 0 {
		if enchantSpell.EquippedItemClass == ITEM_CLASS_WEAPON {
			consumable.WeaponSubclassMask = enchantSpell.EquippedItemSubclass
			consumable.WeaponInventoryTypeMask = enchantSpell.EquippedItemInvTypes
		}
		consumable.TemporaryEnchant = c.TemporaryEnchant.ToProto()
	}
	return consumable
}

// The spell each on-use row casts, with the cooldowns and category the item states for it.
func (c *Consumable) OnUseEffects() []*proto.ItemEffect {
	var effects []*proto.ItemEffect
	for _, id := range slices.Sorted(slices.Values(c.ItemEffects)) {
		e := GetItemEffect(id)
		if e.ID == 0 || e.TriggerType != ITEM_SPELLTRIGGER_ON_USE || e.SpellID == 0 {
			continue
		}
		effects = append(effects, &proto.ItemEffect{
			BuffId: int32(e.SpellID),
			Effect: &proto.ItemEffect_OnUse{OnUse: &proto.OnUseEffect{
				CooldownMs:         int32(e.CoolDownMSec),
				CategoryId:         int32(e.SpellCategoryID),
				CategoryCooldownMs: int32(e.CategoryCoolDownMSec),
			}},
		})
	}
	return effects
}

// The on-use spell that puts a temporary enchant on a weapon, or nil.
func temporaryEnchantSpell(onUses []*proto.ItemEffect) *Spell {
	for _, e := range onUses {
		for _, se := range dbcInstance.SpellEffects[int(e.BuffId)] {
			if se.EffectType == E_ENCHANT_ITEM_TEMPORARY {
				spell := dbcInstance.Spells[int(e.BuffId)]
				return &spell
			}
		}
	}
	return nil
}

// The category the first on-use shares: the item's row, or where it states none, its spell's.
func onUseCategory(onUses []*proto.ItemEffect) int32 {
	if len(onUses) == 0 {
		return 0
	}
	if category := onUses[0].GetOnUse().CategoryId; category > 0 {
		return category
	}
	return dbcInstance.Spells[int(onUses[0].BuffId)].Category
}

// Whether an on-use row shares the explosives' category.
func (c *Consumable) SharesExplosivesCategory() bool {
	return slices.ContainsFunc(c.OnUseEffects(), func(e *proto.ItemEffect) bool {
		return e.GetOnUse().CategoryId == EXPLOSIVES_SPELL_CATEGORY
	})
}

// A consumable's type, which the settings pick it by: an imbue by what it does, one sharing the potion
// or conjured category a potion or conjured item, and otherwise its item subclass, with what shares the
// food or drink category food. Whether it is an explosive takes how its spell routes, which the
// database package decides.
func (c *Consumable) consumableType(enchantsWeapon bool, category int32) proto.ConsumableType {
	switch {
	case enchantsWeapon:
		return proto.ConsumableType_ConsumableTypeImbue
	case category == POTION_SPELL_CATEGORY:
		return proto.ConsumableType_ConsumableTypePotion
	case category == CONJURED_SPELL_CATEGORY:
		return proto.ConsumableType_ConsumableTypeConjured
	}
	itemType := c.itemType()
	switch itemType {
	case proto.ConsumableType_ConsumableTypePotion, proto.ConsumableType_ConsumableTypeFlask,
		proto.ConsumableType_ConsumableTypeBattleElixir, proto.ConsumableType_ConsumableTypeGuardianElixir:
		return itemType
	}
	if itemType == proto.ConsumableType_ConsumableTypeFood || category == FOOD_SPELL_CATEGORY || category == DRINK_SPELL_CATEGORY {
		if c.feedsAPet() {
			return proto.ConsumableType_ConsumableTypePetFood
		}
		return proto.ConsumableType_ConsumableTypeFood
	}
	return itemType
}

func (c *Consumable) itemType() proto.ConsumableType {
	if c.ClassId != ITEM_CLASS_CONSUMABLE {
		return proto.ConsumableType_ConsumableTypeUnknown
	}
	// The tooltip says which elixir it is, whatever the subclass: Spirit of Zanza is a guardian elixir.
	switch c.ElixirType {
	case 1:
		return proto.ConsumableType_ConsumableTypeGuardianElixir
	case 2:
		return proto.ConsumableType_ConsumableTypeBattleElixir
	}
	return c.SubClassId.ToProto()
}

// Whether an on-use spell lands on the user's pet.
func (c *Consumable) feedsAPet() bool {
	return slices.ContainsFunc(c.OnUseEffects(), func(e *proto.ItemEffect) bool {
		return slices.ContainsFunc(spelldata.Find(e.BuffId).Effects, func(se spelldata.Effect) bool {
			return se.Target[0] == dbcenums.TARGET_UNIT_PET
		})
	})
}

func (s ConsumableClass) ToProto() proto.ConsumableType {
	if val, ok := consumableClassToProto[s]; ok {
		return val
	}
	return proto.ConsumableType_ConsumableTypeUnknown
}

// A consumable's effects that restore a resource rather than grant a stat, which the sim wires up
// separately.
var consumableRestoreEffectTypes = map[SpellEffectType]bool{
	E_HEAL:     true,
	E_ENERGIZE: true,
}

func (consumable *Consumable) GetNonStatEffectIds() []int32 {
	var effectIds []int32

	slices.Sort(consumable.ItemEffects)
	for _, effectID := range consumable.ItemEffects {
		effect := GetItemEffect(effectID)
		if effect.ID != 0 {
			if spellEffects, ok := dbcInstance.SpellEffects[effect.SpellID]; ok {
				for _, spellEffect := range spellEffects {
					if consumableRestoreEffectTypes[spellEffect.EffectType] || spellEffect.EffectAura == A_PERIODIC_ENERGIZE || spellEffect.EffectAura == A_PERIODIC_HEAL {
						effectIds = append(effectIds, int32(spellEffect.ID))
					}
					// Aura effects triggered on use (e.g. Fel Mana Potion's spell damage
					// reduction) carry the stats the sim applies as a temporary aura.
					if spellEffect.EffectType == E_TRIGGER_SPELL {
						for _, subEffect := range dbcInstance.SpellEffects[spellEffect.EffectTriggerSpell] {
							if _, ok := subEffect.ParseStatEffect(false, 0); ok {
								effectIds = append(effectIds, int32(subEffect.ID))
							}
						}
					}
				}
			}
		}
	}
	slices.Sort(effectIds)
	return effectIds
}

// The stats the on-use spell grants. A seated Drink or Food restores only while the user sits, so it lists the
// buffs it triggers in its place. What any other spell triggers is left out: Fel Mana Potion's Fel Ache.
func (consumable *Consumable) GetStatModifiers() *stats.Stats {
	total := &stats.Stats{}
	for _, onUse := range consumable.OnUseEffects() {
		row := spelldata.Find(onUse.BuffId)
		spells := []*spelldata.Spell{row}
		if row.WhileSeated() {
			spells = shared.ConsumableSpells(row)[1:]
		}
		for _, spell := range spells {
			for _, spellEffect := range dbcInstance.SpellEffectsInOrder(int(spell.ID)) {
				if spellEffect.EffectType == E_TRIGGER_SPELL || spellEffect.EffectAura == A_PERIODIC_TRIGGER_SPELL {
					continue
				}
				if stat, ok := spellEffect.ParseStatEffect(spellEffect.Coefficient != 0, 0); ok {
					total.AddInplace(&stat)
				}
			}
		}
	}
	return total
}
