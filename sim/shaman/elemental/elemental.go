package elemental

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/shaman"
)

func RegisterElementalShaman() {
	core.RegisterAgentFactory(
		proto.Player_ElementalShaman{},
		proto.Spec_SpecElementalShaman,
		func(character *core.Character, options *proto.Player, _ *proto.Raid) core.Agent {
			return NewElementalShaman(character, options)
		},
	)
}

func NewElementalShaman(character *core.Character, options *proto.Player) *ElementalShaman {
	eleOptions := options.GetElementalShaman().Options

	selfBuffs := shaman.SelfBuffs{
		ShieldProcrate: eleOptions.ClassOptions.ShieldProcrate,
		ImbueMH:        eleOptions.ClassOptions.ImbueMh,
		ImbueOH:        proto.ShamanImbue_NoImbue,
		ImbueMHSwap:    eleOptions.ClassOptions.ImbueMhSwap,
		ImbueOHSwap:    proto.ShamanImbue_NoImbue,
	}

	ele := &ElementalShaman{
		Shaman: shaman.NewShaman(character, options.TalentsString, selfBuffs),
	}

	//Some spells use weapon damage (Unleash Wind, ...)
	ele.EnableAutoAttacks(ele, core.AutoAttackOptions{
		MainHand:       ele.WeaponFromMainHand(),
		AutoSwingMelee: false,
	})

	return ele
}

func (eleShaman *ElementalShaman) Initialize() {
	eleShaman.Shaman.Initialize()

	// eleShaman.RegisterFlametongueImbue(eleShaman.GetImbueProcMask(proto.ShamanImbue_FlametongueWeapon))
	// eleShaman.RegisterWindfuryImbue(eleShaman.GetImbueProcMask(proto.ShamanImbue_WindfuryWeapon))
}

type ElementalShaman struct {
	*shaman.Shaman
}
