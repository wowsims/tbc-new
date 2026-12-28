package mage

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// The cast of an armor, which ends the one that is up.
func (mage *Mage) registerArmorSpell(armor *core.Aura, school core.SpellSchool, classSpellMask int64, manaCost int32) {
	armor.NewExclusiveEffect("MageArmors", true, core.ExclusiveEffect{})

	mage.RegisterSpell(core.SpellConfig{
		ActionID:       armor.ActionID,
		SpellSchool:    school,
		DefenseType:    core.DefenseTypeMagic,
		Flags:          core.SpellFlagAPL | core.SpellFlagHelpful,
		ClassSpellMask: classSpellMask,
		ManaCost: core.ManaCostOptions{
			FlatCost: manaCost,
		},

		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: core.GCDDefault,
			},
		},
		ExtraCastCondition: func(_ *core.Simulation, _ *core.Unit) bool {
			return !armor.IsActive()
		},

		ApplyEffects: armor.ActivateOnCast,
	})
}

func (mage *Mage) registerArmorSpells() {
	moltenArmor := mage.RegisterAura(core.Aura{
		Label:    "Molten Armor",
		ActionID: core.ActionID{SpellID: 30482},
		Duration: time.Minute * 30,
	}).AttachStatBuff(stats.SpellCritPercent, 3)

	mage.registerArmorSpell(moltenArmor, core.SpellSchoolFire, MageSpellMoltenArmor, 630)

	mageArmor := mage.RegisterAura(core.Aura{
		ActionID: core.ActionID{SpellID: 27125},
		Label:    "Mage Armor",
		Duration: time.Minute * 30,
		OnGain: func(aura *core.Aura, sim *core.Simulation) {
			mage.PseudoStats.SpiritRegenRateCasting += .3
			mage.UpdateManaRegenRates(sim)
		},
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			mage.PseudoStats.SpiritRegenRateCasting -= .3
			mage.UpdateManaRegenRates(sim)
		},
	})

	mage.registerArmorSpell(mageArmor, core.SpellSchoolArcane, MageSpellMageArmor, 575)

	//Frost armor/IceArmor gives no benefit to dps, merely armor and slow on hit
	iceArmor := mage.RegisterAura(core.Aura{
		ActionID: core.ActionID{SpellID: 27124},
		Label:    "Frost Armor",
		Duration: time.Minute * 30,
	})

	mage.registerArmorSpell(iceArmor, core.SpellSchoolFrost, MageSpellFrostArmor, 630)

	if mage.Options.DefaultMageArmor != proto.MageArmor_MageArmorNone {
		var defaultArmor *core.Aura
		switch mage.Options.DefaultMageArmor {
		case proto.MageArmor_MageArmorFrostArmor:
			defaultArmor = iceArmor
		case proto.MageArmor_MageArmorMageArmor:
			defaultArmor = mageArmor
		case proto.MageArmor_MageArmorMoltenArmor:
			defaultArmor = moltenArmor
		}

		core.MakePermanent(defaultArmor)
		defaultArmor.BuildPhase = core.CharacterBuildPhaseBuffs
	}
}
