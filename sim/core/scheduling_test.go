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
	return newSchedTestFrom(fakeRageSimRequest(), register)
}

// newSchedTest's sim, from request.
func newSchedTestFrom(request *proto.RaidSimRequest, register func(st *schedTest, char *Character)) *schedTest {
	st := &schedTest{}
	var registered []*Spell
	st.sim, st.fw, _ = setupFakeRageRotationFrom(request, func(char *Character) {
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

// Runs every pending action, task and aura expiry up to and including until, then moves the clock to until.
func (st *schedTest) runUntil(until time.Duration) {
	sim := st.sim
	for (sim.pendingActions[len(sim.pendingActions)-1].NextActionAt <= until || sim.minTaskTime <= until ||
		sim.minTrackerTime > sim.CurrentTime && sim.minTrackerTime <= until) && !sim.Step() {
	}
	sim.advance(until)
}

func seconds(values ...float64) []time.Duration {
	return MapSlice(values, DurationFromSeconds)
}

// A spell that records when it lands.
func recordedSpellConfig(id int32, landedAt *[]time.Duration) SpellConfig {
	return SpellConfig{
		SpellID: id,
		Flags:   SpellFlagAPL,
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

// Never ready. It records what read gives each time the rotation looks at it.
type readProbe[T any] struct {
	defaultAPLActionImpl
	read  func(sim *Simulation) T
	reads []timedRead[T]
}

type timedRead[T any] struct {
	at    time.Duration
	value T
}

func (probe *readProbe[T]) IsReady(sim *Simulation) bool {
	probe.reads = append(probe.reads, timedRead[T]{at: sim.CurrentTime, value: probe.read(sim)})
	return false
}
func (probe *readProbe[T]) Execute(*Simulation) {}
func (probe *readProbe[T]) String() string      { return "read probe" }

// The first value read at the time.
func (probe *readProbe[T]) firstAt(at time.Duration) (T, bool) {
	for _, read := range probe.reads {
		if read.at == at {
			return read.value, true
		}
	}
	var zero T
	return zero, false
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
// cast on the GCD, an instant off the GCD with a one-minute cooldown and an instant on the GCD with a 4 s
// cooldown. The slow cast, the first instant, the major cooldown and the spell off the GCD note their names in
// order as they land.
type hardcastTest struct {
	*schedTest
	slow, nuke, cooldown, dotCast, buffCast, blast, short, offGCD, shock *Spell
	slowAura, buff                                                       *Aura
	slowAt, nukeAt, cooldownAt, blastAt, shortAt, offGCDAt, shockAt      []time.Duration
	order                                                                []string
}

func newHardcastTest() *hardcastTest {
	return newHardcastTestFrom(fakeRageSimRequest())
}

// newHardcastTest's sim, from request.
func newHardcastTestFrom(request *proto.RaidSimRequest) *hardcastTest {
	ht := &hardcastTest{}
	ordered := func(name string, config SpellConfig) SpellConfig {
		applyEffects := config.ApplyEffects
		config.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			ht.order = append(ht.order, name)
			applyEffects(sim, target, spell)
		}
		return config
	}
	ht.schedTest = newSchedTestFrom(request, func(_ *schedTest, char *Character) {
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

		short := hardcastConfig(910427, time.Second, &ht.shortAt)
		short.Cast.IgnoreHaste = false
		ht.short = char.RegisterSpell(short)
		offGCD := recordedSpellConfig(910428, &ht.offGCDAt)
		offGCD.Cast = CastConfig{CD: Cooldown{Timer: char.NewTimer(), Duration: time.Minute}}
		ht.offGCD = char.RegisterSpell(ordered("off the GCD", offGCD))
		shock := instantConfig(910429, &ht.shockAt)
		shock.Cast.CD = Cooldown{Timer: char.NewTimer(), Duration: 4 * time.Second}
		ht.shock = char.RegisterSpell(shock)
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

// The action, only at 0.
func atPull(impl APLActionImpl) APLActionImpl {
	return &gatedAction{APLActionImpl: impl, ready: func(sim *Simulation) bool { return sim.CurrentTime == 0 }}
}

// The spell's cast action, only as the rotation's first action at 0.
func (ht *hardcastTest) castAtPull(spell *Spell) APLActionImpl { return atPull(ht.castOf(spell)) }

// A reference to a group of the actions.
func (ht *hardcastTest) groupReferenceOf(actions ...*APLAction) *APLAction {
	reference := ht.rot.newActionGroupReference(&proto.APLActionGroupReference{GroupName: "g"}).(*APLActionGroupReference)
	reference.group = &APLGroup{name: "g", referencedBy: reference, actions: actions}
	return newAPLActionEntry(nil, reference)
}

// A Schedule of the action, due at 0.
func scheduleOf(action *APLAction) *APLAction {
	return newAPLActionEntry(nil, &APLActionSchedule{innerAction: action, timings: []time.Duration{0}})
}
func (ht *hardcastTest) sequenceOf(actions ...*APLAction) *APLAction {
	return newAPLActionEntry(nil, &APLActionSequence{unit: &ht.fw.Unit, subactions: actions})
}
func (ht *hardcastTest) strictSequenceOf(actions ...*APLAction) *APLAction {
	return newAPLActionEntry(nil, &APLActionStrictSequence{unit: &ht.fw.Unit, subactions: actions})
}

// True from the time on.
func fromTime(at string) *proto.APLValue {
	return &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op:  proto.APLValueCompare_OpGe,
		Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}},
		Rhs: constValue(at),
	}}}
}

func TestRotationPicksAtCastEndBeforeLanding(t *testing.T) {
	const castEnd = 2 * time.Second

	t.Run("the pick reads the state before the cast lands and goes off as the cast ends", func(t *testing.T) {
		ht := newHardcastTest()
		landed := &readProbe[int]{read: func(*Simulation) int { return len(ht.slowAt) }}
		ht.start(ht.castAtPull(ht.slow), landed, ht.castOf(ht.nuke))
		ht.runUntil(castEnd + time.Millisecond)

		if got, ok := landed.firstAt(castEnd); !ok || got != 0 {
			t.Fatalf("the rotation's first look at the cast end should come before the cast lands, it saw %d landed (looked: %t)", got, ok)
		}
		if !slices.Equal(ht.slowAt, []time.Duration{castEnd}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the cast should land and the pick go off at %v, cast landed at %v, pick at %v", castEnd, ht.slowAt, ht.nukeAt)
		}
		if !slices.Equal(ht.order, []string{"slow", "nuke"}) {
			t.Fatalf("the cast should land before the pick goes off, order %v", ht.order)
		}
	})

	t.Run("a major cooldown goes ahead of the pick in the cast-end pass", func(t *testing.T) {
		ht := newHardcastTest()
		ht.start(ht.autocastAction(), ht.castAtPull(ht.slow), ht.castOf(ht.nuke))
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.order, []string{"slow", "cooldown", "nuke"}) {
			t.Fatalf("the cast should land, then the major cooldown go, then the pick, order %v", ht.order)
		}
		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the cooldown and the pick should go at %v, cooldown at %v, pick at %v", castEnd, ht.cooldownAt, ht.nukeAt)
		}
	})

	t.Run("a Strict Sequence holds a major cooldown step after a hardcast for the cast-end pass", func(t *testing.T) {
		ht := newHardcastTest()
		strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{aplCast(ht.slow), aplCast(ht.cooldown)}})
		ht.start(&gatedAction{APLActionImpl: strictSequence, ready: func(sim *Simulation) bool { return sim.CurrentTime == 0 }}, ht.castOf(ht.nuke))

		ht.runUntil(castEnd)
		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) || !slices.Equal(ht.order, []string{"slow", "cooldown", "nuke"}) {
			t.Fatalf("the sequence's cooldown step, ready from 1.5 s, should go at the 2 s cast end ahead of the instant below the sequence, the cooldown at %v, in the order %v", ht.cooldownAt, ht.order)
		}
		if len(ht.rot.controllingActions) != 0 {
			t.Fatalf("the Strict Sequence should hand the rotation back once its last step went off")
		}
	})

	t.Run("a Strict Sequence led by a major cooldown goes at the cast end and its next step takes the pick's place", func(t *testing.T) {
		ht := newHardcastTest()
		strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{aplCast(ht.cooldown), aplCast(ht.nuke)}})
		ht.start(strictSequence, ht.castAtPull(ht.slow), ht.castOf(ht.short))

		ht.runUntil(castEnd + GCDDefault + time.Second)
		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) ||
			!slices.Equal(ht.order, []string{"slow", "cooldown", "nuke"}) {
			t.Fatalf("the sequence's cooldown, ready from 1.5 s, and its instant should both go at the 2 s cast end, ahead of the 1 s cast picked there, the cooldown at %v, instant at %v, in the order %v", ht.cooldownAt, ht.nukeAt, ht.order)
		}
		if !slices.Equal(ht.shortAt, []time.Duration{castEnd + GCDDefault + time.Second}) {
			t.Fatalf("the 1 s cast picked at the 2 s cast end should start when the instant's GCD ends at 3.5 s and land at 4.5 s, landed at %v", ht.shortAt)
		}
		if len(ht.rot.controllingActions) != 0 {
			t.Fatalf("the Strict Sequence should hand the rotation back once its last step went off")
		}
	})

	t.Run("a Strict Sequence below the line of the spell picked at the cast end waits for that spell", func(t *testing.T) {
		for _, due := range []struct {
			name    string
			readyAt time.Duration
		}{{"due at the cast end", castEnd}, {"due 100 ms after the cast end", castEnd + 100*time.Millisecond}} {
			ht := newHardcastTest()
			ht.blast.CD.Set(due.readyAt)
			strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{aplCast(ht.cooldown), aplCast(ht.nuke)}})
			ht.start(ht.castOf(ht.blast), strictSequence, ht.castAtPull(ht.slow))

			blastLands := due.readyAt + castEnd
			ht.runUntil(blastLands)
			if !slices.Equal(ht.blastAt, []time.Duration{blastLands}) || !slices.Equal(ht.cooldownAt, []time.Duration{blastLands}) ||
				!slices.Equal(ht.nukeAt, []time.Duration{blastLands}) {
				t.Fatalf("with the blast %s, the sequence below it should wait for the blast to land at %v and go then, the blast landed at %v, the cooldown at %v, instant at %v", due.name, blastLands, ht.blastAt, ht.cooldownAt, ht.nukeAt)
			}
		}
	})

	t.Run("a Sequence's major cooldown step goes at the cast end, ahead of the pick", func(t *testing.T) {
		ht := newHardcastTest()
		sequence := ht.rot.newActionSequence(&proto.APLActionSequence{Actions: []*proto.APLAction{aplCast(ht.cooldown), aplCast(ht.nuke)}})
		ht.start(sequence, ht.castAtPull(ht.slow), ht.castOf(ht.short))

		ht.runUntil(castEnd + GCDDefault)
		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) || !slices.Equal(ht.shortAt, []time.Duration{castEnd + time.Second}) {
			t.Fatalf("the sequence's cooldown, ready from 1.5 s, should go at the 2 s cast end ahead of the 1 s cast picked there, which lands at 3 s, the cooldown at %v, the 1 s cast landed at %v", ht.cooldownAt, ht.shortAt)
		}
		if !slices.Equal(ht.nukeAt, []time.Duration{castEnd + GCDDefault}) {
			t.Fatalf("the sequence's instant should go when the 1 s cast's GCD ends at 3.5 s, went at %v", ht.nukeAt)
		}
	})

	t.Run("a Strict Sequence led by a major cooldown casts a step off the GCD before its step on the GCD takes the pick's place", func(t *testing.T) {
		ht := newHardcastTest()
		strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{
			aplCast(ht.cooldown), aplCast(ht.offGCD), aplCast(ht.nuke),
		}})
		ht.start(strictSequence, ht.castAtPull(ht.slow), ht.castOf(ht.short))

		ht.runUntil(castEnd + GCDDefault + time.Second)
		if !slices.Equal(ht.order, []string{"slow", "cooldown", "off the GCD", "nuke"}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the sequence's cooldown, spell off the GCD and instant should all go at the 2 s cast end, went in the order %v, the instant at %v", ht.order, ht.nukeAt)
		}
		if !slices.Equal(ht.shortAt, []time.Duration{castEnd + GCDDefault + time.Second}) {
			t.Fatalf("the 1 s cast picked at the 2 s cast end should start when the instant's GCD ends at 3.5 s and land at 4.5 s, landed at %v", ht.shortAt)
		}
	})

	t.Run("a cast the GCD outlasts keeps the look after it lands", func(t *testing.T) {
		ht := newHardcastTest()
		short := ht.slow
		short.DefaultCast.CastTime = time.Second
		landed := &readProbe[int]{read: func(*Simulation) int { return len(ht.slowAt) }}
		ht.start(ht.castAtPull(short), landed, ht.castOf(ht.nuke))
		ht.runUntil(1600 * time.Millisecond)

		if _, ok := landed.firstAt(time.Second); ok {
			t.Fatalf("the rotation should not look at the end of a 1 s cast under a 1.5 s GCD")
		}
		if !slices.Equal(ht.nukeAt, []time.Duration{1500 * time.Millisecond}) {
			t.Fatalf("the next cast should go at the GCD's end, 1.5 s, went at %v", ht.nukeAt)
		}
	})

	t.Run("a scheduled major cooldown goes at the cast end, ahead of the pick or in its place", func(t *testing.T) {
		ht := newHardcastTest()
		ht.start(scheduleOf(newAPLActionEntry(nil, ht.castOf(ht.cooldown))).impl, ht.castAtPull(ht.slow), ht.castOf(ht.nuke))

		ht.runUntil(castEnd)
		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) ||
			!slices.Equal(ht.order, []string{"slow", "cooldown", "nuke"}) {
			t.Fatalf("the scheduled cooldown, ready from 1.5 s, should go at the 2 s cast end ahead of the instant picked there, the cooldown at %v, instant at %v, in the order %v", ht.cooldownAt, ht.nukeAt, ht.order)
		}

		ht = newHardcastTest()
		ht.shock.Flags |= SpellFlagMCD
		ht.shock.CD.Set(1500 * time.Millisecond)
		ht.start(scheduleOf(newAPLActionEntry(nil, ht.castOf(ht.shock))).impl, ht.castAtPull(ht.slow), ht.castOf(ht.nuke))

		ht.runUntil(castEnd + GCDDefault + 1)
		if !slices.Equal(ht.shockAt, []time.Duration{castEnd}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd + GCDDefault}) {
			t.Fatalf("the scheduled cooldown on the GCD should go at the 2 s cast end in place of the picked instant, which goes when its GCD ends at 3.5 s, the cooldown at %v, instant at %v", ht.shockAt, ht.nukeAt)
		}
	})
}

// The fake warrior's request with a second target.
func twoTargetRequest() *proto.RaidSimRequest {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeHumanoid})
	return request
}

// The pick at a hardcast's end casts or queues spells only. Any other action ends it, so that it, and what the
// rotation does after it, goes in the cast-end pass once the cast has landed.
func TestPickAtCastEndRunsOnlyCasts(t *testing.T) {
	const castEnd = 2 * time.Second
	atCastEnd := &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op:  proto.APLValueCompare_OpEq,
		Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}},
		Rhs: constValue("2s"),
	}}}
	activateBuff := func(ht *hardcastTest, condition *proto.APLValue) *proto.APLAction {
		return &proto.APLAction{Condition: condition, Action: &proto.APLAction_ActivateAura{ActivateAura: &proto.APLActionActivateAura{AuraId: ht.buff.ActionID.ToProto()}}}
	}
	// The buff notes its gain in the order the spells land in.
	noteBuff := func(ht *hardcastTest) {
		ht.buff.ApplyOnGain(func(*Aura, *Simulation) { ht.order = append(ht.order, "buff") })
	}

	t.Run("an Activate Aura ready at the cast end goes after the cast lands", func(t *testing.T) {
		ht := newHardcastTest()
		noteBuff(ht)
		buffDown := &proto.APLValue{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: &proto.APLValue{Value: &proto.APLValue_AuraIsActive{AuraIsActive: &proto.APLValueAuraIsActive{
			AuraId: ht.buff.ActionID.ToProto(),
		}}}}}}
		activate := ht.rot.newAPLAction(activateBuff(ht, &proto.APLValue{Value: &proto.APLValue_And{And: &proto.APLValueAnd{Vals: []*proto.APLValue{atCastEnd, buffDown}}}}))
		ht.startEntries(&APLAction{impl: ht.castAtPull(ht.slow)}, activate, &APLAction{impl: ht.castOf(ht.nuke)})
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.order, []string{"slow", "buff", "nuke"}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the buff should go up after the cast lands at %v and the instant go then, order %v, instant at %v", castEnd, ht.order, ht.nukeAt)
		}
	})

	t.Run("a Change Target ready at the cast end goes after the cast lands", func(t *testing.T) {
		ht := newHardcastTestFrom(twoTargetRequest())
		second := ht.sim.Encounter.AllTargetUnits[1]
		changed := &readProbe[[2]int]{read: func(*Simulation) [2]int {
			return [2]int{len(ht.slowAt), Ternary(ht.fw.CurrentTarget == second, 1, 0)}
		}}
		change := ht.rot.newAPLAction(&proto.APLAction{Condition: atCastEnd, Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
			NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 1},
		}}})
		ht.startEntries(&APLAction{impl: ht.castAtPull(ht.slow)}, &APLAction{impl: changed}, change, &APLAction{impl: ht.castOf(ht.nuke)})
		ht.runUntil(castEnd + time.Millisecond)

		for _, read := range changed.reads {
			if read.at == castEnd && read.value == [2]int{0, 1} {
				t.Fatalf("the target should not change before the cast lands at %v", castEnd)
			}
		}
		if got, _ := changed.firstAt(castEnd); got != [2]int{0, 0} || ht.fw.CurrentTarget != second || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the target should change at the cast end and the instant go then, first read %v, on the second target: %t, instant at %v", got, ht.fw.CurrentTarget == second, ht.nukeAt)
		}
	})

	t.Run("a Strict Sequence's Activate Aura step at the cast end goes after the cast lands", func(t *testing.T) {
		ht := newHardcastTest()
		noteBuff(ht)
		strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{aplCast(ht.slow), activateBuff(ht, atCastEnd), aplCast(ht.nuke)}})
		ht.start(&gatedAction{APLActionImpl: strictSequence, ready: func(sim *Simulation) bool { return sim.CurrentTime == 0 }})
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.order, []string{"slow", "buff", "nuke"}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the sequence's buff step should go after the cast lands at %v and its instant then, order %v, instant at %v", castEnd, ht.order, ht.nukeAt)
		}
		if len(ht.rot.controllingActions) != 0 {
			t.Fatalf("the Strict Sequence should hand the rotation back once its last step went off")
		}
	})

	t.Run("a Reset Sequence ready at the cast end goes at the pick and the cast below it is queued there", func(t *testing.T) {
		ht := newHardcastTest()
		atPull := &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
			Op:  proto.APLValueCompare_OpEq,
			Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}},
			Rhs: constValue("0s"),
		}}}
		reset := ht.rot.newAPLAction(&proto.APLAction{Condition: atCastEnd, Action: &proto.APLAction_ResetSequence{ResetSequence: &proto.APLActionResetSequence{SequenceName: "opener"}}})
		sequence := ht.rot.newAPLAction(&proto.APLAction{Condition: atPull, Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{
			Name: "opener", Actions: []*proto.APLAction{aplCast(ht.slow), aplCast(ht.short)},
		}}})
		// The instant reads the slow cast's aura as down only before the cast lands, so it goes only if picked.
		slowAuraDown := &proto.APLValue{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: &proto.APLValue{Value: &proto.APLValue_AuraIsActive{AuraIsActive: &proto.APLValueAuraIsActive{
			AuraId: ht.slowAura.ActionID.ToProto(),
		}}}}}}
		nuke := ht.rot.newAPLAction(&proto.APLAction{Condition: slowAuraDown, Action: aplCast(ht.nuke).Action})
		ht.startEntries(reset, sequence, nuke)
		reset.Finalize(ht.rot) // The sequence it names came after it in the list.
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.order, []string{"slow", "nuke"}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the instant should be picked before the cast lands and go at %v, order %v, instant at %v", castEnd, ht.order, ht.nukeAt)
		}
		if got := sequence.impl.(*APLActionSequence).curIdx; got != 0 {
			t.Fatalf("the Reset Sequence should have reset the sequence, which is at step %d", got)
		}
	})

	t.Run("a Change Target to the current target goes at the pick and the cast below it is queued there", func(t *testing.T) {
		ht := newHardcastTest()
		change := ht.rot.newAPLAction(&proto.APLAction{Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
			NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 0},
		}}})
		// The instant reads the slow cast's aura as down only before the cast lands, so it goes only if picked.
		nuke := ht.rot.newAPLAction(&proto.APLAction{Condition: &proto.APLValue{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: &proto.APLValue{
			Value: &proto.APLValue_AuraIsActive{AuraIsActive: &proto.APLValueAuraIsActive{AuraId: ht.slowAura.ActionID.ToProto()}},
		}}}}, Action: aplCast(ht.nuke).Action})
		ht.startEntries(change, &APLAction{impl: ht.castAtPull(ht.slow)}, nuke)
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.order, []string{"slow", "nuke"}) || !slices.Equal(ht.nukeAt, []time.Duration{castEnd}) {
			t.Fatalf("the instant should be picked before the cast lands and go at %v, order %v, instant at %v", castEnd, ht.order, ht.nukeAt)
		}
	})

	t.Run("a Strict Sequence the pick stops at leaves the rotation out of a sequence", func(t *testing.T) {
		ht := newHardcastTest()
		ht.offGCD.CD.Set(time.Minute)
		// Ready with any of its cooldowns ready, outside a sequence: the major cooldown, ready from 1.5 s, and
		// not the spell off the GCD, on its cooldown.
		statBuffCooldowns := &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{
			ht.castOf(ht.cooldown).(*APLActionCastSpell), ht.castOf(ht.offGCD).(*APLActionCastSpell),
		}}
		strictSequence := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{activateBuff(ht, atCastEnd), aplCast(ht.nuke)}})
		ht.start(statBuffCooldowns, strictSequence, ht.castAtPull(ht.slow))
		ht.runUntil(castEnd + time.Millisecond)

		if !slices.Equal(ht.cooldownAt, []time.Duration{castEnd}) {
			t.Fatalf("Cast All Stat Buff Cooldowns should cast the ready cooldown in the cast-end pass at %v, cast it at %v", castEnd, ht.cooldownAt)
		}
	})
}

// A Strict Multidot of a major cooldown with a cast time holds its next target for the cast-end pass, as a
// Strict Sequence's major cooldown step does, instead of giving it up at the pick.
func TestStrictMultidotStepWaitsForTheCastEndPass(t *testing.T) {
	const castEnd = 2 * time.Second
	var dotAt []time.Duration
	var dotTargets []int32
	var dotCast, nuke *Spell
	st := newSchedTestFrom(twoTargetRequest(), func(_ *schedTest, char *Character) {
		config := hardcastConfig(910440, castEnd, &dotAt)
		config.Flags |= SpellFlagMCD
		config.ProcMask = ProcMaskSpellDamage
		config.SpellSchool = SpellSchoolShadow
		config.Dot = DotConfig{Aura: Aura{Label: "Major Cooldown Dot"}, NumberOfTicks: 10, TickLength: 3 * time.Second}
		config.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			dotAt = append(dotAt, sim.CurrentTime)
			dotTargets = append(dotTargets, target.Index)
			spell.Dot(target).Apply(sim)
		}
		dotCast = char.RegisterSpell(config)
		nuke = char.RegisterSpell(instantConfig(910441, &[]time.Duration{}))
	})
	multidot := st.rot.newActionStrictMultidot(&proto.APLActionStrictMultidot{SpellId: dotCast.ActionID.ToProto(), MaxDots: 2})
	st.startEntries(newAPLActionEntry(nil, multidot), newAPLActionEntry(nil, st.castOf(nuke)))
	st.runUntil(2*castEnd + time.Millisecond)

	if !slices.Equal(dotAt, []time.Duration{castEnd, 2 * castEnd}) || !slices.Equal(dotTargets, []int32{0, 1}) {
		t.Fatalf("the dot should land on the first target at %v and, cast next, on the second at %v, landed at %v on targets %v", castEnd, 2*castEnd, dotAt, dotTargets)
	}
}

func TestRotationReadsOwnCastAsLanded(t *testing.T) {
	const castEnd = 2 * time.Second

	t.Run("its own dot reads up with a fresh duration from the cast end", func(t *testing.T) {
		ht := newHardcastTest()
		active := &readProbe[bool]{}
		remaining := &readProbe[time.Duration]{}
		dotActive := ht.rot.newValueDotIsActive(&proto.APLValueDotIsActive{SpellId: ht.dotCast.ActionID.ToProto()}, nil)
		dotRemaining := ht.rot.newValueDotRemainingTime(&proto.APLValueDotRemainingTime{SpellId: ht.dotCast.ActionID.ToProto()}, nil)
		active.read = dotActive.GetBool
		remaining.read = dotRemaining.GetDuration
		ht.start(ht.castAtPull(ht.dotCast), active, remaining)
		ht.sim.AddPendingAction(NewDelayedAction(DelayedActionOptions{
			DoAt:     time.Second,
			OnAction: func(sim *Simulation) { ht.fw.ReactToEvent(sim, false, false) },
		}))
		ht.runUntil(castEnd)

		if got, _ := active.firstAt(time.Second); !got {
			t.Fatalf("during its cast the dot should read as up")
		}
		if got, _ := remaining.firstAt(time.Second); got != castEnd+5*time.Second-time.Second {
			t.Fatalf("during its cast the dot should read 5 s from the cast end, got %v at 1 s", got)
		}
		if got, _ := remaining.firstAt(castEnd); got != 5*time.Second {
			t.Fatalf("at the pick the dot should read its full 5 s, got %v", got)
		}
	})

	t.Run("its own dot reads up on any target and on all of them", func(t *testing.T) {
		ht := newHardcastTest()
		onAny := &readProbe[bool]{}
		onAll := &readProbe[bool]{}
		anyValue := ht.rot.newValueAuraIsActiveOnAnyTarget(&proto.APLValueAuraIsActiveOnAnyTarget{AuraId: ht.dotCast.ActionID.ToProto()}, nil)
		allValue := ht.rot.newValueAuraIsActiveOnAllTargets(&proto.APLValueAuraIsActiveOnAllTargets{AuraId: ht.dotCast.ActionID.ToProto()}, nil)
		onAny.read = anyValue.GetBool
		onAll.read = allValue.GetBool
		ht.start(ht.castAtPull(ht.dotCast), onAny, onAll)
		ht.runUntil(castEnd)

		if got, ok := onAny.firstAt(castEnd); !ok || !got {
			t.Fatalf("at the pick the dot should read as up on any target")
		}
		if got, _ := onAll.firstAt(castEnd); !got {
			t.Fatalf("at the pick the dot should read as up on all targets, the one target being the cast's")
		}
	})

	t.Run("its own stacking buff reads one stack more, another aura as it is", func(t *testing.T) {
		ht := newHardcastTest()
		stacks := &readProbe[int32]{}
		otherActive := &readProbe[bool]{}
		stacksValue := ht.rot.newValueAuraNumStacks(&proto.APLValueAuraNumStacks{AuraId: ht.buff.ActionID.ToProto()}, nil)
		slowAuraActive := ht.rot.newValueAuraIsActive(&proto.APLValueAuraIsActive{AuraId: ht.slowAura.ActionID.ToProto()}, nil)
		stacks.read = stacksValue.GetInt
		otherActive.read = slowAuraActive.GetBool
		stacksValue.Finalize(ht.rot)
		ht.start(stacks, otherActive)
		ht.buffCast.Cast(ht.sim, &ht.fw.Unit)
		ht.runUntil(castEnd)

		if got, _ := stacks.firstAt(castEnd); got != 1 {
			t.Fatalf("at the pick the buff should read the stack the cast adds, got %d", got)
		}
		ht.buff.Activate(ht.sim)
		ht.buff.SetStacks(ht.sim, 3)
		if got := stacksValue.GetInt(ht.sim); got != 3 {
			t.Fatalf("a buff at its maximum stays there, got %d", got)
		}
		if got, _ := otherActive.firstAt(castEnd); got {
			t.Fatalf("an aura of another id reads as it is")
		}
	})

	t.Run("Spell Is Casting reads true through the pick", func(t *testing.T) {
		ht := newHardcastTest()
		casting := &readProbe[bool]{}
		isCasting := ht.rot.newValueSpellIsCasting(&proto.APLValueSpellIsCasting{SpellId: ht.slow.ActionID.ToProto()}, nil)
		casting.read = isCasting.GetBool
		ht.start(ht.castAtPull(ht.slow), casting)
		ht.runUntil(castEnd + time.Millisecond)

		if got, ok := casting.firstAt(castEnd); !ok || !got {
			t.Fatalf("Spell Is Casting should read true at the pick")
		}
		if isCasting.GetBool(ht.sim) {
			t.Fatalf("Spell Is Casting should read false once the cast has landed")
		}
	})

	t.Run("its own cooldown reads as started at the cast end", func(t *testing.T) {
		ht := newHardcastTest()
		ready := &readProbe[bool]{}
		toReady := &readProbe[time.Duration]{}
		isReady := ht.rot.newValueSpellIsReady(&proto.APLValueSpellIsReady{SpellId: ht.blast.ActionID.ToProto()}, nil)
		timeToReady := ht.rot.newValueSpellTimeToReady(&proto.APLValueSpellTimeToReady{SpellId: ht.blast.ActionID.ToProto()}, nil)
		ready.read = isReady.GetBool
		toReady.read = timeToReady.GetDuration
		ht.start(ht.castAtPull(ht.blast), ready, toReady, ht.castOf(ht.blast))
		ht.runUntil(castEnd + time.Millisecond)

		if got, _ := ready.firstAt(castEnd); got {
			t.Fatalf("at the pick the cast's own cooldown should read as running")
		}
		if got, _ := toReady.firstAt(castEnd); got != 8*time.Second {
			t.Fatalf("at the pick the cast's own cooldown should read 8 s, got %v", got)
		}
		if !slices.Equal(ht.blastAt, []time.Duration{castEnd}) {
			t.Fatalf("the cast should land once and not be queued again at its own end, landed at %v", ht.blastAt)
		}
	})
}

// During a hardcast, the mana checks read the mana left once the cast pays its cost.
func TestRotationReadsManaAfterTheRunningCast(t *testing.T) {
	var slowAt, nukeAt []time.Duration
	var slow, nuke *Spell
	st := newSchedTest(func(_ *schedTest, char *Character) {
		char.manaBar.unit = &char.Unit
		slowConfig := hardcastConfig(910430, 2*time.Second, &slowAt)
		slowConfig.ManaCost = ManaCostOptions{FlatCost: 100}
		slow = char.RegisterSpell(slowConfig)
		nukeConfig := instantConfig(910431, &nukeAt)
		nukeConfig.ManaCost = ManaCostOptions{FlatCost: 100}
		nuke = char.RegisterSpell(nukeConfig)
	})
	st.pinManaTicks() // No tick before 1.9 s.
	st.start()
	st.fw.currentMana = 150
	slow.Cast(st.sim, st.fw.CurrentTarget)
	st.runUntil(1900 * time.Millisecond)

	target := st.fw.CurrentTarget
	if nuke.CanQueue(st.sim, target) {
		t.Fatalf("with 150 mana and a running cast that pays 100, a 100 mana spell should not queue")
	}
	if got := st.fw.manaAfterHardcast(st.sim); got != 50 {
		t.Fatalf("the mana after the running cast should read 50, got %v", got)
	}
	st.fw.currentMana = 250
	if !nuke.CanQueue(st.sim, target) {
		t.Fatalf("with 250 mana and a running cast that pays 100, a 100 mana spell should queue")
	}
}

// Cast All Stat Buff Cooldowns casts only major cooldowns, so the cast-end pass lets it go ahead of the spell the
// pick queued, as it does Autocast Other Cooldowns. Otherwise a hardcaster's on-use trinkets found no window
// after their first use: the pick cannot cast them, and the queued cast starts before the pass reaches them.
func TestCastAllStatBuffCooldownsIsAMajorCooldownAction(t *testing.T) {
	ht := newHardcastTest()
	action := &APLAction{impl: &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character}}
	if !canBeMajorCooldown(action) || !ht.rot.isMajorCooldown(ht.sim, action) {
		t.Fatalf("Cast All Stat Buff Cooldowns should count as a major cooldown action")
	}
}

// The look for a major cooldown ahead of a Strict Sequence's step queued at the pick asks the priority list's
// lines whether they are ready. A Strict Sequence there that is not ready marks the rotation as out of a
// sequence; the look puts the mark of the sequence in control back.
func TestCooldownAheadOfAStepKeepsTheSequenceMark(t *testing.T) {
	ht := newHardcastTest()
	ht.blast.CD.Set(time.Minute)
	castOf := func(spell *Spell) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{SpellId: spell.ActionID.ToProto()}}}
	}
	held := ht.rot.newActionStrictSequence(&proto.APLActionStrictSequence{Actions: []*proto.APLAction{castOf(ht.blast), castOf(ht.nuke)}})
	ht.start(held, ht.autocastAction())
	ht.sim.advance(1500 * time.Millisecond)

	ht.rot.inSequence = true
	if got := held.(*APLActionStrictSequence).cooldownAheadOfStep(ht.sim); got != ht.rot.priorityList[1] {
		t.Fatalf("the autocast line, its cooldown ready at 1.5 s, should go ahead of the step, got %v", got)
	}
	if !ht.rot.inSequence {
		t.Fatalf("the rotation should still be marked as in the sequence in control")
	}
}

// The fake warrior with an explosive (a major cooldown with a cast time, on a 20 s cooldown), a DPS major
// cooldown off the GCD on a one-minute cooldown, both ready at the pull, and an instant on the GCD.
type cooldownTest struct {
	*schedTest
	explosive, dps, nuke           *Spell
	explosiveAt, dpsAt, nukeAt     []time.Duration
	explosivePriority, dpsPriority int32
}

func newCooldownTest(explosiveCastTime time.Duration, explosivePriority, dpsPriority int32) *cooldownTest {
	ct := &cooldownTest{}
	ct.schedTest = newSchedTest(func(_ *schedTest, char *Character) {
		explosive := recordedSpellConfig(910440, &ct.explosiveAt)
		explosive.Cast = CastConfig{DefaultCast: Cast{CastTime: explosiveCastTime}, CD: Cooldown{Timer: char.NewTimer(), Duration: 20 * time.Second}}
		ct.explosive = char.RegisterSpell(explosive)
		char.AddMajorCooldown(MajorCooldown{Spell: ct.explosive, Type: CooldownTypeDPS | CooldownTypeExplosive, Priority: explosivePriority})
		dps := recordedSpellConfig(910441, &ct.dpsAt)
		dps.Cast = CastConfig{CD: Cooldown{Timer: char.NewTimer(), Duration: time.Minute}}
		ct.dps = char.RegisterSpell(dps)
		char.AddMajorCooldown(MajorCooldown{Spell: ct.dps, Type: CooldownTypeDPS, Priority: dpsPriority})
		ct.nuke = char.RegisterSpell(instantConfig(910442, &ct.nukeAt))
	})
	ct.fw.majorCooldownManager.finalize()
	ct.fw.majorCooldownManager.reset(ct.sim)
	ct.fw.UpdateMajorCooldowns()
	return ct
}

func (ct *cooldownTest) autocastAction() APLActionImpl {
	return ct.rot.newActionAutocastOtherCooldowns(&proto.APLActionAutocastOtherCooldowns{})
}

// Autocast takes the first ready cooldown the GCD rule lets fire, not the first ready one: an explosive sorted
// first no longer holds back a cooldown that goes on a ready GCD, and a cooldown sorted first that waits for a
// ready GCD no longer holds back an explosive that goes while the GCD runs.
func TestAutocastSkipsACooldownThatCannotFireYet(t *testing.T) {
	t.Run("an explosive sorted first, with the GCD ready", func(t *testing.T) {
		ct := newCooldownTest(time.Second, 100, 0)
		ct.start(ct.autocastAction())
		ct.runUntil(0)
		if !slices.Equal(ct.dpsAt, []time.Duration{0}) || len(ct.explosiveAt) != 0 {
			t.Fatalf("the DPS cooldown should go at 0 on the ready GCD and the explosive wait, DPS at %v, explosive at %v", ct.dpsAt, ct.explosiveAt)
		}
	})

	t.Run("a cooldown sorted first, with the GCD running", func(t *testing.T) {
		ct := newCooldownTest(time.Second, 0, 100)
		ct.start(ct.castOf(ct.nuke), ct.autocastAction())
		ct.runUntil(time.Second)
		if !slices.Equal(ct.explosiveAt, []time.Duration{time.Second}) {
			t.Fatalf("the explosive should start at 0 in the instant's GCD and land at 1 s, landed at %v", ct.explosiveAt)
		}
	})
}

// An explosive whose cast fits in the shortest GCD waits while less of the GCD is left than its cast, so it
// never delays the next spell; a longer one goes whenever the GCD runs.
func TestExplosiveWaitsForAGCDThatCoversItsCast(t *testing.T) {
	for _, tc := range []struct {
		name     string
		castTime time.Duration
		gcdLeft  time.Duration
		goes     bool
	}{
		{"a 1 s explosive with 1.2 s of the GCD left goes", time.Second, 1200 * time.Millisecond, true},
		{"a 1 s explosive with 0.5 s of the GCD left waits", time.Second, 500 * time.Millisecond, false},
		{"a 3 s explosive with 0.5 s of the GCD left goes", 3 * time.Second, 500 * time.Millisecond, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ct := newCooldownTest(tc.castTime, 100, 0)
			ct.dps.CD.Set(time.Minute)
			ct.fw.UpdateMajorCooldowns()
			ct.start()
			ct.fw.GCD.Set(tc.gcdLeft)
			if got := ct.fw.getFirstReadyMCD(ct.sim); (got != nil && got.Spell == ct.explosive) != tc.goes {
				t.Fatalf("the explosive should go: %t, got %v", tc.goes, got)
			}
		})
	}
}

// A spell queued for the GCD's end that goes off during a Wait keeps the Wait's earlier wake: the rotation looks
// again when the Wait ends, not when the GCD the spell starts ends.
func TestQueuedSpellDuringAWaitKeepsItsWake(t *testing.T) {
	var nukeAt []time.Duration
	var nuke *Spell
	st := newSchedTest(func(_ *schedTest, char *Character) {
		nuke = char.RegisterSpell(instantConfig(910450, &nukeAt))
	})
	after := &timedStubAction{readyAt: 2 * time.Second}
	st.start(after)
	st.runUntil(0)
	st.fw.SetGCDTimer(st.sim, 1600*time.Millisecond)
	st.runUntil(1500 * time.Millisecond)
	st.rot.newActionWait(&proto.APLActionWait{Duration: constValue("1s")}).Execute(st.sim)
	nuke.CastOrQueue(st.sim, st.fw.CurrentTarget)
	st.runUntil(2600 * time.Millisecond)

	if len(nukeAt) != 1 || nukeAt[0] > 1600*time.Millisecond+1 {
		t.Fatalf("the queued instant should go off at the GCD's end, 1.6 s, went at %v", nukeAt)
	}
	if !slices.Equal(after.ranAt, []time.Duration{2500 * time.Millisecond}) {
		t.Fatalf("the rotation should look again when the Wait ends at 2.5 s, before the instant's GCD ends at 3.1 s, the action ran at %v", after.ranAt)
	}
}

// A Strict Sequence goes on from a step that casts nothing itself while the GCD of the instant before it runs. Each step
// runs without a look until the GCD ends and with one at 1.2 s, in the GCD's last 400 ms, when a cast is queued.
func TestStrictSequenceGoesOnUnderTheGcd(t *testing.T) {
	entry := func(impl APLActionImpl) *APLAction { return newAPLActionEntry(nil, impl) }
	walk := func(ht *hardcastTest) *APLAction {
		return entry(ht.rot.newActionMoveDuration(&proto.APLActionMoveDuration{Duration: constValue("500ms")}))
	}
	afterGCD, afterTwoGCDs := GCDDefault+time.Second, 2*GCDDefault+time.Second

	for _, step := range []struct {
		name  string
		lands time.Duration // When the 1 s cast after the step lands.
		of    func(ht *hardcastTest) *APLAction
	}{
		{"Move", afterGCD, func(ht *hardcastTest) *APLAction {
			return entry(ht.rot.newActionMove(&proto.APLActionMove{RangeFromTarget: constValue("2")}))
		}},
		{"Move Duration", afterGCD, walk},
		{"Wait Until", afterGCD, func(ht *hardcastTest) *APLAction {
			return entry(ht.rot.newActionWaitUntil(&proto.APLActionWaitUntil{Condition: fromTime("0.5s")}))
		}},
		{"Change Target", afterGCD, func(ht *hardcastTest) *APLAction {
			return ht.rot.newAPLAction(&proto.APLAction{Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
				NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 0},
			}}})
		}},
		{"Cancel Aura", afterGCD, func(ht *hardcastTest) *APLAction { return entry(&APLActionCancelAura{aura: ht.buff}) }},
		{"Activate Aura", afterGCD, func(ht *hardcastTest) *APLAction { return entry(&APLActionActivateAura{aura: ht.slowAura}) }},
		{"Wait", afterGCD, func(ht *hardcastTest) *APLAction {
			return entry(ht.rot.newActionWait(&proto.APLActionWait{Duration: constValue("0.5s")}))
		}},
		{"Activate Aura With Stacks", afterGCD, func(ht *hardcastTest) *APLAction {
			return entry(&APLActionActivateAuraWithStacks{aura: ht.buff, numStacks: 2})
		}},
		{"Trigger ICD", afterGCD, func(ht *hardcastTest) *APLAction {
			ht.buff.Icd = &Cooldown{Timer: ht.fw.NewTimer(), Duration: time.Second}
			return entry(&APLActionTriggerICD{aura: ht.buff})
		}},
		{"Schedule of a walk", afterGCD, func(ht *hardcastTest) *APLAction { return scheduleOf(walk(ht)) }},
		{"group whose second action, a walk, is ready", afterGCD, func(ht *hardcastTest) *APLAction {
			return ht.groupReferenceOf(entry(ht.castOf(ht.shock)), walk(ht))
		}},
		{"Sequence of a spell off the GCD", afterGCD, func(ht *hardcastTest) *APLAction { return ht.sequenceOf(entry(ht.castOf(ht.offGCD))) }},
		{"Strict Sequence of an instant", afterTwoGCDs, func(ht *hardcastTest) *APLAction { return ht.strictSequenceOf(entry(ht.castOf(ht.shock))) }},
		{"Strict Multidot of a 2 s cast", GCDDefault + 3*time.Second, func(ht *hardcastTest) *APLAction {
			return entry(ht.rot.newActionStrictMultidot(&proto.APLActionStrictMultidot{SpellId: ht.dotCast.ActionID.ToProto(), MaxDots: 1}))
		}},
	} {
		t.Run(step.name, func(t *testing.T) {
			for _, look := range []bool{false, true} {
				ht := newHardcastTest()
				action := step.of(ht)
				var ranAt []time.Duration
				ht.sim.aplActionExecuted = func(sim *Simulation, executed *APLAction) {
					if executed == action {
						ranAt = append(ranAt, sim.CurrentTime)
					}
				}
				ht.start(atPull(ht.strictSequenceOf(entry(ht.castOf(ht.nuke)), action, entry(ht.castOf(ht.short))).impl))
				action.impl.Reset(ht.sim)
				ht.buff.Activate(ht.sim)

				if look {
					ht.runUntil(1200 * time.Millisecond)
					ht.fw.ReactToEvent(ht.sim, false, false)
				}
				ht.runUntil(step.lands + 1)
				if len(ranAt) != 1 || len(ht.shortAt) != 1 {
					t.Errorf("with a look at 1.2 s (%t) the step should run once and the 1 s cast after it land at %v, the step ran at %v, the cast landed at %v", look, step.lands, ranAt, ht.shortAt)
				}
				if len(ht.rot.controllingActions) != 0 {
					t.Errorf("with a look at 1.2 s (%t) the Strict Sequence should hand the rotation back once its last step went off", look)
				}
			}
		})
	}
}

// A Strict Sequence moves past a step on the cast that step queued, no other.
func TestStrictSequenceWaitsForItsOwnQueuedCast(t *testing.T) {
	entry := func(impl APLActionImpl) *APLAction { return newAPLActionEntry(nil, impl) }
	lookAt := func(ht *hardcastTest, at time.Duration) {
		ht.runUntil(at)
		ht.fw.ReactToEvent(ht.sim, false, false)
	}

	t.Run("a group step whose cast is queued runs no second action", func(t *testing.T) {
		for _, secondFrom := range []string{"0s", "0.1s"} {
			ht := newHardcastTest()
			ht.shock.CD.Set(200 * time.Millisecond)
			instant := entry(ht.castOf(ht.shock))
			second := newAPLActionEntry(ht.rot.newAPLValue(fromTime(secondFrom)), &APLActionActivateAura{aura: ht.slowAura})
			step := ht.groupReferenceOf(instant, second)
			if secondFrom != "0s" {
				step = ht.groupReferenceOf(second, instant)
			}
			ht.start(atPull(ht.strictSequenceOf(step, entry(ht.castOf(ht.short))).impl))

			lookAt(ht, 100*time.Millisecond)
			ht.runUntil(200*time.Millisecond + GCDDefault + time.Second + 2)
			if ht.slowAura.IsActive() || len(ht.shortAt) != 1 {
				t.Errorf("the group's instant should go off its cooldown at 0.2 s and the 1 s cast land at 2.7 s, landed at %v, the group's action ready from %s ran: %t", ht.shortAt, secondFrom, ht.slowAura.IsActive())
			}
		}
	})

	t.Run("a spell off the GCD its group has ready once its cast is queued does not move the sequence on", func(t *testing.T) {
		ht := newHardcastTest()
		offGCD := newAPLActionEntry(ht.rot.newAPLValue(fromTime("1.3s")), ht.castOf(ht.offGCD))
		step := ht.groupReferenceOf(offGCD, entry(ht.castOf(ht.shock)))
		ht.start(atPull(ht.strictSequenceOf(entry(ht.castOf(ht.nuke)), step, entry(ht.castOf(ht.short)), entry(ht.castOf(ht.slow))).impl))

		lookAt(ht, 1200*time.Millisecond)
		lookAt(ht, 1350*time.Millisecond)
		ht.runUntil(2*GCDDefault + time.Second + 1)
		if len(ht.offGCDAt) != 0 || len(ht.shortAt) != 1 {
			t.Errorf("the group's instant should go when the GCD ends at 1.5 s and the 1 s cast after it land at 4 s, landed at %v, the spell off the GCD at %v", ht.shortAt, ht.offGCDAt)
		}
	})

	t.Run("a step after stat buffs that waited still runs", func(t *testing.T) {
		ht := newHardcastTest()
		ht.cooldown.CD.Set(200 * time.Millisecond)
		statBuffs := &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{ht.castOf(ht.cooldown).(*APLActionCastSpell)}}
		ht.start(atPull(ht.strictSequenceOf(entry(statBuffs), entry(&APLActionActivateAura{aura: ht.slowAura}), entry(ht.castOf(ht.offGCD))).impl))

		ht.runUntil(300 * time.Millisecond)
		if len(ht.cooldownAt) != 1 || !ht.slowAura.IsActive() {
			t.Errorf("the potion should go off its cooldown at 0.2 s and the aura step run, the potion at %v, the aura active: %t", ht.cooldownAt, ht.slowAura.IsActive())
		}
	})

	t.Run("a Multidot that queued its cast holds the sequence until the cast goes off", func(t *testing.T) {
		ht := newHardcastTest()
		ht.dotCast.CD = Cooldown{Timer: ht.fw.NewTimer(), Duration: time.Minute}
		ht.dotCast.CD.Set(200 * time.Millisecond)
		multidot := entry(ht.rot.newActionMultidot(&proto.APLActionMultidot{SpellId: ht.dotCast.ActionID.ToProto(), MaxDots: 1}))
		wait := entry(ht.rot.newActionWait(&proto.APLActionWait{Duration: constValue("1s")}))
		ht.start(atPull(ht.strictSequenceOf(multidot, wait, entry(ht.castOf(ht.short))).impl))

		ht.runUntil(2200*time.Millisecond + 2*time.Second + 2)
		if !slices.Equal(ht.shortAt, []time.Duration{4200*time.Millisecond + 1}) {
			t.Errorf("the 2 s dot cast should start at 0.2 s, and after it and the 1 s wait the 1 s cast land at 4.2 s, landed at %v", ht.shortAt)
		}
	})

	t.Run("the major cooldown a Sequence step queued moves the sequence on by one step", func(t *testing.T) {
		ht := newHardcastTest()
		ht.cooldown.CD.Set(0)
		ht.start(atPull(ht.strictSequenceOf(entry(ht.castOf(ht.nuke)), ht.sequenceOf(entry(ht.castOf(ht.cooldown))), entry(ht.castOf(ht.short))).impl))

		ht.runUntil(GCDDefault + time.Second + 1)
		if !slices.Equal(ht.cooldownAt, []time.Duration{GCDDefault + 1}) || len(ht.shortAt) != 1 {
			t.Errorf("the potion should go when the GCD ends at 1.5 s and the 1 s cast after it land at 2.5 s, the potion at %v, the cast landed at %v", ht.cooldownAt, ht.shortAt)
		}
	})

	t.Run("a spell a line above queued at the same look holds the next step back and does not stand for a step", func(t *testing.T) {
		for _, grouped := range []bool{false, true} {
			ht := newHardcastTest()
			first := entry(&APLActionActivateAura{aura: ht.slowAura})
			if grouped {
				first = ht.groupReferenceOf(first)
			}
			atTheLook := &gatedAction{APLActionImpl: ht.strictSequenceOf(first, entry(ht.castOf(ht.offGCD))).impl, ready: func(sim *Simulation) bool { return sim.CurrentTime == 1200*time.Millisecond }}
			ht.start(ht.castOf(ht.nuke), atTheLook)

			lookAt(ht, 1200*time.Millisecond)
			ht.runUntil(GCDDefault + 2)
			if !ht.slowAura.IsActive() || !slices.Equal(ht.order, []string{"nuke", "nuke", "off the GCD"}) {
				t.Errorf("the first step (in a group: %t) should run and the spell off the GCD go right after the instant queued for 1.5 s, the aura active: %t, went in the order %v", grouped, ht.slowAura.IsActive(), ht.order)
			}
		}
	})

	t.Run("a step on cooldown ends the sequence and leaves the spell picked at the cast end to its line", func(t *testing.T) {
		ht := newHardcastTest()
		ht.offGCD.Flags |= SpellFlagMCD
		ht.offGCD.CD.Set(time.Minute)
		ht.start(ht.strictSequenceOf(entry(ht.castOf(ht.cooldown)), entry(ht.castOf(ht.offGCD)), entry(ht.castOf(ht.short))).impl, ht.castAtPull(ht.slow), ht.castOf(ht.nuke))

		ht.runUntil(2*time.Second + GCDDefault + 1)
		if !slices.Equal(ht.order, []string{"slow", "cooldown", "nuke", "nuke"}) {
			t.Errorf("the instant picked at 2 s should go then and again at 3.5 s, went in the order %v", ht.order)
		}
	})

	t.Run("a Strict Sequence led by one that a major cooldown leads goes at the cast end", func(t *testing.T) {
		ht := newHardcastTest()
		ht.start(ht.strictSequenceOf(ht.strictSequenceOf(entry(ht.castOf(ht.cooldown)), entry(ht.castOf(ht.nuke))), entry(ht.castOf(ht.short))).impl, ht.castAtPull(ht.slow), ht.castOf(ht.shock))

		ht.runUntil(2*time.Second + GCDDefault + time.Second + 1)
		if !slices.Equal(ht.order, []string{"slow", "cooldown", "nuke"}) || len(ht.shortAt) != 1 {
			t.Errorf("the cooldown and the instant should go at 2 s and the 1 s cast land at 4.5 s, went in the order %v, the cast landed at %v", ht.order, ht.shortAt)
		}
	})
}

// A class's own cast action, such as the warlock's assigned curse.
type classCastAction struct {
	defaultAPLActionImpl
	spell *Spell
}

func (action *classCastAction) IsReady(sim *Simulation) bool {
	return action.spell.CanCastOrQueue(sim, action.spell.Unit.CurrentTarget)
}
func (action *classCastAction) Execute(sim *Simulation) {
	action.spell.CastOrQueue(sim, action.spell.Unit.CurrentTarget)
}
func (action *classCastAction) GetSpellFromAction(*Simulation) *Spell { return action.spell }
func (action *classCastAction) String() string                        { return "class cast test action" }

// A step whose spell has 0.2 s left on its cooldown is only queued at 0, with the GCD ready. The sequence stays on it
// until the cast goes off, so the 1 s cast after it is not skipped.
func TestStrictSequenceKeepsAStepThatOnlyQueuedItsCast(t *testing.T) {
	for _, step := range []struct {
		name  string
		lands time.Duration // When the 1 s cast after the step lands.
		of    func(ht *hardcastTest) (APLActionImpl, *Spell)
	}{
		{"Cast Spell", 200*time.Millisecond + GCDDefault + time.Second, func(ht *hardcastTest) (APLActionImpl, *Spell) {
			return ht.castOf(ht.shock), ht.shock
		}},
		{"Cast Friendly Spell", 200*time.Millisecond + 3*time.Second, func(ht *hardcastTest) (APLActionImpl, *Spell) {
			ht.buffCast.CD = Cooldown{Timer: ht.fw.NewTimer(), Duration: time.Minute}
			return ht.rot.newActionCastFriendlySpell(&proto.APLActionCastFriendlySpell{SpellId: ht.buffCast.ActionID.ToProto(), Target: &proto.UnitReference{Type: proto.UnitReference_Self}}), ht.buffCast
		}},
		{"a class's own cast", 200*time.Millisecond + GCDDefault + time.Second, func(ht *hardcastTest) (APLActionImpl, *Spell) {
			return &classCastAction{spell: ht.shock}, ht.shock
		}},
	} {
		t.Run(step.name, func(t *testing.T) {
			ht := newHardcastTest()
			impl, spell := step.of(ht)
			spell.CD.Set(200 * time.Millisecond)
			ht.start(atPull(ht.strictSequenceOf(newAPLActionEntry(nil, impl), newAPLActionEntry(nil, ht.castOf(ht.short))).impl))

			ht.runUntil(step.lands + 2)
			if len(ht.shortAt) != 1 || ht.shortAt[0] < step.lands {
				t.Fatalf("the step's cast should go at 0.2 s and the 1 s cast after it land at %v, landed at %v", step.lands, ht.shortAt)
			}
		})
	}
}

// The buffs of a Cast All Stat Buff Cooldowns step go together, once the last of them can be cast, and the 1 s cast after
// them follows. Each case runs without a look on the way and with one.
func TestStrictSequenceCastsItsStatBuffsTogether(t *testing.T) {
	const second = 200 * time.Millisecond // When the second buff's cooldown ends.
	for _, tc := range []struct {
		name          string
		first, second time.Duration // When the buffs' cooldowns end.
		shared        bool
		lead          func(ht *hardcastTest) *Spell
		lookAt        time.Duration
		goAt          time.Duration
	}{
		{name: "one ready, one soon", second: second, lookAt: second / 2, goAt: second},
		{name: "both soon", first: second / 2, second: second, lookAt: second * 3 / 4, goAt: second},
		{name: "one ready, one soon, on a shared cooldown", second: second, shared: true, lookAt: second / 2, goAt: second},
		{name: "after an instant", lead: func(ht *hardcastTest) *Spell { return ht.nuke }, lookAt: 1200 * time.Millisecond, goAt: GCDDefault},
		{name: "after a 2 s cast", lead: func(ht *hardcastTest) *Spell { return ht.slow }, lookAt: 1800 * time.Millisecond, goAt: 2 * time.Second},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, look := range []bool{false, true} {
				ht := newHardcastTest()
				first, last := ht.cooldown, ht.offGCD
				last.Flags |= SpellFlagMCD
				first.CD.Set(tc.first)
				last.CD.Set(tc.second)
				if tc.shared {
					shared := Cooldown{Timer: ht.fw.NewTimer(), Duration: 20 * time.Second}
					first.SharedCD, last.SharedCD = shared, shared
				}
				entry := func(spell *Spell) *APLAction { return newAPLActionEntry(nil, ht.castOf(spell)) }
				steps := []*APLAction{newAPLActionEntry(nil, &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{
					ht.castOf(first).(*APLActionCastSpell), ht.castOf(last).(*APLActionCastSpell),
				}}), entry(ht.short)}
				if tc.lead != nil {
					steps = append([]*APLAction{entry(tc.lead(ht))}, steps...)
				}
				ht.start(atPull(ht.strictSequenceOf(steps...).impl))

				if look {
					ht.runUntil(tc.lookAt)
					ht.fw.ReactToEvent(ht.sim, false, false)
				}
				ht.runUntil(tc.goAt + time.Second + 1)
				wantLast := []time.Duration{tc.goAt}
				if tc.shared {
					wantLast = nil // The first one's cast starts its cooldown.
				}
				if !slices.Equal(ht.cooldownAt, []time.Duration{tc.goAt}) || !slices.Equal(ht.offGCDAt, wantLast) || len(ht.shortAt) != 1 {
					t.Errorf("with a look at %v (%t) the buffs should go at %v and the 1 s cast land 1 s later, the first at %v, the second at %v, landed at %v",
						tc.lookAt, look, tc.goAt, ht.cooldownAt, ht.offGCDAt, ht.shortAt)
				}
			}
		})
	}
}

// While the stat buffs wait, no spell another line queued goes off: its GCD would hold them back.
func TestStrictSequenceStatBuffsDropAnotherLinesQueuedSpell(t *testing.T) {
	t.Run("an instant a lower line queued for the GCD's end", func(t *testing.T) {
		ht := newHardcastTest()
		buffs := &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{ht.castOf(ht.cooldown).(*APLActionCastSpell)}}
		ht.cooldown.CD.Set(1700 * time.Millisecond)
		sequence := &gatedAction{APLActionImpl: ht.strictSequenceOf(newAPLActionEntry(nil, buffs), newAPLActionEntry(nil, ht.castOf(ht.short))).impl, ready: func(sim *Simulation) bool {
			return sim.CurrentTime >= 1400*time.Millisecond
		}}
		ht.start(sequence, ht.castOf(ht.nuke))

		for _, look := range []time.Duration{1200 * time.Millisecond, 1400 * time.Millisecond} {
			ht.runUntil(look)
			ht.fw.ReactToEvent(ht.sim, false, false)
		}
		ht.runUntil(2700*time.Millisecond + 1)
		if !slices.Equal(ht.cooldownAt, []time.Duration{1700 * time.Millisecond}) || len(ht.nukeAt) != 1 || len(ht.shortAt) != 1 {
			t.Fatalf("the buff should go at 1.7 s, without the instant queued for 1.5 s, and the 1 s cast land at 2.7 s, the buff at %v, instants at %v, landed at %v", ht.cooldownAt, ht.nukeAt, ht.shortAt)
		}
	})

	t.Run("an instant picked at a cast end, after the major cooldown that leads the sequence", func(t *testing.T) {
		ht := newHardcastTest()
		buff := ht.offGCD
		buff.Flags |= SpellFlagMCD
		buff.CD.Set(2200 * time.Millisecond)
		buffs := &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{ht.castOf(buff).(*APLActionCastSpell)}}
		ht.start(ht.strictSequenceOf(newAPLActionEntry(nil, ht.castOf(ht.cooldown)), newAPLActionEntry(nil, buffs), newAPLActionEntry(nil, ht.castOf(ht.short))).impl,
			ht.castAtPull(ht.slow), ht.castOf(ht.nuke))

		ht.runUntil(3200*time.Millisecond + 1)
		if !slices.Equal(ht.cooldownAt, []time.Duration{2 * time.Second}) || !slices.Equal(ht.offGCDAt, []time.Duration{2200 * time.Millisecond}) || len(ht.nukeAt) != 0 || len(ht.shortAt) != 1 {
			t.Fatalf("the major cooldown should go at 2 s, the buff at 2.2 s and the 1 s cast land at 3.2 s, the cooldown at %v, the buff at %v, instants at %v, landed at %v", ht.cooldownAt, ht.offGCDAt, ht.nukeAt, ht.shortAt)
		}
	})
}

// A group step runs one action. Once its cast is queued at a cast end, its stat buffs do not hold the sequence back, and
// the 1 s cast after the group follows.
func TestStrictSequenceStatBuffsInAGroupLeaveItsQueuedCast(t *testing.T) {
	ht := newHardcastTest()
	buff := ht.cooldown
	buff.CD.Set(2200 * time.Millisecond)
	entry := func(spell *Spell) *APLAction { return newAPLActionEntry(nil, ht.castOf(spell)) }
	buffs := newAPLActionEntry(nil, &APLActionCastAllStatBuffCooldowns{character: &ht.fw.Character, allSubactions: []*APLActionCastSpell{ht.castOf(buff).(*APLActionCastSpell)}})
	ht.start(atPull(ht.strictSequenceOf(entry(ht.slow), ht.groupReferenceOf(entry(ht.blast), buffs), entry(ht.short)).impl))

	ht.runUntil(5*time.Second + 1)
	if len(ht.blastAt) != 1 || len(ht.shortAt) != 1 {
		t.Fatalf("the group's 2 s cast should land at 4 s and the 1 s cast after it at 5 s, landed at %v and %v", ht.blastAt, ht.shortAt)
	}
}

// TBC only: CanQueue lets a spell with a cast time through while the unit moves, and the cast then fails. A Strict
// Sequence neither starts on such a step nor goes past it.
func TestStrictSequenceCastsNoHardcastOnTheMove(t *testing.T) {
	walk := func(ht *hardcastTest, duration string) *APLAction {
		return newAPLActionEntry(nil, ht.rot.newActionMoveDuration(&proto.APLActionMoveDuration{Duration: constValue(duration)}))
	}

	t.Run("a cast and a walk repeat", func(t *testing.T) {
		for _, tc := range []struct {
			walk  string
			casts int // In 30 s, one per GCD and walk.
		}{{"0.5s", 15}, {"2s", 9}, {"4s", 6}} {
			ht := newHardcastTest()
			ht.start(ht.strictSequenceOf(newAPLActionEntry(nil, ht.castOf(ht.short)), walk(ht, tc.walk)).impl)

			ht.runUntil(30 * time.Second)
			if len(ht.shortAt) != tc.casts {
				t.Errorf("with a walk of %s the 1 s cast should land %d times, landed at %v", tc.walk, tc.casts, ht.shortAt)
			}
		}
	})

	t.Run("the instant after a cast that cannot go on the move does not go in its place", func(t *testing.T) {
		ht := newHardcastTest()
		entry := func(spell *Spell) *APLAction { return newAPLActionEntry(nil, ht.castOf(spell)) }
		ht.start(atPull(ht.strictSequenceOf(entry(ht.nuke), walk(ht, "2s"), entry(ht.short), entry(ht.shock)).impl))

		ht.runUntil(10 * time.Second)
		if len(ht.shockAt) > len(ht.shortAt) {
			t.Errorf("the second instant went at %v without the 1 s cast ahead of it, landed at %v", ht.shockAt, ht.shortAt)
		}
	})

	t.Run("a cast an aura makes instant goes on the move", func(t *testing.T) {
		ht := newHardcastTest()
		ht.start(atPull(ht.strictSequenceOf(walk(ht, "6s"), newAPLActionEntry(nil, ht.castOf(ht.short))).impl))
		ht.short.CastTimeMultiplier = 0 // As Presence of Mind does.

		ht.runUntil(time.Second)
		if len(ht.shortAt) != 1 {
			t.Errorf("the cast made instant should go during the 6 s walk, landed at %v", ht.shortAt)
		}
	})

	t.Run("a Strict Multidot waits for the unit to stand", func(t *testing.T) {
		ht := newHardcastTest()
		multidot := ht.rot.newActionStrictMultidot(&proto.APLActionStrictMultidot{SpellId: ht.dotCast.ActionID.ToProto(), MaxDots: 1})
		ht.startEntries(newAPLActionEntry(nil, atPull(walk(ht, "2s").impl)), newAPLActionEntry(nil, multidot))

		ht.runUntil(4*time.Second + 2*time.Millisecond)
		if dot := ht.dotCast.Dot(ht.fw.CurrentTarget); !dot.IsActive() {
			t.Errorf("the 2 s dot cast should start when the 2 s walk ends and its dot be up at 4 s")
		}
	})
}

// Inside a sequence a major cooldown is queued for the GCD's end, after a step that is a sequence of its own too.
func TestStrictSequenceQueuesAMajorCooldownAfterANestedSequence(t *testing.T) {
	for _, nested := range []func(ht *hardcastTest, actions ...*APLAction) *APLAction{(*hardcastTest).sequenceOf, (*hardcastTest).strictSequenceOf} {
		ht := newHardcastTest()
		ht.cooldown.CD.Set(0)
		entry := func(spell *Spell) *APLAction { return newAPLActionEntry(nil, ht.castOf(spell)) }
		step := nested(ht, entry(ht.offGCD))
		ht.start(atPull(ht.strictSequenceOf(entry(ht.nuke), step, entry(ht.cooldown)).impl))

		ht.runUntil(1200 * time.Millisecond)
		ht.fw.ReactToEvent(ht.sim, false, false)
		ht.runUntil(GCDDefault + 1)
		if !slices.Equal(ht.cooldownAt, []time.Duration{GCDDefault + 1}) {
			t.Errorf("after the step %v the potion should go when the instant's GCD ends at 1.5 s, went at %v", step, ht.cooldownAt)
		}
	}
}

// A rotation with a move keeps looking through the GCD once an event wakes it: after an event at 0.5 s under the
// GCD of the instant cast at the pull (as an Auto Shot, a swing or a proc would), a walk whose condition turns true
// at 0.9 s starts then rather than at the GCD's end.
func TestMoveConditionTurningTrueDuringTheGcdStartsTheWalk(t *testing.T) {
	ht := newHardcastTest()
	fromNinth := ht.rot.newAPLValue(fromTime("0.9s"))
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
