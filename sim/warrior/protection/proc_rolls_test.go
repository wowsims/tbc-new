package protection

import (
	"fmt"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	googleProto "google.golang.org/protobuf/proto"
)

// A plain ring no gear set wears, given listeners that count the landed hits they hear by spell.
const procRollsTestRing = 11980

var (
	devastate                = core.ActionID{SpellID: 30022}
	devastateSunder          = core.ActionID{SpellID: 25225, Tag: 1}
	executeDamage            = core.ActionID{SpellID: 25236}
	executeCastAttack        = core.ActionID{SpellID: 25236, Tag: 1}
	procRollListeners        = map[string]map[core.ActionID]int{}
	executeOutcomes          = map[bool]int{} // Executes by whether their damage landed.
	procRollsListenerConfigs = map[string]core.ProcTrigger{
		// As Mongoose and the other combat enchants.
		"weapon proc": {IsWeaponProc: true},
		// As Dragonspine Trophy, Madness of the Betrayer and Band of the Eternal Champion.
		"equip proc": {ProcMask: core.ProcMaskMeleeOrRanged, RequireDamageDealt: true},
		// An equip proc that does not ask for damage, as Hand of Justice. No log measures it, so it is only logged.
		"equip proc without damage": {ProcMask: core.ProcMaskMeleeOrRanged},
	}
)

func init() {
	core.AddEffectsToTest = false
	core.NewItemEffect(procRollsTestRing, func(agent core.Agent) {
		character := agent.GetCharacter()
		for name, config := range procRollsListenerConfigs {
			counts := map[core.ActionID]int{}
			procRollListeners[name] = counts
			config.Name = "Proc rolls test - " + name
			config.Callback = core.CallbackOnSpellHitDealt
			config.Outcome = core.OutcomeLanded
			config.TriggerImmediately = true
			config.Handler = func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
				counts[spell.ActionID]++
			}
			character.MakeProcTriggerAura(config)
		}
		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:               "Proc rolls test - Execute outcomes",
			Callback:           core.CallbackOnSpellHitDealt,
			CanProcFromProcs:   true,
			TriggerImmediately: true,
			Handler: func(_ *core.Simulation, spell *core.Spell, result *core.SpellResult) {
				if spell.ActionID == executeDamage {
					executeOutcomes[result.Landed()]++
				}
			},
		})
	})
	core.AddEffectsToTest = true
}

func runProcRollsSim(t *testing.T, options *proto.Player_ProtectionWarrior, apl string, encounter *proto.Encounter) {
	for _, counts := range procRollListeners {
		clear(counts)
	}
	clear(executeOutcomes)

	gear := googleProto.Clone(core.GetGearSet("../../../ui/specs/warrior/protection/gear_sets", "p1_bis").GearSet).(*proto.EquipmentSpec)
	gear.Items[proto.ItemSlot_ItemSlotFinger2] = &proto.ItemSpec{Id: procRollsTestRing}
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(
			&proto.Player{
				Class:           proto.Class_ClassWarrior,
				Race:            proto.Race_RaceOrc,
				TalentsString:   DefaultProtectionTalents,
				Equipment:       gear,
				Consumables:     DefaultConsumables,
				Spec:            options,
				Rotation:        core.APLRotationFromJsonString(apl),
				InFrontOfTarget: true,
			},
			nil, nil, nil,
		),
		Encounter:  encounter,
		SimOptions: &proto.SimOptions{Iterations: 10, RandomSeed: 101, IsTest: true},
	})
	if result.Error != nil {
		t.Fatalf("the sim failed: %s", result.Error.Message)
	}
}

// Rolls per landed Devastate: its damage, then the Sunder Armor it applies, which deals no damage.
func TestDevastateProcRolls(t *testing.T) {
	runProcRollsSim(t, DefaultOptions, castOnlyAPL(devastate.SpellID), &proto.Encounter{
		Duration: 60,
		Targets:  []*proto.Target{core.FreshDefaultTargetConfig()},
	})

	want := map[string]int{"weapon proc": 2, "equip proc": 1}
	for name := range procRollsListenerConfigs {
		counts := procRollListeners[name]
		landed, sunders := counts[devastate], counts[devastateSunder]
		if landed == 0 {
			t.Fatalf("%s heard no Devastate", name)
		}
		t.Logf("%s: %d landed Devastates, %d of their Sunder Armors", name, landed, sunders)
		if rolls, ok := want[name]; ok && landed+sunders != rolls*landed {
			t.Errorf("%s: %d rolls on %d landed Devastates, want %d each", name, landed+sunders, landed, rolls)
		}
	}
}

// Execute's cast attack always lands and deals no damage, then the damage rolls the table. Both roll the
// weapon and the equip procs: twice on a landed Execute, once on an avoided one (EV-0036).
func TestExecuteProcRolls(t *testing.T) {
	options := googleProto.Clone(DefaultOptions.ProtectionWarrior).(*proto.ProtectionWarrior)
	options.Options.ClassOptions.DefaultStance = proto.WarriorStance_WarriorStanceBattle
	runProcRollsSim(t, &proto.Player_ProtectionWarrior{ProtectionWarrior: options}, castOnlyAPL(executeDamage.SpellID), &proto.Encounter{
		Duration:             60,
		ExecuteProportion_20: 1,
		ExecuteProportion_25: 1,
		ExecuteProportion_35: 1,
		ExecuteProportion_45: 1,
		ExecuteProportion_90: 1,
		Targets:              []*proto.Target{core.FreshDefaultTargetConfig()},
	})

	landed, avoided := executeOutcomes[true], executeOutcomes[false]
	if landed == 0 || avoided == 0 {
		t.Fatalf("%d landed and %d avoided Executes, want some of each", landed, avoided)
	}
	checked := map[string]bool{"weapon proc": true, "equip proc": true}
	for name := range procRollsListenerConfigs {
		counts := procRollListeners[name]
		castAttacks, damage := counts[executeCastAttack], counts[executeDamage]
		t.Logf("%s: %d landed and %d avoided Executes, %d rolls on the cast attack and %d on the damage", name, landed, avoided, castAttacks, damage)
		if checked[name] && (castAttacks != landed+avoided || damage != landed) {
			t.Errorf("%s: %d rolls on the cast attack and %d on the damage, want %d (every Execute) and %d (the landed ones)",
				name, castAttacks, damage, landed+avoided, landed)
		}
	}
}

func castOnlyAPL(spellID int32) string {
	return fmt.Sprintf(`{"type": "TypeAPL", "priorityList": [{"action": {"castSpell": {"spellId": {"spellId": %d}}}}]}`, spellID)
}
