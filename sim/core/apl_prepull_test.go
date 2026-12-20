package core

import (
	"testing"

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
