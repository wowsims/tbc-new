package mage

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

func (mage *Mage) registerArcanePowerSpell() {
	if !mage.Talents.ArcanePower {
		return
	}

	// The row names the same spells for the cost as Clearcasting's.
	arcanePowerCostMod := mage.AddDynamicMod(core.SpellModConfig{
		ClassMask:  MageSpellsAllDamaging,
		FloatValue: .3,
		Kind:       core.SpellMod_PowerCost_Pct_Add,
	})

	arcanePowerDmgMod := mage.AddDynamicMod(core.SpellModConfig{
		ClassMask:  MageSpellsAll,
		FloatValue: .3,
		Kind:       core.SpellMod_DamageDone_Flat,
	})

	mage.ArcanePowerAura = mage.RegisterAura(core.Aura{
		Label:    "Arcane Power",
		ActionID: core.ActionID{SpellID: 12042},
		Duration: time.Second * 15,
	})

	mage.ArcanePowerAura.NewExclusiveEffect("ManaCost", true, core.ExclusiveEffect{
		Priority: 10,
		OnGain: func(_ *core.ExclusiveEffect, sim *core.Simulation) {
			arcanePowerCostMod.Activate()
			arcanePowerDmgMod.Activate()
		},
		OnExpire: func(_ *core.ExclusiveEffect, sim *core.Simulation) {
			arcanePowerCostMod.Deactivate()
			arcanePowerDmgMod.Deactivate()
		},
	})

	arcanePowerSpell := mage.registerSelfBuffCooldown(mage.ArcanePowerAura, MageSpellArcanePower, core.SpellFlagNone, 0)

	mage.AddMajorCooldown(core.MajorCooldown{
		Spell: arcanePowerSpell,
		Type:  core.CooldownTypeDPS,
	})
}
