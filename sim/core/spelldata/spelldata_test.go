package spelldata

import (
	"math"
	"os"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

// Rows in the shape TBC's game files state them, standing in for the generated store. Ids ascend, as
// the generated slice's do. The values are copied from the TBC Anniversary rows of the same ids.
func fixture() []Spell {
	return []Spell{
		{
			ID:                    116,
			Name:                  "Frostbolt",
			Rank:                  "Rank 1",
			School:                16,
			SpellLevel:            4,
			BaseLevel:             4,
			MaxLevel:              8,
			CastTimeMs:            1500,
			GCDMs:                 1500,
			StartRecoveryCategory: 133,
			DurationMs:            5000,
			Effects: []Effect{
				{SpellID: 116, Index: 0, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_MOD_DECREASE_SPEED, BasePoints: -41, DieSides: 1,
					BaseLevel: 4, MaxLevel: 8},
				{SpellID: 116, Index: 1, Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: 17, PPL: 0.5, DieSides: 3,
					BaseLevel: 4, MaxLevel: 8, SPCoef: 0.163},
			},
			Powers: []Power{{Type: 0, Cost: 25}},
		},
		{ID: 205, Name: "Frostbolt", Rank: "Rank 2", School: 16},
		{
			ID:          324,
			Name:        "Lightning Shield",
			School:      8,
			DurationMs:  600000,
			ProcCharges: 3,
			ProcFlags:   [2]uint32{0x222A8, 0},
			ICDMs:       3500,
			Effects: []Effect{
				{SpellID: 324, Index: 0, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_PROC_TRIGGER_SPELL, TriggerID: 26364},
			},
			Powers: []Power{{Type: 0, Cost: 45}},
		},
		{
			ID:   438,
			Name: "Restore Mana",
			Effects: []Effect{
				{SpellID: 438, Index: 0, Type: dbcenums.E_ENERGIZE, BasePoints: 279, DieSides: 81},
			},
		},
		{ID: 837, Name: "Frostbolt", Rank: "Rank 3", School: 16},
		{
			ID:         25306,
			Name:       "Fireball",
			Rank:       "Rank 12",
			School:     4,
			SpellLevel: 60,
			BaseLevel:  60,
			MaxLevel:   64,
			Effects: []Effect{
				{SpellID: 25306, Index: 0, Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: 595, PPL: 3.799999952316284, DieSides: 165,
					BaseLevel: 60, MaxLevel: 64, SPCoef: 1},
				{SpellID: 25306, Index: 1, Type: dbcenums.E_APPLY_AURA, Aura: dbcenums.A_PERIODIC_DAMAGE, BasePoints: 18, DieSides: 1,
					BaseLevel: 60, MaxLevel: 64, PeriodMs: 2000},
			},
		},
		{
			ID:     26364,
			Name:   "Lightning Shield",
			School: 8,
			Effects: []Effect{
				{SpellID: 26364, Index: 0, Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: 28, DieSides: 1},
			},
		},
	}
}

func TestMain(m *testing.M) {
	handTriggers = map[int32][]int32{}
	setSpells(fixture())
	os.Exit(m.Run())
}

// Rows for one test, with the package's own fixture put back afterwards.
func withRows(t *testing.T, rows []Spell) {
	t.Helper()
	setSpells(rows)
	t.Cleanup(func() { setSpells(fixture()) })
}

func TestFindMisses(t *testing.T) {
	if Find(0) != Nil {
		t.Fatalf("Find(0) = %v, want Nil", Find(0))
	}
	if Find(117) != Nil {
		t.Fatalf("Find(117) = %v, want Nil", Find(117))
	}
	if Find(116).ID != 116 {
		t.Fatalf("Find(116).ID = %d, want 116", Find(116).ID)
	}
	if got := len(ByName("Frostbolt")); got != 3 {
		t.Errorf("ByName(Frostbolt) found %d rows, want 3", got)
	}
}

// TBC's files state an amount as base points plus a roll of 1 to DieSides. A fixed amount states one
// side: Frostbolt's slow of -41 and one side is -40.
func TestBaseValueAddsTheRoll(t *testing.T) {
	cases := []struct {
		name   string
		effect *Effect
		want   float64
	}{
		{"one side is a fixed amount", Find(116).EffectN(1), -40},
		{"no side is the base points", &Effect{BasePoints: 12}, 12},
		{"a roll is its mean", Find(116).EffectN(2), 19},
		{"a wide roll is its mean", Find(438).EffectN(1), 320},
	}
	for _, c := range cases {
		if got := c.effect.BaseValue(); got != c.want {
			t.Errorf("%s: BaseValue() = %v, want %v", c.name, got, c.want)
		}
	}
	if got := Find(116).EffectN(1).Percent(); got != -0.4 {
		t.Errorf("Percent() of the slow = %v, want -0.4", got)
	}
}

// 17 base plus 1 to 3, plus 0.5 a level over the four levels between the spell's own 4 and its cap of
// 8, which is where the scaling stops however high the caster is: 20 to 22 at 70, the rule
// tools/database's DeriveRankAmount reproduces the class tables with.
func TestEffectRange(t *testing.T) {
	damage := Find(116).EffectN(2)
	for _, c := range []struct {
		level            int32
		min, max, avg    float64
		minName, maxName string
	}{
		{70, 20, 22, 21, "Min(70)", "Max(70)"},
		{6, 19, 21, 20, "Min(6)", "Max(6)"},
		{2, 18, 20, 19, "Min(2)", "Max(2)"},
	} {
		if got := damage.MinAt(c.level); got != c.min {
			t.Errorf("%s = %v, want %v", c.minName, got, c.min)
		}
		if got := damage.MaxAt(c.level); got != c.max {
			t.Errorf("%s = %v, want %v", c.maxName, got, c.max)
		}
		if got := damage.AverageAt(c.level); got != c.avg {
			t.Errorf("Average(%d) = %v, want %v", c.level, got, c.avg)
		}
	}

	// Fireball rank 12: 595 plus 1 to 165, plus 3.8 over the four levels to its cap of 64. The float32
	// gain is 15.2, so the ends round outward to 611 and 776.
	fireball := Find(25306).DamageEffect()
	if got, want := [2]float64{fireball.Min(), fireball.Max()}, [2]float64{611, 776}; got != want {
		t.Errorf("Fireball rank 12 Min and Max at 70 = %v, want %v", got, want)
	}
	if got, want := fireball.Mean(), float64((611+776)/2.0); got != want {
		t.Errorf("Fireball rank 12 Mean at 70 = %v, want %v", got, want)
	}

	// One die side with a fractional level gain spreads over the two whole numbers either side, as
	// DeriveRankAmount does: Flame Shock 10447 is 151 and one side, plus 2.3 over five levels.
	flameShock := &Effect{Type: dbcenums.E_SCHOOL_DAMAGE, BasePoints: 151, DieSides: 1, PPL: 2.3, BaseLevel: 40, MaxLevel: 45}
	if got, want := [3]float64{flameShock.Min(), flameShock.Max(), flameShock.Mean()}, [3]float64{163, 164, 163.5}; got != want {
		t.Errorf("Flame Shock 10447 Min, Max and Mean = %v, want %v", got, want)
	}

	// An effect that does not roll answers its amount at both ends.
	slow := Find(116).EffectN(1)
	if got, want := [2]float64{slow.Min(), slow.Max()}, [2]float64{-40, -40}; got != want {
		t.Errorf("the slow's Min and Max = %v, want %v", got, want)
	}
	// A rolled amount that is no damage is its mean too.
	if got := Find(438).EffectN(1).Average(); got != 320 {
		t.Errorf("Restore Mana's Average() = %v, want 320", got)
	}
}

// A roll lands evenly between Min and Max, as the class tables' SpellDataRange rolls, and a fixed
// amount is never rolled.
func TestRollStaysInRange(t *testing.T) {
	sim := core.NewSim(&proto.RaidSimRequest{
		Raid:       &proto.Raid{},
		Encounter:  &proto.Encounter{},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}, simsignals.CreateSignals())

	damage := Find(116).EffectN(2)
	const rolls = 20000
	sum := 0.0
	for range rolls {
		roll := damage.Roll(sim)
		if roll < damage.Min() || roll > damage.Max() {
			t.Fatalf("a roll gave %v, outside %v to %v", roll, damage.Min(), damage.Max())
		}
		sum += roll
	}
	if got, want := sum/rolls, damage.Mean(); math.Abs(got-want) > 0.05 {
		t.Errorf("the roll averaged %v, want %v", got, want)
	}
	if got := Find(116).EffectN(1).Roll(sim); got != -40 {
		t.Errorf("the slow rolled %v, want its fixed -40", got)
	}
}

func TestEffectOutOfRange(t *testing.T) {
	if Find(116).EffectN(3) != NilEffect {
		t.Error("EffectN(3) of a two-effect spell is not NilEffect")
	}
	if Find(116).EffectN(0) != NilEffect {
		t.Error("EffectN(0) is not NilEffect")
	}
	if got := NilEffect.AverageAt(70); got != 0 {
		t.Errorf("NilEffect.Average(70) = %v, want 0", got)
	}
	if got := Nil.CastTime(); got != 0 {
		t.Errorf("Nil.CastTime() = %v, want 0", got)
	}
}

func TestTriggerAndDrivers(t *testing.T) {
	if got := Find(324).EffectN(1).Trigger().ID; got != 26364 {
		t.Errorf("trigger of 324 = %d, want 26364", got)
	}

	drivers := Find(26364).Drivers()
	if len(drivers) != 1 || drivers[0].ID != 324 {
		t.Errorf("drivers of 26364 = %v, want [324]", ids(drivers))
	}

	triggered := Find(324).Triggered()
	if len(triggered) != 1 || triggered[0].ID != 26364 {
		t.Errorf("triggered by 324 = %v, want [26364]", ids(triggered))
	}
	if len(Find(116).Drivers()) != 0 {
		t.Errorf("drivers of 116 = %v, want none", ids(Find(116).Drivers()))
	}
}

func TestTimes(t *testing.T) {
	if got := Find(324).ICD(); got != 3500*time.Millisecond {
		t.Errorf("ICD of 324 = %v, want 3.5s", got)
	}
	if got := Find(116).Duration(); got != 5*time.Second {
		t.Errorf("duration of 116 = %v, want 5s", got)
	}
	if got := Find(116).CastTime(); got != 1500*time.Millisecond {
		t.Errorf("cast time of 116 = %v, want 1.5s", got)
	}

	// The game files' permanent aura.
	permanent := &Spell{DurationMs: -1}
	if got := permanent.Duration(); got != core.NeverExpires {
		t.Errorf("duration of a permanent aura = %v, want NeverExpires", got)
	}
}

func TestPowerCost(t *testing.T) {
	if got := Find(116).PowerCost(0); got != 25 {
		t.Errorf("mana cost of 116 = %v, want 25", got)
	}

	// Rage is on the game files' 0-1000 bar: 300 is 30 rage.
	rager := &Spell{Powers: []Power{{Type: 1, Cost: 300}}}
	if got := rager.PowerCost(1); got != 30 {
		t.Errorf("rage cost = %v, want 30", got)
	}
	if got := Find(116).PowerCost(3); got != 0 {
		t.Errorf("energy cost of a mana spell = %v, want 0", got)
	}
}

func TestRankNumber(t *testing.T) {
	cases := []struct {
		rank string
		want int32
	}{
		{"Rank 1", 1},
		{"Rank 12", 12},
		{"", 0},
		{"Passive", 0},
	}
	for _, c := range cases {
		s := &Spell{Rank: c.rank}
		if got := s.RankNumber(); got != c.want {
			t.Errorf("RankNumber() of %q = %d, want %d", c.rank, got, c.want)
		}
	}
}

func TestRankedLadder(t *testing.T) {
	ladder := Ranked(116, 205, 837)
	if got := ladder.Highest().ID; got != 837 {
		t.Errorf("Highest().ID = %d, want 837", got)
	}
	if ladder.Rank(0) != Nil {
		t.Error("rank 0 is not Nil")
	}
	if ladder.Rank(4) != Nil {
		t.Error("a rank the ladder does not have is not Nil")
	}
	if got := ladder.Len(); got != 3 {
		t.Errorf("Len() = %d, want 3", got)
	}
	if got := Ranked(116).EffectAt(2).ValueAt(1); got != 19 {
		t.Errorf("EffectAt(2).ValueAt(1) = %v, want 19", got)
	}
	if got := ladder.ValueAt(0); got != 0 {
		t.Errorf("ValueAt(0) = %v, want 0", got)
	}
	if got := ladder.ByID(205).Rank; got != "Rank 2" {
		t.Errorf("ByID(205).Rank = %q, want Rank 2", got)
	}
}

func TestOutOfOrderIDsPanic(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("rows out of id order did not panic")
		}
		setSpells(fixture())
	}()
	setSpells([]Spell{{ID: 2}, {ID: 1}})
}

func TestMustFindPanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("MustFind of an id the store lacks did not panic")
		}
	}()
	MustFind(117)
}

func TestHandTriggersAreDrivers(t *testing.T) {
	handTriggers = map[int32][]int32{116: {26364}}
	t.Cleanup(func() { handTriggers = map[int32][]int32{} })
	withRows(t, fixture())
	if got := ids(Find(26364).Drivers()); len(got) != 2 || got[0] != 116 || got[1] != 324 {
		t.Errorf("drivers of 26364 = %v, want [116 324]", got)
	}
}

func ids(spells []*Spell) []int32 {
	out := make([]int32, len(spells))
	for i, s := range spells {
		out[i] = s.ID
	}
	return out
}
