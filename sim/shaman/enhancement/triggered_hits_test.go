package enhancement

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// A plain ring no gear set wears, given listeners that count the landed hits they hear by spell.
const listenerRing = 11980

var (
	listeners = map[string]core.ProcTrigger{
		"equip proc":          {ProcMask: core.ProcMaskMelee},                         // As Dragonspine Trophy.
		"can proc from procs": {ProcMask: core.ProcMaskMelee, CanProcFromProcs: true}, // As Flurry.
		"weapon proc":         {IsWeaponProc: true},                                   // As Mongoose.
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

// Windfury Attack (25504, 33750) lacks Not a Proc: an equip proc misses its hits, Flurry and weapon procs hear them.
func TestWindfuryWeaponHitsAreProcs(t *testing.T) {
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand].Id = dragonmaw
	items[proto.ItemSlot_ItemSlotOffHand].Id = dragonmaw
	items[proto.ItemSlot_ItemSlotFinger1].Id = listenerRing
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc,
			Spec: &proto.Player_EnhancementShaman{EnhancementShaman: &proto.EnhancementShaman{Options: &proto.EnhancementShaman_Options{
				ClassOptions: &proto.ShamanOptions{ImbueMh: windfury},
				ImbueOh:      windfury,
			}}},
			Equipment: &proto.EquipmentSpec{Items: items},
			Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 600, Targets: []*proto.Target{core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{Iterations: 1, RandomSeed: 101},
	})
	if result.Error != nil {
		t.Fatal(result.Error.Message)
	}
	for name := range listeners {
		for hand := int32(1); hand <= 2; hand++ {
			hits := heard[name][core.ActionID{SpellID: 25505, Tag: hand}]
			if (hits > 0) != (name != "equip proc") {
				t.Errorf("%s heard %d Windfury Weapon hits of hand %d", name, hits, hand)
			}
		}
	}
}
