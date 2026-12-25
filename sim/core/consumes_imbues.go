package core

import (
	"fmt"
	"slices"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The imbues a spec names are the spells that put them on a weapon.
const (
	AdamantiteSharpeningStoneID int32 = 29453
	AdamantiteWeightstoneID     int32 = 34340
)

// The weapon types a sharpening stone fits, and those a weightstone fits.
var (
	SharpWeaponTypes = []proto.WeaponType{proto.WeaponType_WeaponTypeAxe, proto.WeaponType_WeaponTypeDagger, proto.WeaponType_WeaponTypePolearm, proto.WeaponType_WeaponTypeSword}
	BluntWeaponTypes = []proto.WeaponType{proto.WeaponType_WeaponTypeFist, proto.WeaponType_WeaponTypeMace, proto.WeaponType_WeaponTypeStaff}
	meleeWeaponTypes = slices.Concat(SharpWeaponTypes, BluntWeaponTypes)
)

// The enchants of the poisons, which the rogue builds.
const (
	InstantPoisonEnchantID int32 = 2641
	DeadlyPoisonEnchantID  int32 = 2643
	WoundPoisonEnchantID   int32 = 2644
)

// A stone, an oil or a poison on a weapon.
type temporaryEnchant struct {
	effectID int32
	name     string
	itemID   int32
	// The spell's SpellEquippedItems row.
	weaponTypes []proto.WeaponType

	stats stats.Stats
	// Equip spell 45793 names no weapon, so its damage counts for every weapon of the wearer, a druid's paws included.
	weaponDamage float64
	versusUndead stats.Stats
}

var temporaryEnchants = map[int32]temporaryEnchant{
	25123: {effectID: 2629, name: "Brilliant Mana Oil", itemID: 20748, weaponTypes: meleeWeaponTypes,
		stats: stats.Stats{stats.HealingPower: 25, stats.MP5: 12}},
	25122: {effectID: 2628, name: "Brilliant Wizard Oil", itemID: 20749, weaponTypes: meleeWeaponTypes,
		stats: stats.Stats{stats.SpellDamage: 36, stats.SpellCritRating: 14}},
	28017: {effectID: 2678, name: "Superior Wizard Oil", itemID: 22522, weaponTypes: meleeWeaponTypes,
		stats: stats.Stats{stats.SpellDamage: 42}},
	// Equip spell 28890: aura 180, BasePoints 59.
	28898: {effectID: 2685, name: "Blessed Wizard Oil", itemID: 23123, weaponTypes: meleeWeaponTypes,
		versusUndead: stats.Stats{stats.SpellDamage: 60}},
	// The Sharpening Stone's crit rating is for melee attacks alone, the Weightstone's counts for ranged attacks too.
	AdamantiteSharpeningStoneID: {effectID: 2713, name: "Adamantite Sharpening Stone", itemID: 23529, weaponTypes: SharpWeaponTypes,
		stats: stats.Stats{stats.MeleeCritRating: 14, stats.RangedCritPercent: -14 / PhysicalCritRatingPerCritPercent}, weaponDamage: 12},
	AdamantiteWeightstoneID: {effectID: 2955, name: "Adamantite Weightstone", itemID: 28421, weaponTypes: BluntWeaponTypes,
		stats: stats.Stats{stats.MeleeCritRating: 14}, weaponDamage: 12},
	// 100 as its tooltip, its enchantment "+100 Attack Power vs Undead" and the equip spell's name "Undead Slayer 100"
	// state it. That spell, 28893, carries BasePoints 107 (108 in game terms), which nothing else backs.
	28891: {effectID: 2684, name: "Consecrated Sharpening Stone", itemID: 23122, weaponTypes: meleeWeaponTypes,
		versusUndead: stats.Stats{stats.AttackPower: 100, stats.RangedAttackPower: 100}},
	26891: {effectID: InstantPoisonEnchantID, name: "Instant Poison VII", itemID: 21927, weaponTypes: meleeWeaponTypes},
	27186: {effectID: DeadlyPoisonEnchantID, name: "Deadly Poison VII", itemID: 22054, weaponTypes: meleeWeaponTypes},
	27188: {effectID: WoundPoisonEnchantID, name: "Wound Poison V", itemID: 22055, weaponTypes: meleeWeaponTypes},
}

// Puts the stones, oils and poisons the spec names on the weapons they fit, those of the item swap set by its own ids.
// Windfury Totem's enchant takes the main hand's place.
func (character *Character) applyTemporaryEnchants(partyBuffs *proto.PartyBuffs) {
	consumables := character.Consumables
	if partyBuffs.WindfuryTotem == proto.TristateEffect_TristateEffectMissing {
		character.applyTemporaryEnchant(proto.ItemSlot_ItemSlotMainHand, consumables.MhImbueId, consumables.SwapMhImbueId)
	}
	character.applyTemporaryEnchant(proto.ItemSlot_ItemSlotOffHand, consumables.OhImbueId, consumables.SwapOhImbueId)
}

func (character *Character) applyTemporaryEnchant(slot proto.ItemSlot, imbueID, swapImbueID int32) {
	swap := &character.ItemSwap
	worn := temporaryEnchantFor(imbueID, &character.Equipment[slot])
	character.Equipment[slot].TempEnchant = worn.effectID
	swap.originalEquip[slot].TempEnchant = worn.effectID

	swapped := temporaryEnchantFor(swapImbueID, &swap.swapEquip[slot])
	swap.unEquippedItems[slot].TempEnchant = swapped.effectID
	swap.swapEquip[slot].TempEnchant = swapped.effectID

	character.registerTemporaryEnchant(slot, imbueID, worn, true)
	if swapped.effectID != worn.effectID {
		character.registerTemporaryEnchant(slot, swapImbueID, swapped, false)
	}
}

// The enchant the imbue puts on the item, none where it does not fit.
func temporaryEnchantFor(imbueID int32, item *Item) temporaryEnchant {
	if enchant := temporaryEnchants[imbueID]; item.ID != 0 && slices.Contains(enchant.weaponTypes, item.WeaponType) {
		return enchant
	}
	return temporaryEnchant{}
}

// The enchant's effects on one hand, up while the weapon in that hand carries the enchant.
func (character *Character) registerTemporaryEnchant(slot proto.ItemSlot, imbueID int32, enchant temporaryEnchant, worn bool) {
	if enchant.stats == (stats.Stats{}) && enchant.versusUndead == (stats.Stats{}) {
		return
	}

	aura := character.RegisterAura(Aura{
		Label:      fmt.Sprintf("%s (%s)", enchant.name, Ternary(slot == proto.ItemSlot_ItemSlotMainHand, "Main Hand", "Off Hand")),
		ActionID:   ActionID{ItemID: enchant.itemID}.WithTag(Ternary[int32](slot == proto.ItemSlot_ItemSlotMainHand, 1, 2)),
		Duration:   NeverExpires,
		BuildPhase: Ternary(worn, CharacterBuildPhaseConsumes, CharacterBuildPhaseNone),
	})
	aura.AttachStatsBuff(enchant.stats)
	if enchant.weaponDamage != 0 {
		aura.ApplyOnGain(func(_ *Aura, _ *Simulation) { character.AddWeaponStoneDamage(enchant.weaponDamage) })
		aura.ApplyOnExpire(func(_ *Aura, _ *Simulation) { character.AddWeaponStoneDamage(-enchant.weaponDamage) })
	}
	if enchant.versusUndead != (stats.Stats{}) {
		aura.AttachMobTypeBonusStats(ActionID{SpellID: imbueID}, enchant.versusUndead, proto.MobType_MobTypeUndead)
	}

	if worn {
		MakePermanent(aura)
	}
	character.ItemSwap.RegisterEnchantProcWithSlots(enchant.effectID, aura, []proto.ItemSlot{slot})
}

// Flat damage a weapon stone gives every weapon. A weapon equipped later takes it over as it is set.
func (character *Character) AddWeaponStoneDamage(damage float64) {
	character.weaponStoneDamage += damage
	for _, weapon := range []*Weapon{character.AutoAttacks.MH(), character.AutoAttacks.OH(), character.AutoAttacks.Ranged()} {
		weapon.StoneDamage = character.weaponStoneDamage
	}
}

// Whether the temporary enchant's SpellEquippedItems masks take the item in this slot.
func (consumable Consumable) TakesItem(slot proto.ItemSlot, item *Item) bool {
	if item.ID == 0 {
		return false
	}
	return (consumable.WeaponSubclassMask == 0 || consumable.WeaponSubclassMask&item.WeaponSubclassBit() != 0) &&
		(consumable.WeaponInventoryTypeMask == 0 || consumable.WeaponInventoryTypeMask&invTypeBit(slot, item) != 0)
}
