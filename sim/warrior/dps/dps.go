package dps

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/warrior"
)

func RegisterDpsWarrior() {
	core.RegisterAgentFactory(
		proto.Player_DpsWarrior{},
		proto.Spec_SpecDpsWarrior,
		func(character *core.Character, options *proto.Player, _ *proto.Raid) core.Agent {
			return NewDpsWarrior(character, options)
		},
	)
}

type DpsWarrior struct {
	*warrior.Warrior

	Options *proto.DpsWarrior_Options

	BloodsurgeAura  *core.Aura
	MeatCleaverAura *core.Aura
}

func NewDpsWarrior(character *core.Character, options *proto.Player) *DpsWarrior {
	dpsOptions := options.GetDpsWarrior().Options

	war := &DpsWarrior{
		Warrior: warrior.NewWarrior(character, dpsOptions.ClassOptions, options.TalentsString),
		Options: dpsOptions,
	}

	return war
}
