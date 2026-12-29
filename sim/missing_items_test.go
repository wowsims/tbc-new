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

// Every second landed Moonfire starts the buff of Idol of the Unseen Moon. Its ticks and other spells do not.
func TestIdolOfTheUnseenMoon(t *testing.T) {
	const idolOfTheUnseenMoon, lunarGrace, moonfire, wrath = 33510, 43740, 26988, 26985
	newFight := func() (*core.Simulation, *core.Character, *core.Aura) {
		sim, character := newGearFight(balancePlayer(), slotItems{rangedSlot: {Id: idolOfTheUnseenMoon}}, nil)
		return sim, character, character.GetAuraByID(core.ActionID{SpellID: lunarGrace})
	}
	sim, character, buff := newFight()
	for _, stat := range []stats.Stat{stats.SpellDamage, stats.HealingPower} {
		if got := gains(sim, character, buff, stat); math.Abs(got-140) > 0.1 {
			t.Errorf("the buff gives %.0f %s, want 140", got, stat.StatName())
		}
	}
	impact := character.GetSpell(core.ActionID{SpellID: moonfire})
	if starts := buffStarts(sim, character, buff, impact, landedHit); starts < 400 || starts > 600 {
		t.Errorf("%d of 1,000 landed Moonfires start the buff, want about 500", starts)
	}
	if starts := buffStarts(sim, character, buff, impact, missedHit); starts > 0 {
		t.Errorf("%d resisted Moonfires start the buff", starts)
	}

	sim, character, buff = newFight()
	if starts := buffStarts(sim, character, buff, character.GetSpell(core.ActionID{SpellID: wrath}), landedHit); starts > 0 {
		t.Errorf("%d Wraths start the buff", starts)
	}
	dot := character.GetSpell(core.ActionID{SpellID: moonfire}).RelatedDotSpell
	for range 100 {
		character.OnPeriodicDamageDealt(sim, dot, &core.SpellResult{Target: character.CurrentTarget, Outcome: core.OutcomeHit, Damage: 100})
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
	}
	if buff.IsActive() {
		t.Error("a tick of Moonfire starts the buff")
	}
}

// Khorium Champion gives strength and heals its wearer, 0.6 times a minute.
func TestKhoriumChampion(t *testing.T) {
	const khoriumChampion, strengthOfTheChampion = 23541, 16916
	gear := slotItems{mainHandSlot: {Id: khoriumChampion}}
	if starts := buffStartsOf5000(warriorPlayer(), gear, strengthOfTheChampion, mainHandSwing, landedHit); starts < 105 || starts > 225 {
		t.Errorf("%d of 5,000 hits start the buff, want about 165", starts)
	}
	sim, character := newGearFight(warriorPlayer(), gear, nil)
	buff := character.GetAuraByID(core.ActionID{SpellID: strengthOfTheChampion})
	if got := gains(sim, character, buff, stats.Strength); math.Abs(got-120) > 0.1 {
		t.Errorf("the buff gives %.0f strength, want 120", got)
	}
	character.AutoAttacks.CancelAutoSwing(sim)
	character.RemoveHealth(sim, character.CurrentHealth()-1)
	hit := landedHit
	hit.Target = character.CurrentTarget
	for range 1000 {
		character.OnSpellHitDealt(sim, character.AutoAttacks.MHAuto(), &hit)
		passTime(sim, core.SpellBatchWindow+time.Millisecond)
		if healed := character.CurrentHealth() - 1; healed > 0 {
			if healed < 270 || healed > 450 {
				t.Errorf("a proc heals %.0f, want 270 to 450", healed)
			}
			return
		}
	}
	t.Error("no proc heals")
}
