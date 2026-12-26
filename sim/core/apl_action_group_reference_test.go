package core

import (
	"fmt"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A group referenced from a prepull action, a priority list entry, a sequence in the priority list and a sequence
// in another group resolves at every reference, each to a copy of its own.
func TestGroupReferencedFromPrepullAndSequencesResolvesEverywhere(t *testing.T) {
	const spellID = 910107
	refTo := func(name string) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: name}}}
	}
	sequenceOf := func(name string, actions ...*proto.APLAction) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Name: name, Actions: actions}}}
	}
	cast := &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{SpellId: ActionID{SpellID: spellID}.ToProto()}}}
	items := func(actions ...*proto.APLAction) []*proto.APLListItem {
		return MapSlice(actions, func(action *proto.APLAction) *proto.APLListItem { return &proto.APLListItem{Action: action} })
	}
	config := &proto.APLRotation{
		Type: proto.APLRotation_TypeAPL,
		PrepullActions: []*proto.APLPrepullAction{
			{Action: refTo("shared"), DoAtValue: constValue("-1s")},
		},
		PriorityList: items(
			refTo("opener"),
			sequenceOf("in priority", cast, refTo("shared")),
			refTo("shared"),
		),
		Groups: []*proto.APLGroup{
			{Name: "shared", Actions: items(cast)},
			{Name: "opener", Actions: items(sequenceOf("in opener", cast, refTo("shared")))},
		},
	}

	sim := setupFakeRageSimFrom(fakeRageSimRequest())
	fw := sim.Raid.Parties[0].Players[0].(*FakeRageWarrior)
	sim.Environment.State = Constructed
	fw.RegisterSpell(SpellConfig{
		SpellID: spellID,
		Flags:   SpellFlagAPL,
		Cast:    CastConfig{DefaultCast: Cast{GCD: GCDDefault}},
	})
	rot := fw.newAPLRotation(config)

	var validations [][]*proto.APLValidation
	validations = append(validations, rot.prepullValidations...)
	validations = append(validations, rot.priorityListValidations...)
	for _, group := range rot.groupListValidations {
		validations = append(validations, group...)
	}
	for _, entry := range validations {
		for _, validation := range entry {
			if validation.LogLevel == proto.LogLevel_Error {
				t.Errorf("rotation logged an error: %s", validation.Validation)
			}
		}
	}

	var references []*APLActionGroupReference
	for _, entry := range rot.allPrepullActions() {
		for _, action := range entry.GetAllActions() {
			if reference, ok := action.impl.(*APLActionGroupReference); ok {
				references = append(references, reference)
			}
		}
	}
	for _, action := range rot.allAPLActions() {
		if reference, ok := action.impl.(*APLActionGroupReference); ok {
			references = append(references, reference)
		}
	}

	copies := map[*APLGroup]bool{}
	resolved := 0
	for _, reference := range references {
		if reference.groupName != "shared" || copies[reference.group] {
			continue
		}
		if reference.group == nil {
			t.Fatalf("a reference to %q did not resolve", reference.groupName)
		}
		copies[reference.group] = true
		resolved++
	}
	if resolved != 4 {
		t.Errorf("%d references to the shared group resolved to a copy of their own, want 4", resolved)
	}
}

// A reference to a group it sits in, itself or inside a sequence, or through another group, is not found. The rotation
// still builds, whether or not the priority list references the group.
func TestGroupReferencingItselfIsNotFound(t *testing.T) {
	refTo := func(name string) *proto.APLAction {
		return &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: name}}}
	}
	group := func(name string, action *proto.APLAction) *proto.APLGroup {
		return &proto.APLGroup{Name: name, Actions: []*proto.APLListItem{{Action: action}}}
	}
	inSequence := &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Name: "s", Actions: []*proto.APLAction{refTo("g")}}}}

	for _, tc := range []struct {
		name   string
		groups []*proto.APLGroup
	}{
		{"directly", []*proto.APLGroup{group("g", refTo("g"))}},
		{"inside a sequence", []*proto.APLGroup{group("g", inSequence)}},
		{"through another group", []*proto.APLGroup{group("g", refTo("h")), group("h", refTo("g"))}},
	} {
		for _, listed := range []bool{true, false} {
			t.Run(fmt.Sprintf("%s, listed %v", tc.name, listed), func(t *testing.T) {
				request := fakeRageSimRequest()
				rotation := &proto.APLRotation{Type: proto.APLRotation_TypeAPL, Groups: tc.groups}
				if listed {
					rotation.PriorityList = []*proto.APLListItem{{Action: refTo("g")}}
				}
				request.Raid.Parties[0].Players[0].Rotation = rotation
				rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation

				notFound := 0
				for _, validations := range rot.groupListValidations {
					for _, row := range validations {
						for _, validation := range row {
							if strings.Contains(validation.Validation, "Group reference 'g' not found") {
								notFound++
							}
						}
					}
				}
				if notFound == 0 {
					t.Error("no row says that the reference to g is not found")
				}
				if listed && rot.priorityList[0].impl.(*APLActionGroupReference).group == nil {
					t.Error("the priority list's own reference to g is not found")
				}
			})
		}
	}
}

func holdsPlaceholder(value APLValue) bool {
	placeholders := map[string]struct{}{}
	(&APLActionGroupReference{}).scanForPlaceholders(value, placeholders)
	return len(placeholders) > 0
}

// A group only another group references is filled by that reference, so its rows warn about nothing left unfilled.
func TestNestedGroupTakesTheVariablesOfItsReference(t *testing.T) {
	refTo := func(name, variable string, value *proto.APLValue) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{
			GroupName: name, Variables: []*proto.APLValueVariable{{Name: variable, Value: value}},
		}}}}
	}
	placeholder := &proto.APLValue{Value: &proto.APLValue_VariablePlaceholder{VariablePlaceholder: &proto.APLValueVariablePlaceholder{Name: "when"}}}
	inner := changeTargetTo(0)
	inner.Condition = placeholder
	request := fakeRageSimRequest()
	request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
		Type:         proto.APLRotation_TypeAPL,
		PriorityList: []*proto.APLListItem{refTo("outer", "unused", yesNoValue())},
		Groups: []*proto.APLGroup{
			{Name: "outer", Actions: []*proto.APLListItem{refTo("inner", "when", yesNoValue())}},
			{Name: "inner", Actions: []*proto.APLListItem{{Action: inner}}},
		},
	}
	rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation

	outer := rot.priorityList[0].impl.(*APLActionGroupReference).group
	if got := outer.actions[0].impl.(*APLActionGroupReference).group; got != rot.groups[1] || len(rot.groups) != 2 {
		t.Errorf("the nested reference has a copy among %d groups, want the group itself", len(rot.groups))
	}
	if holdsPlaceholder(rot.groups[1].actions[0].condition) {
		t.Error("the nested group's condition is still its placeholder")
	}
}

// A group passes a variable it is given on to a group it references, in whatever order the groups are listed.
func TestGroupPassesItsVariableOn(t *testing.T) {
	placeholder := func(name string) *proto.APLValue {
		return &proto.APLValue{Value: &proto.APLValue_VariablePlaceholder{VariablePlaceholder: &proto.APLValueVariablePlaceholder{Name: name}}}
	}
	refTo := func(name, variable string, value *proto.APLValue) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{
			GroupName: name, Variables: []*proto.APLValueVariable{{Name: variable, Value: value}},
		}}}}
	}
	row := changeTargetTo(0)
	row.Condition = placeholder("when")
	inner := &proto.APLGroup{Name: "inner", Actions: []*proto.APLListItem{{Action: row}}}
	middle := &proto.APLGroup{Name: "middle", Actions: []*proto.APLListItem{refTo("inner", "when", placeholder("passed on"))}}
	outer := &proto.APLGroup{Name: "outer", Actions: []*proto.APLListItem{refTo("middle", "passed on", yesNoValue())}}

	for name, groups := range map[string][]*proto.APLGroup{"inner first": {inner, middle, outer}, "outer first": {outer, middle, inner}} {
		request := fakeRageSimRequest()
		request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
			Type: proto.APLRotation_TypeAPL, PriorityList: []*proto.APLListItem{refTo("outer", "unused", yesNoValue())}, Groups: groups,
		}
		rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation

		group := rot.priorityList[0].impl.(*APLActionGroupReference).group
		for range 2 {
			group = group.actions[0].impl.(*APLActionGroupReference).group
		}
		if holdsPlaceholder(group.actions[0].condition) {
			t.Errorf("%s: the innermost group's condition is still its placeholder", name)
		}
		for _, validation := range rot.priorityListValidations[0] {
			t.Errorf("%s: the priority list's row says %q", name, validation.Validation)
		}
	}
}

// Reset Sequence finds the sequence that runs when a group listed ahead of its user holds it, not one left unused.
func TestResetSequenceFindsTheSequenceOfANestedGroup(t *testing.T) {
	action := func(action *proto.APLAction) *proto.APLListItem { return &proto.APLListItem{Action: action} }
	refTo := func(name string) *proto.APLListItem {
		return action(&proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: name}}})
	}
	request := fakeRageSimRequest()
	request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
		Type: proto.APLRotation_TypeAPL,
		PriorityList: []*proto.APLListItem{
			action(&proto.APLAction{Action: &proto.APLAction_ResetSequence{ResetSequence: &proto.APLActionResetSequence{SequenceName: "s"}}}),
			refTo("outer"),
		},
		Groups: []*proto.APLGroup{
			{Name: "inner", Actions: []*proto.APLListItem{action(&proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Name: "s", Actions: []*proto.APLAction{changeTargetTo(0)}}}})}},
			{Name: "outer", Actions: []*proto.APLListItem{refTo("inner")}},
		},
	}
	rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation

	inner := rot.priorityList[1].impl.(*APLActionGroupReference).group.actions[0].impl.(*APLActionGroupReference).group
	if got := rot.priorityList[0].impl.(*APLActionResetSequence).sequence; got == nil || got != inner.actions[0].impl.(*APLActionSequence) {
		t.Error("Reset Sequence holds another sequence than the one the rotation runs")
	}
}

// A group reference inside a Schedule runs its group with the variables it gives, and says so when it lacks one.
func TestScheduledGroupTakesTheVariablesOfItsReference(t *testing.T) {
	for _, given := range []string{"when", "another"} {
		row := changeTargetTo(0)
		row.Condition = &proto.APLValue{Value: &proto.APLValue_VariablePlaceholder{VariablePlaceholder: &proto.APLValueVariablePlaceholder{Name: "when"}}}
		request := fakeRageSimRequest()
		request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
			Type: proto.APLRotation_TypeAPL,
			PriorityList: []*proto.APLListItem{{Action: &proto.APLAction{Action: &proto.APLAction_Schedule{Schedule: &proto.APLActionSchedule{
				Schedule: "1s", InnerAction: &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{
					GroupName: "g", Variables: []*proto.APLValueVariable{{Name: given, Value: yesNoValue()}},
				}}},
			}}}}},
			Groups: []*proto.APLGroup{{Name: "g", Actions: []*proto.APLListItem{{Action: row}}}},
		}
		rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation

		unfilled := holdsPlaceholder(rot.groups[0].actions[0].condition)
		if fills := given == "when"; unfilled == fills || (len(rot.priorityListValidations[0]) == 0) != fills {
			t.Errorf("given %q: placeholder left %v, the row's messages are %v", given, unfilled, rot.priorityListValidations[0])
		}
	}
}

// A variable missing three groups down is reported once for each reference above it, not once for each way there.
func TestMissingVariableIsReportedOnceForEachReference(t *testing.T) {
	refTo := func(name string) []*proto.APLListItem {
		return []*proto.APLListItem{{Action: &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: name}}}}}
	}
	row := changeTargetTo(0)
	row.Condition = &proto.APLValue{Value: &proto.APLValue_VariablePlaceholder{VariablePlaceholder: &proto.APLValueVariablePlaceholder{Name: "when"}}}
	request := fakeRageSimRequest()
	request.Raid.Parties[0].Players[0].Rotation = &proto.APLRotation{
		Type:         proto.APLRotation_TypeAPL,
		PriorityList: refTo("outer"),
		Groups: []*proto.APLGroup{
			{Name: "outer", Actions: refTo("middle")}, {Name: "middle", Actions: refTo("inner")}, {Name: "inner", Actions: []*proto.APLListItem{{Action: row}}},
		},
	}
	rot := setupFakeRageSimFrom(request).Raid.Parties[0].Players[0].(*FakeRageWarrior).Rotation
	if got := len(rot.priorityListValidations[0]); got != 1 {
		t.Errorf("the priority list's row has %d messages, want 1: %v", got, rot.priorityListValidations[0])
	}
}
