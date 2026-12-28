package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/stats"
)

func (shaman *Shaman) ApplyRestorationTalents() {
	shaman.applyNaturesGuidance()
	shaman.applyNaturesSwiftness()
	shaman.applyRestorativeTotems()
	shaman.applyTidalMastery()
	shaman.applyTotemicFocus()
}

func (shaman *Shaman) applyNaturesGuidance() {
	if shaman.Talents.NaturesGuidance == 0 {
		return
	}
	value := 1.0 * float64(shaman.Talents.NaturesGuidance)
	core.MakePermanent(shaman.RegisterAura(core.Aura{
		Label:      "Nature's Guidance",
		BuildPhase: core.CharacterBuildPhaseTalents,
		ActionID:   core.ActionID{SpellID: 16198},
	}).AttachStatsBuff(stats.Stats{
		stats.SpellHitPercent:    value,
		stats.PhysicalHitPercent: value,
	}))
}

func (shaman *Shaman) applyNaturesSwiftness() {
	if !shaman.Talents.NaturesSwiftness {
		return
	}
	var nsSpell *core.Spell
	nsAura := shaman.RegisterAura(core.Aura{
		ActionID: core.ActionID{SpellID: 16188},
		Label:    "Nature's Swiftness",
		Duration: core.NeverExpires,
		OnExpire: func(aura *core.Aura, sim *core.Simulation) {
			// 16188 has Cooldown On Event: its cooldown starts when the aura ends.
			nsSpell.CD.Use(sim)
		},
		OnCastComplete: func(aura *core.Aura, sim *core.Simulation, spell *core.Spell) {
			if !spell.Matches(SpellMaskChainLightning | SpellMaskLightningBolt) {
				return
			}
			aura.Deactivate(sim)
		},
	}).AttachSpellMod(core.SpellModConfig{
		Kind:       core.SpellMod_CastTime_Pct,
		FloatValue: -100,
		ClassMask:  SpellMaskChainLightning | SpellMaskLightningBolt,
	})

	nsSpell = shaman.RegisterSpell(core.SpellConfig{
		ActionID:    core.ActionID{SpellID: 16188},
		SpellSchool: core.SpellSchoolPhysical,
		DefenseType: core.DefenseTypeMagic,
		Flags:       core.SpellFlagAPL | core.SpellFlagNoOnCastComplete | SpellFlagInstant,
		Cast: core.CastConfig{
			CD: core.Cooldown{
				Timer:    shaman.NewTimer(),
				Duration: time.Second * 180,
			},
		},
		ExtraCastCondition: func(sim *core.Simulation, target *core.Unit) bool {
			return !nsAura.IsActive()
		},
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			nsAura.Activate(sim)
		},
	})
}

func (shaman *Shaman) applyRestorativeTotems() {
	if shaman.Talents.RestorativeTotems == 0 {
		return
	}
	// In totems.go
}

func (shaman *Shaman) applyTidalMastery() {
	if shaman.Talents.TidalMastery == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_BonusCrit_Percent,
		FloatValue: spellData.TidalMastery.ValueAt(shaman.Talents.TidalMastery),
		ClassMask:  SpellMaskChainLightning | SpellMaskLightningBolt | SpellMaskLightningShield | SpellMaskOverload,
	})
}

func (shaman *Shaman) applyTotemicFocus() {
	if shaman.Talents.TotemicFocus == 0 {
		return
	}
	shaman.AddStaticMod(core.SpellModConfig{
		Kind:       core.SpellMod_PowerCost_Pct_Add,
		FloatValue: -0.05 * float64(shaman.Talents.TotemicFocus),
		ClassMask:  SpellMaskTotem,
	})
}
