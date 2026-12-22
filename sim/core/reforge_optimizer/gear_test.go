//go:build with_db

package reforgeoptimizer

import (
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

// minimizeRegemsHarness builds a reforgeOptimizer wired for the minimizeRegems gem-swap tests:
// the original (pre-optimize) gems on originalEquipment, nothing frozen.
func minimizeRegemsHarness(original *proto.EquipmentSpec) *reforgeOptimizer {
	return &reforgeOptimizer{
		settings:          &proto.ReforgeSettings{},
		frozenSlots:       map[proto.ItemSlot]bool{},
		originalEquipment: equipmentFromProto(original),
	}
}

func TestGemMatchesSocketSecondaryColors(t *testing.T) {
	testCases := []struct {
		name        string
		gemColor    proto.GemColor
		socketColor proto.GemColor
		want        bool
	}{
		{name: "orange matches red", gemColor: proto.GemColor_GemColorOrange, socketColor: proto.GemColor_GemColorRed, want: true},
		{name: "orange matches yellow", gemColor: proto.GemColor_GemColorOrange, socketColor: proto.GemColor_GemColorYellow, want: true},
		{name: "purple matches red", gemColor: proto.GemColor_GemColorPurple, socketColor: proto.GemColor_GemColorRed, want: true},
		{name: "purple matches blue", gemColor: proto.GemColor_GemColorPurple, socketColor: proto.GemColor_GemColorBlue, want: true},
		{name: "green matches yellow", gemColor: proto.GemColor_GemColorGreen, socketColor: proto.GemColor_GemColorYellow, want: true},
		{name: "green matches blue", gemColor: proto.GemColor_GemColorGreen, socketColor: proto.GemColor_GemColorBlue, want: true},
		{name: "orange does not match blue", gemColor: proto.GemColor_GemColorOrange, socketColor: proto.GemColor_GemColorBlue, want: false},
		{name: "red matches prismatic", gemColor: proto.GemColor_GemColorRed, socketColor: proto.GemColor_GemColorPrismatic, want: true},
	}

	for _, testCase := range testCases {
		t.Run(testCase.name, func(t *testing.T) {
			if got := core.GemMatchesSocket(testCase.gemColor, testCase.socketColor); got != testCase.want {
				t.Fatalf("core.GemMatchesSocket(%s, %s) = %t, want %t", testCase.gemColor, testCase.socketColor, got, testCase.want)
			}
		})
	}
}

// minimizeRegems must never trade one socket bonus for a different one. Grips of Silent Justice
// (32278) have two Red sockets worth +4 Stamina; Shattrath Wraps (28174) have a single Red socket
// worth +3 Stamina. The solver put both Red gems on the hands to claim the bigger bonus and left
// the non-matching Yellow gem on the wrists. Undoing that cross-slot swap is socket-COLOR-match
// neutral — one Red socket stays matched either way — and leaves one bonus active either way, but
// it moves the claim from the +4 Stamina item to the +3 Stamina one, so it must be rejected.
func TestMinimizeRegemsKeepsLargerSocketBonus(t *testing.T) {
	sim.RegisterAll()

	const wristSlot, handsSlot = 5, 6
	const smooth, bold = int32(24048), int32(24027) // Yellow (no Red match), Red (Red match)

	mkSpec := func(wristGem int32, handsGems []int32) *proto.EquipmentSpec {
		items := make([]*proto.ItemSpec, core.NumItemSlots)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[wristSlot] = &proto.ItemSpec{Id: 28174, Gems: []int32{wristGem}}
		items[handsSlot] = &proto.ItemSpec{Id: 32278, Gems: handsGems}
		return &proto.EquipmentSpec{Items: items}
	}

	original := mkSpec(bold, []int32{smooth, smooth})
	solved := mkSpec(smooth, []int32{bold, bold})
	newGear := equipmentFromProto(solved)

	minimizeRegemsHarness(original).minimizeRegems(newGear)

	wrist := newGear.GetItemBySlot(proto.ItemSlot(wristSlot))
	hands := newGear.GetItemBySlot(proto.ItemSlot(handsSlot))
	if gemIDAt(wrist, 0) != smooth || gemIDAt(hands, 0) != bold || gemIDAt(hands, 1) != bold {
		t.Fatalf("socket bonus downgraded: wrist=[%d] hands=[%d %d], want wrist=[%d] hands=[%d %d]",
			gemIDAt(wrist, 0), gemIDAt(hands, 0), gemIDAt(hands, 1), smooth, bold, bold)
	}
}

// A socket bonus in a stat the player is already capped on is worth nothing, but the optimizer's
// caps live in the LP's constraints, not in its EP weights — so minimizeRegems cannot score the
// two arrangements by EP without happily trading a real Crit bonus for a dead Hit one.
// Vengeance Wrap (24259, +2 Hit) and Destroyer Greaves (30121, +2 Crit) each have a single Red
// socket, so the undo is socket-color-match neutral AND keeps one equally sized bonus active, yet
// it must still be rejected: the bonuses are not the same stat, so the swap is not provably free.
func TestMinimizeRegemsKeepsDifferentStatSocketBonus(t *testing.T) {
	sim.RegisterAll()

	const backSlot, legsSlot = 3, 8
	const smooth, bold = int32(24048), int32(24027) // Yellow (no Red match), Red (Red match)

	mkSpec := func(backGem, legsGem int32) *proto.EquipmentSpec {
		items := make([]*proto.ItemSpec, core.NumItemSlots)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[backSlot] = &proto.ItemSpec{Id: 24259, Gems: []int32{backGem}}
		items[legsSlot] = &proto.ItemSpec{Id: 30121, Gems: []int32{legsGem}}
		return &proto.EquipmentSpec{Items: items}
	}

	original := mkSpec(bold, smooth)
	solved := mkSpec(smooth, bold)
	newGear := equipmentFromProto(solved)

	minimizeRegemsHarness(original).minimizeRegems(newGear)

	back := newGear.GetItemBySlot(proto.ItemSlot(backSlot))
	legs := newGear.GetItemBySlot(proto.ItemSlot(legsSlot))
	if gemIDAt(back, 0) != smooth || gemIDAt(legs, 0) != bold {
		t.Fatalf("Crit bonus traded for a possibly capped Hit bonus: back=[%d] legs=[%d], want back=[%d] legs=[%d]",
			gemIDAt(back, 0), gemIDAt(legs, 0), smooth, bold)
	}
}

// The wrists (28174, one Red socket) and hands (32278, two Red sockets) worn by the reorder tests
// below. Every gem those tests use is Red, so both socket bonuses are earned in any order.
func wristAndHandsSpec(wristGem int32, handsGem0 int32, handsGem1 int32) *proto.EquipmentSpec {
	items := make([]*proto.ItemSpec, core.NumItemSlots)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotWrist] = &proto.ItemSpec{Id: 28174, Gems: []int32{wristGem}}
	items[proto.ItemSlot_ItemSlotHands] = &proto.ItemSpec{Id: 32278, Gems: []int32{handsGem0, handsGem1}}
	return &proto.EquipmentSpec{Items: items}
}

func wristAndHandsGems(gear *core.Equipment) [3]int32 {
	wrist := gear.GetItemBySlot(proto.ItemSlot_ItemSlotWrist)
	hands := gear.GetItemBySlot(proto.ItemSlot_ItemSlotHands)
	return [3]int32{gemIDAt(wrist, 0), gemIDAt(hands, 0), gemIDAt(hands, 1)}
}

// The solver returned the player's own three gems, each in another socket. No gem changed, so the
// player's order must come back in full (#406).
func TestMinimizeRegemsUndoesThreeWayReorder(t *testing.T) {
	sim.RegisterAll()

	const bold, delicate, teardrop = int32(24027), int32(24028), int32(24029)

	original := wristAndHandsSpec(bold, delicate, teardrop)
	newGear := equipmentFromProto(wristAndHandsSpec(delicate, teardrop, bold))

	minimizeRegemsHarness(original).minimizeRegems(newGear)

	if got, want := wristAndHandsGems(newGear), [3]int32{bold, delicate, teardrop}; got != want {
		t.Fatalf("reordered gems were not put back: got %v, want %v", got, want)
	}
}

// One gem is a real upgrade: Runed replaces Bold. The solver also moved Delicate into Bold's old
// socket. Only the replaced gem's socket may change (#406).
func TestMinimizeRegemsChangesOneSocketForOneUpgrade(t *testing.T) {
	sim.RegisterAll()

	const bold, delicate, teardrop, runed = int32(24027), int32(24028), int32(24029), int32(24030)

	original := wristAndHandsSpec(bold, delicate, teardrop)
	newGear := equipmentFromProto(wristAndHandsSpec(delicate, runed, teardrop))

	minimizeRegemsHarness(original).minimizeRegems(newGear)

	if got, want := wristAndHandsGems(newGear), [3]int32{runed, delicate, teardrop}; got != want {
		t.Fatalf("one upgrade moved other gems: got %v, want %v", got, want)
	}
}

// Myrmidon's Headdress (28180: Red, Meta) and Cyclone Breastplate (29038: Red, Red, Yellow) both
// grant +4 Strength. With no meta gem equipped the head cannot earn its bonus, so putting the Red
// gem back there would cost the chest its bonus and return nothing.
func TestMinimizeRegemsIgnoresSocketBonusWithoutMetaGem(t *testing.T) {
	sim.RegisterAll()

	const smooth, bold, delicate = int32(24048), int32(24027), int32(24028) // Yellow, Red, Red

	mkSpec := func(headGem, chestGem int32) *proto.EquipmentSpec {
		items := make([]*proto.ItemSpec, core.NumItemSlots)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotHead] = &proto.ItemSpec{Id: 28180, Gems: []int32{headGem, 0}}
		items[proto.ItemSlot_ItemSlotChest] = &proto.ItemSpec{Id: 29038, Gems: []int32{chestGem, delicate, smooth}}
		return &proto.EquipmentSpec{Items: items}
	}

	gemStats := func(gear *core.Equipment) stats.Stats {
		head := gear.GetItemBySlot(proto.ItemSlot_ItemSlotHead)
		chest := gear.GetItemBySlot(proto.ItemSlot_ItemSlotChest)
		return core.ItemEquipmentGemAndEnchantStats(*head).Add(core.ItemEquipmentGemAndEnchantStats(*chest))
	}

	newGear := equipmentFromProto(mkSpec(smooth, bold))
	before := gemStats(newGear)
	minimizeRegemsHarness(mkSpec(bold, smooth)).minimizeRegems(newGear)

	if after := gemStats(newGear); after != before {
		t.Fatalf("undoing the swap changed the gear's stats: before %s, after %s", before.FlatString(), after.FlatString())
	}
}

// The hands' gem cannot go back at first, because the shoulders would lose their socket bonus. It can once the
// waist's gem is back, so one pass is not enough (#406).
func TestMinimizeRegemsRepeatsUntilNothingMoves(t *testing.T) {
	sim.RegisterAll()

	const solid, runed, glowing = int32(32200), int32(32196), int32(32215)

	mkSpec := func(shoulderGem, handsGem, waistGem int32) *proto.EquipmentSpec {
		items := make([]*proto.ItemSpec, core.NumItemSlots)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotShoulder] = &proto.ItemSpec{Id: 30998, Gems: []int32{solid, shoulderGem}}
		items[proto.ItemSlot_ItemSlotHands] = &proto.ItemSpec{Id: 30985, Gems: []int32{handsGem}}
		items[proto.ItemSlot_ItemSlotWaist] = &proto.ItemSpec{Id: 34488, Gems: []int32{waistGem}}
		return &proto.EquipmentSpec{Items: items}
	}

	newGear := equipmentFromProto(mkSpec(solid, runed, glowing))
	minimizeRegemsHarness(mkSpec(runed, glowing, solid)).minimizeRegems(newGear)

	got := [3]int32{
		gemIDAt(newGear.GetItemBySlot(proto.ItemSlot_ItemSlotShoulder), 1),
		gemIDAt(newGear.GetItemBySlot(proto.ItemSlot_ItemSlotHands), 0),
		gemIDAt(newGear.GetItemBySlot(proto.ItemSlot_ItemSlotWaist), 0),
	}
	if want := [3]int32{runed, glowing, solid}; got != want {
		t.Fatalf("reordered gems were not put back: got %v, want %v", got, want)
	}
}

// A worker's first request brings its own item database, and the baseline is stripped of its gems
// before anything else reads the gear. The helm's meta socket is the second one, as on
// Beast Lord Helm, so only the loaded item tells it apart from a socket to strip.
func TestFirstRequestKeepsMetaGemInSecondSocket(t *testing.T) {
	sim.RegisterAll()

	const helmID, metaGemID, redGemID = 990101, 990102, 990103
	request := loadPreset(t, "gem-limits.test.json")
	player := request.Raid.Parties[0].Players[0]
	player.Database = &proto.SimDatabase{
		Items: []*proto.SimItem{{
			Id:             helmID,
			Name:           "Test Helm",
			Type:           proto.ItemType_ItemTypeHead,
			GemSockets:     []proto.GemColor{proto.GemColor_GemColorRed, proto.GemColor_GemColorMeta},
			ScalingOptions: map[int32]*proto.ScalingItemProperties{0: {}},
		}},
		Gems: []*proto.SimGem{
			{Id: metaGemID, Name: "Test Meta", Color: proto.GemColor_GemColorMeta},
			{Id: redGemID, Name: "Test Red", Color: proto.GemColor_GemColorRed},
		},
	}
	player.Equipment.Items[proto.ItemSlot_ItemSlotHead] = &proto.ItemSpec{Id: helmID, Gems: []int32{redGemID, metaGemID}}

	optimizer, err := newReforgeOptimizer(request, simsignals.CreateSignals())
	if err != nil {
		t.Fatal(err)
	}
	if got, want := optimizer.baseStrippedGear.Items[proto.ItemSlot_ItemSlotHead].Gems, []int32{0, metaGemID}; !slices.Equal(got, want) {
		t.Fatalf("stripped helm gems = %v, want %v", got, want)
	}
}
