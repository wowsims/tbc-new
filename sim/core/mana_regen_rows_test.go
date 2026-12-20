package core

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/stats"
)

// The fake warrior with mana missing and regen from its stats, which set sets.
func newRegenRowsTest(register func(char *Character), set func(unit *Unit)) *schedTest {
	st := newManaTest(10000, func(_ *schedTest, char *Character) { register(char) })
	set(&st.fw.Unit)
	st.fw.statsWithoutDeps = st.fw.stats
	st.fw.UpdateManaRegenRates(nil)
	st.start()
	st.fw.SpendMana(st.sim, 5000, st.fw.NewManaMetrics(ActionID{SpellID: 910500}))
	return st
}

func near(a, b float64) bool {
	return math.Abs(a-b) < 1e-6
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
	st.runUntil(11 * time.Second) // The ticks at 2, 4, 6, 8 and 10 s.
	gained := unit.CurrentMana() - before

	energize := unit.regenBuffMetrics(ActionID{SpellID: 25570})
	own := unit.manaNotCastingMetrics
	perTick := (50.0/5 + unit.SpiritManaRegenPerSecond()) * 2
	if !near(energize.Gain, 5*20) || energize.Events != 5 {
		t.Errorf("Mana Spring's row has %v mana in %d events, want 100 in 5", energize.Gain, energize.Events)
	}
	if !near(gained, 5*perTick) || !near(energize.ActualGain+own.ActualGain, gained) {
		t.Errorf("gained %v mana, the rows hold %v + %v, want %v", gained, energize.ActualGain, own.ActualGain, 5*perTick)
	}
}

// Innervate's regen above the unit's own goes to its own row. Its expiry at 20 s comes before the tick then,
// which is the unit's own again.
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
	spiritTick := unit.SpiritManaRegenPerSecond() * 5 * 2
	if !near(boost.Gain, 9*spiritTick) || boost.Events != 9 {
		t.Errorf("Innervate's row has %v mana in %d events, want %v in 9", boost.Gain, boost.Events, 9*spiritTick)
	}
	if !near(own.Gain, 10*10.0/5*2) || own.Events != 10 {
		t.Errorf("the regen row has %v mana in %d events, want 40 in 10", own.Gain, own.Events)
	}
	if !near(boost.ActualGain+own.ActualGain, gained) {
		t.Errorf("gained %v mana, the rows hold %v + %v", gained, boost.ActualGain, own.ActualGain)
	}
}
