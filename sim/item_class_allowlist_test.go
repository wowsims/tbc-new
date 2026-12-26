//go:build with_db

package sim

import (
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/assets/database"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"google.golang.org/protobuf/encoding/protojson"
)

// The class allowlist each item states in the database reaches the sim's item as it is, and names
// playable classes only, each once. The database loads an item id once, its first row.
func TestClassRestrictedItemsCarryTheirAllowlist(t *testing.T) {
	playable := []proto.Class{proto.Class_ClassWarrior, proto.Class_ClassPaladin, proto.Class_ClassHunter,
		proto.Class_ClassRogue, proto.Class_ClassPriest, proto.Class_ClassShaman, proto.Class_ClassMage,
		proto.Class_ClassWarlock, proto.Class_ClassDruid}
	restricted := 0
	loaded := map[int32]bool{}
	for _, uiItem := range database.Load().Items {
		if loaded[uiItem.Id] {
			continue
		}
		loaded[uiItem.Id] = true
		item := core.GetItemByID(uiItem.Id)
		if item == nil {
			t.Errorf("item %d is not in the sim's database", uiItem.Id)
			continue
		}
		if !slices.Equal(item.ClassAllowlist, uiItem.ClassAllowlist) {
			t.Errorf("item %d %s loads class allowlist %v, the database states %v", item.ID, item.Name, item.ClassAllowlist, uiItem.ClassAllowlist)
		}
		if len(item.ClassAllowlist) > 0 {
			restricted++
		}
		for i, class := range item.ClassAllowlist {
			if !slices.Contains(playable, class) {
				t.Errorf("item %d %s class allowlist %v names %v, which is not a playable class", item.ID, item.Name, item.ClassAllowlist, class)
			}
			if slices.Contains(item.ClassAllowlist[:i], class) {
				t.Errorf("item %d %s class allowlist %v names %v twice", item.ID, item.Name, item.ClassAllowlist, class)
			}
		}
	}
	if restricted == 0 {
		t.Error("no item carries a class allowlist")
	}
}

// The player in a sim, wearing one item.
func wearing(player *proto.Player, slot proto.ItemSlot, itemID int32) *core.Character {
	items := make([]*proto.ItemSpec, slot+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[slot] = &proto.ItemSpec{Id: itemID}
	player.Name = "Tester"
	player.Race = proto.Race_RaceHuman
	player.Equipment = &proto.EquipmentSpec{Items: items}

	sim := core.NewSim(&proto.RaidSimRequest{
		SimOptions: &proto.SimOptions{RandomSeed: 1},
		Raid:       &proto.Raid{Parties: []*proto.Party{{Players: []*proto.Player{player}, Buffs: &proto.PartyBuffs{}}}},
		Encounter:  STEncounter,
	}, simsignals.CreateSignals())
	return sim.Raid.Parties[0].Players[0].GetCharacter()
}

func warrior() *proto.Player {
	return &proto.Player{Class: proto.Class_ClassWarrior, Spec: &proto.Player_DpsWarrior{
		DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}}
}

// Another class's item has no effect. Many of the effects cast the wearer to the class they are made for.
func TestItemOfAnotherClassHasNoEffect(t *testing.T) {
	bare := map[proto.ItemSlot]*core.Character{}
	loaded := map[int32]bool{}
	relics, others := 0, 0
	for _, uiItem := range database.Load().Items {
		item := core.GetItemByID(uiItem.Id)
		if loaded[item.ID] || !core.HasItemEffect(item.ID) || item.UsableBy(proto.Class_ClassWarrior) {
			continue
		}
		loaded[item.ID] = true
		if len(item.ClassAllowlist) == 0 {
			relics++
		} else {
			others++
		}
		slot := core.EligibleSlotsForItem(item)[0]
		if bare[slot] == nil {
			bare[slot] = wearing(warrior(), slot, 0)
		}
		t.Run(item.Name, func(t *testing.T) {
			defer func() {
				if err := recover(); err != nil {
					t.Errorf("a warrior wearing item %d: %v", item.ID, err)
				}
			}()
			worn := wearing(warrior(), slot, item.ID)
			if len(worn.GetAuras()) != len(bare[slot].GetAuras()) || len(worn.Spellbook) != len(bare[slot].Spellbook) {
				t.Errorf("a warrior wearing item %d has its effect", item.ID)
			}
		})
	}
	if relics == 0 || others == 0 {
		t.Errorf("found %d relics with no allowlist and %d items with one that a warrior cannot use, want some of both", relics, others)
	}
}

// Every gear set and build the specs ship holds only items its class may use. The class is the folder
// the spec sits in.
func TestGearSetsHoldOnlyTheirClassItems(t *testing.T) {
	// A spec can sort its files into folders by phase and build, as the hunter's are.
	var gearFiles, buildFiles []string
	if err := filepath.WalkDir("../ui/specs", func(file string, _ fs.DirEntry, err error) error {
		if strings.HasSuffix(file, ".gear.json") {
			gearFiles = append(gearFiles, file)
		} else if strings.HasSuffix(file, ".build.json") {
			buildFiles = append(buildFiles, file)
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if len(gearFiles) == 0 || len(buildFiles) == 0 {
		t.Fatalf("found %d gear sets and %d builds under ../ui/specs", len(gearFiles), len(buildFiles))
	}
	for _, file := range slices.Concat(gearFiles, buildFiles) {
		className := strings.Split(filepath.ToSlash(file), "/")[3]
		classValue, ok := proto.Class_value["Class"+strings.ToUpper(className[:1])+className[1:]]
		if !ok {
			t.Errorf("%s: %s is not a class", file, className)
			continue
		}
		class := proto.Class(classValue)

		dir, name := filepath.Dir(file), filepath.Base(file)
		var equipment *proto.EquipmentSpec
		if strings.HasSuffix(name, ".build.json") {
			data, err := os.ReadFile(file)
			if err != nil {
				t.Fatal(err)
			}
			build := &proto.IndividualSimSettings{}
			if err := (protojson.UnmarshalOptions{DiscardUnknown: true}).Unmarshal(data, build); err != nil {
				t.Fatalf("%s: %v", file, err)
			}
			equipment = build.GetPlayer().GetEquipment()
		} else {
			equipment = core.GetGearSet(dir, strings.TrimSuffix(name, ".gear.json")).GearSet
		}
		for _, spec := range equipment.GetItems() {
			if spec.Id == 0 {
				continue
			}
			item := core.GetItemByID(spec.Id)
			if item == nil {
				t.Errorf("%s: item %d is not in the sim's database", file, spec.Id)
				continue
			}
			if !item.UsableBy(class) {
				t.Errorf("%s: %v cannot use item %d %s", file, class, item.ID, item.Name)
			}
		}
	}
}
