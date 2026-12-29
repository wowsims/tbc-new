package protection

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

const stormherald, blinkstrike = 28442, 31332

func newProtection(talents string, items map[proto.ItemSlot]int32) (*core.Simulation, *ProtectionPaladin) {
	gear := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range gear {
		gear[i] = &proto.ItemSpec{Id: items[proto.ItemSlot(i)]}
	}
	swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range swap {
		swap[i] = &proto.ItemSpec{}
	}
	swap[proto.ItemSlot_ItemSlotMainHand].Id = stormherald
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(core.WithSpec(&proto.Player{
			Class:          proto.Class_ClassPaladin,
			Race:           proto.Race_RaceBloodElf,
			TalentsString:  talents,
			Equipment:      &proto.EquipmentSpec{Items: gear},
			EnableItemSwap: true,
			ItemSwap:       &proto.ItemSwap{Items: swap},
			Rotation:       &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, DefaultOptions), nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].(*ProtectionPaladin)
}

// Fanaticism lowers all threat by 30%, except under Righteous Fury.
func TestFanaticismStopsUnderRighteousFury(t *testing.T) {
	const fanaticism = "--000000000000000000005"
	sim, prot := newProtection(fanaticism, nil)
	white, consecration := prot.AutoAttacks.MHAuto(), prot.GetSpell(core.ActionID{SpellID: 27173})
	fury := prot.GetAura("Righteous Fury")
	check := func(when string, wantWhite, wantHoly float64) {
		t.Helper()
		if got := white.ThreatMultiplier; !core.WithinToleranceFloat64(wantWhite, got, 1e-9) {
			t.Errorf("%s: white swing threat x%v, want x%v", when, got, wantWhite)
		}
		if got := consecration.ThreatMultiplier; !core.WithinToleranceFloat64(wantHoly, got, 1e-9) {
			t.Errorf("%s: Consecration threat x%v, want x%v", when, got, wantHoly)
		}
	}
	check("without Righteous Fury", 0.7, 0.7)
	fury.Activate(sim)
	check("with Righteous Fury", 1, 1.6)
	fury.Deactivate(sim)
	check("after Righteous Fury", 0.7, 0.7)
}

// One-Handed Weapon Specialization raises damage, not healing, and only with a one-handed weapon in the main hand.
func TestOneHandedWeaponSpecializationNeedsAOneHandedWeapon(t *testing.T) {
	const specialization = "-00000000000000005"
	sim, prot := newProtection(specialization, map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotMainHand: blinkstrike})
	judgement, heal := prot.GetSpell(core.ActionID{SpellID: 27157}), prot.GetSpell(core.ActionID{SpellID: 27136})
	damage := func() float64 {
		return judgement.AttackerDamageMultiplier(judgement.Unit.AttackTables[prot.CurrentTarget.UnitIndex], false)
	}
	if got := damage(); !core.WithinToleranceFloat64(1.05, got, 1e-9) {
		t.Errorf("one-handed weapon: damage x%v, want x1.05", got)
	}
	if got := heal.DamageMultiplier; got != 1 {
		t.Errorf("one-handed weapon: healing x%v, want x1", got)
	}
	prot.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Swap1, false)
	if got := damage(); !core.WithinToleranceFloat64(1, got, 1e-9) {
		t.Errorf("two-handed weapon: damage x%v, want x1", got)
	}
	prot.ItemSwap.SwapItems(sim, proto.APLActionItemSwap_Main, false)
	if got := damage(); !core.WithinToleranceFloat64(1.05, got, 1e-9) {
		t.Errorf("one-handed weapon again: damage x%v, want x1.05", got)
	}
}

// Toughness raises the armor of items, not the armor from agility.
func TestToughnessRaisesItemArmor(t *testing.T) {
	const toughness, chest = "-00005", 30123 // Crystalforge Chestguard
	armor := func(talents string, items map[proto.ItemSlot]int32) float64 {
		_, prot := newProtection(talents, items)
		return prot.GetStat(stats.Armor)
	}
	worn := map[proto.ItemSlot]int32{proto.ItemSlot_ItemSlotChest: chest}
	bare := armor("", nil)
	if got := armor(toughness, nil); got != bare {
		t.Errorf("%v armor without items, want %v", got, bare)
	}
	if got, want := armor(toughness, worn)-armor("", worn), 0.1*(armor("", worn)-bare); !core.WithinToleranceFloat64(want, got, 0.01) {
		t.Errorf("%v more armor with the chest, want %v", got, want)
	}
}

// Logs list 708 mana, 24% of base mana, and the paladin's mana drops by as much.
func TestRighteousFuryCost(t *testing.T) {
	_, prot := newProtection("", nil)
	if got := prot.GetSpell(core.ActionID{SpellID: 25780}).Cost.GetCurrentCost(); got != 708 {
		t.Errorf("Righteous Fury costs %v mana, want 708", got)
	}
}
