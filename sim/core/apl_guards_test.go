package core

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

func constValue(val string) *proto.APLValue {
	return &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: val}}}
}

// A yes/no value no constant stands in for.
func yesNoValue() *proto.APLValue {
	return &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{
		Op: proto.APLValueCompare_OpLt, Lhs: &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}}, Rhs: constValue("1s"),
	}}}
}

// A Move, a Move Duration, a Wait or a Wait Until without a value it can read is left out of the rotation with
// a warning saying why.
func TestMoveAndWaitWithoutValue(t *testing.T) {
	yesNo := yesNoValue()
	text := &proto.APLValue{Value: &proto.APLValue_VariableRef{VariableRef: &proto.APLValueVariableRef{Name: "text"}}}
	cases := []struct {
		action *proto.APLAction
		want   []string
	}{
		{&proto.APLAction{Action: &proto.APLAction_Move{Move: &proto.APLActionMove{}}}, []string{"Move needs a range"}},
		{&proto.APLAction{Action: &proto.APLAction_Move{Move: &proto.APLActionMove{RangeFromTarget: text}}}, []string{"Cannot read text as a number", "Move needs a range"}},
		{&proto.APLAction{Action: &proto.APLAction_MoveDuration{MoveDuration: &proto.APLActionMoveDuration{}}}, []string{"Move Duration needs a duration"}},
		{&proto.APLAction{Action: &proto.APLAction_MoveDuration{MoveDuration: &proto.APLActionMoveDuration{Duration: yesNo}}}, []string{"Cannot read a yes/no value as a duration", "Move Duration needs a duration"}},
		{&proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{}}}, []string{"Wait needs a duration"}},
		{&proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: yesNo}}}, []string{"Cannot read a yes/no value as a duration", "Wait needs a duration"}},
		{&proto.APLAction{Action: &proto.APLAction_WaitUntil{WaitUntil: &proto.APLActionWaitUntil{}}}, []string{"Wait Until needs a condition"}},
	}
	config := &proto.APLRotation{
		Type:           proto.APLRotation_TypeAPL,
		ValueVariables: []*proto.APLValueVariable{{Name: "text", Value: constValue("far")}},
	}
	for _, tc := range cases {
		config.PriorityList = append(config.PriorityList, &proto.APLListItem{Action: tc.action})
	}
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	rot := fa.newAPLRotation(config)

	if len(rot.priorityList) != 0 {
		t.Errorf("priority list has %d actions, want none", len(rot.priorityList))
	}
	for i, tc := range cases {
		wantWarnings(t, fmt.Sprintf("action %d", i), rot.priorityListValidations[i], tc.want...)
	}
}

// A 'Do At' that reads the encounter, here the current time, or that is not a time leaves its prepull action out
// with a warning. One that is a whole number of seconds is read as that many seconds.
func TestPrepullDoAtValues(t *testing.T) {
	currentTime := &proto.APLValue{Value: &proto.APLValue_CurrentTime{CurrentTime: &proto.APLValueCurrentTime{}}}
	minusTwo := &proto.APLValue{Value: &proto.APLValue_Math{Math: &proto.APLValueMath{Op: proto.APLValueMath_OpMul, Lhs: constValue("-1"), Rhs: constValue("2")}}}
	cases := []struct {
		doAt *proto.APLValue
		want []string
	}{
		{currentTime, []string{"cannot be read before the pull"}},
		{yesNoValue(), []string{"Cannot read a yes/no value as a duration", "'Do At' needs a time"}},
		{minusTwo, nil},
	}
	request := fakeSimRequest()
	rotation := &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
	for _, tc := range cases {
		rotation.PrepullActions = append(rotation.PrepullActions, &proto.APLPrepullAction{
			DoAtValue: tc.doAt,
			Action: &proto.APLAction{Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
				NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 0},
			}}},
		})
	}
	request.Raid.Parties[0].Players[0].Rotation = rotation
	sim := setupFakeSimFrom(request)
	rot := sim.Raid.Parties[0].Players[0].(*FakeAgent).Rotation

	for i, tc := range cases {
		wantWarnings(t, fmt.Sprintf("Do At %d", i), rot.prepullValidations[i], tc.want...)
	}
	if len(rot.prepullActions) != 1 || len(sim.prepullActions) != 1 || sim.prepullActions[0].DoAt != -2*time.Second {
		t.Errorf("%d prepull actions, want the one at -2s; the sim runs %v", len(rot.prepullActions), sim.prepullActions)
	}
}

// A group reference fills the group's placeholders in its actions' values, those of an action inside a sequence
// included, as it does in their conditions, and checks what it builds as the constructors do. A fill of a type the
// value cannot take, or one that is empty, leaves the placeholder reading zero with a warning, and a placeholder
// left unfilled is an error.
func TestGroupFillsActionValues(t *testing.T) {
	placeholder := func(name string) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_VariablePlaceholder{VariablePlaceholder: &proto.APLValueVariablePlaceholder{Name: name}}}
	}
	reference := func(group string, variables ...*proto.APLValueVariable) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: group, Variables: variables}}}}
	}
	move := func(moveRange *proto.APLValue) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_Move{Move: &proto.APLActionMove{RangeFromTarget: moveRange}}}}
	}
	moveDuration := func(duration *proto.APLValue) *proto.APLAction {
		return &proto.APLAction{Condition: placeholder("when"), Action: &proto.APLAction_MoveDuration{MoveDuration: &proto.APLActionMoveDuration{Duration: duration}}}
	}
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	rot := fa.newAPLRotation(&proto.APLRotation{
		Type: proto.APLRotation_TypeAPL,
		PriorityList: []*proto.APLListItem{
			reference("filled",
				&proto.APLValueVariable{Name: "time", Value: constValue("2s")},
				&proto.APLValueVariable{Name: "range", Value: constValue("7")},
				&proto.APLValueVariable{Name: "far", Value: constValue("3s")},
				&proto.APLValueVariable{Name: "when", Value: constValue("true")},
				&proto.APLValueVariable{Name: "yesNo", Value: yesNoValue()},
				&proto.APLValueVariable{Name: "blank", Value: &proto.APLValue{}},
			),
			reference("unfilled"),
		},
		Groups: []*proto.APLGroup{
			{
				Name: "filled",
				Actions: []*proto.APLListItem{
					{Action: &proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: placeholder("time")}}}},
					move(placeholder("range")),
					move(placeholder("far")),
					{Action: &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Name: "walk", Actions: []*proto.APLAction{moveDuration(placeholder("time"))}}}}},
					{Action: moveDuration(placeholder("yesNo"))},
					{Action: &proto.APLAction{
						Condition: &proto.APLValue{Value: &proto.APLValue_Cmp{Cmp: &proto.APLValueCompare{Op: proto.APLValueCompare_OpGt, Lhs: placeholder("blank"), Rhs: constValue("1")}}},
						Action:    &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: placeholder("blank")}},
					}},
					{Action: &proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: &proto.APLValue{Value: &proto.APLValue_Max{Max: &proto.APLValueMax{
						Vals: []*proto.APLValue{placeholder("time"), {Value: &proto.APLValue_NumberTargets{NumberTargets: &proto.APLValueNumberTargets{}}}},
					}}}}}}},
					{Action: &proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: &proto.APLValue{Value: &proto.APLValue_Math{Math: &proto.APLValueMath{
						Op: proto.APLValueMath_OpMul, Lhs: placeholder("time"), Rhs: placeholder("time"),
					}}}}}}},
					{Action: &proto.APLAction{Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: &proto.APLValue{Value: &proto.APLValue_Math{Math: &proto.APLValueMath{
						Op: proto.APLValueMath_OpMul, Lhs: placeholder("blank"), Rhs: constValue("2s"),
					}}}}}}},
				},
			},
			{Name: "unfilled", Actions: []*proto.APLListItem{move(placeholder("missing"))}},
		},
	})

	group := rot.groups[0].actions
	inSequence := group[3].impl.(*APLActionSequence).subactions[0]
	for _, tc := range []struct {
		name      string
		got, want any
	}{
		{"Wait", group[0].impl.(*APLActionWait).duration.GetDuration(sim), 2 * time.Second},
		{"Move", group[1].impl.(*APLActionMove).moveRange.GetFloat(sim), 7.0},
		{"Move on a duration", group[2].impl.(*APLActionMove).moveRange.GetFloat(sim), 3.0},
		{"Move Duration in a sequence", inSequence.impl.(*APLActionMoveDuration).moveDuration.GetDuration(sim), 2 * time.Second},
		{"its condition", inSequence.condition.GetBool(sim), true},
		{"Move Duration of a yes/no", group[4].impl.(*APLActionMoveDuration).moveDuration.GetDuration(sim), time.Duration(0)},
		{"Wait on an empty variable", group[5].impl.(*APLActionWait).duration.GetDuration(sim), time.Duration(0)},
		{"a comparison of it", group[5].condition.GetBool(sim), false},
		{"Wait on the longer of a duration and a count", group[6].impl.(*APLActionWait).duration.GetDuration(sim), 2 * time.Second},
		{"Wait on a duration times a duration", group[7].impl.(*APLActionWait).duration.GetDuration(sim), time.Duration(0)},
		{"Wait on an empty variable times a duration", group[8].impl.(*APLActionWait).duration.GetDuration(sim), time.Duration(0)},
	} {
		if tc.got != tc.want {
			t.Errorf("%s reads %v, want %v", tc.name, tc.got, tc.want)
		}
	}

	wantWarnings(t, "the filled reference", rot.priorityListValidations[0], "Cannot read a yes/no value as a duration", "variable 'blank'", "variable 'blank'", "Duration * Duration", "variable 'blank'")
	if validations := rot.priorityListValidations[1]; len(validations) != 1 || validations[0].LogLevel != proto.LogLevel_Error || !strings.Contains(validations[0].Validation, "placeholder 'missing'") {
		t.Errorf("the unfilled reference: validations = %v, want the error naming 'missing'", validations)
	}
}

// A placeholder in Aura Should Refresh's overlap is filled like one in any other value.
func TestGroupFillsAuraShouldRefreshOverlap(t *testing.T) {
	sim := SetupFakeSim()
	rot := &APLRotation{unit: &sim.Raid.Parties[0].Players[0].GetCharacter().Unit}
	overlap := rot.coerceTo(&APLValueVariablePlaceholder{name: "time"}, proto.APLValueType_ValueTypeDuration)
	filled := (&APLActionGroupReference{}).replacePlaceholders(&APLValueAuraShouldRefresh{maxOverlap: overlap}, map[string]*proto.APLValue{"time": constValue("2s")}, rot)
	if got := filled.(*APLValueAuraShouldRefresh).maxOverlap.GetDuration(nil); got != 2*time.Second {
		t.Errorf("the overlap reads %v, want 2s", got)
	}
}

// An unresolvable condition warns that the action runs as if it had none, and an And warns of a dropped branch
// unless a constant false branch decides it anyway.
func TestUnresolvedConditionWarns(t *testing.T) {
	unknownAura := &proto.APLValue{Value: &proto.APLValue_AuraIsActive{AuraIsActive: &proto.APLValueAuraIsActive{AuraId: ActionID{SpellID: 999999}.ToProto()}}}
	falseValue := constValue("false")
	wait := func(condition *proto.APLValue) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Condition: condition, Action: &proto.APLAction_Wait{Wait: &proto.APLActionWait{Duration: constValue("1s")}}}}
	}
	and := func(vals ...*proto.APLValue) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_And{And: &proto.APLValueAnd{Vals: vals}}}
	}
	sim := SetupFakeSim()
	fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
	rot := fa.newAPLRotation(&proto.APLRotation{
		Type: proto.APLRotation_TypeAPL,
		PriorityList: []*proto.APLListItem{
			wait(unknownAura),
			wait(and(unknownAura, yesNoValue())),
			wait(and(falseValue, unknownAura)),
		},
	})

	hasWarning := func(validations []*proto.APLValidation, text string) bool {
		for _, validation := range validations {
			if validation.LogLevel == proto.LogLevel_Warning && strings.Contains(validation.Validation, text) {
				return true
			}
		}
		return false
	}
	if !hasWarning(rot.priorityListValidations[0], "treated as always true") {
		t.Errorf("an unknown aura condition: validations = %v, want the always true warning", rot.priorityListValidations[0])
	}
	if !hasWarning(rot.priorityListValidations[1], "'And' check could not be resolved") {
		t.Errorf("an And with an unknown aura: validations = %v, want the dropped branch warning", rot.priorityListValidations[1])
	}
	if hasWarning(rot.priorityListValidations[2], "'And' check could not be resolved") {
		t.Errorf("an And a constant false decides: validations = %v, want no dropped branch warning", rot.priorityListValidations[2])
	}
}

// A rotation saved with a removed Is Execute Phase band (25%, 45%, 90%) loads it as Unknown or as the band's old
// number. The check reads false with a warning: a row gated on it, alone or inside an 'And', is left out, so an
// opener gated on the 90% band never runs instead of running all fight. 'Not' of it reads true: the band no longer
// exists, and above 90% health was the opener, so 'not above 90%' held for nearly the whole fight anyway.
func TestIsExecutePhaseRemovedBandReadsFalse(t *testing.T) {
	removed := func(threshold proto.APLValueIsExecutePhase_ExecutePhaseThreshold) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_IsExecutePhase{IsExecutePhase: &proto.APLValueIsExecutePhase{Threshold: threshold}}}
	}
	row := func(condition *proto.APLValue) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Condition: condition, Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
			NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 0},
		}}}}
	}
	conditions := []*proto.APLValue{
		removed(5),
		removed(proto.APLValueIsExecutePhase_Unknown),
		{Value: &proto.APLValue_And{And: &proto.APLValueAnd{Vals: []*proto.APLValue{removed(proto.APLValueIsExecutePhase_Unknown), yesNoValue()}}}},
		{Value: &proto.APLValue_Not{Not: &proto.APLValueNot{Val: removed(4)}}},
	}
	config := &proto.APLRotation{Type: proto.APLRotation_TypeAPL}
	for _, condition := range conditions {
		config.PriorityList = append(config.PriorityList, row(condition))
	}
	sim := SetupFakeSim()
	rot := sim.Raid.Parties[0].Players[0].(*FakeAgent).newAPLRotation(config)

	for i := range conditions {
		wantWarnings(t, fmt.Sprintf("row %d", i), rot.priorityListValidations[i], "the 25%, 45% and 90% bands were removed")
	}
	if len(rot.priorityList) != 1 || rot.priorityListIdxMap[0] != 3 || rot.priorityList[0].condition != nil {
		t.Errorf("the rotation runs rows %v, want only the 'Not' row and with no condition", rot.priorityListIdxMap)
	}
}
