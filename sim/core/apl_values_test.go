package core

import (
	"math"
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestValueConst(t *testing.T) {
	sim := &Simulation{}
	unit := &Unit{}
	rot := &APLRotation{
		unit: unit,
	}

	stringVal := rot.newValueConst(&proto.APLValueConst{Val: "test str"}, &proto.UUID{Value: ""})
	if stringVal.GetString(sim) != "test str" {
		t.Fatalf("Unexpected string value %s", stringVal.GetString(sim))
	}

	intVal := rot.newValueConst(&proto.APLValueConst{Val: "10"}, &proto.UUID{Value: ""})
	if intVal.GetInt(sim) != 10 {
		t.Fatalf("Unexpected int value %d", intVal.GetInt(sim))
	}

	floatVal := rot.newValueConst(&proto.APLValueConst{Val: "10.123"}, &proto.UUID{Value: ""})
	if floatVal.GetFloat(sim) != 10.123 {
		t.Fatalf("Unexpected float value %f", floatVal.GetFloat(sim))
	}

	durVal := rot.newValueConst(&proto.APLValueConst{Val: "10.123s"}, &proto.UUID{Value: ""})
	if durVal.GetDuration(sim) != time.Millisecond*10123 {
		t.Fatalf("Unexpected duration value %s", durVal.GetDuration(sim))
	}

	coercedDurVal := rot.coerceTo(floatVal, proto.APLValueType_ValueTypeDuration)
	if _, ok := coercedDurVal.(*APLValueConst); !ok {
		t.Fatalf("Failed to skip coerce wrapper for duration value")
	}
	if coercedDurVal.GetDuration(sim) != time.Millisecond*10123 {
		t.Fatalf("Unexpected coerced duration value %s", coercedDurVal.GetDuration(sim))
	}
}

func TestCastSpellWithoutSpellID(t *testing.T) {
	rot := &APLRotation{
		unit: &Unit{},
	}

	if action := rot.newActionCastSpell(&proto.APLActionCastSpell{}); action != nil {
		t.Fatalf("Expected no action for a cast without a spell, got %v", action)
	}
}

func TestValueAuraNumStacksFollowsCurrentTarget(t *testing.T) {
	request := fakeSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "second target", Level: 70, MobType: proto.MobType_MobTypeDemon})
	sim := setupFakeSimFrom(request)
	unit := &sim.Raid.Parties[0].Players[0].GetCharacter().Unit
	unit.ReactionTime = 100 * time.Millisecond
	rot := &APLRotation{unit: unit}
	first, second := sim.Encounter.AllTargetUnits[0], sim.Encounter.AllTargetUnits[1]
	debuffID := ActionID{SpellID: 910002}

	sim.Environment.State = Constructed
	registerDebuff := func(target *Unit) *Aura {
		return target.RegisterAura(Aura{Label: "Stacking Debuff", ActionID: debuffID, Duration: 30 * time.Second, MaxStacks: 5})
	}
	firstDebuff, secondDebuff := registerDebuff(first), registerDebuff(second)
	sim.Environment.State = Finalized

	config := &proto.APLValueAuraNumStacks{
		SourceUnit: &proto.UnitReference{Type: proto.UnitReference_CurrentTarget},
		AuraId:     debuffID.ToProto(),
	}
	numStacks := rot.newValueAuraNumStacks(config, nil)
	config.IncludeReactionTime = true
	reactedStacks := rot.newValueAuraNumStacks(config, nil)

	sim.CurrentTime = time.Second
	firstDebuff.Activate(sim)
	firstDebuff.SetStacks(sim, 3)
	sim.CurrentTime = 2 * time.Second
	if numStacks.GetInt(sim) != 3 || reactedStacks.GetInt(sim) != 3 {
		t.Errorf("first target: stacks = %d, with reaction time = %d, want 3, 3", numStacks.GetInt(sim), reactedStacks.GetInt(sim))
	}

	unit.CurrentTarget = second
	if numStacks.GetInt(sim) != 0 || reactedStacks.GetInt(sim) != 0 {
		t.Errorf("second target before its debuff: stacks = %d, with reaction time = %d, want 0, 0", numStacks.GetInt(sim), reactedStacks.GetInt(sim))
	}
	secondDebuff.Activate(sim)
	secondDebuff.SetStacks(sim, 2)
	sim.CurrentTime = 2*time.Second + 50*time.Millisecond
	if numStacks.GetInt(sim) != 2 || reactedStacks.GetInt(sim) != 0 {
		t.Errorf("second target inside the reaction time: stacks = %d, with reaction time = %d, want 2, 0", numStacks.GetInt(sim), reactedStacks.GetInt(sim))
	}
	sim.CurrentTime = 2*time.Second + 200*time.Millisecond
	if reactedStacks.GetInt(sim) != 2 {
		t.Errorf("second target past the reaction time: with reaction time = %d, want 2", reactedStacks.GetInt(sim))
	}

	unit.CurrentTarget = first
	if numStacks.GetInt(sim) != 3 || reactedStacks.GetInt(sim) != 3 {
		t.Errorf("back on the first target: stacks = %d, with reaction time = %d, want 3, 3", numStacks.GetInt(sim), reactedStacks.GetInt(sim))
	}
}

func TestSpellFullCooldownIncludesTheSharedCooldown(t *testing.T) {
	for _, tc := range []struct {
		cd, sharedCD, want time.Duration
	}{
		{60 * time.Second, 0, 60 * time.Second},
		{0, 120 * time.Second, 120 * time.Second},
		{180 * time.Second, 120 * time.Second, 180 * time.Second},
	} {
		spell := &Spell{}
		spell.CD.Duration, spell.SharedCD.Duration = tc.cd, tc.sharedCD
		fullCD := &APLValueSpellFullCooldown{spell: spell}
		if got := fullCD.GetDuration(nil); got != tc.want {
			t.Errorf("cooldown %s, shared cooldown %s: Full Cooldown = %s, want %s", tc.cd, tc.sharedCD, got, tc.want)
		}
	}
}

func TestValueMultipleCdUsagesBaseSpell(t *testing.T) {
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	fa.Spell.RelatedSelfBuff = &Aura{Label: "Target Buff", Duration: 10 * time.Second}
	defer func() { fa.Spell.RelatedSelfBuff = nil }()
	rot := &APLRotation{unit: &fa.Unit}
	targetID := fa.Spell.ActionID.ToProto()

	// The UI sends an empty base spell id when none is picked, which counts as no base spell.
	for _, tc := range []struct {
		name        string
		base        *proto.ActionID
		wantWarning bool
	}{
		{"an empty base spell id", &proto.ActionID{}, false},
		{"an unknown base spell", ActionID{SpellID: 999999}.ToProto(), true},
	} {
		rot.curValidations = nil
		value := rot.newValueMultipleCdUsages(&proto.APLValueMultipleCdUsages{BaseSpellId: tc.base, TargetSpellId: targetID, AlignCdEnd: true}, nil)
		if value == nil {
			t.Errorf("%s should construct", tc.name)
		}
		if !tc.wantWarning {
			if len(rot.curValidations) != 0 {
				t.Errorf("%s should log no validation, got %v", tc.name, rot.curValidations)
			}
		} else if len(rot.curValidations) == 0 || !strings.HasSuffix(rot.curValidations[len(rot.curValidations)-1].Validation, "Ignoring the base spell and offset.") {
			t.Errorf("%s should log the ignored base spell warning, got %v", tc.name, rot.curValidations)
		}
	}
}

// A spell with only a shared category lockout, like a potion, counts that lockout as its cooldown.
func TestValueMultipleCdUsagesSharedCooldown(t *testing.T) {
	sim := SetupFakeSim()
	target := &Spell{RelatedSelfBuff: &Aura{Duration: 10 * time.Second}}
	target.SharedCD.Duration = 120 * time.Second
	noOffset := (&APLRotation{unit: &sim.Raid.Parties[0].Players[0].GetCharacter().Unit}).newValueConst(&proto.APLValueConst{Val: "0ms"}, &proto.UUID{})
	aligned := &APLValueMultipleCdUsages{targetSpell: target, offset: noOffset, alignCdEnd: true}
	sim.Duration = 300 * time.Second

	// It casts when a second use still gets at least half its buff (more than 125 s left) or the buff runs to the end.
	for _, tc := range []struct {
		remaining time.Duration
		aligned   bool
	}{
		{130 * time.Second, true},
		{126 * time.Second, true},
		{125 * time.Second, false},
		{10 * time.Second, true},
		{11 * time.Second, false},
	} {
		sim.CurrentTime = sim.Duration - tc.remaining
		if got := aligned.GetBool(sim); got != tc.aligned {
			t.Errorf("with %s left and a 120s shared cooldown aligned to the end of combat: got %t, want %t", tc.remaining, got, tc.aligned)
		}
	}
}

func TestValueTargetIsMobType(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	rot := &APLRotation{unit: &fw.Unit}
	fw.CurrentTarget.MobType = proto.MobType_MobTypeDemon

	isMobType := func(mobType proto.MobType, targetUnit *proto.UnitReference) APLValue {
		return rot.newValueTargetIsMobType(&proto.APLValueTargetIsMobType{TargetUnit: targetUnit, MobType: mobType}, nil)
	}
	firstTarget := &proto.UnitReference{Type: proto.UnitReference_Target, Index: 0}
	for _, tc := range []struct {
		mobType    proto.MobType
		targetUnit *proto.UnitReference
		want       bool
	}{
		{proto.MobType_MobTypeDemon, nil, true},
		{proto.MobType_MobTypeHumanoid, nil, false},
		{proto.MobType_MobTypeUnknown, nil, false},
		{proto.MobType_MobTypeDemon, firstTarget, true},
		{proto.MobType_MobTypeUndead, firstTarget, false},
	} {
		if got := isMobType(tc.mobType, tc.targetUnit).GetBool(sim); got != tc.want {
			t.Errorf("Target Is Mob Type(%v, %v) = %t, want %t", tc.targetUnit, tc.mobType, got, tc.want)
		}
	}
	if value := isMobType(proto.MobType_MobTypeDemon, &proto.UnitReference{Type: proto.UnitReference_Target, Index: 5}); value != nil {
		t.Errorf("Target Is Mob Type for a missing target built %v, want no value", value)
	}
}

func TestValueTargetIsBleedImmune(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	rot := &APLRotation{unit: &fw.Unit}
	value := rot.newValueTargetIsBleedImmune(&proto.APLValueTargetIsBleedImmune{}, nil)

	if value.GetBool(sim) {
		t.Errorf("Target Is Bleed Immune of a target that takes bleeds: got true, want false")
	}
	fw.CurrentTarget.BleedImmune = true
	if !value.GetBool(sim) {
		t.Errorf("Target Is Bleed Immune of a bleed-immune target: got false, want true")
	}
}

// Remaining Cast Time counts down the unit's hardcast, and reads 0 with nothing cast, after the cast and through
// a channel.
func TestValueRemainingCastTime(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	rot := &APLRotation{unit: &fw.Unit}
	remaining := rot.newValueRemainingCastTime(&proto.APLValueRemainingCastTime{}, nil)

	if got := remaining.GetDuration(sim); got != 0 {
		t.Errorf("before any cast: got %v, want 0", got)
	}
	fw.Hardcast = Hardcast{ActionID: ActionID{SpellID: 1}, Expires: 2 * time.Second}
	sim.CurrentTime = 1500 * time.Millisecond
	if got := remaining.GetDuration(sim); got != 500*time.Millisecond {
		t.Errorf("late in a 2s cast: got %v, want 500ms", got)
	}
	sim.CurrentTime = 3 * time.Second
	if got := remaining.GetDuration(sim); got != 0 {
		t.Errorf("after the cast: got %v, want 0", got)
	}
	fw.Hardcast = Hardcast{ActionID: ActionID{SpellID: 2}, Expires: 5 * time.Second, IsChanneled: true}
	if got := remaining.GetDuration(sim); got != 0 {
		t.Errorf("through a channel: got %v, want 0", got)
	}
}

func TestValueBossSpellIsCastingMissingTarget(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	rot := &APLRotation{unit: &fw.Unit}
	missingTarget := &proto.UnitReference{Type: proto.UnitReference_Target, Index: 5}
	if value := rot.newValueBossSpellIsCasting(&proto.APLValueBossSpellIsCasting{TargetUnit: missingTarget, SpellId: ActionID{SpellID: 1}.ToProto()}, nil); value != nil {
		t.Fatalf("Boss Spell Is Casting on a target the encounter lacks resolved, want nil")
	}
}

// Is Execute Phase reads 20% and 35%; a threshold from a dropped band (25%, 45%, 90%) reads false.
func TestValueIsExecutePhase(t *testing.T) {
	sim := SetupFakeRageSim()
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	rot := &APLRotation{unit: &fw.Unit}

	thresholds := []struct {
		threshold proto.APLValueIsExecutePhase_ExecutePhaseThreshold
		phase     int32
		want      bool
	}{
		{proto.APLValueIsExecutePhase_E20, 20, true},
		{proto.APLValueIsExecutePhase_E20, 35, false},
		{proto.APLValueIsExecutePhase_E35, 20, true},
		{proto.APLValueIsExecutePhase_E35, 35, true},
		{proto.APLValueIsExecutePhase_E35, 0, false},
	}
	for _, tt := range thresholds {
		value := rot.newValueIsExecutePhase(&proto.APLValueIsExecutePhase{Threshold: tt.threshold}, nil)
		fw.CurrentTarget.executePhase = tt.phase
		if got := value.GetBool(sim); got != tt.want {
			t.Errorf("Is Execute Phase %v in the %d phase = %t, want %t", tt.threshold, tt.phase, got, tt.want)
		}
	}
	for _, threshold := range []proto.APLValueIsExecutePhase_ExecutePhaseThreshold{0, 2, 4, 5} {
		if value := rot.newValueIsExecutePhase(&proto.APLValueIsExecutePhase{Threshold: threshold}, nil); value == nil || value.Type() != proto.APLValueType_ValueTypeBool || value.GetBool(sim) {
			t.Errorf("Is Execute Phase with threshold %d: got %v, want a constant false", threshold, value)
		}
	}
}

func TestValueUnitMovementSpeed(t *testing.T) {
	sim := &Simulation{}
	player := &Unit{Type: PlayerUnit}
	player.PseudoStats.MovementSpeedMultiplier = 1.3
	target := &Unit{Type: EnemyUnit}
	target.PseudoStats.MovementSpeedMultiplier = 1
	player.CurrentTarget = target
	rot := &APLRotation{unit: player}

	if got := rot.newValueUnitMovementSpeed(&proto.APLValueUnitMovementSpeed{}, nil).GetFloat(sim); math.Abs(got-9.1) > 1e-9 {
		t.Errorf("Movement Speed of a player at +30%% = %v, want 9.1", got)
	}
	targetRef := &proto.UnitReference{Type: proto.UnitReference_CurrentTarget}
	if got := rot.newValueUnitMovementSpeed(&proto.APLValueUnitMovementSpeed{SourceUnit: targetRef}, nil).GetFloat(sim); got != 8 {
		t.Errorf("Movement Speed of the target = %v, want 8", got)
	}
	if value := (&APLRotation{unit: &Unit{}}).newValueUnitMovementSpeed(&proto.APLValueUnitMovementSpeed{SourceUnit: targetRef}, nil); value != nil {
		t.Errorf("Movement Speed without a current target = %v, want no value", value)
	}
}
