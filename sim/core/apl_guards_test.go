package core

import (
	"github.com/wowsims/tbc/sim/core/proto"
)

func constValue(val string) *proto.APLValue {
	return &proto.APLValue{Value: &proto.APLValue_Const{Const: &proto.APLValueConst{Val: val}}}
}
