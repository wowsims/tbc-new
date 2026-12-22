package dbc

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

func TestBindTypeOfKeepsTheBindingsTheProtoNames(t *testing.T) {
	for bonding, want := range map[int]proto.BindType{
		-1:                proto.BindType_BindTypeNone,
		BIND_NONE:         proto.BindType_BindTypeNone,
		BIND_ON_ACQUIRE:   proto.BindType_BindTypeOnPickup,
		BIND_ON_EQUIP:     proto.BindType_BindTypeOnEquip,
		BIND_ON_USE:       proto.BindType_BindTypeOnUse,
		BIND_QUEST:        proto.BindType_BindTypeQuest,
		BIND_UNUSED_1:     proto.BindType_BindTypeNone,
		BIND_BNET_ACCOUNT: proto.BindType_BindTypeNone,
	} {
		if got := bindTypeOf(bonding); got != want {
			t.Errorf("bonding %d = %v, want %v", bonding, got, want)
		}
	}
}
