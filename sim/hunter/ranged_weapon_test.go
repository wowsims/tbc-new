package hunter

import (
	"fmt"
	"math"
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const sunfuryBowID, serpentSpineLongbowID = 28772, 30105

func rangedOnly(ranged int32) []*proto.ItemSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotRanged] = &proto.ItemSpec{Id: ranged}
	return items
}

// A hunter that wears one ranged weapon and swaps to another one.
func swappingHunter(worn, swapped int32, talents string, quiver proto.HunterOptions_QuiverBonus) (*core.Simulation, *Hunter) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassHunter, Race: proto.Race_RaceOrc, TalentsString: talents,
			Spec: &proto.Player_Hunter{Hunter: &proto.Hunter{Options: &proto.Hunter_Options{ClassOptions: &proto.HunterOptions{
				Ammo: proto.HunterOptions_AdamantiteStinger, QuiverBonus: quiver,
			}}}},
			Equipment:      &proto.EquipmentSpec{Items: rangedOnly(worn)},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: rangedOnly(swapped)},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	return sim, sim.Raid.Parties[0].Players[0].(*Hunter)
}

// Hawk Eye's 6 yards belong to the hunter, so every ranged weapon an item swap puts on has them.
func TestHawkEyeWithAnItemSwap(t *testing.T) {
	sim, hunter := swappingHunter(sunfuryBowID, serpentSpineLongbowID, DefaultSVTalents, proto.HunterOptions_QuiverNone)
	want := HunterBaseMaxRange + 2*float64(hunter.Talents.HawkEye)
	if hunter.Talents.HawkEye == 0 {
		t.Fatal("the talents have no Hawk Eye")
	}
	check := func(when string) {
		t.Helper()
		if got := hunter.AutoAttacks.Ranged().MaxRange; got != want {
			t.Errorf("%s: Auto Shot reaches %v yards, want %v", when, got, want)
		}
	}

	sim.Reset()
	check("iteration start")
	hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	check("swapped")
	hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
	check("swapped back")
}

// Thori'dal brings its own 15% haste in place of the quiver's, and Auto Shot fires at the haste of the bow in hand.
func TestQuiverHasteWithAnItemSwap(t *testing.T) {
	speed := map[int32]float64{sunfuryBowID: 2.9, ThoridalTheStarsFuryItemID: 2.7}
	for _, tc := range []struct {
		name          string
		worn, swapped int32
	}{
		{"from Thori'dal", ThoridalTheStarsFuryItemID, sunfuryBowID},
		{"to Thori'dal", sunfuryBowID, ThoridalTheStarsFuryItemID},
	} {
		for quiver, haste := range map[proto.HunterOptions_QuiverBonus]float64{
			proto.HunterOptions_QuiverNone: 1, proto.HunterOptions_Speed10: 1.1, proto.HunterOptions_Speed15: 1.15,
		} {
			for _, at := range []time.Duration{-5 * time.Second, 0, 5 * time.Second} {
				sim, hunter := swappingHunter(tc.worn, tc.swapped, "", quiver)
				check := func(when string, held int32) {
					t.Helper()
					want := core.TernaryFloat64(held == ThoridalTheStarsFuryItemID, 1.15, haste)
					if got := hunter.TotalRangedHasteMultiplier(); !core.WithinToleranceFloat64(want, got, 1e-9) {
						t.Errorf("%s, %s, swap at %s, %s: ranged haste %v, want %v", tc.name, quiver, at, when, got, want)
					}
					if got, want := hunter.AutoAttacks.RangedSwingSpeed(), core.DurationFromSeconds(speed[held]/want); got != want {
						t.Errorf("%s, %s, swap at %s, %s: a shot every %s, want %s", tc.name, quiver, at, when, got, want)
					}
				}

				for range 2 {
					sim.Reset()
					check("iteration start", tc.worn)
					sim.CurrentTime = at
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
					check("swapped", tc.swapped)
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
					check("swapped back", tc.worn)
					hunter.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
					sim.Cleanup()
				}
			}
		}
	}
}

// The damage of a hunter's melee swings and Steady Shots, and the number of Auto Shots, over two iterations.
type hunterDamage struct {
	melee, steadyShot float64
	autoShots         int32
}

func runHunter(t *testing.T, player *proto.Player, rotation ...string) (damage hunterDamage) {
	t.Helper()
	player.Class, player.Race, player.Spec = proto.Class_ClassHunter, proto.Race_RaceOrc, DefaultOptions
	player.Rotation = core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [` + strings.Join(rotation, ",") + `]}`)
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 2, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	metrics := result.RaidMetrics.Parties[0].Players[0]
	if math.IsNaN(metrics.Dps.Avg) {
		t.Fatal("the hunter's DPS is no number")
	}
	for _, action := range metrics.Actions {
		for _, target := range action.Targets {
			switch {
			case action.Id.GetOtherId() == proto.OtherAction_OtherActionAttack:
				damage.melee += target.Damage
			case action.Id.GetOtherId() == proto.OtherAction_OtherActionShoot:
				damage.autoShots += target.Casts
			case action.Id.GetSpellId() == 34120:
				damage.steadyShot += target.Damage
			}
		}
	}
	return damage
}

const castSteadyShot = `{"action": {"castSpell": {"spellId": {"spellId": 34120}}}}`

// Wears the swap set from one moment until another.
func swapBetween(from, until time.Duration) string {
	return fmt.Sprintf(`
		{"action": {"itemSwap": {"swapSet": "Main"}, "condition": {"cmp": {"op": "OpGe", "lhs": {"currentTime": {}}, "rhs": {"const": {"val": "%[2]dms"}}}}}},
		{"action": {"itemSwap": {"swapSet": "Swap1"}, "condition": {"and": {"vals": [
			{"cmp": {"op": "OpGe", "lhs": {"currentTime": {}}, "rhs": {"const": {"val": "%[1]dms"}}}},
			{"cmp": {"op": "OpLt", "lhs": {"currentTime": {}}, "rhs": {"const": {"val": "%[2]dms"}}}}
		]}}}}`, from.Milliseconds(), until.Milliseconds())
}

// A hunter with an empty ranged slot fights on with the melee weapon, and shoots as long as an item swap puts a bow on.
func TestNoRangedWeapon(t *testing.T) {
	const slicer = 28295
	gear := rangedOnly(0)
	gear[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: slicer}
	hunter := func(distance float64) *proto.Player {
		return &proto.Player{
			TalentsString: DefaultSVTalents,
			Equipment:     &proto.EquipmentSpec{Items: gear}, DistanceFromTarget: distance,
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: rangedOnly(sunfuryBowID)},
		}
	}

	if got := runHunter(t, hunter(5), castSteadyShot); got.melee == 0 || got.autoShots != 0 || got.steadyShot != 0 {
		t.Errorf("in melee range without a bow: %+v, want melee swings alone", got)
	}
	for _, distance := range []float64{20, 40} {
		if got := runHunter(t, hunter(distance), swapBetween(20*time.Second, time.Minute), castSteadyShot); got.autoShots == 0 || got.steadyShot == 0 {
			t.Errorf("%v yards away, a bow after 20 seconds: %+v, want Auto Shots and Steady Shots", distance, got)
		}
	}

	// The bow comes off again, and no shot is due.
	sim, swapper := swappingHunter(0, sunfuryBowID, "", proto.HunterOptions_QuiverNone)
	sim.Reset()
	swapper.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	swapper.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
	if at := swapper.AutoAttacks.NextRangedAttackAt(); at != core.NeverExpires {
		t.Errorf("an Auto Shot is due at %s after the bow came off", at)
	}

	// Between two shots and while one winds up.
	kept := runHunter(t, hunter(20), swapBetween(10*time.Second, time.Minute), castSteadyShot)
	for at := 20 * time.Second; at < 23*time.Second; at += 100 * time.Millisecond {
		got := runHunter(t, hunter(20), swapBetween(10*time.Second, at), castSteadyShot)
		if got.autoShots == 0 || got.autoShots > kept.autoShots/2 {
			t.Errorf("a bow from 10s to %s: %d Auto Shots, and %d with the bow until the end", at, got.autoShots, kept.autoShots)
		}
	}
}

// An item swap starts and stops Auto Shot by the range of the weapon it puts on. A bow does not reach a target in melee
// range, a thrown weapon does, but not as far.
func TestAutoShotRangeWithAnItemSwap(t *testing.T) {
	const thrown = 30025 // Serpentshrine Shuriken
	for _, tc := range []struct {
		worn, swapped int32
		distance      float64
		before, after bool
	}{
		{thrown, sunfuryBowID, 5, true, false},
		{sunfuryBowID, thrown, 5, false, true},
		{sunfuryBowID, thrown, 3, false, true},
		{thrown, sunfuryBowID, 33, false, true},
		{sunfuryBowID, thrown, 33, true, false},
	} {
		hunter := &proto.Player{
			Equipment: &proto.EquipmentSpec{Items: rangedOnly(tc.worn)}, DistanceFromTarget: tc.distance,
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: rangedOnly(tc.swapped)},
		}
		stays := runHunter(t, hunter).autoShots
		swaps := runHunter(t, hunter, swapBetween(30*time.Second, time.Minute)).autoShots
		if (stays > 0) != tc.before || tc.before && (swaps == 0 || swaps > stays*2/3) || !tc.before && (swaps > 0) != tc.after {
			t.Errorf("%d to %d at %v yards: %d Auto Shots without a swap and %d with one after 30s of 60", tc.worn, tc.swapped, tc.distance, stays, swaps)
		}
	}
}
