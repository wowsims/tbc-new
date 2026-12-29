package mage

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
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

// Combustion (11129) starts at one stack. A hit of the mage's Fire spells adds one, a proc's or a bomb's does not.
func TestCombustionStacks(t *testing.T) {
	// Blast Wave and Combustion are the 15th and 19th Fire talents.
	sim, mage := newTestMage("-" + "0000000000000010001")
	combustion, blastWave := mage.GetAura("Combustion"), mage.GetSpell(core.ActionID{SpellID: blastWaveRank.SpellID})
	critBefore := blastWave.BonusCritPercent
	combustion.Activate(sim)
	if stacks := combustion.GetStacks(); stacks != 1 {
		t.Errorf("%d stacks at the start, want 1", stacks)
	}
	if got := blastWave.BonusCritPercent - critBefore; got != 10 {
		t.Errorf("Blast Wave gains %v%% crit at one stack, want 10%%", got)
	}
	for _, tc := range []struct {
		name  string
		mask  int64
		flags core.SpellFlag
		want  int32
	}{
		{"a proc", MageSpellIgnite, core.SpellFlagProc, 1},
		{"a bomb", MageSpellFlagNone, core.SpellFlagNone, 1},
		{"Fireball", MageSpellFireball, core.SpellFlagNone, 2},
		{"Blast Wave", MageSpellBlastWave, core.SpellFlagNone, 3},
	} {
		hit := &core.Spell{Unit: &mage.Unit, SpellSchool: core.SpellSchoolFire, ProcMask: core.ProcMaskSpellDamage, ClassSpellMask: tc.mask, Flags: tc.flags}
		mage.OnSpellHitDealt(sim, hit, &core.SpellResult{Target: mage.CurrentTarget, Outcome: core.OutcomeHit, Damage: 1})
		if stacks := combustion.GetStacks(); stacks != tc.want {
			t.Errorf("%d stacks after %s, want %d", stacks, tc.name, tc.want)
		}
	}
}
