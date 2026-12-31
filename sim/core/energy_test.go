package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

const energyTick = 2024500 * time.Microsecond

// The fake warrior with an energy bar of 5000, so the cap stays out of the way, empty and its first tick at
// energyTick.
func newEnergyTest() *schedTest {
	st := newSchedTest(func(_ *schedTest, char *Character) {
		char.EnableEnergyBar(EnergyBarOptions{MaxEnergy: 5000, UnitClass: proto.Class_ClassRogue})
	})
	st.start()
	eb := &st.fw.energyBar
	eb.currentEnergy, eb.energyCarry = 0, 0
	eb.nextEnergyTick = energyTick
	return st
}

// Energy comes in ticks 2.0245 s apart, 10 a second paid in whole energy: 20 or 21 a tick, the fraction carried to
// the next (EV-0033).
func TestEnergyTicksPay10PerSecondInWholeEnergy(t *testing.T) {
	st := newEnergyTest()
	unit := &st.fw.Unit
	before, twentyOnes := 0.0, 0
	for k := range 100 {
		tick := time.Duration(k+1) * energyTick
		st.runUntil(tick - 1)
		if got := unit.CurrentEnergy(); got != before {
			t.Fatalf("energy %v just before the tick at %v, want %v from the ticks before it", got, tick, before)
		}
		st.runUntil(tick + 1)
		pay := unit.CurrentEnergy() - before
		if pay != 20 && pay != 21 {
			t.Fatalf("the tick at %v paid %v, want 20 or 21", tick, pay)
		}
		if pay == 21 {
			twentyOnes++
		}
		before += pay
	}
	if before != 2024 || twentyOnes != 24 {
		t.Errorf("100 ticks paid %v with %d of 21, want the whole of 100 x 20.245 = 2024.5, 2024 with 24 of 21", before, twentyOnes)
	}
}

// Adrenaline Rush doubles the energy a tick pays, and its gain and its fade restart the tick timer: the next tick
// comes a whole tick later, and the time since the last tick earns nothing (EV-0033).
func TestEnergyRegenChangeRestartsTheTickWithNoPartialTick(t *testing.T) {
	st := newEnergyTest()
	unit := &st.fw.Unit
	gain := func(from, to time.Duration) float64 {
		st.runUntil(from)
		before := unit.CurrentEnergy()
		st.runUntil(to)
		return unit.CurrentEnergy() - before
	}

	st.runUntil(3 * time.Second)
	before := unit.CurrentEnergy()
	unit.MultiplyEnergyRegenSpeed(st.sim, 2)
	if got := unit.CurrentEnergy() - before; got != 0 {
		t.Errorf("the change paid %v at once, want nothing", got)
	}
	if got := gain(3*time.Second, 3*time.Second+energyTick-1); got != 0 {
		t.Errorf("%v energy before a whole tick from the change, want none", got)
	}
	if got := gain(3*time.Second+energyTick-1, 3*time.Second+energyTick+1); got != 40 && got != 41 {
		t.Errorf("the first doubled tick paid %v, want 40 or 41", got)
	}

	st.runUntil(8 * time.Second)
	before = unit.CurrentEnergy()
	unit.MultiplyEnergyRegenSpeed(st.sim, 0.5)
	if got := unit.CurrentEnergy() - before; got != 0 {
		t.Errorf("the fade paid %v at once, want nothing", got)
	}
	if got := gain(8*time.Second, 8*time.Second+energyTick-1); got != 0 {
		t.Errorf("%v energy before a whole tick from the fade, want none", got)
	}
	if got := gain(8*time.Second+energyTick-1, 8*time.Second+energyTick+1); got != 20 && got != 21 {
		t.Errorf("the first tick after the fade paid %v, want 20 or 21", got)
	}
}

// The time to an energy target is the time to the first tick whose whole pay, with the carry, reaches it.
func TestTimeToTargetEnergyCountsTheCarry(t *testing.T) {
	for _, target := range []float64{20, 21, 40.5, 41, 61, 81, 100} {
		st := newEnergyTest()
		unit := &st.fw.Unit
		st.runUntil(9*energyTick + 1) // 182 energy and a carry of 0.205.
		base := unit.CurrentEnergy()
		at := st.sim.CurrentTime + unit.TimeToTargetEnergy(st.sim, base+target)
		st.runUntil(at - 1)
		if unit.CurrentEnergy() >= base+target {
			t.Errorf("target +%v: reached before %v", target, at)
		}
		st.runUntil(at + 1)
		if unit.CurrentEnergy() < base+target {
			t.Errorf("target +%v: %v short at %v", target, base+target-unit.CurrentEnergy(), at)
		}
	}
}

// A regen-rate change during the reset, such as Rogue.Reset's, keeps the phase the iteration drew for the ticks:
// with no prepull the timer would otherwise restart at 0 on every iteration.
func TestEnergyRegenChangeDuringTheResetKeepsThePhase(t *testing.T) {
	st := newEnergyTest()
	eb := &st.fw.energyBar
	phases := map[time.Duration]bool{}
	for i := range int64(4) {
		st.sim.Cleanup()
		st.sim.Reseed(i)
		st.sim.Reset()
		drawn := eb.nextEnergyTick
		st.sim.isResetting = true
		st.fw.MultiplyEnergyRegenSpeed(st.sim, 1)
		st.sim.isResetting = false
		if eb.nextEnergyTick != drawn {
			t.Errorf("iteration %d: the change moved the first tick from %v to %v", i, drawn, eb.nextEnergyTick)
		}
		phases[drawn] = true
	}
	if len(phases) != 4 {
		t.Errorf("4 iterations drew %d phases, want 4", len(phases))
	}
}

// A raised maximum grants no energy, and a tick due before the change is still capped at the old one. A lowered maximum
// takes what is above it.
func TestSetMaximumEnergy(t *testing.T) {
	st := newEnergyTest()
	eb := &st.fw.energyBar
	metrics := st.fw.Unit.NewEnergyMetrics(ActionID{SpellID: 21975})
	eb.currentEnergy = 4990
	st.runUntil(energyTick + 1)
	eb.SetMaximumEnergy(st.sim, 5010, metrics)
	if got := eb.CurrentEnergy(); got != 5000 {
		t.Errorf("%v energy after the maximum is raised, want the 5000 the tick before it was capped at", got)
	}
	eb.SetMaximumEnergy(st.sim, 4950, metrics)
	if got := eb.CurrentEnergy(); got != 4950 || metrics.ActualGain != -50 {
		t.Errorf("%v energy and %v lost after the maximum is lowered, want 4950 and 50", got, -metrics.ActualGain)
	}
}
