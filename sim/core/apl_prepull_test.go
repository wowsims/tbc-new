package core

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
)

func prepullWait(ms string) *proto.APLAction {
	return &proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{
		Duration: &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: ms}}},
	}}}
}

// A stateful prepull action (Sequence) must restart from its first step every iteration.
func TestPrepullSequenceResetsEachIteration(t *testing.T) {
	request := fakeSimRequest()
	request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
		PrepullActions: []*proto.APLPrepullAction{{
			DoAtValue: &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: "-1s"}}},
			Action: &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{
				Actions: []*proto.APLAction{prepullWait("1ms"), prepullWait("2ms")},
			}}},
		}},
	}
	request.SimOptions.Iterations = 5
	request.SimOptions.IsTest = true

	// Without the reset, iteration 3 panics with "index out of range [2] with length 2".
	result := RunSim(request, nil, simsignals.CreateSignals())
	if result.Error != nil {
		t.Fatalf("sim failed: %s", result.Error.Message)
	}
}

const (
	prepullInstantSpellID  = 1001
	prepullHardcastSpellID = 1002
	prepullLapsingSpellID  = 1003 // A hardcast castable only before lapsingCastUntil.
	prepullPanicSpellID    = 1004

	lapsingCastUntil = -4 * time.Second
)

// The fake caster knows these, and the prepull tests cast them by id.
func registerPrepullTestSpells(character *Character) {
	register := func(id int32, cast Cast) *Spell {
		return character.RegisterSpell(SpellConfig{
			SpellID:      id,
			SpellSchool:  SpellSchoolHoly,
			ProcMask:     ProcMaskEmpty,
			Flags:        SpellFlagNoMetrics,
			Cast:         CastConfig{DefaultCast: cast},
			ApplyEffects: func(_ *Simulation, _ *Unit, _ *Spell) {},
		})
	}
	hardcast := Cast{CastTime: 2 * time.Second}
	register(prepullInstantSpellID, Cast{GCD: GCDDefault})
	register(prepullHardcastSpellID, hardcast)
	register(prepullLapsingSpellID, hardcast).ExtraCastCondition = func(sim *Simulation, _ *Unit) bool { return sim.CurrentTime < lapsingCastUntil }
	register(prepullPanicSpellID, Cast{}).ApplyEffects = func(*Simulation, *Unit, *Spell) { panic("the fake spell panics") }
}

func prepullCastAt(spellID int32, doAt string) *proto.APLPrepullAction {
	return &proto.APLPrepullAction{
		DoAtValue: &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: doAt}}},
		Action: &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{
			SpellId: &proto.ActionID{RawId: &proto.ActionID_SpellId{SpellId: spellID}},
		}}},
	}
}

func prepullRequest(prepullActions ...*proto.APLPrepullAction) *proto.RaidSimRequest {
	request := fakeSimRequest()
	request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PrepullActions: prepullActions}
	return request
}

// The warnings on each prepull action, as ComputeStats hands them to the UI.
func prepullWarningsInStats(prepullActions ...*proto.APLPrepullAction) []*proto.APLActionStats {
	request := prepullRequest(prepullActions...)
	result := ComputeStats(&proto.ComputeStatsRequest{Raid: request.Raid, Encounter: request.Encounter})
	return result.RaidStats.Parties[0].Players[0].RotationStats.PrepullActions
}

func wantWarnings(t *testing.T, label string, validations []*proto.APLValidation, want ...string) {
	t.Helper()
	ok := len(validations) == len(want)
	for i := 0; ok && i < len(want); i++ {
		ok = validations[i].LogLevel == proto.LogLevel_Warning && strings.Contains(validations[i].Validation, want[i])
	}
	if !ok {
		t.Errorf("%s: validations = %v, want warnings %q", label, validations, want)
	}
}

// A pre-pull cast pressed on a GCD held past the spell queue window warns, with the reason, on its own prepull action.
func TestPrepullCastFailureWarnsInStats(t *testing.T) {
	prepull := prepullWarningsInStats(prepullCastAt(prepullInstantSpellID, "-3s"), prepullCastAt(prepullInstantSpellID, "-2s"))

	wantWarnings(t, "cast that starts", prepull[0].Validations)
	wantWarnings(t, "cast pressed on its GCD", prepull[1].Validations, "{SpellID: 1001} failed to cast 2s before the pull: GCD on cooldown for 500ms")
}

// A pre-pull hardcast that cannot complete warns on the prepull action that ran last before its end: its own, or one pressed during it.
func TestPrepullCastEndFailureWarnsOnTheLastActionRun(t *testing.T) {
	const lapsed = "{SpellID: 1003} failed to cast 3s before the pull: extra spell condition"

	prepull := prepullWarningsInStats(prepullCastAt(prepullLapsingSpellID, "-5s"), prepullCastAt(prepullHardcastSpellID, "-2s"))
	wantWarnings(t, "cast that cannot complete", prepull[0].Validations, lapsed)
	wantWarnings(t, "cast after it", prepull[1].Validations)

	prepull = prepullWarningsInStats(prepullCastAt(prepullLapsingSpellID, "-5s"), prepullCastAt(prepullInstantSpellID, "-4s"))
	wantWarnings(t, "cast with a press during it", prepull[0].Validations)
	wantWarnings(t, "press during the cast", prepull[1].Validations, "{SpellID: 1001} failed to cast 4s before the pull: ", lapsed)
}

// A prepull action that panics leaves the stats whole.
func TestPrepullPanicKeepsStats(t *testing.T) {
	prepull := prepullWarningsInStats(prepullCastAt(prepullPanicSpellID, "-1s"))

	wantWarnings(t, "cast that panics", prepull[0].Validations)
}

// A pre-pull cast that fails is in the sim's log at its time.
func TestPrepullCastFailureIsLogged(t *testing.T) {
	request := prepullRequest(prepullCastAt(prepullInstantSpellID, "-3s"), prepullCastAt(prepullInstantSpellID, "-2s"))
	request.SimOptions.Debug, request.SimOptions.Iterations = true, 1

	logs := RunRaidSim(request).Logs
	if want := "[-2.00] [Caster (#1)] {SpellID: 1001} failed to cast: GCD on cooldown"; !strings.Contains(logs, want) {
		t.Errorf("the log has no line %q", want)
	}
}

// A prepull action runs only when its condition holds: a prepull Change Target to the second target, on more targets
// than minTargets.
func TestPrepullActionCondition(t *testing.T) {
	runPrepull := func(minTargets string) (current *Unit, second *Unit) {
		changeTarget := changeTargetTo(1)
		changeTarget.Condition = &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
			Op:  proto.APLValueCompare_OpGt,
			Lhs: &proto.APLValue{Value: &proto.APLValue_NumberTargets{NumberTargets: &proto.APLValueNumberTargets{}}},
			Rhs: constValue(minTargets),
		}}}
		request := fakeRageSimRequest()
		request.Encounter.Targets = append(request.Encounter.Targets, request.Encounter.Targets[0])
		request.Raid.Parties[0].Players[0].Rotation.PrepullActions = []*proto.APLPrepullAction{{DoAtValue: constValue("-1s"), Action: changeTarget}}

		sim := setupFakeRageSimFrom(request)
		for _, prepull := range sim.prepullActions {
			prepull.Action(sim)
		}
		return sim.Raid.Parties[0].Players[0].(*FakeRageWarrior).CurrentTarget, sim.Encounter.AllTargetUnits[1]
	}

	if current, second := runPrepull("1"); current != second {
		t.Errorf("2 targets > 1: current target is %q, want %q", current.Label, second.Label)
	}
	if current, second := runPrepull("2"); current == second {
		t.Errorf("2 targets > 2: current target is %q, want the first target", current.Label)
	}
}

// Each prepull action's condition reads the state at its own time, through a variable as written directly: the rage is
// 0 at the first of two actions and 80 at the second.
func TestPrepullConditionReadsAVariableAnew(t *testing.T) {
	overFifty := &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op:  proto.APLValueCompare_OpGt,
		Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentRage{CurrentRage: &proto.APLValueCurrentRage{}}},
		Rhs: constValue("50"),
	}}}
	for name, condition := range map[string]*proto.APLValue{
		"written directly":   overFifty,
		"through a variable": {Value: &proto.APLValue_VariableRef{VariableRef: &proto.APLValueVariableRef{Name: "over fifty"}}},
	} {
		request := fakeRageSimRequest()
		request.Encounter.Targets = append(request.Encounter.Targets, request.Encounter.Targets[0])
		rotation := request.Raid.Parties[0].Players[0].Rotation
		rotation.ValueVariables = []*proto.APLValueVariable{{Name: "over fifty", Value: overFifty}}
		for _, doAt := range []string{"-3s", "-1s"} {
			changeTarget := changeTargetTo(1)
			changeTarget.Condition = condition
			rotation.PrepullActions = append(rotation.PrepullActions, &proto.APLPrepullAction{DoAtValue: constValue(doAt), Action: changeTarget})
		}
		sim := setupFakeRageSimFrom(request)
		fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
		second := sim.Encounter.AllTargetUnits[1]

		sim.prepullActions[0].Action(sim)
		if fw.CurrentTarget == second {
			t.Errorf("%s: the first action ran at 0 rage", name)
		}
		fw.currentRage = 80
		sim.prepullActions[1].Action(sim)
		if fw.CurrentTarget != second {
			t.Errorf("%s: the second action did not run at 80 rage", name)
		}
	}
}
