package core

import (
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/wowsims/tbc/sim/core/itemfit"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
	"google.golang.org/protobuf/encoding/protojson"
)

var WITH_DB = false

var itemsByID = map[int32]Item{}
var gemsByID = map[int32]Gem{}
var randomSuffixesByID = map[int32]RandomSuffix{}
var enchantRowsByEffectID = map[int32][]Enchant{} // Every row with distinct slot rules per effect id, in load order.
var itemEffectRandPropPointsByIlvl = map[int32]ItemEffectRandPropPoints{}
var consumablesByID = map[int32]Consumable{}
var spellEffectsById = map[int32]*proto.SpellEffect{}

// These maps are written at request time by AddToDatabase while other requests are
// mid-flight, and a concurrent map read/write is an unrecoverable fatal error rather than
// a panic something can recover from. They are unexported so every access has to go
// through an accessor below that holds dbMu; do not export them.
var dbMu sync.RWMutex

// The only bulk scan of the item map - everything else looks items up by ID. Runs fn for
// every item that belongs to a set, under the read lock, stopping early if fn returns false.
func forEachSetItem(fn func(item Item) bool) {
	dbMu.RLock()
	defer dbMu.RUnlock()
	for _, item := range itemsByID {
		if item.SetName == "" {
			continue
		}
		if !fn(item) {
			return
		}
	}
}

func AddToDatabase(newDB *proto.SimDatabase) {
	addToDatabase(newDB)
}

func addToDatabase(newDB *proto.SimDatabase) {
	dbMu.Lock()
	defer dbMu.Unlock()

	for _, v := range newDB.Items {
		if _, ok := itemsByID[v.Id]; !ok {
			itemsByID[v.Id] = ItemFromProto(v)
		}
	}

	for _, v := range newDB.RandomSuffixes {
		if _, ok := randomSuffixesByID[v.Id]; !ok {
			randomSuffixesByID[v.Id] = RandomSuffixFromProto(v)
		}
	}

	for _, v := range newDB.Enchants {
		enchant := EnchantFromProto(v)
		if !slices.ContainsFunc(enchantRowsByEffectID[v.EffectId], enchant.sameSlotRules) {
			enchantRowsByEffectID[v.EffectId] = append(enchantRowsByEffectID[v.EffectId], enchant)
		}
	}

	for _, v := range newDB.Gems {
		if _, ok := gemsByID[v.Id]; !ok {
			gemsByID[v.Id] = GemFromProto(v)
		}
	}

	for _, v := range newDB.ItemEffectRandPropPoints {
		if _, ok := itemEffectRandPropPointsByIlvl[v.Ilvl]; !ok {
			itemEffectRandPropPointsByIlvl[v.Ilvl] = ItemEffectRandPropPointsFromProto(v)
		}
	}
	for _, v := range newDB.Consumables {
		if _, ok := consumablesByID[v.Id]; !ok {
			consumablesByID[v.Id] = ConsumableFromProto(v)
		}
	}
	for _, v := range newDB.SpellEffects {
		if _, ok := spellEffectsById[v.Id]; !ok {
			spellEffectsById[v.Id] = v
		}
	}
}

type ItemEffectRandPropPoints struct {
	Ilvl           int32
	RandPropPoints int32
}

// ItemEffectRandPropPointsFromProto converts a protobuf ItemEffectRandPropPoints to a Go ItemEffectRandPropPoints
func ItemEffectRandPropPointsFromProto(ieRpp *proto.ItemEffectRandPropPoints) ItemEffectRandPropPoints {
	return ItemEffectRandPropPoints{
		Ilvl:           ieRpp.GetIlvl(),
		RandPropPoints: ieRpp.GetRandPropPoints(),
	}
}

// ItemEffectRandPropPointsToProto converts a Go ItemEffectRandPropPoints to a protobuf ItemEffectRandPropPoints
func ItemEffectRandPropPointsToProto(ieRpp ItemEffectRandPropPoints) *proto.ItemEffectRandPropPoints {
	return &proto.ItemEffectRandPropPoints{
		Ilvl:           ieRpp.Ilvl,
		RandPropPoints: ieRpp.RandPropPoints,
	}
}

type Consumable struct {
	Id                       int32
	Type                     proto.ConsumableType
	Stats                    stats.Stats
	BuffsMainStat            bool
	Name                     string
	BuffDuration             time.Duration
	CooldownDuration         time.Duration
	CategoryCooldownDuration time.Duration
	CategoryId               int32
	EffectIds                []int32

	ItemEffects             []*proto.ItemEffect
	RaceAllowlist           []proto.Race
	RequiredProfession      proto.Profession
	WeaponSubclassMask      int32
	WeaponInventoryTypeMask int32
	TemporaryEnchant        *TemporaryEnchant
	GroupKey                string
}

// The enchant a stone, an oil or a poison puts on a weapon for a time.
type TemporaryEnchant struct {
	EffectID     int32
	WeaponDamage float64 // Counts for every weapon of the wearer, not only the enchanted one.
}

// The spell each on-use row of the item casts, with the item's cooldown and category for it.
func (consumable Consumable) OnUseEffects() []*proto.ItemEffect {
	return FilterSlice(consumable.ItemEffects, func(e *proto.ItemEffect) bool { return e.GetOnUse() != nil })
}

func (consumable Consumable) OnUse() *proto.ItemEffect {
	effects := consumable.OnUseEffects()
	if len(effects) == 0 {
		panic(fmt.Sprintf("consumable %d (%s) states no on-use spell", consumable.Id, consumable.Name))
	}
	return effects[0]
}

func ConsumableFromProto(consumable *proto.Consumable) Consumable {
	var temporaryEnchant *TemporaryEnchant
	if enchant := consumable.TemporaryEnchant; enchant != nil {
		temporaryEnchant = &TemporaryEnchant{EffectID: enchant.EffectId, WeaponDamage: enchant.WeaponDamage}
	}
	return Consumable{
		Id:                       consumable.Id,
		Type:                     consumable.Type,
		Stats:                    stats.FromProtoArray(consumable.Stats),
		BuffsMainStat:            consumable.BuffsMainStat,
		Name:                     consumable.Name,
		BuffDuration:             time.Second * time.Duration(consumable.BuffDuration),
		CooldownDuration:         time.Second * time.Duration(consumable.CooldownDuration),
		CategoryCooldownDuration: time.Second * time.Duration(consumable.CategoryCooldownDuration),
		CategoryId:               consumable.CategoryId,
		EffectIds:                consumable.EffectIds,
		ItemEffects:              consumable.ItemEffects,
		RaceAllowlist:            consumable.RaceAllowlist,
		RequiredProfession:       consumable.RequiredProfession,
		WeaponSubclassMask:       consumable.WeaponSubclassMask,
		WeaponInventoryTypeMask:  consumable.WeaponInventoryTypeMask,
		TemporaryEnchant:         temporaryEnchant,
		GroupKey:                 consumable.GroupKey,
	}
}

type Item struct {
	ID        int32
	Type      proto.ItemType
	ArmorType proto.ArmorType
	// Weapon Stats
	WeaponType       proto.WeaponType
	HandType         proto.HandType
	RangedWeaponType proto.RangedWeaponType
	WeaponDamageMin  float64
	WeaponDamageMax  float64
	SwingSpeed       float64
	QualityModifier  float64 // Per-item offset to weapon "average damage"; negative for caster weapons.

	Name          string
	Stats         stats.Stats // Stats applied to wearer
	Quality       proto.ItemQuality
	Unique        bool
	LimitCategory int32
	SetName       string // Empty string if not part of a set.
	SetID         int32  // 0 if not part of a set.

	ClassAllowlist []proto.Class

	GemSockets  []proto.GemColor
	SocketBonus stats.Stats

	// Modified for each instance of the item.
	RandomSuffix RandomSuffix
	Gems         []Gem
	Enchant      Enchant

	//Internal use
	TempEnchant    int32 // The stone, oil or poison.
	WeaponImbue    int32 // The shaman's imbue.
	ScalingOptions map[int32]*proto.ScalingItemProperties
	RandPropPoints int32
	ItemEffects    []*proto.ItemEffect
}

// Matches the stone, oil or poison on the item or its shaman imbue.
func (item *Item) HasTempEnchant(effectID int32) bool {
	return item.TempEnchant == effectID || item.WeaponImbue == effectID
}

func ItemFromProto(pData *proto.SimItem) Item {
	return Item{
		ID:               pData.Id,
		Name:             pData.Name,
		Type:             pData.Type,
		ArmorType:        pData.ArmorType,
		WeaponType:       pData.WeaponType,
		HandType:         pData.HandType,
		RangedWeaponType: pData.RangedWeaponType,
		SwingSpeed:       pData.WeaponSpeed,
		QualityModifier:  pData.QualityModifier,
		GemSockets:       pData.GemSockets,
		SocketBonus:      stats.FromProtoArray(pData.SocketBonus),
		Unique:           pData.Unique,
		LimitCategory:    pData.LimitCategory,
		SetName:          pData.SetName,
		SetID:            pData.SetId,
		ClassAllowlist:   pData.ClassAllowlist,
		ScalingOptions:   pData.ScalingOptions,
		ItemEffects:      pData.ItemEffects,
	}
}

func (item *Item) isRelic() bool {
	switch item.RangedWeaponType {
	case proto.RangedWeaponType_RangedWeaponTypeIdol, proto.RangedWeaponType_RangedWeaponTypeLibram,
		proto.RangedWeaponType_RangedWeaponTypeTotem, proto.RangedWeaponType_RangedWeaponTypeSigil:
		return true
	}
	return false
}

// Whether the class can use the item. Most relics state no class allowlist, and the effects of some panic on another
// class.
func (item *Item) UsableBy(class proto.Class) bool {
	if item.isRelic() && !slices.Contains(ClassRangedWeaponTypeCapabilities[class], item.RangedWeaponType) {
		return false
	}
	return len(item.ClassAllowlist) == 0 || slices.Contains(item.ClassAllowlist, class)
}

func (item *Item) ToItemSpecProto() *proto.ItemSpec {
	itemSpec := &proto.ItemSpec{
		Id:           item.ID,
		RandomSuffix: item.RandomSuffix.ID,
		Enchant:      item.Enchant.EffectID,
		Gems:         MapSlice(item.Gems, func(gem Gem) int32 { return gem.ID }),
		MetaGemDisabled: slices.ContainsFunc(item.Gems, func(gem Gem) bool {
			return gem.Disabled && gem.Color == proto.GemColor_GemColorMeta
		}),
	}

	return itemSpec
}

type RandomSuffix struct {
	ID    int32
	Name  string
	Stats stats.Stats
}

func RandomSuffixFromProto(pData *proto.ItemRandomSuffix) RandomSuffix {
	return RandomSuffix{
		ID:    pData.Id,
		Name:  pData.Name,
		Stats: stats.FromProtoArray(pData.Stats),
	}
}

type Enchant struct {
	EffectID       int32 // Used by UI to apply effect to tooltip
	Stats          stats.Stats
	WeaponDamage   float64 // Flat damage on the enchanted weapon's minimum and maximum
	EnchantEffects []*proto.ItemEffect
	Name           string         // Only needed for unit tests
	Type           proto.ItemType // Only needed for unit tests
	EnchantType    proto.EnchantType
	ExtraTypes     []proto.ItemType
}

func EnchantFromProto(pData *proto.SimEnchant) Enchant {
	return Enchant{
		EffectID:       pData.EffectId,
		Stats:          stats.FromProtoArray(pData.Stats),
		WeaponDamage:   pData.WeaponDamage,
		EnchantEffects: pData.EnchantEffects,
		Name:           pData.Name,
		Type:           pData.Type,
		EnchantType:    pData.EnchantType,
		ExtraTypes:     append([]proto.ItemType(nil), pData.ExtraTypes...),
	}
}

type Gem struct {
	ID    int32
	Name  string
	Stats stats.Stats
	Color proto.GemColor
	// Unique-Equipped: only one can be worn at a time.
	Unique bool
	// Set per equipped instance, not from the DB: a meta gem whose requirements are not met stays
	// socketed (so the item's socket bonus still applies) but grants no stats and no effect.
	Disabled bool
}

func GemFromProto(pData *proto.SimGem) Gem {
	return Gem{
		ID:     pData.Id,
		Name:   pData.Name,
		Stats:  stats.FromProtoArray(pData.Stats),
		Color:  pData.Color,
		Unique: pData.Unique,
	}
}

type ItemSpec struct {
	ID              int32
	RandomSuffix    int32
	Enchant         int32
	Gems            []int32
	MetaGemDisabled bool
}

type Equipment [NumItemSlots]Item

func (equipment *Equipment) MainHand() *Item {
	return &equipment[proto.ItemSlot_ItemSlotMainHand]
}

func (equipment *Equipment) OffHand() *Item {
	return &equipment[proto.ItemSlot_ItemSlotOffHand]
}

func (equipment *Equipment) Ranged() *Item {
	return &equipment[proto.ItemSlot_ItemSlotRanged]
}

func (equipment *Equipment) Head() *Item {
	return &equipment[proto.ItemSlot_ItemSlotHead]
}

func (equipment *Equipment) Neck() *Item {
	return &equipment[proto.ItemSlot_ItemSlotNeck]
}

func (equipment *Equipment) Shoulder() *Item {
	return &equipment[proto.ItemSlot_ItemSlotShoulder]
}

func (equipment *Equipment) Back() *Item {
	return &equipment[proto.ItemSlot_ItemSlotBack]
}

func (equipment *Equipment) Chest() *Item {
	return &equipment[proto.ItemSlot_ItemSlotChest]
}

func (equipment *Equipment) Wrist() *Item {
	return &equipment[proto.ItemSlot_ItemSlotWrist]
}

func (equipment *Equipment) Hands() *Item {
	return &equipment[proto.ItemSlot_ItemSlotHands]
}

func (equipment *Equipment) Waist() *Item {
	return &equipment[proto.ItemSlot_ItemSlotWaist]
}

func (equipment *Equipment) Legs() *Item {
	return &equipment[proto.ItemSlot_ItemSlotLegs]
}

func (equipment *Equipment) Feet() *Item {
	return &equipment[proto.ItemSlot_ItemSlotFeet]
}

func (equipment *Equipment) Trinket1() *Item {
	return &equipment[proto.ItemSlot_ItemSlotTrinket1]
}

func (equipment *Equipment) Trinket2() *Item {
	return &equipment[proto.ItemSlot_ItemSlotTrinket2]
}

func (equipment *Equipment) Finger1() *Item {
	return &equipment[proto.ItemSlot_ItemSlotFinger1]
}

func (equipment *Equipment) Finger2() *Item {
	return &equipment[proto.ItemSlot_ItemSlotFinger2]
}

func (equipment *Equipment) GetItemBySlot(slot proto.ItemSlot) *Item {
	if (slot < 0) || (slot >= NumItemSlots) {
		panic(fmt.Sprintf("%d is an invalid item slot index!", slot))
	}

	return &equipment[slot]
}

func (equipment *Equipment) EquipItem(item Item) {
	if item.Type == proto.ItemType_ItemTypeFinger {
		if equipment.Finger1().ID == 0 {
			*equipment.Finger1() = item
		} else {
			*equipment.Finger2() = item
		}
	} else if item.Type == proto.ItemType_ItemTypeTrinket {
		if equipment.Trinket1().ID == 0 {
			*equipment.Trinket1() = item
		} else {
			*equipment.Trinket2() = item
		}
	} else if item.Type == proto.ItemType_ItemTypeWeapon {
		if item.WeaponType == proto.WeaponType_WeaponTypeShield && equipment.MainHand().HandType != proto.HandType_HandTypeTwoHand {
			*equipment.OffHand() = item
		} else if item.HandType == proto.HandType_HandTypeMainHand || item.HandType == proto.HandType_HandTypeUnknown {
			*equipment.MainHand() = item
		} else if item.HandType == proto.HandType_HandTypeOffHand {
			*equipment.OffHand() = item
		} else if item.HandType == proto.HandType_HandTypeOneHand || item.HandType == proto.HandType_HandTypeTwoHand {
			if equipment.MainHand().ID == 0 {
				*equipment.MainHand() = item
			} else if equipment.OffHand().ID == 0 {
				*equipment.OffHand() = item
			}
		}
	} else {
		equipment[ItemTypeToSlot(item.Type)] = item
	}
}

func (equipment *Equipment) EquipEnchant(enchant Enchant) {
	// Some shield enchants parse as ItemTypeUnknown, so default those to
	// the OH slot to ensure they still get tested.
	if enchant.Type == proto.ItemType_ItemTypeUnknown {
		equipment.OffHand().Enchant = enchant
	} else {
		equipment[ItemTypeToSlot(enchant.Type)].Enchant = enchant
	}
}

func (equipment *Equipment) containsEnchantInSlot(effectID int32, slot proto.ItemSlot) bool {
	return (equipment[slot].Enchant.EffectID == effectID) || equipment[slot].HasTempEnchant(effectID)
}

func (equipment *Equipment) containsEnchantInSlots(effectID int32, possibleSlots []proto.ItemSlot) bool {
	return slices.ContainsFunc(possibleSlots, func(slot proto.ItemSlot) bool {
		return equipment.containsEnchantInSlot(effectID, slot)
	})
}

func (equipment *Equipment) containsItemInSlots(itemID int32, possibleSlots []proto.ItemSlot) bool {
	return slices.ContainsFunc(possibleSlots, func(slot proto.ItemSlot) bool {
		return equipment[slot].ID == itemID
	})
}

func (equipment *Equipment) containsGemInSlot(itemID int32, slot proto.ItemSlot) bool {
	return slices.ContainsFunc(equipment[slot].Gems, func(gem Gem) bool {
		return gem.ID == itemID
	})
}

func GetEnchantByEffectID(effectID int32) *Enchant {
	dbMu.RLock()
	rows := enchantRowsByEffectID[effectID]
	dbMu.RUnlock()
	if len(rows) == 0 {
		return nil
	}
	enchant := rows[0]
	return &enchant
}

// The first row under effectID that fits item.
func FittingEnchantRow(effectID int32, item Item) (Enchant, bool) {
	dbMu.RLock()
	defer dbMu.RUnlock()
	return fittingEnchantRow(effectID, item)
}

// The game files carry several rows under some effect ids (2564 is 15 agility on gloves and on a weapon), differing in the
// items they fit. Takes no lock: it runs under the read lock in FittingEnchantRow and NewItem.
func fittingEnchantRow(effectID int32, item Item) (Enchant, bool) {
	for _, row := range enchantRowsByEffectID[effectID] {
		if itemfit.EnchantFits(row.fit(), item.fit()) {
			return row, true
		}
	}
	return Enchant{}, false
}

func EnchantAppliesToItem(effectID int32, item Item) bool {
	_, ok := FittingEnchantRow(effectID, item)
	return ok
}

func (enchant Enchant) fit() itemfit.Enchant {
	return itemfit.Enchant{Type: enchant.Type, EnchantType: enchant.EnchantType, ExtraTypes: enchant.ExtraTypes}
}

func (item Item) fit() itemfit.Item {
	return itemfit.Item{Type: item.Type, HandType: item.HandType, WeaponType: item.WeaponType, RangedType: item.RangedWeaponType}
}

func (enchant Enchant) sameSlotRules(other Enchant) bool {
	return enchant.Type == other.Type && enchant.EnchantType == other.EnchantType && slices.Equal(enchant.ExtraTypes, other.ExtraTypes)
}

func GetGemByID(id int32) (Gem, bool) {
	dbMu.RLock()
	gem, ok := gemsByID[id]
	dbMu.RUnlock()
	return gem, ok
}

func GetConsumableByID(id int32) Consumable {
	dbMu.RLock()
	c := consumablesByID[id]
	dbMu.RUnlock()
	return c
}

func GetSpellEffectByID(id int32) *proto.SpellEffect {
	dbMu.RLock()
	e := spellEffectsById[id]
	dbMu.RUnlock()
	return e
}

func GetItemEffectRandPropPointsByIlvl(ilvl int32) *ItemEffectRandPropPoints {
	dbMu.RLock()
	p, ok := itemEffectRandPropPointsByIlvl[ilvl]
	dbMu.RUnlock()
	if !ok {
		return nil
	}
	return &p
}

func (equipment *Equipment) ToEquipmentSpecProto() *proto.EquipmentSpec {
	return &proto.EquipmentSpec{
		Items: MapSlice(equipment[:], func(item Item) *proto.ItemSpec {
			return item.ToItemSpecProto()
		}),
	}
}

// Structs used for looking up items/gems/enchants
type EquipmentSpec [NumItemSlots]ItemSpec

func ProtoToEquipmentSpec(es *proto.EquipmentSpec) EquipmentSpec {
	var coreEquip EquipmentSpec
	for i, item := range es.Items {
		coreEquip[i] = ItemSpec{
			ID:              item.Id,
			RandomSuffix:    item.RandomSuffix,
			Enchant:         item.Enchant,
			Gems:            item.Gems,
			MetaGemDisabled: item.MetaGemDisabled,
		}
	}
	return coreEquip
}

func NewItem(itemSpec ItemSpec) Item {
	// AddToDatabase writes these maps while other requests are mid-flight, so every
	// lookup below has to be under the lock. Held across the whole function rather
	// than reacquired per lookup; nothing in here takes dbMu again.
	dbMu.RLock()
	defer dbMu.RUnlock()

	item := Item{}
	if foundItem, ok := itemsByID[itemSpec.ID]; ok {
		item = foundItem
	} else {
		panic(fmt.Sprintf("No item with id: %d", itemSpec.ID))
	}

	scalingOptions := item.ScalingOptions[0]
	item.Stats = stats.FromProtoMap(scalingOptions.Stats)

	item.WeaponDamageMax = scalingOptions.WeaponDamageMax
	item.WeaponDamageMin = scalingOptions.WeaponDamageMin
	item.RandPropPoints = scalingOptions.RandPropPoints

	if itemSpec.RandomSuffix != 0 {
		if randomSuffix, ok := randomSuffixesByID[itemSpec.RandomSuffix]; ok {
			item.RandomSuffix = randomSuffix
		} else {
			panic(fmt.Sprintf("No random suffix with id: %d", itemSpec.RandomSuffix))
		}
	}

	if itemSpec.Enchant != 0 {
		if rows := enchantRowsByEffectID[itemSpec.Enchant]; len(rows) == 1 {
			item.Enchant = rows[0]
		} else if enchant, ok := fittingEnchantRow(itemSpec.Enchant, item); ok {
			item.Enchant = enchant
		} else if len(rows) > 0 {
			item.Enchant = rows[0]
		}
		// else {
		// 	panic(fmt.Sprintf("No enchant with id: %d", itemSpec.Enchant))
		// }
	}

	if len(itemSpec.Gems) > 0 {
		// Need to do this to account for possible extra gem sockets.
		numGems := max(len(itemSpec.Gems), len(item.GemSockets))

		item.Gems = make([]Gem, numGems)
		for gemIdx, gemID := range itemSpec.Gems {
			if gem, ok := gemsByID[gemID]; ok {
				gem.Disabled = itemSpec.MetaGemDisabled && gem.Color == proto.GemColor_GemColorMeta
				item.Gems[gemIdx] = gem
			} else {
				if gemID != 0 {
					panic(fmt.Sprintf("When parsing item %d, socket %d had gem with id: %d\nThis gem is not in the database.", itemSpec.ID, gemIdx, gemID))
				}
			}
		}
	}
	return item
}

func NewEquipmentSet(equipSpec EquipmentSpec) Equipment {
	equipment := Equipment{}
	for _, itemSpec := range equipSpec {
		if itemSpec.ID != 0 {
			equipment.EquipItem(NewItem(itemSpec))
		}
	}

	return equipment
}

func ProtoToEquipment(es *proto.EquipmentSpec) Equipment {
	return NewEquipmentSet(ProtoToEquipmentSpec(es))
}

// Like ItemSpec, but uses names for reference instead of ID.
type ItemStringSpec struct {
	Name    string
	Enchant string
	Gems    []string
}

func EquipmentSpecFromJsonString(jsonString string) *proto.EquipmentSpec {
	es := &proto.EquipmentSpec{}

	data := []byte(jsonString)
	if err := protojson.Unmarshal(data, es); err != nil {
		panic(err)
	}
	return es
}

func ItemSwapFromJsonString(jsonString string) *proto.ItemSwap {
	is := &proto.ItemSwap{}

	data := []byte(jsonString)
	if err := protojson.Unmarshal(data, is); err != nil {
		panic(err)
	}
	return is
}

func (equipment *Equipment) Stats(spec proto.Spec) stats.Stats {
	equipStats := stats.Stats{}

	for _, item := range equipment {
		equipStats = equipStats.Add(ItemEquipmentBaseStats(item))
		equipStats = equipStats.Add(ItemEquipmentGemAndEnchantStats(item))
	}

	return equipStats
}

func (equipment *Equipment) enchantStats() stats.Stats {
	enchantStats := stats.Stats{}
	for _, item := range equipment {
		enchantStats = enchantStats.Add(item.Enchant.Stats)
	}
	return enchantStats
}

// Returns the base stats on the equipment. That is all stats without Gems / Enchants
func ItemEquipmentBaseStats(item Item) stats.Stats {
	equipStats := stats.Stats{}

	if item.ID == 0 {
		return equipStats
	}

	equipStats = equipStats.Add(item.Stats)

	// Random suffix stats can be Reforged, so apply those prior to any Reforges
	rawSuffixStats := item.RandomSuffix.Stats
	equipStats = equipStats.Add(rawSuffixStats.Multiply(float64(item.RandPropPoints) / 10000.).Floor())

	return equipStats
}

func ItemEquipmentGemAndEnchantStats(item Item) stats.Stats {
	if item.ID == 0 {
		return stats.Stats{}
	}

	equipStats := stats.Stats{}
	equipStats = equipStats.Add(item.Enchant.Stats)

	for _, gem := range item.Gems {
		// A disabled meta gem keeps its color below so the socket bonus still matches.
		if gem.Disabled {
			continue
		}

		equipStats = equipStats.Add(gem.Stats)
	}

	// Check socket bonus
	if len(item.GemSockets) > 0 && len(item.Gems) >= len(item.GemSockets) {
		allMatch := true
		for gemIndex, socketColor := range item.GemSockets {
			if !ColorIntersects(socketColor, item.Gems[gemIndex].Color) {
				allMatch = false
				break
			}
		}

		if allMatch {
			equipStats = equipStats.Add(item.SocketBonus)
		}
	}

	return equipStats
}

func GetItemByID(id int32) *Item {
	dbMu.RLock()
	item, ok := itemsByID[id]
	dbMu.RUnlock()
	if !ok {
		return nil
	}
	return &item
}

func ItemTypeToSlot(it proto.ItemType) proto.ItemSlot {
	switch it {
	case proto.ItemType_ItemTypeHead:
		return proto.ItemSlot_ItemSlotHead
	case proto.ItemType_ItemTypeNeck:
		return proto.ItemSlot_ItemSlotNeck
	case proto.ItemType_ItemTypeShoulder:
		return proto.ItemSlot_ItemSlotShoulder
	case proto.ItemType_ItemTypeBack:
		return proto.ItemSlot_ItemSlotBack
	case proto.ItemType_ItemTypeChest:
		return proto.ItemSlot_ItemSlotChest
	case proto.ItemType_ItemTypeWrist:
		return proto.ItemSlot_ItemSlotWrist
	case proto.ItemType_ItemTypeHands:
		return proto.ItemSlot_ItemSlotHands
	case proto.ItemType_ItemTypeWaist:
		return proto.ItemSlot_ItemSlotWaist
	case proto.ItemType_ItemTypeLegs:
		return proto.ItemSlot_ItemSlotLegs
	case proto.ItemType_ItemTypeFeet:
		return proto.ItemSlot_ItemSlotFeet
	case proto.ItemType_ItemTypeFinger:
		return proto.ItemSlot_ItemSlotFinger1
	case proto.ItemType_ItemTypeTrinket:
		return proto.ItemSlot_ItemSlotTrinket1
	case proto.ItemType_ItemTypeWeapon:
		return proto.ItemSlot_ItemSlotMainHand
	case proto.ItemType_ItemTypeRanged:
		return proto.ItemSlot_ItemSlotRanged
	}

	return 255
}

// See getEligibleItemSlots in proto_utils/utils.ts.
var ItemTypeToSlotsMap = map[proto.ItemType][]proto.ItemSlot{
	proto.ItemType_ItemTypeHead:     {proto.ItemSlot_ItemSlotHead},
	proto.ItemType_ItemTypeNeck:     {proto.ItemSlot_ItemSlotNeck},
	proto.ItemType_ItemTypeShoulder: {proto.ItemSlot_ItemSlotShoulder},
	proto.ItemType_ItemTypeBack:     {proto.ItemSlot_ItemSlotBack},
	proto.ItemType_ItemTypeChest:    {proto.ItemSlot_ItemSlotChest},
	proto.ItemType_ItemTypeWrist:    {proto.ItemSlot_ItemSlotWrist},
	proto.ItemType_ItemTypeHands:    {proto.ItemSlot_ItemSlotHands},
	proto.ItemType_ItemTypeWaist:    {proto.ItemSlot_ItemSlotWaist},
	proto.ItemType_ItemTypeLegs:     {proto.ItemSlot_ItemSlotLegs},
	proto.ItemType_ItemTypeFeet:     {proto.ItemSlot_ItemSlotFeet},
	proto.ItemType_ItemTypeFinger:   {proto.ItemSlot_ItemSlotFinger1, proto.ItemSlot_ItemSlotFinger2},
	proto.ItemType_ItemTypeTrinket:  {proto.ItemSlot_ItemSlotTrinket1, proto.ItemSlot_ItemSlotTrinket2},
	proto.ItemType_ItemTypeRanged:   {proto.ItemSlot_ItemSlotRanged},
	// ItemType_ItemTypeWeapon is excluded intentionally - the slot cannot be decided based on type alone for weapons.
}

// EligibleSlotsForItem returns the item slots an item can occupy.
func EligibleSlotsForItem(item *Item) []proto.ItemSlot {
	if item == nil {
		return nil
	}
	if slots, ok := ItemTypeToSlotsMap[item.Type]; ok {
		return slots
	}

	if item.Type == proto.ItemType_ItemTypeWeapon {
		switch item.HandType {
		case proto.HandType_HandTypeTwoHand, proto.HandType_HandTypeMainHand:
			return []proto.ItemSlot{proto.ItemSlot_ItemSlotMainHand}
		case proto.HandType_HandTypeOffHand:
			return []proto.ItemSlot{proto.ItemSlot_ItemSlotOffHand}
		case proto.HandType_HandTypeOneHand:
			return []proto.ItemSlot{proto.ItemSlot_ItemSlotMainHand, proto.ItemSlot_ItemSlotOffHand}
		}
	}

	return nil
}

// GemEligibleForSocket reports whether a gem may be placed in a socket of the given color
// (a meta socket takes only meta gems, and a meta gem fits nowhere else).
func GemEligibleForSocket(gemColor proto.GemColor, socketColor proto.GemColor) bool {
	if socketColor == proto.GemColor_GemColorMeta {
		return gemColor == proto.GemColor_GemColorMeta
	}
	return gemColor != proto.GemColor_GemColorMeta
}

// GemMatchesSocket reports whether a gem's color counts as a match for the socket's color (for
// the purpose of earning the item's socket bonus).
func GemMatchesSocket(gemColor proto.GemColor, socketColor proto.GemColor) bool {
	if gemColor == socketColor {
		return true
	}
	switch socketColor {
	case proto.GemColor_GemColorBlue:
		return gemColor == proto.GemColor_GemColorPurple || gemColor == proto.GemColor_GemColorGreen || gemColor == proto.GemColor_GemColorPrismatic
	case proto.GemColor_GemColorRed:
		return gemColor == proto.GemColor_GemColorPurple || gemColor == proto.GemColor_GemColorOrange || gemColor == proto.GemColor_GemColorPrismatic
	case proto.GemColor_GemColorYellow:
		return gemColor == proto.GemColor_GemColorOrange || gemColor == proto.GemColor_GemColorGreen || gemColor == proto.GemColor_GemColorPrismatic
	case proto.GemColor_GemColorPrismatic:
		return gemColor == proto.GemColor_GemColorRed || gemColor == proto.GemColor_GemColorOrange || gemColor == proto.GemColor_GemColorYellow || gemColor == proto.GemColor_GemColorGreen || gemColor == proto.GemColor_GemColorBlue || gemColor == proto.GemColor_GemColorPurple
	default:
		return false
	}
}

func ColorIntersects(g proto.GemColor, o proto.GemColor) bool {
	if g == o {
		return true
	}
	if g == proto.GemColor_GemColorPrismatic || o == proto.GemColor_GemColorPrismatic {
		return true
	}
	if g == proto.GemColor_GemColorMeta {
		return o == proto.GemColor_GemColorMeta
	}
	if g == proto.GemColor_GemColorRed {
		return o == proto.GemColor_GemColorOrange || o == proto.GemColor_GemColorPurple
	}
	if g == proto.GemColor_GemColorBlue {
		return o == proto.GemColor_GemColorGreen || o == proto.GemColor_GemColorPurple
	}
	if g == proto.GemColor_GemColorYellow {
		return o == proto.GemColor_GemColorGreen || o == proto.GemColor_GemColorOrange
	}
	if g == proto.GemColor_GemColorOrange {
		return o == proto.GemColor_GemColorYellow || o == proto.GemColor_GemColorRed
	}
	if g == proto.GemColor_GemColorGreen {
		return o == proto.GemColor_GemColorYellow || o == proto.GemColor_GemColorBlue
	}
	if g == proto.GemColor_GemColorPurple {
		return o == proto.GemColor_GemColorBlue || o == proto.GemColor_GemColorRed
	}

	return false // dunno what else could be.
}
