//go:build with_db

package sim

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// How many of 5,000 hits start the buff, in five fights.
func buffStartsOf5000(player *proto.Player, gear slotItems, buffID int32, spell func(*core.Character) *core.Spell, result core.SpellResult) int {
	starts := 0
	for range 5 {
		sim, character := newGearFight(player, gear, nil)
		character.AutoAttacks.CancelAutoSwing(sim)
		passTime(sim, time.Second) // The first shot lands.
		starts += buffStarts(sim, character, character.GetAuraByID(core.ActionID{SpellID: buffID}), spell(character), result)
	}
	return starts
}

func mainHandSwing(character *core.Character) *core.Spell { return character.AutoAttacks.MHAuto() }
func rangedShot(character *core.Character) *core.Spell    { return character.AutoAttacks.RangedAuto() }

func gains(sim *core.Simulation, character *core.Character, buff *core.Aura, stat stats.Stat) float64 {
	buff.Deactivate(sim)
	before := character.GetStat(stat)
	buff.Activate(sim)
	return character.GetStat(stat) - before
}

// Two pieces of Desolation Battlegear give hit rating. With four, 1% of melee and ranged hits give attack power.
func TestDesolationBattlegear(t *testing.T) {
	pieces := slotItems{
		proto.ItemSlot_ItemSlotHead: {Id: 28192}, proto.ItemSlot_ItemSlotShoulder: {Id: 27713},
		proto.ItemSlot_ItemSlotChest: {Id: 28401}, proto.ItemSlot_ItemSlotHands: {Id: 27528},
		mainHandSlot: {Id: dragonmaw}, rangedSlot: {Id: 28772},
	}
	sim, character := newGearFight(hunterPlayer(), pieces, nil)
	if got := gains(sim, character, character.GetAura("Desolation Battlegear 2P"), stats.MeleeHitRating); got != 35 {
		t.Errorf("two pieces give %.0f hit rating, want 35", got)
	}
	buff := character.GetAuraByID(core.ActionID{SpellID: 37612})
	for _, stat := range []stats.Stat{stats.AttackPower, stats.RangedAttackPower} {
		if got := gains(sim, character, buff, stat); math.Abs(got-160) > 0.1 {
			t.Errorf("four pieces give %.0f %s, want 160", got, stat.StatName())
		}
	}
	for name, spell := range map[string]func(*core.Character) *core.Spell{"melee": mainHandSwing, "ranged": rangedShot} {
		if starts := buffStartsOf5000(hunterPlayer(), pieces, 37612, spell, landedHit); starts < 15 || starts > 90 {
			t.Errorf("%d of 5,000 %s hits start the buff, want about 50", starts, name)
		}
		if starts := buffStartsOf5000(hunterPlayer(), pieces, 37612, spell, missedHit); starts > 0 {
			t.Errorf("%d missed %s hits start the buff", starts, name)
		}
	}
}
