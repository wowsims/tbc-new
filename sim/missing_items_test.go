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

// Revenger and Glaive of the Pit steal life from the target. The leech can be resisted, never crits and makes threat.
func TestDrainLifeWeapons(t *testing.T) {
	for _, tc := range []struct {
		itemID, spellID    int32
		minProcs, maxProcs int32 // Of 5,000 hits.
		minDmg, maxDmg     float64
		coefficient        float64
	}{
		{28311, 34107, 70, 185, 105, 125, 1},
		{28774, 34696, 310, 515, 285, 315, 0},
	} {
		sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: tc.itemID}}, nil)
		character.AutoAttacks.CancelAutoSwing(sim)
		character.RemoveHealth(sim, character.CurrentHealth()-1)
		leech := character.GetSpell(core.ActionID{SpellID: tc.spellID})
		leech.BonusCritPercent = 100
		if leech.BonusCoefficient != tc.coefficient {
			t.Errorf("spell %d has the coefficient %.1f, want %.1f", tc.spellID, leech.BonusCoefficient, tc.coefficient)
		}
		metrics := &leech.SpellMetrics[character.CurrentTarget.UnitIndex]
		hit := landedHit
		hit.Target = character.CurrentTarget
		for range 5000 {
			before, damage := character.CurrentHealth(), metrics.TotalDamage
			character.OnSpellHitDealt(sim, character.AutoAttacks.MHAuto(), &hit)
			if healed, dealt := character.CurrentHealth()-before, metrics.TotalDamage-damage; math.Abs(healed-dealt) > 0.01 {
				t.Fatalf("spell %d heals %.1f for %.1f damage", tc.spellID, healed, dealt)
			}
			character.RemoveHealth(sim, character.CurrentHealth()-1)
		}
		if metrics.Casts < tc.minProcs || metrics.Casts > tc.maxProcs {
			t.Errorf("spell %d: %d procs on 5,000 hits, want %d to %d", tc.spellID, metrics.Casts, tc.minProcs, tc.maxProcs)
		}
		if metrics.Misses == 0 || metrics.Crits > 0 {
			t.Errorf("spell %d: %d resists and %d critical hits", tc.spellID, metrics.Misses, metrics.Crits)
		}
		if average := metrics.TotalDamage / float64(metrics.Casts-metrics.Misses); average < tc.minDmg*0.85 || average > tc.maxDmg*1.05 {
			t.Errorf("spell %d deals %.0f on average", tc.spellID, average)
		}
		if metrics.TotalThreat <= 0 {
			t.Errorf("spell %d makes no threat", tc.spellID)
		}
	}
}

// Greatsword of Forlorn Visions gives 2,750 armor, once a minute.
func TestGreatswordOfForlornVisions(t *testing.T) {
	const greatswordOfForlornVisions, armorBuff = 28367, 34199
	gear := slotItems{mainHandSlot: {Id: greatswordOfForlornVisions}}
	sim, character := newGearFight(warriorPlayer(), gear, nil)
	buff := character.GetAuraByID(core.ActionID{SpellID: armorBuff})
	if got := gains(sim, character, buff, stats.Armor); math.Abs(got-2750) > 0.1 {
		t.Errorf("the buff gives %.0f armor, want 2,750", got)
	}
	if starts := buffStartsOf5000(warriorPlayer(), gear, armorBuff, mainHandSwing, landedHit); starts < 215 || starts > 370 {
		t.Errorf("%d of 5,000 hits start the buff, want about 290", starts)
	}
}

// The Decapitator deals 513 to 567 damage through armor, never misses, does not crit for a warrior, and holds back trinkets
// for 10 seconds.
func TestTheDecapitator(t *testing.T) {
	const theDecapitator, bloodlustBrooch = 28767, 29383
	sim, character := newGearFight(warriorPlayer(), slotItems{mainHandSlot: {Id: theDecapitator}, proto.ItemSlot_ItemSlotTrinket1: {Id: bloodlustBrooch}}, nil)
	character.AutoAttacks.CancelAutoSwing(sim)
	use := character.GetSpell(core.ActionID{ItemID: theDecapitator})
	metrics := &use.SpellMetrics[character.CurrentTarget.UnitIndex]
	gcd := character.GCD.ReadyAt()
	if !use.Cast(sim, character.CurrentTarget) {
		t.Fatal("it cannot be used")
	}
	if character.GCD.ReadyAt() != gcd {
		t.Error("it uses the global cooldown")
	}
	if got := use.CD.TimeToReady(sim); got != time.Minute*3 {
		t.Errorf("its cooldown is %s, want 3m", got)
	}
	if got := character.GetSpell(core.ActionID{ItemID: bloodlustBrooch}).SharedCD.TimeToReady(sim); got != time.Second*10 {
		t.Errorf("a trinket waits %s, want 10s", got)
	}
	for range 499 {
		use.ApplyEffects(sim, character.CurrentTarget, use)
	}
	passTime(sim, time.Second*2)
	if metrics.Hits != 500 || metrics.Crits > 0 || metrics.Misses > 0 {
		t.Errorf("%d hits, %d critical hits and %d misses in 500 throws", metrics.Hits, metrics.Crits, metrics.Misses)
	}
	if average := metrics.TotalDamage / 500; average < 535 || average > 545 {
		t.Errorf("it deals %.0f on average, want 540", average)
	}
}

// The Decapitator crits for 200% at the base spell crit of the paladin class, whatever the crit of its wearer.
func TestTheDecapitatorCritsAtTheClassBase(t *testing.T) {
	const theDecapitator, throws = 28767, 20000
	base := core.ExtraClassBaseStats[proto.Class_ClassPaladin][stats.SpellCritPercent]
	for _, extra := range []stats.Stats{{}, {stats.Intellect: 2000, stats.SpellCritPercent: 40, stats.PhysicalCritPercent: 40}} {
		sim, paladin := newGearFight(paladinPlayer(), slotItems{mainHandSlot: {Id: theDecapitator}}, nil)
		paladin.AutoAttacks.CancelAutoSwing(sim)
		paladin.AddStatsDynamic(sim, extra)
		use := paladin.GetSpell(core.ActionID{ItemID: theDecapitator})
		for range throws {
			use.ApplyEffects(sim, paladin.CurrentTarget, use)
		}
		passTime(sim, time.Second*2)

		metrics := use.SpellMetrics[paladin.CurrentTarget.UnitIndex]
		if metrics.Hits+metrics.Crits != throws {
			t.Errorf("%d of %d throws land", metrics.Hits+metrics.Crits, throws)
		}
		if rate := 100 * float64(metrics.Crits) / throws; math.Abs(rate-base) > 0.5 {
			t.Errorf("%.2f%% of the throws crit with %.0f more intellect, want %.2f%%", rate, extra[stats.Intellect], base)
		}
		hit := (metrics.TotalDamage - metrics.TotalCritDamage) / float64(metrics.Hits)
		if size := metrics.TotalCritDamage / float64(metrics.Crits) / hit; math.Abs(size-2) > 0.05 {
			t.Errorf("a crit deals %.2f times a hit, want 2", size)
		}
	}
}
