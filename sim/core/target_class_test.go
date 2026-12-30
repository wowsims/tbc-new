package core

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A target saved without a class has no mana.
func TestOnlyAPaladinClassTargetHasMana(t *testing.T) {
	for class, want := range map[proto.Class]bool{
		proto.Class_ClassUnknown: false,
		proto.Class_ClassWarrior: false,
		proto.Class_ClassPaladin: true,
	} {
		if got := NewTarget(&proto.Target{UnitClass: class}, 0).CreatureMana; got != want {
			t.Errorf("a target of class %v has mana: %v, want %v", class, got, want)
		}
	}
}
