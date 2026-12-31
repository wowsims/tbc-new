package healer

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/priest"
)

func RegisterHealerPriest() {
	core.RegisterAgentFactory(
		proto.Player_HealerPriest{},
		proto.Spec_SpecHealerPriest,
		func(character *core.Character, options *proto.Player, _ *proto.Raid) core.Agent {
			return NewHealerPriest(character, options)
		},
	)
}

// Gear planner only: no healing spells are implemented, so the agent exists to compute stats.
func NewHealerPriest(character *core.Character, options *proto.Player) *HealerPriest {
	selfBuffs := priest.SelfBuffs{
		UseShadowfiend: true,
		Armor:          options.GetHealerPriest().GetOptions().GetClassOptions().GetArmor(),
	}

	return &HealerPriest{
		Priest: priest.New(character, selfBuffs, options.TalentsString),
	}
}

type HealerPriest struct {
	*priest.Priest
}
