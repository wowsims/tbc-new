package core

import (
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A cast whose range is shorter than the distance the character starts at warns, unless something in
// the rotation moves the character closer.
func TestCastOutOfReachWarns(t *testing.T) {
	const nova, charge, drain = 910101, 910102, 910103
	spellID := func(id int32) *proto.ActionID { return &proto.ActionID{RawId: &proto.ActionID_SpellId{SpellId: id}} }
	cast := func(id int32) *proto.APLListItem {
		return &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_CastSpell{CastSpell: &proto.APLActionCastSpell{SpellId: spellID(id)}}}}
	}
	channel := &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_ChannelSpell{ChannelSpell: &proto.APLActionChannelSpell{SpellId: spellID(drain), InterruptIf: constValue("true")}}}}
	sequence := &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Actions: []*proto.APLAction{cast(nova).Action}}}}}
	move := &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_Move{Move: &proto.APLActionMove{RangeFromTarget: constValue("5")}}}}

	groupName := "reach"
	groupRef := &proto.APLAction{Action: &proto.APLAction_GroupReference{GroupReference: &proto.APLActionGroupReference{GroupName: groupName}}}
	groupedSequence := &proto.APLListItem{Action: &proto.APLAction{Action: &proto.APLAction_Sequence{Sequence: &proto.APLActionSequence{Actions: []*proto.APLAction{groupRef}}}}}
	group := &proto.APLGroup{Name: groupName, Actions: []*proto.APLListItem{cast(nova)}}

	for _, tc := range []struct {
		name        string
		first       *proto.APLListItem
		start       float64
		chargeRange [2]float64 // the charge's min and max range; zero means the 0 to 10 yd of every other spell
		extra       []*proto.APLListItem
		groups      []*proto.APLGroup
		warnings    int
	}{
		{"from 20 yd", cast(nova), 20, [2]float64{}, nil, nil, 1},
		{"from 5 yd", cast(nova), 5, [2]float64{}, nil, nil, 0},
		{"from 20 yd with a move", cast(nova), 20, [2]float64{}, []*proto.APLListItem{move}, nil, 0},
		{"from 20 yd with a cast that moves to the target", cast(nova), 20, [2]float64{8, 25}, []*proto.APLListItem{cast(charge)}, nil, 0},
		{"from 30 yd with a charge that reaches 25 yd", cast(nova), 30, [2]float64{8, 25}, []*proto.APLListItem{cast(charge)}, nil, 1},
		{"from 15 yd with a charge that reaches 8 to 25 yd", cast(nova), 15, [2]float64{8, 25}, []*proto.APLListItem{cast(charge)}, nil, 0},
		{"from 20 yd in a channel", channel, 20, [2]float64{}, nil, nil, 1},
		{"from 20 yd in a sequence", sequence, 20, [2]float64{}, nil, nil, 1},
		{"from 20 yd in a group referenced from a sequence", groupedSequence, 20, [2]float64{}, nil, []*proto.APLGroup{group}, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sim := SetupFakeSim()
			fa := sim.Raid.Parties[0].Players[0].(*FakeAgent)
			sim.Environment.State = Constructed
			for _, s := range []struct {
				id    int32
				flags SpellFlag
			}{{nova, SpellFlagAPL}, {charge, SpellFlagAPL | SpellFlagMovesToTarget}, {drain, SpellFlagAPL | SpellFlagChanneled}} {
				minRange, maxRange := 0.0, 10.0
				if s.id == charge && tc.chargeRange[1] != 0 {
					minRange, maxRange = tc.chargeRange[0], tc.chargeRange[1]
				}
				fa.RegisterSpell(SpellConfig{
					SpellID:      s.id,
					Flags:        s.flags,
					MinRange:     minRange,
					MaxRange:     maxRange,
					ApplyEffects: func(*Simulation, *Unit, *Spell) {},
				})
			}
			sim.Environment.State = Finalized
			fa.StartDistanceFromTarget = tc.start

			rot := fa.newAPLRotation(&proto.APLRotation{
				Type:         proto.APLRotation_TypeAPL,
				Groups:       tc.groups,
				PriorityList: append([]*proto.APLListItem{tc.first}, tc.extra...),
			})
			stats := rot.getStats()
			validations := stats.PriorityList[0].Validations
			for _, group := range stats.Groups {
				for _, action := range group.Actions {
					validations = append(validations, action.Validations...)
				}
			}
			warnings := 0
			for _, v := range validations {
				if v.LogLevel == proto.LogLevel_Warning && strings.Contains(v.Validation, "never cast") {
					warnings++
				}
			}
			if warnings != tc.warnings {
				t.Errorf("warnings = %d, want %d: %v", warnings, tc.warnings, validations)
			}
		})
	}
}
