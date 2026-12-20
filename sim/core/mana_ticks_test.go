package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/stats"
)

// Mana regenerates in whole ticks 2.0235 s apart, none between them (EV-0032).
func TestManaTicksAre2_0235SecondsApart(t *testing.T) {
	st := newRegenRowsTest(func(*Character) {}, func(unit *Unit) {
		unit.stats[stats.MP5] = 50
	})
	unit := &st.fw.Unit
	perTick := (50.0/5 + unit.SpiritManaRegenPerSecond()) * 2.0235
	before := unit.CurrentMana()
	for _, tc := range []struct {
		at    time.Duration
		ticks float64
	}{
		{2023499 * time.Microsecond, 0},
		{2023501 * time.Microsecond, 1},
		{4046999 * time.Microsecond, 1},
		{4047001 * time.Microsecond, 2},
		{20235001 * time.Microsecond, 10},
	} {
		st.runUntil(tc.at)
		if got := unit.CurrentMana() - before; !near(got, tc.ticks*perTick) {
			t.Errorf("at %v the unit gained %v mana, want %v ticks of %v", tc.at, got, tc.ticks, perTick)
		}
	}
}

// Each mana bar ticks on a grid of its own, whose phase each iteration draws from a stream of its own that the
// iteration's seed seeds: the same seed gives the same phase, and the first tick comes within a tick of the start
// of the prepull (EV-0032).
func TestManaTickPhaseIsTheIterationsDraw(t *testing.T) {
	st := newManaTest(10000, func(*schedTest, *Character) {})
	sim, mb := st.sim, &st.fw.manaBar
	prepull := sim.Environment.PrepullStartTime()
	origins := map[time.Duration]bool{}
	for i := range int64(8) {
		sim.Cleanup()
		sim.Reseed(i)
		sim.RandomFloat("a combat roll") // Combat rolls do not move the phase.
		sim.Reset()
		draw := NewSplitMix(uint64(manaTickRandSeed(sim.Options.RandomSeed + i))).NextFloat64()
		if want := prepull - time.Duration(draw*float64(manaTickDuration)); mb.manaTickOrigin != want || mb.manaTicksCreditedTo != want {
			t.Errorf("iteration %d: the grid starts at %v and is credited to %v, want both at %v", i, mb.manaTickOrigin, mb.manaTicksCreditedTo, want)
		}
		if first := mb.manaTickOrigin + manaTickDuration; first <= prepull || first > prepull+manaTickDuration {
			t.Errorf("iteration %d: the first tick at %v is not within a tick after the prepull's start at %v", i, first, prepull)
		}
		origins[mb.manaTickOrigin] = true
	}
	if len(origins) != 8 {
		t.Errorf("8 iterations drew %d phases, want 8", len(origins))
	}
}
