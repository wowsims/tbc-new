package warlock

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// felArmorHealingMultiplier is the SelfHealingMultiplier Fel Armor grants. Demonic Aegis
// scales the +20% healing bonus (to +26% at 3/3), not the whole multiplier.
func felArmorHealingMultiplier(demonicAegisMultiplier float64) float64 {
	return 1 + 0.2*demonicAegisMultiplier
}

func (warlock *Warlock) registerArmors() {

	felArmorBonus := 100.0
	felArmorHealingBonus := felArmorHealingMultiplier(1)

	demonArmorBonus := 660.0
	demonArmorSRBonus := 18.0

	if warlock.Talents.DemonicAegis > 0 {
		bonusMultiplier := spellData.DemonicAegis.MultiplierAt(warlock.Talents.DemonicAegis)

		felArmorBonus *= bonusMultiplier
		felArmorHealingBonus = felArmorHealingMultiplier(bonusMultiplier)

		demonArmorBonus *= bonusMultiplier
		demonArmorSRBonus *= bonusMultiplier
	}

	warlock.FelArmor = warlock.RegisterAura(core.Aura{
		Label:    "Fel Armor",
		ActionID: core.ActionID{SpellID: 28176},
		Duration: time.Minute * 30,
	}).AttachMultiplicativePseudoStatBuff(&warlock.PseudoStats.SelfHealingMultiplier, felArmorHealingBonus).AttachStatBuff(stats.SpellDamage, felArmorBonus)

	warlock.DemonArmor = warlock.RegisterAura(core.Aura{
		Label:    "Demon Armor",
		ActionID: core.ActionID{SpellID: 27260},
		Duration: time.Minute * 30,
	}).AttachStatBuff(stats.Armor, demonArmorBonus).AttachStatBuff(stats.ShadowResistance, demonArmorSRBonus)

	// Armor selection
	switch warlock.Options.Armor {

	case proto.WarlockOptions_FelArmor:
		core.MakePermanent(warlock.FelArmor)

	case proto.WarlockOptions_DemonArmor:
		core.MakePermanent(warlock.DemonArmor)
	}

}
