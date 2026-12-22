package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A plain ring no gear set wears, given a listener that reads both sides' armor on every landed hit.
const annihilatorTestRing = 11980

// Set by the test case that runs.
var annihilatorTestOnHit func(sim *core.Simulation, wearer *core.Unit, target *core.Unit)

func init() {
	core.AddEffectsToTest = false
	core.NewItemEffect(annihilatorTestRing, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:               "Annihilator test",
			Callback:           core.CallbackOnSpellHitDealt,
			Outcome:            core.OutcomeLanded,
			TriggerImmediately: true,
			Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
				annihilatorTestOnHit(sim, &character.Unit, result.Target)
			},
		})
	})
	core.AddEffectsToTest = true
}

// Annihilator's Armor Shatter takes 200 armor per stack off the target and none off the wearer. It adds to Expose Armor
// (EV-0043), and so is taken to add to Sunder Armor as well.
func TestAnnihilatorLowersTargetArmor(t *testing.T) {
	for _, tc := range []struct {
		name    string
		debuffs *proto.Debuffs
		major   core.ActionID
		armor   func(aura *core.Aura) float64 // What the major debuff takes off.
	}{
		{name: "alone", debuffs: &proto.Debuffs{}},
		{
			name:    "Sunder Armor",
			debuffs: &proto.Debuffs{SunderArmor: true},
			major:   core.ActionID{SpellID: 25225},
			armor:   func(aura *core.Aura) float64 { return 520 * float64(aura.GetStacks()) },
		},
		{
			name:    "Improved Expose Armor",
			debuffs: &proto.Debuffs{ExposeArmor: proto.TristateEffect_TristateEffectImproved},
			major:   core.ActionID{SpellID: 26866},
			armor:   func(*core.Aura) float64 { return 3075 },
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			// Landed hits by Armor Shatter stacks, with the major debuff up.
			var hits [4]int
			annihilatorTestOnHit = func(sim *core.Simulation, wearer *core.Unit, target *core.Unit) {
				if armor, want := wearer.GetStat(stats.Armor), wearer.GetInitialStat(stats.Armor); armor != want {
					t.Fatalf("at %s the wearer has %.0f armor, want %.0f", sim.CurrentTime, armor, want)
				}

				want := target.GetInitialStat(stats.Armor)
				majorUp := true
				if tc.armor != nil {
					major := target.GetAuraByID(tc.major)
					majorUp = major.IsActive()
					if majorUp {
						want -= tc.armor(major)
					}
				}
				stacks := int32(0)
				if aura := target.GetAuraByID(core.ActionID{SpellID: 16928}); aura.IsActive() {
					stacks = aura.GetStacks()
				}
				want -= 200 * float64(stacks)
				if armor := target.GetStat(stats.Armor); armor != want {
					t.Fatalf("at %s with %d stacks the target has %.0f armor, want %.0f", sim.CurrentTime, stacks, armor, want)
				}
				if majorUp {
					hits[stacks]++
				}
			}

			result := core.RunRaidSim(&proto.RaidSimRequest{
				Raid: core.SinglePlayerRaidProto(
					&proto.Player{
						Class:         proto.Class_ClassWarrior,
						Race:          proto.Race_RaceOrc,
						TalentsString: DefaultFuryTalents,
						Equipment:     annihilatorTestGear(),
						Consumables:   &proto.ConsumesSpec{},
						Spec:          DefaultOptions,
						Rotation:      &proto.APLRotation{},
					},
					nil, nil, tc.debuffs,
				),
				Encounter: &proto.Encounter{
					Duration: 300,
					Targets:  []*proto.Target{core.FreshDefaultTargetConfig()},
				},
				SimOptions: &proto.SimOptions{Iterations: 20, RandomSeed: 101, IsTest: true},
			})
			if result.Error != nil {
				t.Fatalf("the sim failed: %s", result.Error.Message)
			}
			t.Logf("landed hits by stacks: %v", hits)
			for stacks, n := range hits {
				if n == 0 {
					t.Errorf("no hit landed on a target with %d stacks", stacks)
				}
			}
		})
	}
}

// The gear is bare so nothing else changes either side's armor.
func annihilatorTestGear() *proto.EquipmentSpec {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotFinger1] = &proto.ItemSpec{Id: annihilatorTestRing}
	items[proto.ItemSlot_ItemSlotMainHand] = &proto.ItemSpec{Id: 12798}
	return &proto.EquipmentSpec{Items: items}
}
