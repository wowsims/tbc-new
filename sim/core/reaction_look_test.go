package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A check that reads an event a reaction time late: Aura Is Active, Aura Num Stacks or ICD Is Ready, each with
// includeReactionTime, on a test aura that the event turns on.
type reactionCheck struct {
	name  string
	value func(id *proto.ActionID) *proto.APLValue
	stack bool // The event adds a stack and the cast takes the stacks off.
	icd   bool // The aura has an internal cooldown, the event starts it, and the cast leaves the aura up.
}

var reactionChecks = []reactionCheck{
	{name: "Aura Is Active", value: func(id *proto.ActionID) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_AuraIsActive{AuraIsActive: &proto.APLValueAuraIsActive{AuraId: id, IncludeReactionTime: true}}}
	}},
	{name: "Aura Num Stacks", stack: true, value: func(id *proto.ActionID) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
			Op:  proto.APLValueCompare_OpGe,
			Lhs: &proto.APLValue{Value: &proto.APLValue_AuraNumStacks{AuraNumStacks: &proto.APLValueAuraNumStacks{AuraId: id, IncludeReactionTime: true}}},
			Rhs: constValue("1"),
		}}}
	}},
	// The ICD reads ready until the proc has been seen, so the line goes once it reads not ready.
	{name: "ICD Is Ready", icd: true, value: func(id *proto.ActionID) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: &proto.APLValue{Value: &proto.APLValue_AuraIcdIsReady{
			AuraIcdIsReady: &proto.APLValueAuraICDIsReady{AuraId: id, IncludeReactionTime: true},
		}}}}}
	}},
}

// What one event led to: the reaction it drew, whether the look it set is the rotation's next one, and when the
// line it gates went off.
type reactionEvent struct {
	at, reaction time.Duration
	reacting     bool
	lookAt       time.Duration // The look the event set, or the second event's when that comes first.
	castAt       time.Duration

	streamAtEvent, streamAtCast uint64 // The sim's RNG stream after the event and as the line goes.
}

type reactionLookResult struct {
	events                     []reactionEvent
	reactingLooks, passedLooks int
	meanDelay                  time.Duration
	streamMoved                bool // The sim's RNG stream moved from the pull to the fight's end.
}

// Every 3 s an event turns on the test aura and calls ReactToEvent, and a line gated on check casts a spell, once per
// event. Idle, the gated spell is on the GCD and the rotation, with nothing else to cast, looks every reaction time.
// Busy, the rotation casts a filler on each GCD, the events come 100 ms into a GCD, and the gated spell is off the GCD,
// so between GCDs the rotation looks only at an event's look. With second, another event 50 ms after each, such as an
// off-hand rage gain, draws a reaction of its own and changes nothing the line reads. With forced, the rotation looks
// at the event's instant before the event, as a main-hand swing with a Heroic Strike to replace it does, so the event's
// own pass, not ReactToEvent, sets its look.
type reactionLookSetup struct {
	busy, second, forced bool
}

func (setup reactionLookSetup) String() string {
	return Ternary(setup.busy, "busy", "idle") + Ternary(setup.second, ", second event", "") + Ternary(setup.forced, ", forced look", "")
}

const reactionLookFight = time.Hour

func runReactionLooks(t *testing.T, check reactionCheck, setup reactionLookSetup, low, high time.Duration) reactionLookResult {
	auraID := ActionID{SpellID: 910490}
	var aura *Aura
	var gated, filler *Spell
	var castAt, fillerAt []time.Duration
	var streamAtCast []uint64
	var stream func() uint64
	st := newSchedTest(func(_ *schedTest, char *Character) {
		config := Aura{Label: "Test Reaction Proc", ActionID: auraID, Duration: 2500 * time.Millisecond}
		if check.stack {
			config.MaxStacks = 5
		}
		aura = char.RegisterAura(config)
		if check.icd {
			aura.Icd = &Cooldown{Timer: char.NewTimer(), Duration: 2 * time.Second}
			aura.Duration = time.Second
		}
		gatedConfig := Ternary(setup.busy, recordedSpellConfig, instantConfig)(910491, &castAt)
		// Each event resets the cooldown, so the line goes once per event.
		gatedConfig.Cast.CD = Cooldown{Timer: char.NewTimer(), Duration: time.Minute}
		gatedConfig.ApplyEffects = func(sim *Simulation, _ *Unit, _ *Spell) {
			castAt = append(castAt, sim.CurrentTime)
			streamAtCast = append(streamAtCast, stream())
			if check.stack {
				aura.SetStacks(sim, 0)
			} else if !check.icd {
				aura.Deactivate(sim)
			}
		}
		gated = char.RegisterSpell(gatedConfig)
		filler = char.RegisterSpell(instantConfig(910492, &fillerAt))
	})
	fw := st.fw
	stream = func() uint64 { return st.sim.rand.(*SplitMix64).state }
	st.sim.Duration, st.sim.endOfCombatDuration = reactionLookFight, reactionLookFight
	fw.reactionTimeMin, fw.reactionTimeMax = low, high
	fw.ReactionTime = TernaryDuration(high > low, (low+high)/2, low)
	fw.reactionDrawnAt = NeverExpires

	entries := []*APLAction{{condition: st.rot.newAPLValue(check.value(auraID.ToProto())), impl: st.castOf(gated)}}
	if setup.busy {
		entries = append(entries, &APLAction{impl: st.castOf(filler)})
	}
	st.startEntries(entries...)
	streamAtPull := stream()

	var events []reactionEvent
	// Busy, the events keep to the GCDs; idle, they move against the fixed reaction's looks.
	period := TernaryDuration(setup.busy, 3*time.Second, 3037*time.Millisecond)
	everyPeriodFrom := func(first time.Duration, onAction func(sim *Simulation)) {
		st.sim.AddPendingAction(NewDelayedAction(DelayedActionOptions{DoAt: first, OnAction: func(sim *Simulation) {
			StartPeriodicAction(sim, PeriodicActionOptions{Period: period, TickImmediately: true, OnAction: onAction})
		}}))
	}
	everyPeriodFrom(period+100*time.Millisecond, func(sim *Simulation) {
		gated.CD.Reset()
		if setup.forced {
			fw.ReactToEvent(sim, false, false)
		}
		if check.icd {
			aura.Icd.Use(sim)
		}
		aura.Activate(sim)
		if check.stack {
			aura.AddStack(sim)
		}
		fw.ReactToEvent(sim, false, true)
		events = append(events, reactionEvent{
			at:       sim.CurrentTime,
			reaction: fw.ReactionTime,
			reacting: fw.NextRotationActionAt() == sim.CurrentTime+fw.ReactionTime,
			lookAt:   fw.NextRotationActionAt(),
			castAt:   NeverExpires,

			streamAtEvent: stream(),
		})
	})
	if setup.second {
		everyPeriodFrom(period+150*time.Millisecond, func(sim *Simulation) {
			fw.ReactToEvent(sim, false, true)
			if ev := &events[len(events)-1]; ev.reacting && fw.NextRotationActionAt() < ev.lookAt {
				ev.lookAt = fw.NextRotationActionAt()
			}
		})
	}
	st.runUntil(reactionLookFight)

	result := reactionLookResult{}
	var sum time.Duration
	next := 0
	for i := range events {
		ev := &events[i]
		for next < len(castAt) && castAt[next] < ev.at {
			next++
		}
		if next == len(castAt) || (i+1 < len(events) && castAt[next] >= events[i+1].at) {
			t.Fatalf("%s, %v: the event at %v led to no cast before the next event", check.name, setup, ev.at)
		}
		ev.castAt, ev.streamAtCast = castAt[next], streamAtCast[next]
		sum += ev.castAt - ev.at
		if ev.reacting {
			result.reactingLooks++
			if ev.castAt == ev.lookAt {
				result.passedLooks++
			}
		}
	}
	result.events = events
	result.streamMoved = stream() != streamAtPull
	result.meanDelay = sum / time.Duration(len(events))
	return result
}

// The look an event sets a reaction time later reads that reaction, so a check of the event with includeReactionTime
// holds at that look, with a reaction range as with a fixed reaction.
func TestEventLookReadsItsOwnReaction(t *testing.T) {
	const low, high, fixed = 150 * time.Millisecond, 350 * time.Millisecond, 250 * time.Millisecond
	for _, check := range reactionChecks {
		for _, setup := range []reactionLookSetup{{busy: true}, {busy: true, second: true}, {busy: true, forced: true}, {}, {second: true}, {forced: true}} {
			ranged := runReactionLooks(t, check, setup, low, high)
			control := runReactionLooks(t, check, setup, fixed, 0)
			t.Logf("%s, %v: 150-350 ms: %d of %d reacting looks pass, %d events, mean delay %v; fixed 250 ms: %d of %d pass, mean delay %v",
				check.name, setup, ranged.passedLooks, ranged.reactingLooks, len(ranged.events), ranged.meanDelay,
				control.passedLooks, control.reactingLooks, control.meanDelay)
			for _, result := range []reactionLookResult{ranged, control} {
				if setup.busy && result.reactingLooks != len(result.events) {
					t.Fatalf("%s, %v: %d of %d events set a look of their own, want each", check.name, setup, result.reactingLooks, len(result.events))
				}
				if result.passedLooks != result.reactingLooks {
					t.Errorf("%s, %v: %d of %d looks an event set pass, want each", check.name, setup, result.passedLooks, result.reactingLooks)
				}
			}
			// Busy, the line goes at the event's look, a reaction after it.
			if setup.busy && !setup.second {
				if mean := ranged.meanDelay; (mean - fixed).Abs() > 10*time.Millisecond {
					t.Errorf("%s, %v: the line goes a mean %v after the event, want about %v", check.name, setup, mean, fixed)
				}
			}
		}
	}
}

// A fixed reaction, the setting alone or a range of one value, draws nothing, at an event, its look or any other look.
// With a range, the look an event sets draws nothing either, as the positive control shows that the rotation's other
// looks do draw.
func TestFixedReactionDrawsNothing(t *testing.T) {
	check := reactionChecks[0]
	for _, setup := range []reactionLookSetup{{busy: true}, {}} {
		for _, top := range []time.Duration{0, 250 * time.Millisecond} {
			if result := runReactionLooks(t, check, setup, 250*time.Millisecond, top); result.streamMoved {
				t.Errorf("%v, 250 ms up to %v: the sim's RNG stream moved, want no draw", setup, top)
			}
		}
		result := runReactionLooks(t, check, setup, 150*time.Millisecond, 350*time.Millisecond)
		if !result.streamMoved {
			t.Errorf("%v, 150-350 ms: the sim's RNG stream did not move, want a draw at the rotation's other looks", setup)
		}
		for _, ev := range result.events {
			if ev.reacting && ev.castAt == ev.lookAt && ev.streamAtCast != ev.streamAtEvent {
				t.Fatalf("%v, 150-350 ms: the look the event at %v set drew a reaction", setup, ev.at)
			}
		}
	}
}
