package rogue

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// The imbue that puts each poison on a weapon and the spell that deals its damage.
const (
	instantPoison, instantPoisonDamage int32 = 26891, 26890
	deadlyPoison, deadlyPoisonDamage   int32 = 27186, 27187
	woundPoison, woundPoisonDamage     int32 = 27188, 27189
)

// The damage by spell id of a rogue who carries a second pair of swords and draws them before the pull if swapped.
func poisonTestDamage(t *testing.T, swapped bool, talents string, consumables *proto.ConsumesSpec, partyBuffs *proto.PartyBuffs, rotation string) map[int32]float64 {
	t.Helper()
	const slicer = 28295
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: slicer}
	items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: slicer}

	prepull := ""
	if swapped {
		prepull = `{"action": {"itemSwap": {"swapSet": "Swap1"}}, "doAtValue": {"const": {"val": "-3s"}}}`
	}
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, Spec: DefaultOptions, TalentsString: talents,
			Equipment:      &proto.EquipmentSpec{Items: items},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: items},
			Consumables: consumables,
			Rotation:    core.APLRotationFromJsonString(`{"type": "TypeAPL", "prepullActions": [` + prepull + `], "priorityList": [` + rotation + `]}`),
		}, partyBuffs, nil, nil),
		Encounter:  &proto.Encounter{Duration: 300, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	damage := map[int32]float64{}
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		for _, target := range action.Targets {
			damage[action.Id.GetSpellId()] += target.Damage
		}
	}
	return damage
}

// A poison procs and Shiv applies it only while a weapon that carries it is worn.
func TestPoisonsWithAnItemSwap(t *testing.T) {
	const shiv = `{"action": {"castSpell": {"spellId": {"spellId": 5938}}}}`
	windfury := &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular}
	type poisons = map[int32]bool
	for _, tc := range []struct {
		name              string
		consumables       *proto.ConsumesSpec
		partyBuffs        *proto.PartyBuffs
		rotation          string
		wantMain, wantSet poisons
	}{
		{"main hand", &proto.ConsumesSpec{MhImbueId: instantPoison}, nil, "", poisons{instantPoison: true}, nil},
		{"off hand", &proto.ConsumesSpec{OhImbueId: deadlyPoison}, nil, "", poisons{deadlyPoison: true}, nil},
		{"swap set's main hand", &proto.ConsumesSpec{SwapMhImbueId: woundPoison}, nil, "", nil, poisons{woundPoison: true}},
		{"swap set's off hand", &proto.ConsumesSpec{SwapOhImbueId: instantPoison}, nil, "", nil, poisons{instantPoison: true}},
		{"both sets", &proto.ConsumesSpec{MhImbueId: instantPoison, OhImbueId: deadlyPoison, SwapMhImbueId: woundPoison, SwapOhImbueId: deadlyPoison}, nil, "",
			poisons{instantPoison: true, deadlyPoison: true}, poisons{woundPoison: true, deadlyPoison: true}},
		{"main hands under Windfury Totem", &proto.ConsumesSpec{MhImbueId: instantPoison, SwapMhImbueId: woundPoison}, windfury, "", nil, nil},
		{"Shiv", &proto.ConsumesSpec{OhImbueId: instantPoison, SwapOhImbueId: woundPoison}, nil, shiv, poisons{instantPoison: true}, poisons{woundPoison: true}},
	} {
		for _, swapped := range []bool{false, true} {
			want := tc.wantMain
			if swapped {
				want = tc.wantSet
			}
			damage := poisonTestDamage(t, swapped, "", tc.consumables, tc.partyBuffs, tc.rotation)
			for poison, spellID := range map[int32]int32{instantPoison: instantPoisonDamage, deadlyPoison: deadlyPoisonDamage, woundPoison: woundPoisonDamage} {
				if got := damage[spellID]; (got > 0) != want[poison] {
					t.Errorf("%s, swapped %v: poison %d did %v damage, want any: %v", tc.name, swapped, poison, got, want[poison])
				}
			}
		}
	}
}
