//go:build with_db

package sim

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// An oil counts in the consumes stage of the stats, once for each weapon that carries it. A shield or a held item takes
// none, and Windfury Totem takes the main hand.
func TestWeaponOils(t *testing.T) {
	const dagger, staff, shield, heldItem = 28768, 30883, 28825, 28728
	const superiorWizardOil, blessedWizardOil = 28017, 28898
	windfury := &proto.PartyBuffs{WindfuryTotem: proto.TristateEffect_TristateEffectRegular}

	for _, tc := range []struct {
		name              string
		mainHand, offHand int32
		consumables       *proto.ConsumesSpec
		partyBuffs        *proto.PartyBuffs
		want, wantUndead  float64
	}{
		{"on a dagger", dagger, 0, &proto.ConsumesSpec{MhImbueId: superiorWizardOil}, nil, 42, 0},
		{"on a staff", staff, 0, &proto.ConsumesSpec{MhImbueId: superiorWizardOil}, nil, 42, 0},
		{"on two daggers", dagger, dagger, &proto.ConsumesSpec{MhImbueId: superiorWizardOil, OhImbueId: superiorWizardOil}, nil, 84, 0},
		{"on an empty hand", 0, 0, &proto.ConsumesSpec{MhImbueId: superiorWizardOil}, nil, 0, 0},
		{"on a shield", dagger, shield, &proto.ConsumesSpec{OhImbueId: superiorWizardOil}, nil, 0, 0},
		{"on a held item", dagger, heldItem, &proto.ConsumesSpec{OhImbueId: superiorWizardOil}, nil, 0, 0},
		{"under Windfury Totem", dagger, dagger, &proto.ConsumesSpec{MhImbueId: superiorWizardOil, OhImbueId: superiorWizardOil}, windfury, 42, 0},
		{"on the swap set alone", dagger, 0, &proto.ConsumesSpec{SwapMhImbueId: superiorWizardOil}, nil, 0, 0},
		{"against Undead", dagger, 0, &proto.ConsumesSpec{MhImbueId: blessedWizardOil}, nil, 0, 60},
	} {
		t.Run(tc.name, func(t *testing.T) {
			spellDamage := func(consumables *proto.ConsumesSpec) (gear, consumes, undead float64) {
				items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
				swap := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
				for i := range items {
					items[i], swap[i] = &proto.ItemSpec{}, &proto.ItemSpec{}
				}
				items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: tc.mainHand}
				items[proto.ItemSlot_ItemSlotOffHand] = &proto.ItemSpec{Id: tc.offHand}
				swap[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: staff}
				target := core.NewDefaultTarget()
				target.MobType = proto.MobType_MobTypeUndead
				result := core.ComputeStats(&proto.ComputeStatsRequest{
					Raid: core.SinglePlayerRaidProto(&proto.Player{
						Class: proto.Class_ClassShaman, Race: proto.Race_RaceTroll,
						Spec:           &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
						Equipment:      &proto.EquipmentSpec{Items: items},
						EnableItemSwap: true, ItemSwap: &proto.ItemSwap{Items: swap},
						Consumables: consumables,
						Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
					}, tc.partyBuffs, nil, nil),
					Encounter: &proto.Encounter{Duration: 60, Targets: []*proto.Target{target}},
				})
				if result.ErrorResult != "" {
					t.Fatal(result.ErrorResult)
				}
				player := result.RaidStats.Parties[0].Players[0]
				for _, bonus := range player.MobTypeBonuses {
					undead += bonus.Stats[int32(stats.SpellDamage)]
				}
				return player.GearStats.Stats[stats.SpellDamage], player.ConsumesStats.Stats[stats.SpellDamage], undead
			}

			bareGear, bare, bareUndead := spellDamage(&proto.ConsumesSpec{})
			gear, consumes, undead := spellDamage(tc.consumables)
			if gear != bareGear {
				t.Errorf("%v spell damage from gear, want %v as without the oil", gear, bareGear)
			}
			if consumes-bare != tc.want || undead-bareUndead != tc.wantUndead {
				t.Errorf("%v more spell damage and %v against Undead, want %v and %v", consumes-bare, undead-bareUndead, tc.want, tc.wantUndead)
			}
		})
	}
}
