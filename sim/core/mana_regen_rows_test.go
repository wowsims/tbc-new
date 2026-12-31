package core

import (
	"math"
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The fake warrior with mana missing and regen from its stats, which set sets.
func newRegenRowsTest(register func(char *Character), set func(unit *Unit)) *schedTest {
	st := newManaTest(10000, func(_ *schedTest, char *Character) { register(char) })
	set(&st.fw.Unit)
	st.fw.statsWithoutDeps = st.fw.stats
	st.fw.UpdateManaRegenRates(nil)
	st.pinManaTicks()
	st.start()
	st.fw.SpendMana(st.sim, 5000, st.fw.NewManaMetrics(ActionID{SpellID: 910500}))
	return st
}

func near(a, b float64) bool {
	return math.Abs(a-b) < 1e-6
}

// Puts the fake warrior's mana ticks on the grid from the start of the prepull, a tick apart from the first a tick
// after it, in place of the phase the iteration drew.
func (st *schedTest) pinManaTicks() {
	st.fw.manaTickOrigin = st.sim.Environment.PrepullStartTime()
	st.fw.manaTicksCreditedTo = st.fw.manaTickOrigin
}

// Mana Spring's MP5 is an energize buff's: its ticks go to its own row, and the regen row keeps the rest.
func TestManaSpringTicksToItsOwnRow(t *testing.T) {
	var aura *Aura
	st := newRegenRowsTest(func(char *Character) {
		aura = ManaSpringTotemAura(char, false)
	}, func(*Unit) {})
	unit := &st.fw.Unit
	before := unit.CurrentMana()
	aura.Activate(st.sim)
	st.runUntil(11 * time.Second) // The ticks at 2.0, 4.0, 6.1, 8.1 and 10.1 s.
	gained := unit.CurrentMana() - before

	energize := unit.regenBuffMetrics(ActionID{SpellID: 25570})
	own := unit.manaNotCastingMetrics
	perTick := (50.0/5 + unit.SpiritManaRegenPerSecond()) * manaTickDuration.Seconds()
	if want := 5 * 50.0 / 5 * manaTickDuration.Seconds(); !near(energize.Gain, want) || energize.Events != 5 {
		t.Errorf("Mana Spring's row has %v mana in %d events, want %v in 5", energize.Gain, energize.Events, want)
	}
	if !near(gained, 5*perTick) || !near(energize.ActualGain+own.ActualGain, gained) {
		t.Errorf("gained %v mana, the rows hold %v + %v, want %v", gained, energize.ActualGain, own.ActualGain, 5*perTick)
	}
}

// Innervate's regen above the unit's own goes to its own row. Its expiry at 20 s comes before the tenth tick, at
// 20.2 s, which is the unit's own again.
func TestInnervateRegenToItsOwnRow(t *testing.T) {
	var aura *Aura
	st := newRegenRowsTest(func(char *Character) {
		aura = InnervateAura(char, -1)
	}, func(unit *Unit) {
		unit.stats[stats.Spirit] = 100
		unit.stats[stats.Intellect] = 100
		unit.stats[stats.MP5] = 10
	})
	unit := &st.fw.Unit
	unit.PseudoStats.FiveSecondRuleRefreshTime = time.Minute // Casting throughout: Spirit gives nothing but under Innervate.
	before := unit.CurrentMana()
	aura.Activate(st.sim)
	st.runUntil(21 * time.Second)
	gained := unit.CurrentMana() - before

	boost := unit.regenBuffMetrics(aura.ActionID)
	own := unit.manaCastingMetrics
	spiritTick := unit.SpiritManaRegenPerSecond() * 5 * manaTickDuration.Seconds()
	if !near(boost.Gain, 9*spiritTick) || boost.Events != 9 {
		t.Errorf("Innervate's row has %v mana in %d events, want %v in 9", boost.Gain, boost.Events, 9*spiritTick)
	}
	if want := 10 * 10.0 / 5 * manaTickDuration.Seconds(); !near(own.Gain, want) || own.Events != 10 {
		t.Errorf("the regen row has %v mana in %d events, want %v in 10", own.Gain, own.Events, want)
	}
	if !near(boost.ActualGain+own.ActualGain, gained) {
		t.Errorf("gained %v mana, the rows hold %v + %v", gained, boost.ActualGain, own.ActualGain)
	}
}

// Innervate multiplies the Spirit-based regen by 5 and pays it at the full rate while casting; MP5 stays as it is.
// A unit with 30 % of its Spirit regen while casting (Meditation) gains MP5 + 5 x Spirit regen a tick under
// Innervate, in or out of the five-second rule (EV-0034).
func TestInnervateMultipliesSpiritRegenAtTheFullRate(t *testing.T) {
	for _, casting := range []bool{true, false} {
		var aura *Aura
		st := newRegenRowsTest(func(char *Character) {
			aura = InnervateAura(char, -1)
		}, func(unit *Unit) {
			unit.stats[stats.Spirit] = 300
			unit.stats[stats.Intellect] = 400
			unit.stats[stats.MP5] = 100
			unit.PseudoStats.SpiritRegenRateCasting = 0.3
		})
		unit := &st.fw.Unit
		if casting {
			unit.PseudoStats.FiveSecondRuleRefreshTime = time.Minute
		}
		aura.Activate(st.sim)
		st.runUntil(time.Second) // No tick yet.
		before := unit.CurrentMana()
		st.runUntil(11 * time.Second) // The ticks at 2.0, 4.0, 6.1, 8.1 and 10.1 s.

		want := 5 * (100.0/5 + 5*unit.SpiritManaRegenPerSecond()) * manaTickDuration.Seconds()
		if got := unit.CurrentMana() - before; !near(got, want) {
			t.Errorf("casting %t: 5 ticks under Innervate gave %v mana, want MP5 + 5 x Spirit regen: %v", casting, got, want)
		}
	}
}

// Drums of Restoration restores 120 mana every 3 s for 15 s, 600 in all, to its own row on its own timer: the regen
// multiplier does not scale it, and the ticks come at 3, 6, 9, 12 and 15 s, not on the regen's 2 s grid.
func TestDrumsOfRestorationEnergizesEveryThreeSeconds(t *testing.T) {
	var aura *Aura
	st := newRegenRowsTest(func(char *Character) {
		aura = drumsSpellConfig(char, proto.Drums_GreaterDrumsOfRestoration, true).RelatedSelfBuff
	}, func(unit *Unit) {
		unit.PseudoStats.SpiritRegenMultiplier = 0 // No regen of its own, so every gain is the drums'.
		unit.manaRegenMultiplier = 2
	})
	unit := &st.fw.Unit
	start := st.sim.CurrentTime
	before := unit.CurrentMana()
	aura.Activate(st.sim)

	var gainedAt []time.Duration
	last := before
	for step := start + 500*time.Millisecond; step <= start+20*time.Second; step += 500 * time.Millisecond {
		st.runUntil(step)
		if mana := unit.CurrentMana(); mana != last {
			if !near(mana-last, 120) {
				t.Errorf("gained %v mana by %v, want 120", mana-last, step-start)
			}
			gainedAt = append(gainedAt, step-start)
			last = mana
		}
	}

	if want := seconds(3, 6, 9, 12, 15); !slices.Equal(gainedAt, want) {
		t.Errorf("mana came at %v, want %v", gainedAt, want)
	}
	metrics := unit.regenBuffMetrics(aura.ActionID)
	if !near(metrics.Gain, 600) || metrics.Events != 5 || !near(last-before, 600) {
		t.Errorf("the row has %v mana in %d events and %v was gained, want 600 in 5", metrics.Gain, metrics.Events, last-before)
	}
}
