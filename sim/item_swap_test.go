//go:build with_db

package sim

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const dragonmaw, bladeOfMisfortune, skullflameShield = 28438, 31134, 1168

// A fight at its start, with Dragonmaws in both hands and the given weapons in the swap set.
func newSwapFight(player *proto.Player, mainHand, offHand int32) (*core.Simulation, *core.Character) {
	hands := func(mainHand, offHand int32) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: mainHand}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: offHand}
		return items
	}
	player.Race = proto.Race_RaceOrc
	player.Equipment = &proto.EquipmentSpec{Items: hands(dragonmaw, dragonmaw)}
	player.EnableItemSwap, player.ItemSwap = true, &proto.ItemSwap{Items: hands(mainHand, offHand)}
	player.Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

// After a swap back to two weapons both hands are due at once, the main hand first. When the rotation swaps at that
// swing to a set without an off hand weapon, the off hand has nothing left to swing.
func TestSwapAtMainHandSwingStopsOffHand(t *testing.T) {
	for _, tc := range []struct {
		name              string
		mainHand, offHand int32
	}{
		{"two-hander", bladeOfMisfortune, 0},
		{"shield", dragonmaw, skullflameShield},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, character := newSwapFight(&proto.Player{
				Class: proto.Class_ClassWarrior,
				Spec:  &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}},
			}, tc.mainHand, tc.offHand)
			auto := &character.AutoAttacks

			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			if auto.MainhandSwingAt() != auto.OffhandSwingAt() {
				t.Fatalf("the hands swing at %s and %s, want the same time", auto.MainhandSwingAt(), auto.OffhandSwingAt())
			}
			auto.SetReplaceMHSwing(func(sim *core.Simulation, mhSwingSpell *core.Spell) *core.Spell {
				character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				return mhSwingSpell
			})
			for !sim.Step() {
			}

			target := sim.Encounter.ActiveTargetUnits[0].UnitIndex
			mainHand, offHand := auto.MHAuto().SpellMetrics[target], auto.OHAuto().SpellMetrics[target]
			if mainHand.Casts == 0 || math.IsNaN(mainHand.TotalDamage) {
				t.Errorf("the main hand swings %d times for %v damage", mainHand.Casts, mainHand.TotalDamage)
			}
			if offHand.Casts != 0 {
				t.Errorf("the off hand swings %d times for %v damage without a weapon", offHand.Casts, offHand.TotalDamage)
			}
		})
	}
}

// Without an off hand weapon the next attack is the main hand's, also where a shaman syncs the swings.
func TestNextAttackWithoutOffHand(t *testing.T) {
	for _, syncType := range []proto.ShamanSyncType{
		proto.ShamanSyncType_NoSync, proto.ShamanSyncType_SyncMainhandOffhandSwings,
		proto.ShamanSyncType_DelayOffhandSwings, proto.ShamanSyncType_Auto,
	} {
		t.Run(syncType.String(), func(t *testing.T) {
			sim, character := newSwapFight(&proto.Player{
				Class: proto.Class_ClassShaman,
				Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
					ClassOptions: &proto.ShamanOptions{}, SyncType: syncType,
				}}},
			}, bladeOfMisfortune, 0)
			auto := &character.AutoAttacks

			character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			for !sim.Step() {
				if next := auto.NextAttackAt(); next != auto.MainhandSwingAt() {
					t.Fatalf("at %s the next attack is at %s, want the main hand's at %s", sim.CurrentTime, next, auto.MainhandSwingAt())
				}
			}
		})
	}
}

// A weapon swap before the pull changes what the hands swing: a fight that starts in the swap set is one with those
// weapons held from the start. A swap back leaves nothing of the swap set behind, and neither does the next iteration.
func TestWeaponSwapBeforeThePull(t *testing.T) {
	const dagger, crossbow, bow = 28768, 28397, 30906
	hunter := func() *proto.Player {
		return &proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{}}}},
		}
	}
	twoHander := slotItems{mainHandSlot: {Id: bladeOfMisfortune}}
	twoMaces := slotItems{mainHandSlot: {Id: dragonmaw}, offHandSlot: {Id: dragonmaw}}
	twoDaggers := slotItems{mainHandSlot: {Id: dagger}, offHandSlot: {Id: dagger}}
	shield := slotItems{mainHandSlot: {Id: dagger}, offHandSlot: {Id: skullflameShield}}

	const swap = `{"action": {"itemSwap": {"swapSet": "Swap1"}}, "doAtValue": {"const": {"val": "-1s"}}}`
	const swapToMainFirst = `{"action": {"itemSwap": {"swapSet": "Main"}}, "doAtValue": {"const": {"val": "-5s"}}}`
	// The sim swaps back at the pull, unless the last action in the list swaps to the main set.
	const swapsBack, stays = swap, swap + "," + swapToMainFirst

	type hand struct{ minDamage, speed float64 }
	type swings struct {
		mainHand, offHand, ranged hand
		dualWielding, canBlock    bool
		offHandAt                 time.Duration
	}
	// What the player swings at the pull of the given iteration.
	atThePull := func(player *proto.Player, gear, swap slotItems, prepull string, iteration int) swings {
		player.Rotation = core.APLRotationFromJsonString(`{"type": "TypeAPL", "prepullActions": [` + prepull + `]}`)
		sim, character := newGearFight(player, gear, swap)
		for range iteration - 1 {
			for !sim.Step() {
			}
			sim.Cleanup()
			sim.Reset()
			sim.PrePull()
		}
		for sim.CurrentTime < 0 {
			sim.Step()
		}
		auto := &character.AutoAttacks
		of := func(weapon *core.Weapon) hand { return hand{weapon.BaseDamageMin, weapon.SwingSpeed} }
		return swings{
			of(auto.MH()), of(auto.OH()), of(auto.Ranged()), auto.IsDualWielding, character.PseudoStats.CanBlock,
			auto.OffhandSwingAt().Truncate(50 * time.Millisecond), // The pull adds a few random milliseconds.
		}
	}

	for _, tc := range []struct {
		name       string
		player     func() *proto.Player
		gear, swap slotItems
	}{
		{"two-hander to two maces", warriorPlayer, twoHander, twoMaces},
		{"two maces to two-hander", warriorPlayer, twoMaces, twoHander},
		{"two maces to two daggers", warriorPlayer, twoMaces, twoDaggers},
		{"two maces to shield", warriorPlayer, twoMaces, shield},
		{"crossbow to bow", hunter, slotItems{rangedSlot: {Id: crossbow}}, slotItems{rangedSlot: {Id: bow}}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, iteration := range []int{1, 2} {
				if got, want := atThePull(tc.player(), tc.gear, tc.swap, stays, iteration), atThePull(tc.player(), tc.swap, nil, "", 1); got != want {
					t.Errorf("iteration %d, in the swap set: %+v, want %+v", iteration, got, want)
				}
				if got, want := atThePull(tc.player(), tc.gear, tc.swap, swapsBack, iteration), atThePull(tc.player(), tc.gear, nil, "", 1); got != want {
					t.Errorf("iteration %d, swapped back: %+v, want %+v", iteration, got, want)
				}
			}
		})
	}
}

// Run speed from two sources counts once, and stays as long as one of them is worn.
func TestRunSpeedAfterSwap(t *testing.T) {
	const catsSwiftness, boarsSpeed, swiftSkyfireDiamond = 2939, 2940, 25894
	const boots, helm = 28545, 28963 // Any boots, and a helm with a meta socket.
	boot := func(enchant int32) *proto.ItemSpec { return &proto.ItemSpec{Id: boots, Enchant: enchant} }
	const feet, head = proto.ItemSlot_ItemSlotFeet, proto.ItemSlot_ItemSlotHead
	meta := &proto.ItemSpec{Id: helm, Gems: []int32{swiftSkyfireDiamond}}

	for _, tc := range []struct {
		name            string
		gear, swap      slotItems
		worn, swappedIn float64
	}{
		{"Cat's Swiftness, then Boar's Speed", slotItems{feet: boot(catsSwiftness)}, slotItems{feet: boot(boarsSpeed)}, 1.08, 1.08},
		{"Boar's Speed, then Cat's Swiftness", slotItems{feet: boot(boarsSpeed)}, slotItems{feet: boot(catsSwiftness)}, 1.08, 1.08},
		{"Boar's Speed, then no enchant", slotItems{feet: boot(boarsSpeed)}, slotItems{feet: boot(0)}, 1.08, 1},
		{"a meta gem and Boar's Speed, then the gem alone", slotItems{head: meta, feet: boot(boarsSpeed)}, slotItems{feet: boot(0)}, 1.08, 1.08},
	} {
		sim, character := newGearFight(warriorPlayer(), tc.gear, tc.swap)
		sim.CurrentTime = -10 * time.Second // Armor only swaps before the pull.
		check := func(when string, want float64) {
			t.Helper()
			if got := character.PseudoStats.MovementSpeedMultiplier; !core.WithinToleranceFloat64(want, got, 1e-9) {
				t.Errorf("%s: %v times the run speed %s, want %v", tc.name, got, when, want)
			}
		}
		check("at the start", tc.worn)
		character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
		check("after the swap", tc.swappedIn)
		character.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
		check("after the swap back", tc.worn)
	}
}
