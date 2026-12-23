package enhancement

import (
	"fmt"
	"math"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

const (
	none        = proto.ShamanImbue_NoImbue
	windfury    = proto.ShamanImbue_WindfuryWeapon
	flametongue = proto.ShamanImbue_FlametongueWeapon
	frostbrand  = proto.ShamanImbue_FrostbrandWeapon
)

type imbues struct{ mainHand, offHand proto.ShamanImbue }

const dragonmaw, foolsBane, bladeOfMisfortune, skullflameShield, astralOrb = 28438, 28657, 31134, 1168, 15987

type weapons struct{ mainHand, offHand int32 }

func newImbuedShaman(worn, swapped imbues, consumables *proto.ConsumesSpec, partyBuffs *proto.PartyBuffs) (*core.Simulation, *EnhancementShaman) {
	return newShamanWithSwapSet(weapons{foolsBane, foolsBane}, worn, swapped, consumables, partyBuffs)
}

func newShamanWithSwapSet(swapSet weapons, worn, swapped imbues, consumables *proto.ConsumesSpec, partyBuffs *proto.PartyBuffs) (*core.Simulation, *EnhancementShaman) {
	hands := func(set weapons) []*proto.ItemSpec {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: set.mainHand}
		items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: set.offHand}
		return items
	}

	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
				ClassOptions: &proto.ShamanOptions{ImbueMh: worn.mainHand, ImbueMhSwap: swapped.mainHand},
				ImbueOh:      worn.offHand, ImbueOhSwap: swapped.offHand,
			}}},
			Equipment:      &proto.EquipmentSpec{Items: hands(weapons{dragonmaw, dragonmaw})},
			EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: hands(swapSet)},
			Consumables: consumables,
			Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, partyBuffs, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*EnhancementShaman)
}

// Frostbrand Attack (25501) states 245 to 246 damage at level 70.
func TestFrostbrandDamage(t *testing.T) {
	sim, enh := newImbuedShaman(imbues{mainHand: frostbrand}, imbues{}, nil, nil)
	attack := enh.GetSpell(core.ActionID{SpellID: 8033})
	target := sim.Encounter.ActiveTargetUnits[0]
	for range 200 {
		attack.Cast(sim, target)
	}

	metrics := attack.SpellMetrics[target.UnitIndex]
	hit := (metrics.TotalDamage - metrics.TotalCritDamage) / float64(metrics.Hits)
	if metrics.Hits == 0 || hit < 245 || hit > 246 {
		t.Errorf("%d hits of %v damage on average, want 245 to 246", metrics.Hits, hit)
	}
}

// A weapon holds one temporary enchant, so Windfury Totem works only while the main hand carries no imbue.
func TestMainHandImbueBlocksWindfuryTotem(t *testing.T) {
	for _, tc := range []struct {
		name          string
		worn, swapped imbues
		totem         [3]bool // At the start, after a swap and after the swap back.
	}{
		{"no imbue", imbues{}, imbues{}, [3]bool{true, true, true}},
		{"off hands", imbues{offHand: frostbrand}, imbues{offHand: windfury}, [3]bool{true, true, true}},
		{"Frostbrand, then none", imbues{mainHand: frostbrand}, imbues{}, [3]bool{false, true, false}},
		{"Frostbrand, then only on the off hand", imbues{frostbrand, frostbrand}, imbues{offHand: frostbrand}, [3]bool{false, true, false}},
		{"Windfury, then only on the off hand", imbues{windfury, windfury}, imbues{offHand: windfury}, [3]bool{false, true, false}},
		{"Flametongue, then only on the off hand", imbues{flametongue, flametongue}, imbues{offHand: flametongue}, [3]bool{false, true, false}},
		{"none, then Frostbrand", imbues{}, imbues{mainHand: frostbrand}, [3]bool{true, false, true}},
		{"none, then Windfury", imbues{}, imbues{mainHand: windfury}, [3]bool{true, false, true}},
		{"none, then Flametongue", imbues{}, imbues{mainHand: flametongue}, [3]bool{true, false, true}},
		{"Windfury, then Flametongue", imbues{mainHand: windfury}, imbues{mainHand: flametongue}, [3]bool{false, false, false}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, enh := newImbuedShaman(tc.worn, tc.swapped, nil, &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular})
			totem := func() bool {
				enh.GetAura("Windfury Totem").Activate(sim) // The totem's next pulse.
				return enh.GetAura("Windfury Totem Trigger").IsActive()
			}
			var got [3]bool
			got[0] = totem()
			enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			got[1] = totem()
			enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
			got[2] = totem()
			if got != tc.totem {
				t.Errorf("Windfury Totem active: %v, want %v", got, tc.totem)
			}
		})
	}
}

// A hit procs an imbue when the weapon in that hand carries it, whichever of the four weapons do.
func TestImbuesFollowItemSwap(t *testing.T) {
	type hands struct{ mainHand, offHand bool }
	for _, tc := range []struct {
		imbue    proto.ShamanImbue
		attackID int32
	}{{windfury, 25505}, {flametongue, 25489}, {frostbrand, 8033}} {
		for combination := range 16 {
			worn, swapped := hands{combination&1 != 0, combination&2 != 0}, hands{combination&4 != 0, combination&8 != 0}
			t.Run(fmt.Sprintf("%s, worn %v, swapped %v", tc.imbue, worn, swapped), func(t *testing.T) {
				on := func(set hands) (result imbues) {
					if set.mainHand {
						result.mainHand = tc.imbue
					}
					if set.offHand {
						result.offHand = tc.imbue
					}
					return result
				}
				sim, enh := newImbuedShaman(on(worn), on(swapped), nil, nil)
				target := sim.Encounter.ActiveTargetUnits[0]
				attacks := func() (casts int32) {
					for _, spell := range enh.Spellbook {
						if spell.SpellID == tc.attackID {
							casts += spell.SpellMetrics[target.UnitIndex].Casts
						}
					}
					return casts
				}
				procs := func(swing *core.Spell) bool {
					before := attacks()
					for range 100 {
						swing.Cast(sim, target)
						if aura := enh.GetAura("Windfury Imbue"); aura != nil {
							aura.Icd.Reset()
						}
					}
					return attacks() > before
				}
				check := func(when string, want hands) {
					if got := (hands{procs(enh.AutoAttacks.MHAuto()), procs(enh.AutoAttacks.OHAuto())}); got != want {
						t.Errorf("%s: procs %v, want %v", when, got, want)
					}
				}

				check("at the start", worn)
				enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				check("after a swap", swapped)
				enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
				check("after the swap back", worn)
				enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
				sim.Cleanup()
				sim.Reset()
				check("in the next iteration", worn)
			})
		}
	}
}

// An imbue picked for a hand without a weapon in the swap set does nothing. With two imbued weapons Windfury Weapon has a
// chance of 36%, with one 20%.
func TestHandWithoutWeaponHoldsNoImbue(t *testing.T) {
	for _, tc := range []struct {
		name              string
		swapSet           weapons
		mainHand, offHand float64
	}{
		{"two weapons", weapons{foolsBane, foolsBane}, 0.36, 0.36},
		{"two-hander", weapons{mainHand: bladeOfMisfortune}, 0.2, 0},
		{"only an off hand", weapons{offHand: foolsBane}, 0, 0.2},
		{"shield", weapons{foolsBane, skullflameShield}, 0.2, 0},
		{"held item", weapons{foolsBane, astralOrb}, 0.2, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim, enh := newShamanWithSwapSet(tc.swapSet, imbues{}, imbues{windfury, windfury}, nil, nil)
			enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
			dpm := enh.GetAura("Windfury Imbue").Dpm
			mainHand, offHand := dpm.Chance(core.ProcMaskMeleeMHAuto, sim), dpm.Chance(core.ProcMaskMeleeOHAuto, sim)
			if mainHand != tc.mainHand || offHand != tc.offHand {
				t.Errorf("Windfury Weapon has a chance of %v and %v, want %v and %v", mainHand, offHand, tc.mainHand, tc.offHand)
			}
		})
	}
}

// Flametongue Weapon deals 35 damage per second of the swing speed of the weapon in the hand.
func TestFlametongueDamage(t *testing.T) {
	sim, enh := newImbuedShaman(imbues{mainHand: flametongue}, imbues{mainHand: flametongue}, nil, nil)
	attack := enh.GetSpell(core.ActionID{SpellID: 25489})
	metrics := &attack.SpellMetrics[sim.Encounter.ActiveTargetUnits[0].UnitIndex]
	check := func(weapon string, want float64) {
		fullHit := 0.0 // The highest one, as some are partly resisted.
		for range 50 {
			before := *metrics
			attack.Cast(sim, sim.Encounter.ActiveTargetUnits[0])
			if metrics.TotalCritDamage == before.TotalCritDamage {
				fullHit = max(fullHit, metrics.TotalDamage-before.TotalDamage)
			}
		}
		if math.Abs(fullHit-want) > 0.01 {
			t.Errorf("%s: hits for %v, want %v", weapon, fullHit, want)
		}
	}

	check("Dragonmaw", 2.7*35)
	enh.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	check("Fool's Bane", 2.6*35)
}
