//go:build with_db

package tbc_test

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// A Demonic Rune's damage to its user loses nothing to the user's Shadow resistance (EV-0045).
func TestDemonicRuneMeetsNoResistance(t *testing.T) {
	const uses, demonicRune = 200, 12662
	sim := core.NewTestSim(core.SinglePlayerRaidProto(&proto.Player{
		Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc,
		Spec:        &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}},
		Equipment:   &proto.EquipmentSpec{},
		Rotation:    &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		Consumables: &proto.ConsumesSpec{ConjuredId: demonicRune},
	}, nil, nil, nil), core.MakeSingleTargetEncounter(0))
	user := sim.Raid.Parties[0].Players[0].GetCharacter()
	user.AddStatsDynamic(sim, stats.Stats{stats.ShadowResistance: 200})
	rune := user.GetSpell(core.ActionID{ItemID: demonicRune})
	self := user.GetSpell(core.ActionID{ItemID: demonicRune, Tag: 1})

	for range uses {
		rune.SkipCastAndApplyEffects(sim, &user.Unit)
		user.GainHealth(sim, user.MaxHealth(), user.NewHealthMetrics(core.ActionID{}))
	}
	m := self.SpellMetrics[user.UnitIndex]
	if m.Hits+m.Crits != uses || m.ResistedHits+m.ResistedCrits != 0 {
		t.Errorf("%d of %d uses hit the user, %d of them resisted in part; want all and none", m.Hits+m.Crits, uses, m.ResistedHits+m.ResistedCrits)
	}
}
