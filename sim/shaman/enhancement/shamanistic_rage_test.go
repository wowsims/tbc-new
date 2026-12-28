package enhancement

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Shamanistic Rage gives mana for white swings and for the hits of Stormstrike, not for those of Windfury Weapon.
func TestShamanisticRageProcs(t *testing.T) {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand].Id = dragonmaw
	items[proto.ItemSlot_ItemSlotOffHand].Id = dragonmaw
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
				ClassOptions: &proto.ShamanOptions{ImbueMh: windfury},
				ImbueOh:      windfury,
			}}},
			TalentsString: "-" + strings.Repeat("0", 18) + "101",
			Equipment:     &proto.EquipmentSpec{Items: items},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()
	sim.PrePull()
	sim.Step()
	shaman := sim.Raid.Parties[0].Players[0].(*EnhancementShaman)
	shaman.AutoAttacks.CancelAutoSwing(sim)
	shaman.GetAura("Shamanistic Rage").Activate(sim)

	for _, tc := range []struct {
		hit   string
		spell *core.Spell
		want  bool
	}{
		{"white swing", shaman.AutoAttacks.MHAuto(), true},
		{"main hand of Stormstrike", shaman.GetSpell(core.ActionID{SpellID: 17364, Tag: 1}), true},
		{"off hand of Stormstrike", shaman.GetSpell(core.ActionID{SpellID: 17364, Tag: 2}), true},
		{"Windfury Weapon", shaman.GetSpell(core.ActionID{SpellID: 25505, Tag: 1}), false},
	} {
		shaman.SpendMana(sim, shaman.CurrentMana(), shaman.NewManaMetrics(tc.spell.ActionID))
		for range 50 {
			shaman.OnSpellHitDealt(sim, tc.spell, &core.SpellResult{Target: shaman.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
		}
		for end := sim.CurrentTime + 100*time.Millisecond; sim.CurrentTime < end; {
			sim.Step()
		}
		if got := shaman.CurrentMana() > 0; got != tc.want {
			t.Errorf("fifty hits (%s) give mana: %v, want %v", tc.hit, got, tc.want)
		}
	}
}
