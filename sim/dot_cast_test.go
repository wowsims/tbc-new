//go:build with_db

package sim

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A plain ring no gear set wears, given a listener that counts the hits and casts of its wearer.
const listenerRing = 11980

var heardHits, heardCasts int

func init() {
	core.AddEffectsToTest = false
	core.NewItemEffect(listenerRing, func(agent core.Agent) {
		core.MakePermanent(agent.GetCharacter().RegisterAura(core.Aura{
			Label:           "Dot cast test",
			OnSpellHitDealt: func(*core.Aura, *core.Simulation, *core.Spell, *core.SpellResult) { heardHits++ },
			OnCastComplete:  func(*core.Aura, *core.Simulation, *core.Spell) { heardCasts++ },
		}))
	})
	core.AddEffectsToTest = true
}

// A spell that hits and leaves a dot is one cast and one hit, so it rolls each proc once.
func TestDirectDamageWithDotRollsProcsOnce(t *testing.T) {
	druid := func() *proto.Player {
		return &proto.Player{Class: proto.Class_ClassDruid, Race: proto.Race_RaceTauren, Spec: &proto.Player_BalanceDruid{BalanceDruid: &proto.BalanceDruid{Options: &proto.BalanceDruid_Options{ClassOptions: &proto.DruidOptions{}}}}}
	}
	shaman := func() *proto.Player {
		return &proto.Player{Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, Spec: &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}}}
	}
	mage := func() *proto.Player {
		return &proto.Player{Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}}}
	}
	warlock := func() *proto.Player {
		return &proto.Player{Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc, Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}}}
	}
	for _, tc := range []struct {
		name    string
		player  *proto.Player
		spellID int32
	}{
		{"Moonfire", druid(), 26988}, {"Flame Shock", shaman(), 25457},
		{"Fireball", mage(), 27070}, {"Pyroblast", mage(), 33938}, {"Immolate", warlock(), 27215},
	} {
		sim, character := newGearFight(tc.player, slotItems{proto.ItemSlot_ItemSlotFinger1: {Id: listenerRing}}, nil)
		character.AutoAttacks.CancelAutoSwing(sim)
		character.AddStatsDynamic(sim, stats.Stats{stats.SpellHitPercent: 100})
		spell := character.GetSpell(core.ActionID{SpellID: tc.spellID})
		heardHits, heardCasts = 0, 0
		if !spell.Cast(sim, character.CurrentTarget) {
			t.Fatalf("%s was not cast", tc.name)
		}
		for sim.CurrentTime < 10*time.Second {
			sim.Step()
		}
		if heardHits != 1 || heardCasts != 1 {
			t.Errorf("%s: %d hits and %d casts, want one of each", tc.name, heardHits, heardCasts)
		}
	}
}
