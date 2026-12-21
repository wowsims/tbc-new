package core

import (
	"slices"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// The fake warrior with its own APL rotation, at the pull with its melee swings off.
type schedTest struct {
	sim *Simulation
	fw  *FakeRageWarrior
	rot *APLRotation
}

// The fake warrior's sim with register run while the environment constructs; every spell it registers is
// finalized.
func newSchedTest(register func(st *schedTest, char *Character)) *schedTest {
	st := &schedTest{}
	var registered []*Spell
	st.sim, st.fw, _ = setupFakeRageRotationWith(func(char *Character) {
		before := len(char.Spellbook)
		register(st, char)
		registered = char.Spellbook[before:]
	})
	for _, spell := range registered {
		spell.finalize()
	}
	st.rot = st.fw.Rotation
	st.sim.Cleanup()
	st.sim.Reset()
	return st
}

func (st *schedTest) castOf(spell *Spell) APLActionImpl {
	return st.rot.newActionCastSpell(&proto.APLActionCastSpell{SpellId: spell.ActionID.ToProto()})
}

// Sets the rotation's priority list to actions and runs the pull, which leaves the rotation's first look
// pending at 0. The melee swings are turned off.
func (st *schedTest) start(actions ...APLActionImpl) {
	st.startEntries(MapSlice(actions, func(impl APLActionImpl) *APLAction { return &APLAction{impl: impl} })...)
}

func (st *schedTest) startEntries(actions ...*APLAction) {
	st.rot.priorityList = nil
	for _, action := range actions {
		action.Finalize(st.rot)
		st.rot.priorityList = append(st.rot.priorityList, action)
	}
	st.sim.PrePull()
	st.sim.Step()
	st.fw.AutoAttacks.CancelAutoSwing(st.sim)
}

// Runs every pending action and task up to and including until, then moves the clock to until.
func (st *schedTest) runUntil(until time.Duration) {
	sim := st.sim
	for (sim.pendingActions[len(sim.pendingActions)-1].NextActionAt <= until || sim.minTaskTime <= until) && !sim.Step() {
	}
	sim.advance(until)
}

// A spell that records when it lands.
func recordedSpellConfig(id int32, landedAt *[]time.Duration) SpellConfig {
	return SpellConfig{
		ActionID: ActionID{SpellID: id},
		Flags:    SpellFlagAPL,
		ApplyEffects: func(sim *Simulation, _ *Unit, _ *Spell) {
			*landedAt = append(*landedAt, sim.CurrentTime)
		},
	}
}

func instantConfig(id int32, landedAt *[]time.Duration) SpellConfig {
	config := recordedSpellConfig(id, landedAt)
	config.Cast = CastConfig{DefaultCast: Cast{GCD: GCDDefault}, IgnoreHaste: true}
	return config
}

func hardcastConfig(id int32, castTime time.Duration, landedAt *[]time.Duration) SpellConfig {
	config := recordedSpellConfig(id, landedAt)
	config.Cast = CastConfig{DefaultCast: Cast{GCD: GCDDefault, CastTime: castTime}, IgnoreHaste: true}
	return config
}

// An event at a cast's last instant that wakes the rotation, such as a rage tick, runs before the cast's own
// completion. The rotation finds the cast complete, so the cast spends the rage it needs and lands, and an
// instant that needs the same rage waits.
func TestRotationWokenAtCastEndFindsTheCastComplete(t *testing.T) {
	var slamAt, strikeAt []time.Duration
	var slam, strike *Spell
	st := newSchedTest(func(_ *schedTest, char *Character) {
		slamConfig := hardcastConfig(910401, 1500*time.Millisecond, &slamAt)
		slamConfig.RageCost = RageCostOptions{Cost: 20}
		slam = char.RegisterSpell(slamConfig)
		strikeConfig := instantConfig(910402, &strikeAt)
		strikeConfig.RageCost = RageCostOptions{Cost: 20}
		strike = char.RegisterSpell(strikeConfig)
	})
	st.start(st.castOf(strike))
	st.fw.currentRage = 30
	slam.Cast(st.sim, st.fw.CurrentTarget)
	castEnd := st.fw.Hardcast.Expires

	var casting bool
	st.sim.AddPendingAction(&PendingAction{
		NextActionAt: castEnd,
		Priority:     ActionPriorityDOT,
		OnAction: func(sim *Simulation) {
			st.fw.ReactToEvent(sim, false, false)
			casting = st.fw.Hardcast.Expires != startingCDTime
		},
	})
	st.runUntil(castEnd + time.Millisecond)

	if casting {
		t.Fatalf("the cast should be complete when the rotation woke at its end (%v)", castEnd)
	}
	if !slices.Equal(slamAt, []time.Duration{castEnd}) || len(strikeAt) != 0 {
		t.Fatalf("the cast should land at %v with its rage and the instant wait, cast landed at %v, instant at %v", castEnd, slamAt, strikeAt)
	}
}

// Two pre-pull casts back to back, the second at the instant the first one ends. Both complete.
func TestPrepullCastAtPreviousCastEnd(t *testing.T) {
	var landedAt []time.Duration
	var cast *Spell
	st := newSchedTest(func(_ *schedTest, char *Character) {
		cast = char.RegisterSpell(hardcastConfig(910403, 1500*time.Millisecond, &landedAt))
	})
	castAt := func(doAt string) *proto.APLPrepullAction {
		return &proto.APLPrepullAction{
			DoAtValue: constValue(doAt),
			Action: &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{
				SpellId: cast.ActionID.ToProto(),
			}}},
		}
	}
	st.sim.Environment.State = Constructed
	st.fw.Rotation = st.fw.newAPLRotation(&proto.APLRotation{PrepullActions: []*proto.APLPrepullAction{castAt("-3s"), castAt("-1.5s")}})
	st.sim.Environment.State = Finalized
	st.rot = st.fw.Rotation
	st.start()
	st.runUntil(time.Millisecond)

	if !slices.Equal(landedAt, []time.Duration{-1500 * time.Millisecond, 0}) {
		t.Fatalf("both pre-pull casts should land, at -1.5 s and 0, landed at %v", landedAt)
	}
}

// Ready once from readyAt; records when it runs.
type timedStubAction struct {
	defaultAPLActionImpl
	readyAt time.Duration
	ranAt   []time.Duration
}

func (action *timedStubAction) IsReady(sim *Simulation) bool {
	return sim.CurrentTime >= action.readyAt && len(action.ranAt) == 0
}
func (action *timedStubAction) Execute(sim *Simulation) {
	action.ranAt = append(action.ranAt, sim.CurrentTime)
}
func (action *timedStubAction) String() string { return "timed test action" }

func TestQueuedSpellRotationPass(t *testing.T) {
	// The GCD ends at 1.5 s and the spell is queued for it at 1.2 s. The rotation's next look, a reaction
	// time poll, falls at 1.55 s, past the GCD end; the action below the spell becomes ready at 1.5 s.
	queueAt := func(config SpellConfig) (*schedTest, *Spell, *timedStubAction) {
		var spell *Spell
		st := newSchedTest(func(_ *schedTest, char *Character) {
			spell = char.RegisterSpell(config)
		})
		after := &timedStubAction{readyAt: 1500 * time.Millisecond}
		st.start(after)
		st.runUntil(0)
		st.fw.SetGCDTimer(st.sim, 1500*time.Millisecond)
		st.runUntil(1200 * time.Millisecond)
		spell.CastOrQueue(st.sim, st.fw.CurrentTarget)
		if st.fw.QueuedSpell == nil || st.fw.QueuedSpell.spell != spell {
			t.Fatalf("the spell should be queued for the GCD end at 1.5 s")
		}
		st.fw.SetRotationTimer(st.sim, 1550*time.Millisecond)
		return st, spell, after
	}

	t.Run("an instant lets the rotation act at once", func(t *testing.T) {
		var castAt []time.Duration
		st, _, after := queueAt(instantConfig(910410, &castAt))

		st.runUntil(1501 * time.Millisecond)
		if len(castAt) != 1 || castAt[0] < 1500*time.Millisecond || castAt[0] > 1501*time.Millisecond {
			t.Fatalf("the queued instant should go off as the GCD ends at 1.5 s, cast at %v", castAt)
		}
		if len(after.ranAt) != 1 || after.ranAt[0] != castAt[0] {
			t.Fatalf("the action below the spell should run as the queued instant goes off at %v, ran at %v (the GCD it starts ends at 3 s)", castAt[0], after.ranAt)
		}
	})

	t.Run("a cast that fails as it goes off leaves the rotation's look", func(t *testing.T) {
		// The unit walks through the GCD's end, so the queued 1 s cast fails there; the rotation, which would
		// queue it again, does not look at once.
		var castAt []time.Duration
		st, spell, _ := queueAt(hardcastConfig(910412, time.Second, &castAt))
		st.rot.priorityList = []*APLAction{{impl: st.castOf(spell)}}
		st.fw.MoveDuration(5*time.Second, st.sim)

		steps := 0
		for st.sim.pendingActions[len(st.sim.pendingActions)-1].NextActionAt <= 1501*time.Millisecond && !st.sim.Step() {
			if steps++; steps > 1000 {
				t.Fatalf("the failed queued cast should not requeue at once, still stepping at %v", st.sim.CurrentTime)
			}
		}
		if len(castAt) != 0 {
			t.Fatalf("the cast should fail while the unit moves, landed at %v", castAt)
		}
	})

	t.Run("a hardcast keeps the rotation for the cast's end", func(t *testing.T) {
		var castAt []time.Duration
		st, _, after := queueAt(hardcastConfig(910411, time.Second, &castAt))

		st.runUntil(2400 * time.Millisecond)
		if len(after.ranAt) != 0 {
			t.Fatalf("the rotation should wait out the 1 s cast that started at 1.5 s, the action ran at %v", after.ranAt)
		}
		st.runUntil(3001 * time.Millisecond)
		if !slices.Equal(castAt, []time.Duration{2500*time.Millisecond + 1}) || len(after.ranAt) != 1 {
			t.Fatalf("the cast should land at 2.5 s and the rotation act by its GCD end at 3 s, cast at %v, the action ran at %v", castAt, after.ranAt)
		}
	})
}

// Ready while ready says so and the action it wraps is.
type gatedAction struct {
	APLActionImpl
	ready func(sim *Simulation) bool
}

func (action *gatedAction) IsReady(sim *Simulation) bool {
	return action.ready(sim) && action.APLActionImpl.IsReady(sim)
}

// A 2 s cast on the 1.5 s GCD that puts up a one-minute aura of another id as it lands, an instant on the
// GCD, a one-minute major cooldown off the GCD ready from 1.5 s, a 2 s cast with its own 5 s dot, a 2 s
// cast that stacks its own 10 s buff of up to 3 stacks on the caster, a 2 s cast with an 8 s cooldown, a 1 s
// cast on the GCD and an instant off the GCD with a one-minute cooldown. The slow cast, the instant, the
// major cooldown and the spell off the GCD note their names in order as they land.
type hardcastTest struct {
	*schedTest
	slow, nuke, cooldown, dotCast, buffCast, blast, short, offGCD *Spell
	slowAura, buff                                                *Aura
	slowAt, nukeAt, cooldownAt, blastAt, shortAt, offGCDAt        []time.Duration
	order                                                         []string
}

func newHardcastTest() *hardcastTest {
	ht := &hardcastTest{}
	ordered := func(name string, config SpellConfig) SpellConfig {
		applyEffects := config.ApplyEffects
		config.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			ht.order = append(ht.order, name)
			applyEffects(sim, target, spell)
		}
		return config
	}
	ht.schedTest = newSchedTest(func(_ *schedTest, char *Character) {
		ht.slowAura = char.RegisterAura(Aura{Label: "Slow Cast Aura", ActionID: ActionID{SpellID: 910421}, Duration: time.Minute})
		slow := hardcastConfig(910420, 2*time.Second, &ht.slowAt)
		slow.ApplyEffects = func(sim *Simulation, _ *Unit, _ *Spell) {
			ht.slowAt = append(ht.slowAt, sim.CurrentTime)
			ht.slowAura.Activate(sim)
		}
		ht.slow = char.RegisterSpell(ordered("slow", slow))
		ht.nuke = char.RegisterSpell(ordered("nuke", instantConfig(910422, &ht.nukeAt)))
		cooldown := recordedSpellConfig(910423, &ht.cooldownAt)
		cooldown.Flags |= SpellFlagMCD
		cooldown.Cast = CastConfig{CD: Cooldown{Timer: char.NewTimer(), Duration: time.Minute}}
		ht.cooldown = char.RegisterSpell(ordered("cooldown", cooldown))
		char.AddMajorCooldown(MajorCooldown{Spell: ht.cooldown, Type: CooldownTypeDPS})

		dotCast := hardcastConfig(910424, 2*time.Second, &[]time.Duration{})
		dotCast.ProcMask = ProcMaskSpellDamage
		dotCast.SpellSchool = SpellSchoolShadow
		dotCast.Dot = DotConfig{Aura: Aura{Label: "Hardcast Dot"}, NumberOfTicks: 5, TickLength: time.Second}
		dotCast.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			spell.Dot(target).Apply(sim)
		}
		ht.dotCast = char.RegisterSpell(dotCast)

		ht.buff = char.RegisterAura(Aura{Label: "Hardcast Buff", ActionID: ActionID{SpellID: 910425}, Duration: 10 * time.Second, MaxStacks: 3})
		buffCast := hardcastConfig(910425, 2*time.Second, &[]time.Duration{})
		buffCast.Flags |= SpellFlagHelpful
		buffCast.ApplyEffects = func(sim *Simulation, _ *Unit, _ *Spell) {
			ht.buff.Activate(sim)
			ht.buff.AddStack(sim)
		}
		ht.buffCast = char.RegisterSpell(buffCast)

		blast := hardcastConfig(910426, 2*time.Second, &ht.blastAt)
		blast.Cast.CD = Cooldown{Timer: char.NewTimer(), Duration: 8 * time.Second}
		ht.blast = char.RegisterSpell(blast)

		ht.short = char.RegisterSpell(hardcastConfig(910427, time.Second, &ht.shortAt))
		offGCD := recordedSpellConfig(910428, &ht.offGCDAt)
		offGCD.Cast = CastConfig{CD: Cooldown{Timer: char.NewTimer(), Duration: time.Minute}}
		ht.offGCD = char.RegisterSpell(ordered("off the GCD", offGCD))
	})
	ht.fw.majorCooldownManager.finalize()
	ht.fw.majorCooldownManager.reset(ht.sim)
	ht.cooldown.CD.Set(1500 * time.Millisecond)
	ht.fw.UpdateMajorCooldowns()
	return ht
}

func (ht *hardcastTest) autocastAction() APLActionImpl {
	return ht.rot.newActionAutocastOtherCooldowns(&proto.APLActionAutocastOtherCooldowns{})
}

func aplCast(spell *Spell) *proto.APLAction {
	return &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{SpellId: spell.ActionID.ToProto()}}}
}

// The spell's cast action, only as the rotation's first action at 0.
func (ht *hardcastTest) castAtPull(spell *Spell) APLActionImpl {
	return &gatedAction{APLActionImpl: ht.castOf(spell), ready: func(sim *Simulation) bool { return sim.CurrentTime == 0 }}
}

// A rotation with a move keeps looking through the GCD once an event wakes it: after an event at 0.5 s under the
// GCD of the instant cast at the pull (as an Auto Shot, a swing or a proc would), a walk whose condition turns true
// at 0.9 s starts then rather than at the GCD's end.
func TestMoveConditionTurningTrueDuringTheGcdStartsTheWalk(t *testing.T) {
	ht := newHardcastTest()
	fromNinth := ht.rot.newAPLValue(&proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op:  proto.APLValueCompare_OpGe,
		Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}},
		Rhs: constValue("0.9s"),
	}}})
	ht.startEntries(
		&APLAction{condition: fromNinth, impl: ht.rot.newActionMove(&proto.APLActionMove{RangeFromTarget: constValue("20")})},
		&APLAction{impl: ht.castAtPull(ht.nuke)},
	)
	ht.sim.AddPendingAction(NewDelayedAction(DelayedActionOptions{
		DoAt:     500 * time.Millisecond,
		OnAction: func(sim *Simulation) { ht.fw.ReactToEvent(sim, false, true) },
	}))

	ht.runUntil(950 * time.Millisecond)
	if ht.fw.GCD.IsReady(ht.sim) {
		t.Fatalf("the instant's GCD should still run at 0.95 s, the instant went off at %v", ht.nukeAt)
	}
	if !ht.fw.Moving {
		t.Fatalf("at 0.95 s the walk whose condition turned true at 0.9 s should have started, under the GCD, at %.1f yd", ht.fw.DistanceFromTarget)
	}
}

// Only a Move the priority list can reach keeps the rotation looking through the GCD. A Turret hunter turns its
// weave group off through a variable that reads false, so the Move inside it never polls. After an event at 0.5 s
// under a 1.5 s GCD wakes the rotation, its look one reaction time later leaves the next at the GCD's end, or
// one reaction time on when a Move is reachable. The group's Move waits on a time never reached, so the rotation
// never moves.
func TestOnlyAReachableMoveLooksThroughTheGcd(t *testing.T) {
	variable := func(name string) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_VariableRef{VariableRef: &proto.APLValueVariableRef{Name: name}}}
	}
	not := func(value *proto.APLValue) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: value}}}
	}
	never := &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op:  proto.APLValueCompare_OpGe,
		Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}},
		Rhs: constValue("1000s"),
	}}}
	weave := func(moveCondition *proto.APLValue) *proto.APLGroup {
		return &proto.APLGroup{Name: "Weave", Actions: []*proto.APLListItem{{Action: &proto.APLAction{
			Condition: moveCondition,
			Action:    &proto.APLAction_Move{Move: &proto.APLActionMove{RangeFromTarget: constValue("5")}},
		}}}}
	}
	reference := func(condition *proto.APLValue, variables ...*proto.APLValueVariable) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Condition: condition, Action: &proto.APLAction_GroupReference{
			GroupReference: &proto.APLActionGroupReference{GroupName: "Weave", Variables: variables},
		}}}
	}
	meleeWeave := func(val string) *proto.APLValueVariable {
		return &proto.APLValueVariable{Name: "Melee weave", Value: constValue(val)}
	}

	for _, tc := range []struct {
		name      string
		variable  string
		condition *proto.APLValue
		group     *proto.APLGroup
		variables []*proto.APLValueVariable
		polls     bool
	}{
		{"a group referenced while a variable reads false", "false", variable("Melee weave"), weave(never), nil, false},
		{"a group referenced while a variable reads true", "true", variable("Melee weave"), weave(never), nil, true},
		{"a group referenced while not a variable reading true", "true", not(variable("Melee weave")), weave(never), nil, false},
		{"a group whose reference sets its Move's condition variable to false", "true", nil, weave(variable("Melee weave")),
			[]*proto.APLValueVariable{meleeWeave("false")}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := fakeRageSimRequest()
			request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
				Type:           proto.APLRotation_TypeAPL,
				ValueVariables: []*proto.APLValueVariable{meleeWeave(tc.variable)},
				PriorityList:   []*proto.APLListItem{reference(tc.condition, tc.variables...)},
				Groups:         []*proto.APLGroup{tc.group},
			}
			sim, fw, _ := setupFakeRageRotationFrom(request, func(*Character) {})
			sim.Cleanup()
			sim.Reset()
			sim.PrePull()
			sim.Step()
			fw.AutoAttacks.CancelAutoSwing(sim)
			if got := fw.Rotation.hasMove(); got != tc.polls {
				t.Fatalf("the rotation reaches a Move: %t, want %t", got, tc.polls)
			}

			fw.SetGCDTimer(sim, 1500*time.Millisecond)
			sim.AddPendingAction(NewDelayedAction(DelayedActionOptions{
				DoAt:     500 * time.Millisecond,
				OnAction: func(sim *Simulation) { fw.ReactToEvent(sim, false, true) },
			}))
			look := 500*time.Millisecond + fw.ReactionTime
			st := &schedTest{sim: sim, fw: fw, rot: fw.Rotation}
			st.runUntil(look)
			want := Ternary(tc.polls, look+fw.ReactionTime, 1500*time.Millisecond)
			if got := fw.NextRotationActionAt(); got != want || fw.Moving {
				t.Fatalf("after the look at %v the next should be at %v, got %v (moving: %t)", look, want, got, fw.Moving)
			}
		})
	}
}
