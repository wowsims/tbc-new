package core

import (
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

const unaffordableCost = 20000

// A spell paying cost mana that records when its effects apply, on the GCD.
func manaSpellConfig(id int32, cost int32, castTime time.Duration, landedAt *[]time.Duration) SpellConfig {
	config := hardcastConfig(id, castTime, landedAt)
	config.ManaCost = ManaCostOptions{FlatCost: cost}
	return config
}

// The fake warrior with a full mana bar of mana and no regen, its spells registered by register.
func newManaTest(mana float64, register func(st *schedTest, char *Character)) *schedTest {
	st := newSchedTest(func(st *schedTest, char *Character) {
		char.manaBar.unit = &char.Unit
		char.manaCastingMetrics = char.NewManaMetrics(ActionID{OtherID: proto.OtherAction_OtherActionManaRegen, Tag: 1})
		char.manaNotCastingMetrics = char.NewManaMetrics(ActionID{OtherID: proto.OtherAction_OtherActionManaRegen, Tag: 2})
		register(st, char)
	})
	st.fw.stats[stats.Mana] = mana
	st.fw.currentMana = mana
	st.fw.manaTickWhileCasting, st.fw.manaTickWhileNotCasting = 0, 0
	return st
}

// OOM runs while the highest-priority spell the rotation wants, ready but for its mana cost, is skipped for mana,
// whatever the rotation casts instead. Only passes the unit starts free to act count.
func TestOOMCountsWhileTheRotationSkipsASpellForMana(t *testing.T) {
	t.Run("a costlier spell skipped for mana while a cheaper filler casts is OOM", func(t *testing.T) {
		var costly, filler *Spell
		var fillerAt []time.Duration
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			costly = char.RegisterSpell(manaSpellConfig(910460, unaffordableCost, 0, &[]time.Duration{}))
			filler = char.RegisterSpell(manaSpellConfig(910461, 100, 0, &fillerAt))
		})
		st.start(st.castOf(costly), st.castOf(filler))
		st.runUntil(5 * time.Second)
		if len(fillerAt) == 0 {
			t.Fatal("the filler was never cast")
		}
		if !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp != 0 {
			t.Fatalf("OOM %t from %v, want OOM from the pull", st.fw.IsOOM(), st.fw.Metrics.FirstOOMTimestamp)
		}
	})

	t.Run("OOM ends at the first pass after the GCD that skips no spell for mana", func(t *testing.T) {
		var costly, filler *Spell
		var costlyAt []time.Duration
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			costly = char.RegisterSpell(manaSpellConfig(910462, unaffordableCost, 0, &costlyAt))
			filler = char.RegisterSpell(manaSpellConfig(910463, 100, 0, &[]time.Duration{}))
		})
		st.start(st.castOf(costly), st.castOf(filler))
		midGCD := GCDDefault / 2
		st.runUntil(midGCD)
		costly.Cost.FlatModifier = 100 - unaffordableCost
		st.fw.SetRotationTimer(st.sim, midGCD)
		st.runUntil(midGCD)
		if !st.fw.IsOOM() {
			t.Fatal("a pass during the GCD ended OOM")
		}
		st.runUntil(GCDDefault + time.Second)
		if len(costlyAt) == 0 || costlyAt[0] != GCDDefault {
			t.Fatalf("costlier spell cast at %v, want at the end of the first GCD", costlyAt)
		}
		if got := st.fw.Metrics.CharacterIterationMetrics.OOMTime; st.fw.IsOOM() || got != GCDDefault {
			t.Fatalf("OOM %t with %v OOM time, want %v: from the pull to the end of the GCD", st.fw.IsOOM(), got, GCDDefault)
		}
	})

	t.Run("an unaffordable spell on cooldown is not OOM until its cooldown ends", func(t *testing.T) {
		var costly *Spell
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			config := manaSpellConfig(910464, unaffordableCost, 0, &[]time.Duration{})
			config.Cast.CD = Cooldown{Timer: char.NewTimer(), Duration: time.Minute}
			costly = char.RegisterSpell(config)
		})
		cooldownEnd := 5 * time.Second
		costly.CD.Set(cooldownEnd)
		st.start(st.castOf(costly))
		st.runUntil(cooldownEnd - time.Second)
		if st.fw.IsOOM() || st.fw.Metrics.WentOOM {
			t.Fatalf("OOM from %v while the spell was on cooldown", st.fw.Metrics.FirstOOMTimestamp)
		}
		st.runUntil(cooldownEnd + time.Second)
		if !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp < cooldownEnd {
			t.Fatalf("OOM %t from %v, want OOM from %v, when the cooldown ends", st.fw.IsOOM(), st.fw.Metrics.FirstOOMTimestamp, cooldownEnd)
		}
	})

	t.Run("an unaffordable off-GCD spell checked during the GCD is not OOM", func(t *testing.T) {
		var offGCD, spell *Spell
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			config := recordedSpellConfig(910469, &[]time.Duration{})
			config.ManaCost = ManaCostOptions{FlatCost: unaffordableCost}
			offGCD = char.RegisterSpell(config)
			spell = char.RegisterSpell(manaSpellConfig(910470, 100, 0, &[]time.Duration{}))
		})
		st.start(st.castOf(spell), st.castOf(offGCD))
		midGCD := GCDDefault - MaxSpellQueueWindow - 100*time.Millisecond
		st.runUntil(midGCD)
		st.fw.SetRotationTimer(st.sim, midGCD)
		st.runUntil(midGCD)
		if st.fw.IsOOM() || st.fw.Metrics.WentOOM {
			t.Fatalf("OOM from %v while the GCD ran", st.fw.Metrics.FirstOOMTimestamp)
		}
	})

	t.Run("an unaffordable cast-time spell is not OOM while the unit moves", func(t *testing.T) {
		var nuke *Spell
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			nuke = char.RegisterSpell(manaSpellConfig(910471, unaffordableCost, 2*time.Second, &[]time.Duration{}))
		})
		moveEnd := 3 * time.Second
		st.start(st.castOf(nuke))
		st.fw.MoveDuration(moveEnd, st.sim)
		st.runUntil(moveEnd - time.Second)
		if st.fw.IsOOM() || st.fw.Metrics.WentOOM {
			t.Fatalf("OOM from %v while moving", st.fw.Metrics.FirstOOMTimestamp)
		}
		st.runUntil(moveEnd + time.Second)
		if !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp < moveEnd {
			t.Fatalf("OOM %t from %v, want OOM from %v, when the unit stops", st.fw.IsOOM(), st.fw.Metrics.FirstOOMTimestamp, moveEnd)
		}
	})

	// The pass at a hardcast's end fires the spell picked to follow it; the pick, made with the GCD ready at the
	// cast's end, decides OOM in that pass.
	t.Run("a costlier spell skipped at every cast end of a hardcast filler stays OOM", func(t *testing.T) {
		var costly, filler *Spell
		var fillerAt []time.Duration
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			costly = char.RegisterSpell(manaSpellConfig(910472, unaffordableCost, 0, &[]time.Duration{}))
			filler = char.RegisterSpell(manaSpellConfig(910473, 100, 2*time.Second, &fillerAt))
		})
		st.start(st.castOf(costly), st.castOf(filler))
		st.runUntil(9 * time.Second)
		if want := []time.Duration{2 * time.Second, 4 * time.Second, 6 * time.Second, 8 * time.Second}; !slices.Equal(fillerAt, want) {
			t.Fatalf("filler landed at %v, want %v", fillerAt, want)
		}
		if !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp != 0 || st.fw.Metrics.CharacterIterationMetrics.OOMTime != 0 {
			t.Fatalf("OOM %t from %v with %v OOM time closed, want OOM open from the pull", st.fw.IsOOM(),
				st.fw.Metrics.FirstOOMTimestamp, st.fw.Metrics.CharacterIterationMetrics.OOMTime)
		}
	})

	t.Run("the pick at each cast end of back-to-back hardcasts opens, keeps and ends OOM", func(t *testing.T) {
		var costly, filler *Spell
		var fillerAt, costlyAt []time.Duration
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			config := manaSpellConfig(910476, unaffordableCost, 0, &costlyAt)
			config.Cast.CD = Cooldown{Timer: char.NewTimer(), Duration: time.Minute}
			costly = char.RegisterSpell(config)
			filler = char.RegisterSpell(manaSpellConfig(910477, 100, 2*time.Second, &fillerAt))
		})
		costly.CD.Set(5 * time.Second)
		st.start(st.castOf(costly), st.castOf(filler))
		st.runUntil(5500 * time.Millisecond)
		if st.fw.IsOOM() || st.fw.Metrics.WentOOM {
			t.Fatalf("OOM from %v while the costlier spell was on cooldown", st.fw.Metrics.FirstOOMTimestamp)
		}
		st.runUntil(9 * time.Second)
		if len(fillerAt) < 4 {
			t.Fatalf("filler landed at %v, want back-to-back hardcasts", fillerAt)
		}
		if got := st.fw.Metrics.CharacterIterationMetrics.OOMTime; !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp != 6*time.Second || got != 0 {
			t.Fatalf("OOM %t from %v with %v closed OOM time, want OOM from the cast end at 6 s and never closed",
				st.fw.IsOOM(), st.fw.Metrics.FirstOOMTimestamp, got)
		}
		costly.Cost.FlatModifier = 100 - unaffordableCost
		st.runUntil(11 * time.Second)
		if len(costlyAt) == 0 {
			t.Fatal("the costlier spell was never cast once affordable")
		}
		if got, want := st.fw.Metrics.CharacterIterationMetrics.OOMTime, costlyAt[0]-6*time.Second; st.fw.IsOOM() || got != want {
			t.Fatalf("OOM %t with %v OOM time, want %v: from the cast end at 6 s to the costlier spell's cast", st.fw.IsOOM(), got, want)
		}
	})

	t.Run("a stall on an unaffordable spell is OOM until a mana spell starts casting", func(t *testing.T) {
		var nuke *Spell
		castTime := 3 * time.Second
		st := newManaTest(1000, func(_ *schedTest, char *Character) {
			nuke = char.RegisterSpell(manaSpellConfig(910465, unaffordableCost, castTime, &[]time.Duration{}))
		})
		st.start(st.castOf(nuke))
		st.runUntil(2 * time.Second)
		if !st.fw.IsOOM() || st.fw.Metrics.FirstOOMTimestamp != 0 {
			t.Fatalf("OOM %t from %v, want OOM from the pull", st.fw.IsOOM(), st.fw.Metrics.FirstOOMTimestamp)
		}
		nuke.Cost.FlatModifier = 100 - unaffordableCost
		for at := 2*time.Second + 50*time.Millisecond; st.fw.Hardcast.Expires <= st.sim.CurrentTime; at += 50 * time.Millisecond {
			if at > 5*time.Second {
				t.Fatal("the spell never started casting once affordable")
			}
			st.runUntil(at)
		}
		castStart := st.fw.Hardcast.Expires - castTime
		if st.fw.IsOOM() {
			t.Fatalf("still OOM during the cast started at %v", castStart)
		}
		if got := st.fw.Metrics.CharacterIterationMetrics.OOMTime; got != castStart {
			t.Fatalf("%v OOM time, want %v: from the pull to the cast's start", got, castStart)
		}
	})

	// The pick reads the mana left once the running cast pays and falls back to a cheaper spell that mana pays for.
	t.Run("a pick at a cast end falls back to a cheaper mana spell", func(t *testing.T) {
		var slow, costly, cheap *Spell
		var cheapAt []time.Duration
		st := newManaTest(300, func(_ *schedTest, char *Character) {
			slow = char.RegisterSpell(manaSpellConfig(910466, 100, 2*time.Second, &[]time.Duration{}))
			costly = char.RegisterSpell(manaSpellConfig(910467, 250, 0, &[]time.Duration{}))
			cheap = char.RegisterSpell(manaSpellConfig(910468, 50, 0, &cheapAt))
		})
		castAtPull := &gatedAction{APLActionImpl: st.castOf(slow), ready: func(sim *Simulation) bool { return sim.CurrentTime == 0 }}
		st.start(castAtPull, st.castOf(costly), st.castOf(cheap))
		st.runUntil(2*time.Second + time.Millisecond)
		if len(cheapAt) != 1 || cheapAt[0] != 2*time.Second {
			t.Fatalf("the cheaper spell should go at the 2 s cast end, went at %v", cheapAt)
		}
	})
}
