package core

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func targetValueRef(index int32) *proto.UnitReference {
	return &proto.UnitReference{Type: proto.UnitReference_Target, Index: index}
}

func TestValueTargetActivity(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets,
		&proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2},
		&proto.Target{Name: "down target", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2, DisabledAtStart: true},
	)
	sim, _, rot := setupFakeRageRotationFrom(request, func(*Character) {})
	sim.CurrentTime = sim.Duration / 4

	isActive := func(index int32) APLValue {
		return rot.newValueTargetIsActive(&proto.APLValueTargetIsActive{TargetUnit: targetValueRef(index)}, nil)
	}
	untilActive := func(index int32) APLValue {
		return rot.newValueTimeUntilTargetActive(&proto.APLValueTimeUntilTargetActive{TargetUnit: targetValueRef(index)}, nil)
	}
	untilDies := func(index int32) APLValue {
		return rot.newValueTimeUntilTargetDies(&proto.APLValueTimeUntilTargetDies{TargetUnit: targetValueRef(index)}, nil)
	}
	adds := rot.newValueNumActiveAdds(&proto.APLValueNumActiveAdds{}, nil)

	for index, want := range []bool{true, true, false} {
		if got := isActive(int32(index)).GetBool(sim); got != want {
			t.Errorf("Target Is Active(%d) = %t, want %t", index, got, want)
		}
		wantUntilActive, wantUntilDies := time.Duration(0), sim.Duration-sim.CurrentTime
		if !want {
			wantUntilActive, wantUntilDies = NeverExpires, NeverExpires
		}
		if got := untilActive(int32(index)).GetDuration(sim); got != wantUntilActive {
			t.Errorf("Time Until Target Active(%d) = %s, want %s", index, got, wantUntilActive)
		}
		if got := untilDies(int32(index)).GetDuration(sim); got != wantUntilDies {
			t.Errorf("Time Until Target Dies(%d) = %s, want %s", index, got, wantUntilDies)
		}
	}
	if got := adds.GetInt(sim); got != 1 {
		t.Errorf("Num Active Adds = %d, want 1 for the second target alone", got)
	}

	sim.Encounter.AllTargets[2].Enable(sim)
	if got := adds.GetInt(sim); got != 2 {
		t.Errorf("Num Active Adds after the third target is enabled = %d, want 2", got)
	}
	if !isActive(2).GetBool(sim) {
		t.Error("Target Is Active(2) after it is enabled = false, want true")
	}

	bossDown := fakeRageSimRequest()
	bossDown.Encounter.Targets[0].DisabledAtStart = true
	bossDown.Encounter.Targets = append(bossDown.Encounter.Targets,
		&proto.Target{Name: "add", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2})
	if got := adds.GetInt(setupFakeRageSimFrom(bossDown)); got != 1 {
		t.Errorf("Num Active Adds with the boss down = %d, want 1 for the add", got)
	}
}

func TestValueTargetActivityNeedsAnEnemyTarget(t *testing.T) {
	sim, fw, rot := setupFakeRageRotationWith(func(*Character) {})
	rot.uuidValidations = map[*proto.UUID][]*proto.APLValidation{}
	self := &proto.UnitReference{Type: proto.UnitReference_Self}
	uuids := []*proto.UUID{{Value: "a"}, {Value: "b"}, {Value: "c"}}
	for name, value := range map[string]APLValue{
		"Target Is Active":         rot.newValueTargetIsActive(&proto.APLValueTargetIsActive{TargetUnit: self}, uuids[0]),
		"Time Until Target Active": rot.newValueTimeUntilTargetActive(&proto.APLValueTimeUntilTargetActive{TargetUnit: self}, uuids[1]),
		"Time Until Target Dies":   rot.newValueTimeUntilTargetDies(&proto.APLValueTimeUntilTargetDies{TargetUnit: self}, uuids[2]),
	} {
		if value != nil {
			t.Errorf("%s on the player: got %v, want no value", name, value)
		}
	}
	for _, uuid := range uuids {
		validations := rot.uuidValidations[uuid]
		if len(validations) != 1 || !strings.Contains(validations[0].Validation, "is not an enemy target") {
			t.Errorf("the player as the target: warnings %v, want one that it is not an enemy target", validations)
		}
	}

	current := &proto.UnitReference{Type: proto.UnitReference_CurrentTarget}
	currentIsActive := rot.newValueTargetIsActive(&proto.APLValueTargetIsActive{TargetUnit: current}, nil)
	currentUntilActive := rot.newValueTimeUntilTargetActive(&proto.APLValueTimeUntilTargetActive{TargetUnit: current}, nil)
	currentUntilDies := rot.newValueTimeUntilTargetDies(&proto.APLValueTimeUntilTargetDies{TargetUnit: current}, nil)
	fw.CurrentTarget = &fw.Unit
	if currentIsActive.GetBool(sim) {
		t.Error("Target Is Active for a current target that is not an enemy = true, want false")
	}
	if got := currentUntilActive.GetDuration(sim); got != NeverExpires {
		t.Errorf("Time Until Target Active for a current target that is not an enemy = %s, want never", got)
	}
	if got := currentUntilDies.GetDuration(sim); got != NeverExpires {
		t.Errorf("Time Until Target Dies for a current target that is not an enemy = %s, want never", got)
	}
}

// In a fight that ends at a health, the fight's end is the one Remaining Time estimates from the damage taken.
func TestValueTimeUntilTargetDiesInAHealthFight(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.UseHealth = true
	request.Encounter.Targets[0].Stats = stats.Stats{stats.Health: 1000}.ToProtoArray()
	sim, _, rot := setupFakeRageRotationFrom(request, func(*Character) {})
	sim.CurrentTime = 10 * time.Second
	sim.Encounter.DamageTaken = 250

	remaining := rot.newValueRemainingTime(&proto.APLValueRemainingTime{}, nil).GetDuration(sim)
	if remaining >= sim.Duration-sim.CurrentTime {
		t.Fatalf("Remaining Time = %s, want an estimate below the %s left of the fight's placeholder duration", remaining, sim.Duration-sim.CurrentTime)
	}
	untilDies := rot.newValueTimeUntilTargetDies(&proto.APLValueTimeUntilTargetDies{TargetUnit: targetValueRef(0)}, nil)
	if got := untilDies.GetDuration(sim); got != remaining {
		t.Errorf("Time Until Target Dies(0) = %s, want Remaining Time's %s", got, remaining)
	}
}

func TestValueActiveOnAllAndAnyTarget(t *testing.T) {
	request := fakeRageSimRequest()
	request.Encounter.Targets = append(request.Encounter.Targets,
		&proto.Target{Name: "second target", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2},
		&proto.Target{Name: "down target", Level: 73, MobType: proto.MobType_MobTypeHumanoid, SwingSpeed: 2, DisabledAtStart: true},
	)
	debuffID, firstOnlyID := ActionID{SpellID: 910401}, ActionID{SpellID: 910402}
	var debuffs []*Aura
	var firstOnly *Aura
	sim, fw, rot := setupFakeRageRotationFrom(request, func(char *Character) {
		registerTestDotSpell(char)
		for _, target := range char.Env.Encounter.AllTargetUnits {
			debuffs = append(debuffs, target.RegisterAura(Aura{Label: "Debuff", ActionID: debuffID, Duration: 30 * time.Second}))
		}
		firstOnly = char.Env.Encounter.AllTargetUnits[0].RegisterAura(Aura{Label: "First Target Debuff", ActionID: firstOnlyID, Duration: 30 * time.Second})
	})
	fw.ReactionTime = 100 * time.Millisecond
	targets := sim.Encounter.AllTargetUnits
	dotSpell := fw.GetSpell(testDotSpellActionID)
	dotSpell.finalize()

	auraID, dotID := debuffID.ToProto(), testDotSpellActionID.ToProto()
	auraOnAll := rot.newValueAuraIsActiveOnAllTargets(&proto.APLValueAuraIsActiveOnAllTargets{AuraId: auraID}, nil)
	auraOnAny := rot.newValueAuraIsActiveOnAnyTarget(&proto.APLValueAuraIsActiveOnAnyTarget{AuraId: auraID}, nil)
	reactedOnAll := rot.newValueAuraIsActiveOnAllTargets(&proto.APLValueAuraIsActiveOnAllTargets{AuraId: auraID, IncludeReactionTime: true}, nil)
	reactedOnAny := rot.newValueAuraIsActiveOnAnyTarget(&proto.APLValueAuraIsActiveOnAnyTarget{AuraId: auraID, IncludeReactionTime: true}, nil)
	dotOnAll := rot.newValueDotIsActiveOnAllTargets(&proto.APLValueDotIsActiveOnAllTargets{SpellId: dotID}, nil)
	dotOnAny := rot.newValueDotIsActiveOnAnyTarget(&proto.APLValueDotIsActiveOnAnyTarget{SpellId: dotID}, nil)

	check := func(label string, wantAll, wantAny bool) {
		t.Helper()
		if auraOnAll.GetBool(sim) != wantAll || auraOnAny.GetBool(sim) != wantAny {
			t.Errorf("%s: aura on all = %t, on any = %t, want %t, %t", label, auraOnAll.GetBool(sim), auraOnAny.GetBool(sim), wantAll, wantAny)
		}
		if dotOnAll.GetBool(sim) != wantAll || dotOnAny.GetBool(sim) != wantAny {
			t.Errorf("%s: dot on all = %t, on any = %t, want %t, %t", label, dotOnAll.GetBool(sim), dotOnAny.GetBool(sim), wantAll, wantAny)
		}
	}

	check("nothing up", false, false)

	sim.CurrentTime = time.Second
	debuffs[0].Activate(sim)
	dotSpell.Dot(targets[0]).Apply(sim)
	check("up on the first target alone", false, true)
	if reactedOnAny.GetBool(sim) {
		t.Errorf("Aura Is Active On Any Target with reaction time, just applied = true, want false")
	}
	sim.CurrentTime = time.Second + 200*time.Millisecond
	if !reactedOnAny.GetBool(sim) {
		t.Errorf("Aura Is Active On Any Target with reaction time, past the reaction time = false, want true")
	}

	debuffs[1].Activate(sim)
	dotSpell.Dot(targets[1]).Apply(sim)
	check("up on both targets that are up, the third down", true, true)
	if reactedOnAll.GetBool(sim) {
		t.Errorf("Aura Is Active On All Targets with reaction time, second just applied = true, want false")
	}
	sim.CurrentTime = time.Second + 400*time.Millisecond
	if !reactedOnAll.GetBool(sim) {
		t.Errorf("Aura Is Active On All Targets with reaction time, past the reaction time = false, want true")
	}

	debuffs[0].Deactivate(sim)
	debuffs[1].Deactivate(sim)
	debuffs[2].Activate(sim)
	dotSpell.Dot(targets[0]).Deactivate(sim)
	dotSpell.Dot(targets[1]).Deactivate(sim)
	dotSpell.Dot(targets[2]).Apply(sim)
	check("up on the down target alone", false, false)

	firstOnlyOnAll := rot.newValueAuraIsActiveOnAllTargets(&proto.APLValueAuraIsActiveOnAllTargets{AuraId: firstOnlyID.ToProto()}, nil)
	firstOnlyOnAny := rot.newValueAuraIsActiveOnAnyTarget(&proto.APLValueAuraIsActiveOnAnyTarget{AuraId: firstOnlyID.ToProto()}, nil)
	firstOnly.Activate(sim)
	if firstOnlyOnAll.GetBool(sim) || !firstOnlyOnAny.GetBool(sim) {
		t.Errorf("aura only the first target has, up there: on all = %t, on any = %t, want false, true", firstOnlyOnAll.GetBool(sim), firstOnlyOnAny.GetBool(sim))
	}

	missing := ActionID{SpellID: 910499}.ToProto()
	if rot.newValueAuraIsActiveOnAllTargets(&proto.APLValueAuraIsActiveOnAllTargets{AuraId: missing}, nil) != nil ||
		rot.newValueAuraIsActiveOnAnyTarget(&proto.APLValueAuraIsActiveOnAnyTarget{}, nil) != nil ||
		rot.newValueDotIsActiveOnAnyTarget(&proto.APLValueDotIsActiveOnAnyTarget{SpellId: missing}, nil) != nil {
		t.Errorf("an aura no target has, no aura id or an unknown DoT spell resolved, want no value")
	}
}
