package core

import (
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	RegisterAgentFactory(
		proto.Player_ElementalShaman{},
		proto.Spec_SpecElementalShaman,
		NewFakeElementalShaman,
		func(player *proto.Player, spec any) {
			playerSpec, ok := spec.(*proto.Player_ElementalShaman)
			if !ok {
				panic("Invalid spec value for Elemental Shaman!")
			}
			player.Spec = playerSpec
		},
	)
}

type FakeAgent struct {
	Spell *Spell
	Dot   *Dot
	Character
	Init func()
}

func (fa *FakeAgent) GetCharacter() *Character {
	return &fa.Character
}

func (fa *FakeAgent) Initialize() {
	if fa.Init != nil {
		fa.Init()
	}
}

func (fa *FakeAgent) ApplyTalents()                  {}
func (fa *FakeAgent) Reset(_ *Simulation)            {}
func (fa *FakeAgent) OnGCDReady(_ *Simulation)       {}
func (fa *FakeAgent) OnEncounterStart(_ *Simulation) {}

func NewFakeElementalShaman(char *Character, _ *proto.Player, _ *proto.Raid) Agent {
	fa := &FakeAgent{
		Character: *char,
	}

	fa.Init = func() {
		fa.Spell = fa.RegisterSpell(SpellConfig{
			SpellID:     42,
			SpellSchool: SpellSchoolShadow,
			ProcMask:    ProcMaskSpellDamage,
			Flags:       SpellFlagIgnoreResists,
			Cast:        CastConfig{},

			BonusCritPercent: 3,
			DamageMultiplier: 1.5,
			ThreatMultiplier: 1,

			Dot: DotConfig{
				Aura: Aura{
					Label: "fakedot",
				},
				NumberOfTicks:       6,
				TickLength:          time.Second * 3,
				AffectedByCastSpeed: false,
				BonusCoefficient:    1,

				OnSnapshot: func(sim *Simulation, target *Unit, dot *Dot) {
					dot.Snapshot(target, 100)
				},
				OnTick: func(sim *Simulation, target *Unit, dot *Dot) {
					dot.CalcAndDealPeriodicSnapshotDamage(sim, target, dot.OutcomeTick)
				},
			},

			ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
				result := spell.CalcOutcome(sim, target, spell.OutcomeMagicHit)
				if result.Landed() {
					spell.Dot(target).Apply(sim)
				}
				spell.DealOutcome(sim, result)
			},
		})
		fa.Dot = fa.Spell.CurDot()
		registerPrepullTestSpells(&fa.Character)
	}

	return fa
}

func SetupFakeSim() *Simulation {
	return setupFakeSimFrom(fakeSimRequest())
}

func setupFakeSimFrom(request *proto.RaidSimRequest) *Simulation {
	sim := NewSim(request, simsignals.CreateSignals())
	sim.Reset()

	return sim
}

func fakeSimRequest() *proto.RaidSimRequest {
	return &proto.RaidSimRequest{
		SimOptions: &proto.SimOptions{
			RandomSeed: 100,
		},
		Raid: &proto.Raid{
			Parties: []*proto.Party{
				{
					Players: []*proto.Player{
						{
							Name:      "Caster",
							Class:     proto.Class_ClassShaman,
							Buffs:     &proto.IndividualBuffs{},
							Spec:      &proto.Player_ElementalShaman{},
							Equipment: &proto.EquipmentSpec{},
						},
					},
					Buffs: &proto.PartyBuffs{},
				},
			},
		},
		Encounter: &proto.Encounter{
			Targets: []*proto.Target{
				{Name: "target", Level: 70, MobType: proto.MobType_MobTypeDemon},
			},
			Duration: 180,
		},
	}
}

func expectDotTickDamage(t *testing.T, sim *Simulation, dot *Dot, expectedDamage float64) {
	damageBefore := dot.Spell.SpellMetrics[0].TotalDamage
	dot.TickOnce(sim)
	damageAfter := dot.Spell.SpellMetrics[0].TotalDamage
	delta := damageAfter - damageBefore

	if !WithinToleranceFloat64(expectedDamage, delta, 0.01) {
		t.Fatalf("Incorrect tick damage applied: Expected: %0.3f, Actual: %0.3f", expectedDamage, delta)
	}
}

func TestDotSnapshot(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)

	fa.Dot.Apply(sim)
	expectDotTickDamage(t, sim, fa.Dot, 150) // (100) * 1.5
}

func TestDotSnapshotSpellDamage(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)

	fa.Dot.Apply(sim)
	expectDotTickDamage(t, sim, fa.Dot, 150) // (100) * 1.5

	// Spell power shouldn't get applied because dot was already snapshot.
	fa.GetCharacter().AddStatDynamic(sim, stats.SpellDamage, 100)
	expectDotTickDamage(t, sim, fa.Dot, 150) // (100) * 1.5

	fa.Dot.Deactivate(sim)
	fa.Dot.Apply(sim)
	expectDotTickDamage(t, sim, fa.Dot, 300) // (100 + 100) * 1.5
}

func TestDotSnapshotSpellMultiplier(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	spell := fa.GetCharacter().Spellbook[0]
	spell.DamageMultiplier *= 2

	fa.Dot.Apply(sim)
	expectDotTickDamage(t, sim, fa.Dot, 300) // (100) * 1.5 * 2
}

// Runs the sim's queue up to and including the given time.
func runFakeSimUntil(sim *Simulation, until time.Duration) {
	for len(sim.pendingActions) > 0 && sim.pendingActions[len(sim.pendingActions)-1].NextActionAt <= until {
		sim.Step()
	}
}

func TestDotTickCountKeepsTheTicksDoneOnExtend(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)

	fa.Dot.Apply(sim)
	runFakeSimUntil(sim, 9*time.Second)
	if got := fa.Dot.TickCount(); got != 3 {
		t.Fatalf("tick count after 3 ticks = %d, want 3", got)
	}
	// 9 s left plus 2 s fits a fourth remaining tick.
	fa.Dot.DurationExtend(sim, 2*time.Second)
	if got := fa.Dot.TickCount(); got != 3 {
		t.Fatalf("tick count after 3 ticks and an extension = %d, want 3", got)
	}
	runFakeSimUntil(sim, 12*time.Second)
	if got := fa.Dot.TickCount(); got != 4 {
		t.Fatalf("tick count after the next tick = %d, want 4", got)
	}
}

func TestChanneledTicksReadOnlyTheSpellBeingChanneled(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	rot := &APLRotation{unit: &fa.Unit}
	ticks := rot.newValueSpellChanneledTicks(&proto.APLValueSpellChanneledTicks{SpellId: fa.Spell.ActionID.ToProto()}, nil)

	fa.ChanneledDot = &Dot{Spell: fa.Spell, ticksDone: 2}
	if got := ticks.GetInt(sim); got != 2 {
		t.Errorf("two ticks into the channel: Channeled Ticks = %d, want 2", got)
	}
	fa.ChanneledDot = &Dot{Spell: &Spell{}, ticksDone: 2}
	if got := ticks.GetInt(sim); got != 0 {
		t.Errorf("while channeling another spell: Channeled Ticks = %d, want 0", got)
	}
}

// Starting a channel while another runs ends the running one at once, with no last tick, and leaves only
// the new one as the unit's channel.
func TestStartingAChannelEndsTheRunningOne(t *testing.T) {
	var firstTicks, secondTicks int
	channel := func(id int32, ticks *int) func(char *Character) *Spell {
		return func(char *Character) *Spell {
			return char.RegisterSpell(SpellConfig{
				SpellID:     id,
				SpellSchool: SpellSchoolShadow,
				ProcMask:    ProcMaskSpellDamage,
				Flags:       SpellFlagChanneled | SpellFlagAPL,
				Dot: DotConfig{
					Aura:          Aura{Label: "Channel " + ActionID{SpellID: id}.String()},
					NumberOfTicks: 5,
					TickLength:    time.Second,
					OnTick:        func(_ *Simulation, _ *Unit, _ *Dot) { *ticks++ },
				},
			})
		}
	}
	var first, second *Spell
	sim, fw, _ := setupFakeRageRotationWith(func(char *Character) {
		first = channel(910301, &firstTicks)(char)
		second = channel(910302, &secondTicks)(char)
	})
	first.finalize()
	second.finalize()
	target := fw.CurrentTarget

	first.Dot(target).Apply(sim)
	if fw.ChanneledDot != first.Dot(target) {
		t.Fatalf("the first channel should be the unit's channel")
	}
	second.Dot(target).Apply(sim)
	if fw.ChanneledDot != second.Dot(target) || first.Dot(target).IsActive() {
		t.Fatalf("the second channel should end the first and be the only channel")
	}
	for !sim.Step() && sim.CurrentTime < 6*time.Second {
	}
	if firstTicks != 0 || secondTicks != 5 {
		t.Errorf("first channel ticks = %d, second = %d, want 0 and 5", firstTicks, secondTicks)
	}
}

func TestBleedDoesNotLandOnAnImmuneTarget(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	fa.Dot.Unit.BleedImmune = true

	fa.Dot.Apply(sim)
	if !fa.Dot.IsActive() {
		t.Fatal("a Dot that is not a bleed did not land on a bleed-immune target")
	}
	fa.Dot.Deactivate(sim)

	fa.Spell.Flags |= SpellFlagBleed
	fa.Dot.Apply(sim)
	if fa.Dot.IsActive() {
		t.Fatal("a bleed landed on a bleed-immune target")
	}

	fa.Dot.Unit.BleedImmune = false
	fa.Dot.Apply(sim)
	if !fa.Dot.IsActive() {
		t.Fatal("a bleed did not land on a target that takes bleeds")
	}
}

func TestBleedHitMissesAnImmuneTarget(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.AllTargetUnits[0]
	target.BleedImmune = true
	always := func(_ *Simulation, result *SpellResult, _ *AttackTable) { result.Outcome = OutcomeHit }

	if result := fa.Spell.CalcDamage(sim, target, 100, always); !result.Landed() {
		t.Fatal("a spell with no bleed hit missed a bleed-immune target")
	}
	fa.Spell.Flags |= SpellFlagBleed
	if result := fa.Spell.CalcDamage(sim, target, 100, always); result.Landed() || result.Damage != 0 {
		t.Fatalf("a bleed hit landed for %v on a bleed-immune target", result.Damage)
	}
	if result := fa.Spell.CalcOutcome(sim, target, always); result.Landed() {
		t.Fatal("a bleed outcome landed on a bleed-immune target")
	}
	sim.Log = func(string, ...any) {}
	if result := fa.Spell.CalcDamage(sim, target, 100, always); result.Landed() {
		t.Fatal("a bleed hit landed on a bleed-immune target with logging on")
	}
	sim.Log = nil
	target.BleedImmune = false
	if result := fa.Spell.CalcDamage(sim, target, 100, always); !result.Landed() {
		t.Fatal("a bleed hit missed a target that takes bleeds")
	}
}

func TestTargetReadsBleedImmunity(t *testing.T) {
	if !NewTarget(&proto.Target{BleedImmune: true}, 0).BleedImmune {
		t.Fatal("the target setting did not reach the unit")
	}
	if NewTarget(&proto.Target{}, 0).BleedImmune {
		t.Fatal("a target is bleed-immune by default")
	}
}

func TestBleedDotLandsItsHitButNotItsDot(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	target := sim.Encounter.AllTargetUnits[0]
	target.BleedImmune = true
	fa.Spell.Flags |= SpellFlagBleedDot
	always := func(_ *Simulation, result *SpellResult, _ *AttackTable) { result.Outcome = OutcomeHit }

	if result := fa.Spell.CalcDamage(sim, target, 100, always); !result.Landed() || result.Damage == 0 {
		t.Fatal("the direct hit of a spell whose Dot alone is a bleed missed a bleed-immune target")
	}
	if result := fa.Spell.CalcOutcome(sim, target, always); !result.Landed() {
		t.Fatal("the outcome of a spell whose Dot alone is a bleed missed a bleed-immune target")
	}
	fa.Dot.Apply(sim)
	if fa.Dot.IsActive() {
		t.Fatal("a bleed Dot landed on a bleed-immune target")
	}
}
