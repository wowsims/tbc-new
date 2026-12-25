package database

import (
	"fmt"
	"slices"
	"strings"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// The shape a consumable's on-use spell is built in, each of which names the builder it needs.
type ConsumableKind string

const (
	ConsumableDamage           ConsumableKind = "damage"
	ConsumableHeal             ConsumableKind = "heal"
	ConsumableEnergize         ConsumableKind = "energize"
	ConsumableStatAura         ConsumableKind = "stat aura"
	ConsumableTemporaryEnchant ConsumableKind = "temporary enchant"
	ConsumableAbsorb           ConsumableKind = "absorb"
)

var ConsumableKinds = []ConsumableKind{
	ConsumableDamage, ConsumableHeal, ConsumableEnergize, ConsumableStatAura, ConsumableTemporaryEnchant, ConsumableAbsorb,
}

type ConsumableRouting struct {
	ItemID  int
	SpellID int32
	// Empty when no shape fits the spell.
	Kind        ConsumableKind
	Unsupported []string
}

func (r *ConsumableRouting) Supported() bool {
	return r.Kind != "" && len(r.Unsupported) == 0
}

func (r *ConsumableRouting) Reason() string {
	return strings.Join(r.Unsupported, "; ")
}

// The consumables the catalogue takes by id, whatever ConsumableItemFilter says: those
// ConsumableAllowList names, such as Demonic Rune, a Trade Goods item.
func catalogueConsumableIDs() []int32 {
	return slices.Clone(ConsumableAllowList)
}

// Whether the catalogue's consumable goes into db.json: its spell routes to a shape, or
// ConsumableAllowList or ClassBuiltImbues names it. KeepConsumable runs after.
func ShipsConsumable(routing *ConsumableRouting) bool {
	id := int32(routing.ItemID)
	_, classBuilt := ClassBuiltImbues[id]
	return routing.Supported() || classBuilt || slices.Contains(ConsumableAllowList, id)
}

// The catalogue's consumable as db.json carries it, typed an explosive where IsExplosive says so, with
// its exclusive group, the races and the item cooldown the game files do not state, and what it grants
// against some creature types alone.
func ShippedConsumable(c *dbc.Consumable, routing *ConsumableRouting) *proto.Consumable {
	consumable := c.ToProto()
	consumable.Damages = routing.Kind == ConsumableDamage || slices.Contains(ConsumablesWithADamageProc, consumable.Id)
	if IsExplosive(c, routing) {
		consumable.Type = proto.ConsumableType_ConsumableTypeExplosive
	}
	if races, ok := ConsumableRaces[consumable.Id]; ok {
		consumable.RaceAllowlist = races
	}
	if cooldownMs, ok := ConsumableCooldowns[consumable.Id]; ok {
		consumable.ItemEffects[0].GetOnUse().CooldownMs = cooldownMs
		consumable.CooldownDuration = cooldownMs / 1000
	}
	consumable.AnyLevel = slices.Contains(ConsumablesAtAnyLevel, consumable.Id)
	consumable.MobTypeStats = consumableMobTypeStats(c)
	setConsumableGroup(consumable)
	return consumable
}

// Whether the catalogue's consumable is an explosive, which the explosive picker offers and the
// explosives builder runs: its on-use shares the explosives' category, as the drums' does, and its spell
// routes as damage.
func IsExplosive(c *dbc.Consumable, routing *ConsumableRouting) bool {
	return routing.Kind == ConsumableDamage && c.SharesExplosivesCategory()
}

// Whether a consumable in db.json survives the global filters. ConsumableAllowList keeps it,
// ConsumableDenyList drops it, and so does a test or QA name.
func KeepConsumable(consumable *proto.Consumable) bool {
	if slices.Contains(ConsumableAllowList, consumable.Id) {
		return true
	}
	if slices.Contains(ConsumableDenyList, consumable.Id) {
		return false
	}
	for _, pattern := range DenyListNameRegexes {
		if pattern.MatchString(consumable.Name) {
			return false
		}
	}

	return !strings.HasPrefix(consumable.Name, "QA") && !strings.HasPrefix(consumable.Name, "Test") && !strings.HasPrefix(consumable.Name, "TEST") && !strings.Contains(consumable.Name, "Flaskataur")
}

// Routes the spell the consumable's first on-use row casts, by the first of its effects, or of the
// spells it triggers on the user, that fits a consumable shape.
func RouteConsumable(c *dbc.Consumable) *ConsumableRouting {
	routing := &ConsumableRouting{ItemID: c.Id}
	onUses := c.OnUseEffects()
	if len(onUses) == 0 {
		routing.Unsupported = []string{"the item states no on-use spell"}
		return routing
	}
	routing.SpellID = onUses[0].BuffId

	row := spelldata.Find(routing.SpellID)
	if row == spelldata.Nil {
		routing.Unsupported = []string{fmt.Sprintf("spell %d has no row in the store", routing.SpellID)}
		return routing
	}
	if shared.ConsumableDamages(row) {
		routing.Kind = ConsumableDamage
		routing.Unsupported = shared.ExplosiveUnsupported(row)
		if !c.SharesExplosivesCategory() {
			routing.Unsupported = append(routing.Unsupported, "it damages enemies and is no explosive, which no builder takes")
		}
		return routing
	}

	routing.Kind, routing.Unsupported = consumableShape(c, row)
	if routing.Kind == "" {
		routing.Unsupported = []string{fmt.Sprintf("%d applies %s, which fits no shape", row.ID, strings.Join(effectNames(row), ", "))}
	}
	return routing
}

func effectNames(s *spelldata.Spell) []string {
	names := make([]string, len(s.Effects))
	for i, e := range s.Effects {
		names[i] = e.Type.String()
		if e.Type == dbcenums.E_APPLY_AURA {
			names[i] = e.Aura.String()
		}
	}
	return names
}

func consumableShape(c *dbc.Consumable, s *spelldata.Spell) (ConsumableKind, []string) {
	var seated *spelldata.Effect
	for _, spell := range shared.ConsumableSpells(s) {
		for i := range spell.Effects {
			e := &spell.Effects[i]
			switch {
			case e.Type == dbcenums.E_ENCHANT_ITEM_TEMPORARY:
				return ConsumableTemporaryEnchant, temporaryEnchantUnsupported(c)
			case c.ToProto().Type == proto.ConsumableType_ConsumableTypePetFood && e.ParsedAura():
				return ConsumableStatAura, nil
			case !shared.LandsOnTheUser(e):
			case e.Type == dbcenums.E_HEAL, e.Aura == dbcenums.A_PERIODIC_HEAL:
				return ConsumableHeal, shared.ConsumableUnsupported(s)
			case e.Type == dbcenums.E_ENERGIZE, e.Aura == dbcenums.A_PERIODIC_ENERGIZE:
				return ConsumableEnergize, shared.ConsumableUnsupported(s)
			case e.Aura == dbcenums.A_SCHOOL_ABSORB:
				return ConsumableAbsorb, shared.ConsumableUnsupported(s)
			case e.ParsedAura() && spell.WhileSeated():
				if seated == nil {
					seated = e
				}
			case e.ParsedAura():
				return ConsumableStatAura, statAuraUnsupported(c, s)
			}
		}
	}
	if seated != nil {
		return ConsumableStatAura, []string{fmt.Sprintf("%d restores only while the user sits, out of combat (%v)", seated.SpellID, seated.Aura)}
	}
	return "", nil
}

// A potion or a conjured item is used in combat, so the potion builder puts its buff up, by the stats db.json
// lists. Any other buff is up from the pull, through the stat builder.
func statAuraUnsupported(c *dbc.Consumable, s *spelldata.Spell) []string {
	consumable := c.ToProto()
	if consumable.Type != proto.ConsumableType_ConsumableTypePotion && consumable.Type != proto.ConsumableType_ConsumableTypeConjured {
		return shared.StatConsumableUnsupported(s)
	}
	unsupported := shared.ConsumableUnsupported(s)
	if len(unsupported) == 0 && !slices.ContainsFunc(consumable.Stats, func(v float64) bool { return v != 0 }) {
		unsupported = []string{fmt.Sprintf("%d buffs no stat", s.ID)}
	}
	return unsupported
}

// Why the imbue builder cannot run the enchant: it takes flat weapon damage and the equip spells whose auras
// the parser attaches, on a weapon.
func temporaryEnchantUnsupported(c *dbc.Consumable) []string {
	enchant := c.TemporaryEnchant
	if enchant.ID == 0 {
		return []string{"the temporary enchant names no SpellItemEnchantment row"}
	}

	var unsupported []string
	consumable := c.ToProto()
	if consumable.WeaponSubclassMask == 0 && consumable.WeaponInventoryTypeMask == 0 {
		unsupported = append(unsupported, fmt.Sprintf("enchant %d goes on no weapon", enchant.ID))
	}
	for slot, effect := range enchant.Effects {
		switch effect {
		case dbc.ITEM_ENCHANTMENT_NONE, dbc.ITEM_ENCHANTMENT_DAMAGE, dbc.ITEM_ENCHANTMENT_EQUIP_SPELL:
		case dbc.ITEM_ENCHANTMENT_COMBAT_SPELL:
			unsupported = append(unsupported, fmt.Sprintf("enchant %d casts %d on a hit, which its class builds", enchant.ID, enchant.Args[slot]))
		default:
			unsupported = append(unsupported, fmt.Sprintf("enchant %d has a slot of type %d", enchant.ID, effect))
		}
	}
	equipSpells := enchant.EquipSpells()
	for _, spellID := range equipSpells {
		unsupported = append(unsupported, shared.EquipSpellUnsupported(spelldata.Find(spellID))...)
	}
	if len(unsupported) == 0 && len(equipSpells) == 0 && consumable.TemporaryEnchant.WeaponDamage == 0 {
		unsupported = append(unsupported, fmt.Sprintf("enchant %d does nothing the sim models", enchant.ID))
	}
	return unsupported
}

// The stats the on-use, or the weapon enchant it applies, grants against the creature types a versus aura names.
func consumableMobTypeStats(c *dbc.Consumable) []*proto.MobTypeStats {
	var rows []*spelldata.Spell
	for _, onUse := range c.OnUseEffects() {
		rows = append(rows, shared.ConsumableSpells(spelldata.Find(onUse.BuffId))...)
	}
	for _, spellID := range c.TemporaryEnchant.EquipSpells() {
		rows = append(rows, spelldata.Find(spellID))
	}

	var versus []*proto.MobTypeStats
	for _, row := range rows {
		for i := range row.Effects {
			e := &row.Effects[i]
			granted := spelldata.VersusAura(e.Aura).Stats
			mobTypes := spelldata.MobTypes(e.Misc)
			if len(granted) == 0 || len(mobTypes) == 0 {
				continue
			}
			at := slices.IndexFunc(versus, func(entry *proto.MobTypeStats) bool { return slices.Equal(entry.MobTypes, mobTypes) })
			if at < 0 {
				at = len(versus)
				versus = append(versus, &proto.MobTypeStats{MobTypes: mobTypes, Stats: map[int32]float64{}})
			}
			for _, stat := range granted {
				versus[at].Stats[int32(stat)] += e.Average()
			}
		}
	}
	return versus
}

// Puts every consumable db.json ships into the item icon table, where the UI looks its icon up.
func AddConsumableIcons(db *WowDatabase, catalogue []dbc.Consumable, artPaths map[int]string) {
	for _, c := range catalogue {
		if consumable, ok := db.Consumables[int32(c.Id)]; ok {
			db.AddItemIcon(consumable.Id, strings.ToLower(GetIconName(artPaths, c.IconFileDataID)), consumable.Name)
		}
	}
}
