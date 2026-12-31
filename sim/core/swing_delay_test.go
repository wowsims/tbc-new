package core

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

// Starts the pull and runs the sim's events up to and including the given time.
func stepSwingsUntil(sim *Simulation, until time.Duration) {
	for min(sim.pendingActions[len(sim.pendingActions)-1].NextActionAt, sim.minWeaponAttackTime, sim.minTaskTime) <= until {
		if sim.Step() {
			return
		}
	}
}

func setupSwingDelaySim(t *testing.T) (*Simulation, *AutoAttacks) {
	sim, fw := setupFakeFearSim()
	sim.PrePull()
	aa := &fw.AutoAttacks
	// Past the opening swings of both hands, so each hand is inside a running swing.
	stepSwingsUntil(sim, aa.OffhandSwingAt())
	if aa.MainhandPreviousSwing() != 0 || aa.OffhandPreviousSwing() <= 0 {
		t.Fatalf("test setup: expected both hands to have swung, got MH %v and OH %v", aa.MainhandPreviousSwing(), aa.OffhandPreviousSwing())
	}
	return sim, aa
}

// A haste loss mid-swing pushes the swing back, but the swing still lands when the new attack
// speed has it ready, so it carries no delay.
func TestHasteLossMidSwingIsNoSwingDelay(t *testing.T) {
	sim, aa := setupSwingDelaySim(t)

	aa.mh.unit.MultiplyMeleeSpeed(sim, 1/1.3)
	mhSwingAt, ohSwingAt := aa.MainhandSwingAt(), aa.OffhandSwingAt()
	stepSwingsUntil(sim, max(mhSwingAt, ohSwingAt))

	if aa.MainhandPreviousSwing() != mhSwingAt || aa.OffhandPreviousSwing() != ohSwingAt {
		t.Fatalf("expected the MH swing at %v and the OH at %v, got %v and %v", mhSwingAt, ohSwingAt, aa.MainhandPreviousSwing(), aa.OffhandPreviousSwing())
	}
	if aa.mh.pendingSwingDelay != 0 || aa.oh.pendingSwingDelay != 0 {
		t.Fatalf("expected no swing delay after a haste loss, got MH %v and OH %v", aa.mh.pendingSwingDelay, aa.oh.pendingSwingDelay)
	}
}

// A haste gain mid-swing brings the swing in, and a delay on top of it still counts in full.
func TestDelayAfterHasteGainIsTheWholeDelay(t *testing.T) {
	sim, aa := setupSwingDelaySim(t)
	const delay = 200 * time.Millisecond

	aa.mh.unit.MultiplyMeleeSpeed(sim, 1.3)
	aa.DelayMeleeBy(sim, delay)
	stepSwingsUntil(sim, max(aa.MainhandSwingAt(), aa.OffhandSwingAt()))

	if aa.mh.pendingSwingDelay != delay || aa.oh.pendingSwingDelay != delay {
		t.Fatalf("expected a %v swing delay on each hand, got MH %v and OH %v", delay, aa.mh.pendingSwingDelay, aa.oh.pendingSwingDelay)
	}
}

// Each melee swing logs its own delay, the off hand's opening swing at half its speed included, which is
// on time.
func TestMeleeSwingsLogTheirDelay(t *testing.T) {
	sim, fw := setupFakeFearSim()
	var delays []string
	sim.Log = func(message string, vals ...any) {
		if line := fmt.Sprintf(message, vals...); strings.Contains(line, " delayed by ") {
			delays = append(delays, line)
		}
	}
	sim.PrePull()
	aa := &fw.AutoAttacks

	stepSwingsUntil(sim, aa.OffhandSwingAt())
	if len(delays) != 0 {
		t.Fatalf("expected the opening swings on time, got %q", delays)
	}

	aa.DelayMeleeBy(sim, 200*time.Millisecond)
	stepSwingsUntil(sim, max(aa.MainhandSwingAt(), aa.OffhandSwingAt()))
	if len(delays) != 2 || !strings.Contains(delays[0], "delayed by 200ms") || !strings.Contains(delays[1], "delayed by 200ms") {
		t.Fatalf("expected one 200ms delay line for each hand, got %q", delays)
	}
}
