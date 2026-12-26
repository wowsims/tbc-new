//go:build with_db

package sim

import (
	"fmt"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// A player of each class.
func playerOfEachClass() []*proto.Player {
	return []*proto.Player{
		warrior(),
		{Class: proto.Class_ClassPaladin, Spec: &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}},
		{Class: proto.Class_ClassHunter, Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{PetType: proto.HunterOptions_Ravager, PetUptime: 1}}}}},
		{Class: proto.Class_ClassRogue, Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}}},
		{Class: proto.Class_ClassPriest, Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{ClassOptions: &proto.PriestOptions{}}}}},
		{Class: proto.Class_ClassShaman, Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}},
		{Class: proto.Class_ClassMage, Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}}},
		{Class: proto.Class_ClassWarlock, Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}}},
		{Class: proto.Class_ClassDruid, Spec: &proto.Player_FeralCatDruid{FeralCatDruid: &proto.FeralCatDruid{Options: &proto.FeralCatDruid_Options{ClassOptions: &proto.DruidOptions{}}}}},
	}
}

// The player at the start of a fight, with the items worn and, when any, others in the item swap set.
func fightWith(player *proto.Player, worn, swapped map[proto.ItemSlot]int32) (*core.Simulation, *core.Character) {
	items := func(ids map[proto.ItemSlot]int32) []*proto.ItemSpec {
		specs := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for slot := range specs {
			specs[slot] = &proto.ItemSpec{Id: ids[proto.ItemSlot(slot)]}
		}
		return specs
	}
	player.Name = "Tester"
	player.Race = proto.Race_RaceHuman
	player.Equipment = &proto.EquipmentSpec{Items: items(worn)}
	player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
	if len(swapped) > 0 {
		player.EnableItemSwap, player.ItemSwap = true, &proto.ItemSwap{Items: items(swapped)}
	}
	sim := core.NewSim(&proto.RaidSimRequest{
		SimOptions: &proto.SimOptions{RandomSeed: 1},
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  STEncounter,
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

// Every class can wear every registered set, worn or in the item swap set. Some sets state no class allowlist and have
// bonuses that cast the wearer to the class they are made for.
func TestEverySetOnEveryClass(t *testing.T) {
	madeFor := map[string]proto.Class{
		"Bold Armor":         proto.Class_ClassWarrior,
		"Beast Lord Armor":   proto.Class_ClassHunter,
		"Cryptstalker Armor": proto.Class_ClassHunter,
	}
	for _, set := range core.ItemSets() {
		pieces := map[proto.ItemSlot]int32{}
		for _, item := range set.Items() {
			for _, slot := range core.EligibleSlotsForItem(&item) {
				if pieces[slot] == 0 && int(slot) <= int(proto.ItemSlot_ItemSlotRanged) {
					pieces[slot] = item.ID
					break
				}
			}
		}
		if len(pieces) < 2 {
			t.Errorf("%s fills %d slots", set.Name, len(pieces))
		}
		for _, player := range playerOfEachClass() {
			t.Run(fmt.Sprintf("%s/%s", set.Name, player.Class), func(t *testing.T) {
				defer func() {
					if err := recover(); err != nil {
						t.Errorf("it crashed the sim: %v", err)
					}
				}()
				_, worn := fightWith(player, pieces, nil)
				if class, ok := madeFor[set.Name]; ok {
					hasBonus := slices.ContainsFunc(worn.GetAuras(), func(aura *core.Aura) bool {
						return aura.Label == set.Name+" 4P" && !aura.ActionID.IsEmptyAction()
					})
					if hasBonus != (player.Class == class) {
						t.Errorf("it has the 4-piece bonus: %v", hasBonus)
					}
				}
				fightWith(player, nil, pieces)
			})
		}
	}
}

// Beast-tamer's Shoulders raise the pet's damage and crit, and do nothing without a pet.
func TestBeastTamersShouldersWithoutAPet(t *testing.T) {
	const shoulders = 30892
	for _, pet := range []proto.HunterOptions_PetType{proto.HunterOptions_PetNone, proto.HunterOptions_Ravager} {
		petDamage := func(worn map[proto.ItemSlot]int32) float64 {
			_, hunter := fightWith(&proto.Player{Class: proto.Class_ClassHunter, Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{
				Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{PetType: pet, PetUptime: 1}}}}}, worn, nil)
			if hasPet := len(hunter.Pets) > 0; hasPet != (pet != proto.HunterOptions_PetNone) {
				t.Fatalf("%s: the hunter has a pet: %v", pet, hasPet)
			} else if !hasPet {
				return 0
			}
			return hunter.Pets[0].PseudoStats.DamageDealtMultiplier
		}
		bare, with := petDamage(nil), petDamage(map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotShoulder: shoulders})
		if !core.WithinToleranceFloat64(bare*1.03, with, 1e-9) {
			t.Errorf("%s: pet damage multiplier %v with the shoulders, %v without", pet, with, bare)
		}
	}
}

// Blinkstrike waits in the item swap set of any class, and procs once it is swapped in.
func TestBlinkstrikeInTheItemSwapSet(t *testing.T) {
	const blinkstrike = 31332
	for _, player := range playerOfEachClass() {
		t.Run(player.Class.String(), func(t *testing.T) {
			defer func() {
				if err := recover(); err != nil {
					t.Errorf("it crashed the sim: %v", err)
				}
			}()
			weapons := map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: dragonmaw}
			sim, character := fightWith(player, weapons, map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: blinkstrike})
			proc := character.GetAura("Blinkstrike")
			if proc.IsActive() || proc.Dpm.Chance(core.ProcMaskMeleeMHAuto, sim) > 0 {
				t.Error("it can proc while it is not worn")
			}
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			swings := character.AutoAttacks.AutoSwingMelee
			if canProc := proc.IsActive() && proc.Dpm.Chance(core.ProcMaskMeleeMHAuto, sim) > 0; canProc != swings {
				t.Errorf("it can proc once swapped in: %v, and the class swings: %v", canProc, swings)
			}
		})
	}
}
