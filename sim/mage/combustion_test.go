package mage

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Combustion looks out for Ignite, which only a mage with that talent has.
func TestCombustionWithoutIgnite(t *testing.T) {
	const combustion, fireball = 11129, 27070
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll,
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{
				ClassOptions: &proto.MageOptions{DefaultMageArmor: proto.MageArmor_MageArmorMageArmor},
			}}},
			TalentsString: "-" + strings.Repeat("0", 18) + "1-",
			Equipment:     &proto.EquipmentSpec{},
			Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
				{"action": {"castSpell": {"spellId": {"spellId": 11129}}}},
				{"action": {"castSpell": {"spellId": {"spellId": 27070}}}}
			]}`),
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	casts := map[int32]int32{}
	for _, action := range result.RaidMetrics.Parties[0].Players[0].Actions {
		for _, target := range action.Targets {
			casts[action.Id.GetSpellId()] += target.Casts
		}
	}
	if casts[combustion] == 0 || casts[fireball] == 0 {
		t.Errorf("%d casts of Combustion and %d of Fireball, want both", casts[combustion], casts[fireball])
	}
}

// Combustion (11129) lacks Can Proc From Procs: a Fire hit of the mage's spells adds a stack, one that a proc deals does not.
func TestCombustionIgnoresProcs(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll,
			Spec:          &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
			TalentsString: "-" + strings.Repeat("0", 18) + "1-",
			Equipment:     &proto.EquipmentSpec{},
			Rotation:      &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	}, simsignals.CreateSignals())
	sim.Reset()

	mage := sim.Raid.Parties[0].Players[0].(MageAgent).GetMage()
	combustion := mage.GetAura("Combustion")
	combustion.Activate(sim)
	for _, tc := range []struct {
		flags core.SpellFlag
		want  int32
	}{{core.SpellFlagProc, 0}, {core.SpellFlagNone, 1}} {
		hit := &core.Spell{Unit: &mage.Unit, SpellSchool: core.SpellSchoolFire, ProcMask: core.ProcMaskSpellDamage, Flags: tc.flags}
		mage.OnSpellHitDealt(sim, hit, &core.SpellResult{Target: mage.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		if stacks := combustion.GetStacks(); stacks != tc.want {
			t.Errorf("%d stacks after a Fire hit with flags %d, want %d", stacks, tc.flags, tc.want)
		}
	}
}
