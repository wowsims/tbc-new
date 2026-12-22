package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	googleProto "google.golang.org/protobuf/proto"
)

// Two targets, so the first can die while the second stays active.
func setupTargetDeathSim(register func(char *Character)) (*Simulation, *Target) {
	request := fakeRageSimRequest()
	request.SimOptions.IsTest = true
	request.Encounter.Targets = append(request.Encounter.Targets,
		&proto.Target{Name: "second target", Level: 63, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2})
	sim, _, _ := setupFakeRageRotationFrom(request, register)
	return sim, sim.Encounter.AllTargets[0]
}

func registerDeathListener(char *Character, label string, onTargetDies, onKill OnTargetDeath) *Aura {
	return char.RegisterAura(Aura{
		Label:        label,
		Duration:     NeverExpires,
		OnTargetDies: onTargetDies,
		OnKill:       onKill,
	})
}

func TestTargetDieRunsTheCallbacksBeforeTheDebuffsFade(t *testing.T) {
	var debuff *Aura
	var dyingTarget *Unit
	debuffActiveAtDeath := false
	var listener *Aura
	sim, target := setupTargetDeathSim(func(char *Character) {
		debuff = char.Env.Encounter.AllTargets[0].RegisterAura(Aura{Label: "Test Debuff", Duration: time.Second * 30})
		listener = registerDeathListener(char, "Death Listener", func(_ *Aura, _ *Simulation, target *Unit) {
			dyingTarget = target
			debuffActiveAtDeath = debuff.IsActive()
		}, nil)
	})
	listener.Activate(sim)
	debuff.Activate(sim)

	target.Die(sim)

	if dyingTarget != &target.Unit {
		t.Fatalf("OnTargetDies got %v, want the dying target", dyingTarget)
	}
	if !debuffActiveAtDeath {
		t.Errorf("the debuff on the dying target is gone when OnTargetDies runs, want it still active")
	}
	if debuff.IsActive() {
		t.Errorf("the debuff on the dead target is still active after Die")
	}
	if target.IsEnabled() {
		t.Errorf("the target is still enabled after Die")
	}
}

// Two warriors, each with a hit and a tick of 100 damage, both listening for their kills; the first of two targets.
func setupKillingBlowSim(t *testing.T) (*Simulation, *Target, []*Spell, []int) {
	t.Helper()
	request := fakeRageSimRequest()
	request.SimOptions.IsTest = true
	second := googleProto.Clone(request.Raid.Parties[0].Players[0]).(*proto.Player)
	second.Name = "Second Warrior"
	request.Raid.Parties[0].Players = append(request.Raid.Parties[0].Players, second)
	request.Encounter.Targets = append(request.Encounter.Targets,
		&proto.Target{Name: "second target", Level: 63, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2})
	sim := setupFakeRageSimFrom(request)

	kills := make([]int, 2)
	var hits []*Spell
	var listeners []*Aura
	sim.Environment.State = Constructed
	for i, agent := range sim.Raid.Parties[0].Players {
		char := agent.GetCharacter()
		listeners = append(listeners, registerDeathListener(char, "Death Listener", nil,
			func(_ *Aura, _ *Simulation, _ *Unit) { kills[i]++ }))
		hits = append(hits, char.RegisterSpell(SpellConfig{
			SpellID:          910701,
			SpellSchool:      SpellSchoolPhysical,
			ProcMask:         ProcMaskEmpty,
			Flags:            SpellFlagNoOnDamageDealt,
			DamageMultiplier: 1,
			ThreatMultiplier: 1,
		}))
	}
	sim.Environment.State = Finalized
	for i, listener := range listeners {
		hits[i].finalize()
		listener.Activate(sim)
	}
	return sim, sim.Encounter.AllTargets[0], hits, kills
}

// The kill is the killing blow's: the raid unit whose hit or tick last dealt damage to the target gets it, if that
// was at most killingBlowWindow (3 s) before the death. A hit for no damage does not count, and a death with no
// recent damage is no one's kill.
func TestTargetDieCreditsTheKillingBlow(t *testing.T) {
	type hit struct {
		player int
		at     time.Duration
		damage float64
		tick   bool
	}
	for _, tc := range []struct {
		name   string
		hits   []hit
		diesAt time.Duration
		killer int // -1 for no kill credit.
	}{
		{"no damage", nil, 10 * time.Second, -1},
		{"the last hit", []hit{{0, 8 * time.Second, 100, false}, {1, 9 * time.Second, 100, false}}, 10 * time.Second, 1},
		{"the last hit, listed first", []hit{{1, 8 * time.Second, 100, false}, {0, 9 * time.Second, 100, false}}, 10 * time.Second, 0},
		{"a tick", []hit{{0, 8 * time.Second, 100, false}, {1, 9 * time.Second, 100, true}}, 10 * time.Second, 1},
		{"a hit at the instant of death", []hit{{0, 10 * time.Second, 100, false}}, 10 * time.Second, 0},
		{"a hit 3 s before the death", []hit{{0, 7 * time.Second, 100, false}}, 10 * time.Second, 0},
		{"a hit just over 3 s before the death", []hit{{0, 7*time.Second - time.Millisecond, 100, false}}, 10 * time.Second, -1},
		{"a later hit for no damage", []hit{{0, 8 * time.Second, 100, false}, {1, 9 * time.Second, 0, false}}, 10 * time.Second, 0},
	} {
		sim, target, hits, kills := setupKillingBlowSim(t)
		for _, h := range tc.hits {
			sim.CurrentTime = h.at
			if h.tick {
				hits[h.player].DealPeriodicDamage(sim, hits[h.player].CalcDamage(sim, &target.Unit, h.damage, hits[h.player].OutcomeAlwaysHitNoHitCounter))
			} else {
				hits[h.player].CalcAndDealDamage(sim, &target.Unit, h.damage, hits[h.player].OutcomeAlwaysHitNoHitCounter)
			}
		}
		sim.CurrentTime = tc.diesAt
		target.Die(sim)

		want := []int{0, 0}
		if tc.killer >= 0 {
			want[tc.killer] = 1
		}
		if kills[0] != want[0] || kills[1] != want[1] {
			t.Errorf("%s: the players got %v kills, want %v", tc.name, kills, want)
		}
	}
}

// The damage that counts is the target's current life's in this iteration: a hit before the target died, or before
// the sim reset, is not the killing blow of a later death.
func TestTargetDieForgetsTheLastLifesDamage(t *testing.T) {
	sim, target, hits, kills := setupKillingBlowSim(t)
	sim.CurrentTime = 9 * time.Second
	hits[0].CalcAndDealDamage(sim, &target.Unit, 100, hits[0].OutcomeAlwaysHitNoHitCounter)
	sim.CurrentTime = 10 * time.Second
	target.Die(sim)
	target.Enable(sim)
	target.Die(sim)
	if kills[0] != 1 {
		t.Errorf("a hit before the target's last death credited %d kills, want only that death's", kills[0])
	}

	target.Enable(sim)
	hits[0].CalcAndDealDamage(sim, &target.Unit, 100, hits[0].OutcomeAlwaysHitNoHitCounter)
	sim.Cleanup()
	sim.Reset()
	sim.CurrentTime = 10 * time.Second
	if killer := target.killingBlowBy(sim); killer != nil {
		t.Errorf("after the reset a death at the time of the last iteration's hit is %s's kill, want no one's", killer.Label)
	}
}

func TestProcTriggerOnKillCallsTheHandlerWithTheDeadTarget(t *testing.T) {
	var killedTarget, diedTarget *Unit
	var killSpell *Spell
	kills := 0
	var onKill, onTargetDies *Aura
	sim, target := setupTargetDeathSim(func(char *Character) {
		onKill = char.MakeProcTriggerAura(ProcTrigger{
			Name:               "Kill Trigger",
			Callback:           CallbackOnKill,
			TriggerImmediately: true,
			Handler: func(_ *Simulation, spell *Spell, result *SpellResult) {
				kills++
				killSpell = spell
				killedTarget = result.Target
			},
		})
		onTargetDies = char.MakeProcTriggerAura(ProcTrigger{
			Name:               "Death Trigger",
			Callback:           CallbackOnTargetDies,
			TriggerImmediately: true,
			Handler: func(_ *Simulation, _ *Spell, result *SpellResult) {
				diedTarget = result.Target
			},
		})
	})
	onKill.Activate(sim)
	onTargetDies.Activate(sim)

	target.Die(sim)
	if kills != 0 {
		t.Errorf("the OnKill trigger ran on a death with no kill credit")
	}
	if diedTarget != &target.Unit {
		t.Errorf("the OnTargetDies trigger got %v, want the dead target", diedTarget)
	}

	target.Enable(sim)
	target.DieBy(sim, &sim.Raid.Parties[0].Players[0].GetCharacter().Unit)
	if kills != 1 {
		t.Fatalf("the OnKill trigger ran %d times on a credited kill, want once", kills)
	}
	if killedTarget != &target.Unit {
		t.Errorf("the OnKill trigger got %v, want the dead target", killedTarget)
	}
	if killSpell != nil {
		t.Errorf("the OnKill trigger got spell %v, want none", killSpell.ActionID)
	}
}

func TestProcTriggerOnDeathAllocatesNothing(t *testing.T) {
	deaths := 0
	var trigger *Aura
	sim, target := setupTargetDeathSim(func(char *Character) {
		trigger = char.MakeProcTriggerAura(ProcTrigger{
			Name:               "Death Trigger",
			Callback:           CallbackOnTargetDies | CallbackOnKill,
			TriggerImmediately: true,
			Handler:            func(_ *Simulation, _ *Spell, _ *SpellResult) { deaths++ },
		})
	})
	trigger.Activate(sim)
	killer := &sim.Raid.Parties[0].Players[0].GetCharacter().Unit

	allocs := testing.AllocsPerRun(100, func() {
		target.lastDamagedBy, target.lastDamagedAt = killer, sim.CurrentTime
		target.Die(sim)
		target.Enable(sim)
	})
	if allocs != 0 {
		t.Errorf("a death through Die allocates %v times", allocs)
	}
	if deaths != 2*101 {
		t.Errorf("the trigger ran %d times over 101 credited deaths, want twice for each", deaths)
	}
}

func TestTargetDieOnADisabledTargetDoesNothing(t *testing.T) {
	calls := 0
	var listener *Aura
	sim, target := setupTargetDeathSim(func(char *Character) {
		listener = registerDeathListener(char, "Death Listener",
			func(_ *Aura, _ *Simulation, _ *Unit) { calls++ },
			func(_ *Aura, _ *Simulation, _ *Unit) { calls++ })
	})
	listener.Activate(sim)
	target.Disable(sim, true)

	target.DieBy(sim, &sim.Raid.Parties[0].Players[0].GetCharacter().Unit)

	if calls != 0 {
		t.Errorf("Die on a disabled target ran %d callbacks, want none", calls)
	}
}
