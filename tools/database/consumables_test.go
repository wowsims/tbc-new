package database

import (
	"os"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/tools/database/dbc"
)

// The catalogue the last gen_db run captured, which only a checkout with the extracted game files holds.
func catalogue(t *testing.T) map[int]dbc.Consumable {
	t.Helper()
	t.Chdir("../..")
	if _, err := os.Stat("assets/db_inputs/dbc/consumables.json"); err != nil {
		t.Skip("no game files inputs in this checkout: run gen_db")
	}
	return dbc.GetDBC().Consumables
}

func shippedConsumable(t *testing.T, consumables map[int]dbc.Consumable, id int) *proto.Consumable {
	t.Helper()
	catalogued, ok := consumables[id]
	if !ok {
		t.Fatalf("%d is not in the catalogue", id)
	}
	routing := RouteConsumable(&catalogued)
	if !ShipsConsumable(routing) {
		t.Fatalf("%d %s does not ship: %s", id, catalogued.Name, routing.Reason())
	}
	return ShippedConsumable(&catalogued, routing)
}

func TestConsumablesRouteByTheirSpell(t *testing.T) {
	consumables := catalogue(t)
	for _, tc := range []struct {
		name string
		id   int
		want ConsumableKind
	}{
		{"Goblin Sapper Charge", 10646, ConsumableDamage},
		{"Crystal Charge, a Quest-class item", 11566, ConsumableDamage},
		{"Super Healing Potion", 22829, ConsumableHeal},
		{"Super Mana Potion", 22832, ConsumableEnergize},
		{"Fel Mana Potion, over time and with a debuff", 31677, ConsumableEnergize},
		{"Haste Potion", 22838, ConsumableStatAura},
		{"Flask of the Titans", 13510, ConsumableStatAura},
		{"Elixir of Demonslaying, against Demons alone", 9224, ConsumableStatAura},
		{"Elixir of Empowerment", 22848, ConsumableStatAura},
		{"Scroll of Strength V, cast on a friendly target", 27503, ConsumableStatAura},
		{"Spicy Crawdad, through its Well Fed", 27667, ConsumableStatAura},
		{"Kibler's Bits, on the pet", 33874, ConsumableStatAura},
		{"Brilliant Wizard Oil", 20749, ConsumableTemporaryEnchant},
		{"Major Fire Protection Potion", 22841, ConsumableAbsorb},
	} {
		consumable, ok := consumables[tc.id]
		if !ok {
			t.Errorf("%s: %d is not in the catalogue", tc.name, tc.id)
			continue
		}
		if routing := RouteConsumable(&consumable); !routing.Supported() || routing.Kind != tc.want {
			t.Errorf("%s: routes as %q (%s), want %q", tc.name, routing.Kind, routing.Reason(), tc.want)
		}
	}

	for _, tc := range []struct {
		name string
		id   int
	}{
		{"Major Dreamless Sleep Potion, a stun", 22836},
		{"Drums of Battle, a party aura", 29529},
		{"Instant Poison VII, a class's combat spell", 21927},
		{"Shattrath Flask of Fortification, a zone's dummy", 32898},
		{"Stormchops, damage that is no explosive", 33866},
		{"Weather-Beaten Fishing Hat, a lure", 33820},
	} {
		consumable, ok := consumables[tc.id]
		if !ok {
			t.Errorf("%s: %d is not in the catalogue", tc.name, tc.id)
			continue
		}
		if RouteConsumable(&consumable).Supported() {
			t.Errorf("%s: routes as supported", tc.name)
		}
	}
}

func TestShippedConsumablesTakeTheirTypeAndLimitsFromTheGameFiles(t *testing.T) {
	consumables := catalogue(t)
	for _, tc := range []struct {
		name string
		id   int
		want proto.ConsumableType
	}{
		{"Haste Potion", 22838, proto.ConsumableType_ConsumableTypePotion},
		{"Thistle Tea, food by its subclass", 7676, proto.ConsumableType_ConsumableTypeConjured},
		{"Demonic Rune, not a Consumable-class item", 12662, proto.ConsumableType_ConsumableTypeConjured},
		{"Elixir of Major Agility", 22831, proto.ConsumableType_ConsumableTypeBattleElixir},
		{"Elixir of Draenic Wisdom", 32067, proto.ConsumableType_ConsumableTypeGuardianElixir},
		{"Spirit of Zanza, whose tooltip alone says so", 20079, proto.ConsumableType_ConsumableTypeGuardianElixir},
		{"Flask of Fortification", 22851, proto.ConsumableType_ConsumableTypeFlask},
		{"Hot Apple Cider, a drink", 34411, proto.ConsumableType_ConsumableTypeFood},
		{"Kibler's Bits", 33874, proto.ConsumableType_ConsumableTypePetFood},
		{"Super Sapper Charge", 23827, proto.ConsumableType_ConsumableTypeExplosive},
		{"Chewy Fel Taffy, a candy of the explosives' subclass", 37585, proto.ConsumableType_ConsumableTypeOther},
		{"Superior Wizard Oil", 22522, proto.ConsumableType_ConsumableTypeImbue},
		{"Scroll of Agility V", 27498, proto.ConsumableType_ConsumableTypeScroll},
	} {
		if got := shippedConsumable(t, consumables, tc.id).Type; got != tc.want {
			t.Errorf("%s: type %v, want %v", tc.name, got, tc.want)
		}
	}

	if got := shippedConsumable(t, consumables, 23827); got.RequiredProfession != proto.Profession_Engineering || !got.Damages {
		t.Errorf("Super Sapper Charge needs %v and damages %t, want Engineering and true", got.RequiredProfession, got.Damages)
	}
	if got := shippedConsumable(t, consumables, 11566).RequiredProfession; got != proto.Profession_ProfessionUnknown {
		t.Errorf("Crystal Charge needs %v, want no profession", got)
	}
	if got := shippedConsumable(t, consumables, 22710).RaceAllowlist; !slices.Equal(got, []proto.Race{proto.Race_RaceBloodElf}) {
		t.Errorf("Bloodthistle is for %v, want Blood Elves", got)
	}
}

// The ranks of a scroll are one group, two scrolls two, and an elixir of the same stat stacks with them.
func TestTheRanksOfAScrollShareAGroup(t *testing.T) {
	consumables := catalogue(t)
	group := func(id int) string { return shippedConsumable(t, consumables, id).GroupKey }
	if group(27498) == "" || group(27498) != group(10309) || group(27498) == group(27503) || group(22831) != "" {
		t.Errorf("Scroll of Agility V %q, IV %q, Strength V %q, Elixir of Major Agility %q", group(27498), group(10309), group(27503), group(22831))
	}
}

// Seated eating and drinking gives nothing in combat: Hot Apple Cider's 1200 mana per five seconds is its drink's.
func TestFoodListsItsWellFedAlone(t *testing.T) {
	cider := shippedConsumable(t, catalogue(t), 34411).Stats
	for stat, amount := range cider {
		want := 0.0
		if stat == int(proto.Stat_StatStamina) || stat == int(proto.Stat_StatSpirit) {
			want = 20
		}
		if amount != want {
			t.Errorf("Hot Apple Cider lists %v %v, want %v", amount, proto.Stat(stat), want)
		}
	}
}

func TestAPotionIsOfferedByWhatItDoes(t *testing.T) {
	consumables := catalogue(t)
	const resource, defensive, offensive = proto.PotionClass_PotionClassResource, proto.PotionClass_PotionClassDefensive, proto.PotionClass_PotionClassOffensive
	want := map[int32][]proto.PotionClass{
		22832: {resource},             // Super Mana Potion
		22829: {defensive},            // Super Healing Potion
		22850: {resource, defensive},  // Super Rejuvenation Potion
		22849: {defensive},            // Ironshield Potion
		22841: {defensive},            // Major Fire Protection Potion
		22838: {offensive},            // Haste Potion
		22828: {offensive},            // Insane Strength Potion, for less defense
		22837: {defensive, offensive}, // Heroic Potion
		13442: {resource, offensive},  // Mighty Rage Potion
	}
	db := NewWowDatabase()
	for id := range want {
		db.Consumables[id] = shippedConsumable(t, consumables, int(id))
	}
	if err := AddPotionClasses(db); err != nil {
		t.Fatal(err)
	}
	for id, classes := range want {
		if got := db.Consumables[id].PotionClasses; !slices.Equal(got, classes) {
			t.Errorf("%s: classes %v, want %v", db.Consumables[id].Name, got, classes)
		}
	}
}

func TestTheDenyListLosesToTheAllowList(t *testing.T) {
	emerald, thistle := &proto.Consumable{Id: 22044, Name: "Mana Emerald"}, &proto.Consumable{Id: 22710, Name: "Bloodthistle"}
	if KeepConsumable(emerald) || !KeepConsumable(thistle) {
		t.Errorf("Mana Emerald kept %t, Bloodthistle kept %t, want false and true", KeepConsumable(emerald), KeepConsumable(thistle))
	}
	for _, id := range ConsumableAllowList {
		if slices.Contains(ConsumableDenyList, id) {
			t.Errorf("%d is on both lists", id)
		}
	}
}

// Of items alike but for their id, one stays: the one the allow list names, or else the lowest.
func TestTwinConsumablesMergeIntoOne(t *testing.T) {
	effects := map[int]dbc.ItemEffect{1: {ID: 1, SpellID: 5}, 2: {ID: 2, SpellID: 5}, 3: {ID: 3, SpellID: 6}}
	kept := dropConsumableTwins([]dbc.Consumable{
		{Id: 11, Name: "Potion", ItemEffects: []int{2}}, {Id: 10, Name: "Potion", ItemEffects: []int{1}},
		{Id: 12, Name: "Potion", ItemEffects: []int{3}},
		{Id: 1, Name: "Healthstone", ItemEffects: []int{1}}, {Id: 22105, Name: "Healthstone", ItemEffects: []int{2}},
	}, effects)
	var ids []int
	for _, c := range kept {
		ids = append(ids, c.Id)
	}
	if !slices.Equal(ids, []int{10, 12, 22105}) {
		t.Errorf("kept %v, want 10, 12 with another effect, and the allow-listed 22105", ids)
	}
}
