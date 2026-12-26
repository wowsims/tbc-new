package core

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// An item effect applies only to a class the item's class allowlist names, whether the item is
// worn or waiting in the item swap set. An item without an allowlist applies to every class.
func TestItemEffectAppliesOnlyToAllowedClasses(t *testing.T) {
	const paladinOnlyID, anyClassID int32 = 990801, 990802

	trinket := func(id int32, classes ...proto.Class) *proto.SimItem {
		return &proto.SimItem{Id: id, Name: "Test Trinket", Type: proto.ItemType_ItemTypeTrinket, ClassAllowlist: classes,
			ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {}}}
	}
	addToDatabase(&proto.SimDatabase{Items: []*proto.SimItem{
		trinket(paladinOnlyID, proto.Class_ClassPaladin),
		trinket(anyClassID),
	}})

	var applied []int32
	for _, id := range []int32{paladinOnlyID, anyClassID} {
		NewItemEffect(id, func(Agent) { applied = append(applied, id) })
	}

	trinkets := func(first, second int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotTrinket2+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotTrinket1] = &proto.ItemSpec{Id: first}
		items[proto.ItemSlot_ItemSlotTrinket2] = &proto.ItemSpec{Id: second}
		return items
	}

	for _, tc := range []struct {
		name     string
		class    proto.Class
		equipped []*proto.ItemSpec
		swapped  []*proto.ItemSpec
		want     []int32
	}{
		{"paladin wearing both", proto.Class_ClassPaladin, trinkets(paladinOnlyID, anyClassID), nil, []int32{paladinOnlyID, anyClassID}},
		{"warrior wearing both", proto.Class_ClassWarrior, trinkets(paladinOnlyID, anyClassID), nil, []int32{anyClassID}},
		{"paladin swapping to both", proto.Class_ClassPaladin, trinkets(0, 0), trinkets(paladinOnlyID, anyClassID), []int32{paladinOnlyID, anyClassID}},
		{"warrior swapping to both", proto.Class_ClassWarrior, trinkets(0, 0), trinkets(paladinOnlyID, anyClassID), []int32{anyClassID}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			applied = nil
			player := &proto.Player{
				Name:      "Class Tester",
				Class:     tc.class,
				Race:      proto.Race_RaceHuman,
				Spec:      &proto.Player_ProtectionWarrior{ProtectionWarrior: &proto.ProtectionWarrior{}},
				Equipment: &proto.EquipmentSpec{Items: tc.equipped},
			}
			if tc.class == proto.Class_ClassPaladin {
				player.Spec = &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{}}
			}
			if tc.swapped != nil {
				player.EnableItemSwap = true
				player.ItemSwap = &proto.ItemSwap{Items: tc.swapped}
			}
			agent := &FakeAgent{Character: NewCharacter(&Party{}, 0, player)}
			agent.Character.ItemSwap.initialize(&agent.Character)
			agent.Character.applyItemEffects(agent)

			slices.Sort(applied)
			if !slices.Equal(applied, tc.want) {
				t.Errorf("applied effects = %v, want %v", applied, tc.want)
			}
		})
	}
}

// A relic with no allowlist fits only the class of its relic type.
func TestRelicIsUsableOnlyByTheClassOfItsType(t *testing.T) {
	relics := map[proto.RangedWeaponType]proto.Class{
		proto.RangedWeaponType_RangedWeaponTypeIdol:   proto.Class_ClassDruid,
		proto.RangedWeaponType_RangedWeaponTypeLibram: proto.Class_ClassPaladin,
		proto.RangedWeaponType_RangedWeaponTypeTotem:  proto.Class_ClassShaman,
	}
	for relicType, owner := range relics {
		relic := Item{Type: proto.ItemType_ItemTypeRanged, RangedWeaponType: relicType}
		for value := range proto.Class_name {
			class := proto.Class(value)
			if got := relic.UsableBy(class); got != (class == owner) {
				t.Errorf("%v usable by %v = %v", relicType, class, got)
			}
		}
	}
}
