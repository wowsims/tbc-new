package warlock

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A plain ring no gear set wears, given listeners that count the landed hits they hear by spell.
const listenerRing = 11980

var (
	listeners = map[string]core.ProcTrigger{
		"equip proc":          {ProcMask: core.ProcMaskSpellDamage},                         // As Quagmirran's Eye.
		"can proc from procs": {ProcMask: core.ProcMaskSpellDamage, CanProcFromProcs: true}, // As Sextant of Unstable Currents.
	}
	heard = map[string]map[core.ActionID]int{}
)

func init() {
	core.AddEffectsToTest = false
	core.NewItemEffect(listenerRing, func(agent core.Agent) {
		for name, config := range listeners {
			counts := map[core.ActionID]int{}
			heard[name] = counts
			config.Name = "Triggered hits test - " + name
			config.Callback = core.CallbackOnSpellHitDealt
			config.Outcome = core.OutcomeLanded
			config.TriggerImmediately = true
			config.Handler = func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
				counts[spell.ActionID]++
			}
			agent.GetCharacter().MakeProcTriggerAura(config)
		}
	})
	core.AddEffectsToTest = true
}

// Seed of Corruption's explosion (27285) lacks Not a Proc: an equip proc hears the cast's hit alone.
func TestSeedOfCorruptionExplosionIsAProc(t *testing.T) {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotFinger1].Id = listenerRing
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{
				Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{Summon: proto.WarlockOptions_NoSummon}},
			}},
			Equipment: &proto.EquipmentSpec{Items: items},
			Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
				{"action": {"castSpell": {"spellId": {"spellId": 27243, "tag": 1}}}}
			]}`),
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget(), core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	for name := range listeners {
		cast, explosion := heard[name][core.ActionID{SpellID: 27243, Tag: 1}], heard[name][core.ActionID{SpellID: 27243, Tag: 2}]
		if cast == 0 || (explosion > 0) != (name != "equip proc") {
			t.Errorf("%s heard %d casts and %d explosion hits of Seed of Corruption", name, cast, explosion)
		}
	}
}

// Improved Shadow Bolt's debuff (17800) lacks Can Proc From Procs: a Shadow Bolt uses up a charge, Seed of Corruption's explosion does not.
func TestSeedOfCorruptionExplosionKeepsImprovedShadowBolt(t *testing.T) {
	// Improved Shadow Bolt is the 1st Destruction talent.
	sim, warlock := newTestWarlock("--5", proto.WarlockOptions_NoSummon)
	target, debuff := warlock.CurrentTarget, warlock.ImpShadowboltAura
	debuff.Activate(sim)
	debuff.SetStacks(sim, 4)
	for _, tc := range []struct {
		name  string
		spell *core.Spell
		want  int32
	}{
		{"Seed of Corruption's explosion", warlock.GetSpell(core.ActionID{SpellID: 27243, Tag: 2}), 4},
		{"Shadow Bolt", warlock.GetSpell(core.ActionID{SpellID: 27209}), 3},
	} {
		target.OnSpellHitTaken(sim, tc.spell, &core.SpellResult{Target: target, Outcome: core.OutcomeHit, Damage: 1000})
		if stacks := debuff.GetStacks(); stacks != tc.want {
			t.Errorf("%d charges after %s, want %d", stacks, tc.name, tc.want)
		}
	}
}
