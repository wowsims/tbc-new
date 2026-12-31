package mage

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
)

func (mage *Mage) registerIcyVeinsSpell() {
	if !mage.Talents.IcyVeins {
		return
	}

	mage.IcyVeinsAura = mage.RegisterAura(core.Aura{
		Label:    "Icy Veins",
		ActionID: core.ActionID{SpellID: 12472},
		Duration: time.Second * 20,
	}).AttachMultiplyCastSpeed(1.2)

	mage.IcyVeins = mage.registerSelfBuffCooldown(mage.IcyVeinsAura, MageSpellIcyVeins, core.SpellFlagNone, 3)

	mage.AddMajorCooldown(core.MajorCooldown{
		Spell: mage.IcyVeins,
		Type:  core.CooldownTypeDPS,
		ShouldActivate: func(sim *core.Simulation, character *core.Character) bool {
			if mage.IcyVeinsAura.IsActive() {
				return false
			}

			return true
		},
	})

}
