package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var windfuryTotemRank = spellData.WindfuryTotem.BySpellID(25587)
var strengthOfEarthTotemRank = spellData.StrengthOfEarthTotem.BySpellID(25528)
var graceOfAirTotemRank = spellData.GraceOfAirTotem.BySpellID(25359)
var wrathOfAirTotemRank = spellData.WrathOfAirTotem.BySpellID(3738)
var manaSpringTotemRank = spellData.ManaSpringTotem.BySpellID(25570)

func (shaman *Shaman) newTotemSpellConfig(flatCost int32, spellID int32, spellMask int64, gcd time.Duration) core.SpellConfig {
	return core.SpellConfig{
		SpellID:        spellID,
		DefenseType:    core.DefenseTypeMagic,
		Flags:          core.SpellFlagAPL | SpellFlagInstant,
		ClassSpellMask: spellMask,

		ManaCost: core.ManaCostOptions{
			FlatCost: flatCost,
		},
		Cast: core.CastConfig{
			DefaultCast: core.Cast{
				GCD: gcd,
			},
		},
	}
}

// The cast that drops a totem with a buff for the shaman: it ends the one standing in its slot.
func (shaman *Shaman) dropTotem(slot int, buff *core.Aura) core.ApplySpellResults {
	return func(sim *core.Simulation, _ *core.Unit, _ *core.Spell) {
		if standing := shaman.totemAuras[slot]; standing != nil {
			standing.Deactivate(sim)
		}
		shaman.TotemExpirations[slot] = sim.CurrentTime + buff.Duration
		shaman.totemAuras[slot] = buff
		buff.Activate(sim)
	}
}

func (shaman *Shaman) registerWindfuryTotemSpell() {
	duration := time.Second * 120
	value := 445 * (1 + 0.15*float64(shaman.Talents.ImprovedWeaponTotems))

	wfProcAura := shaman.NewTemporaryStatsAura("Windfury Totem Proc (Self)", core.ActionID{SpellID: 25584}, stats.Stats{stats.AttackPower: value}, time.Millisecond*1500)
	wfProcAura.MaxStacks = 2
	wfProcAura.AttachProcTrigger(core.ProcTrigger{
		Name:     "Windfury Attack (Self)",
		Callback: core.CallbackOnSpellHitDealt,
		ProcMask: core.ProcMaskMeleeMHAuto | core.ProcMaskMeleeOHAuto,
		// TriggerImmediately ommited for improved UI clarity (the timeline tick would be near invisible for MHAuto procs)
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			if wfProcAura.IsActive() && !spell.ProcMask.Matches(core.ProcMaskMeleeSpecial) {
				wfProcAura.RemoveStack(sim)
				if wfProcAura.GetStacks() == 0 {
					wfProcAura.Deactivate(sim)
				}
			}
		},
	})

	config := shaman.newTotemSpellConfig(windfuryTotemRank.Cost, windfuryTotemRank.SpellID, SpellMaskBasicTotem, windfuryTotemRank.GCD)

	var windfurySpell *core.Spell
	wfProcTrigger := shaman.MakeProcTriggerAura(core.ProcTrigger{
		Name:               "Windfury Totem Trigger (Self)",
		MetricsActionID:    core.ActionID{SpellID: 25580},
		IsWeaponProc:       true,
		ProcChance:         0.2,
		Duration:           core.NeverExpires,
		Outcome:            core.OutcomeLanded,
		Callback:           core.CallbackOnSpellHitDealt,
		ProcMask:           core.ProcMaskMeleeMHAuto,
		ICD:                time.Millisecond * 1500,
		TriggerImmediately: true,
		Handler: func(sim *core.Simulation, spell *core.Spell, result *core.SpellResult) {
			wfProcAura.Activate(sim)
			if spell.ProcMask == core.ProcMaskMeleeMHAuto {
				wfProcAura.SetStacks(sim, 1)
			} else {
				wfProcAura.SetStacks(sim, 2)
			}
			shaman.AutoAttacks.MaybeReplaceMHSwing(sim, windfurySpell).Cast(sim, result.Target)
		},
	})

	wfIntermediateAuraForExclusitivity := shaman.RegisterAura(core.Aura{
		Label:    "Windfury Dummy Aura (self)",
		Duration: time.Second * 10,
	})

	wfPartyWeaponBuffTrackingAura := shaman.RegisterAura(core.Aura{
		Label:    "Windfury Party Weapon Buff Tracking Aura",
		Duration: time.Second * 10,
		ActionID: core.ActionID{SpellID: 25580, Tag: 1},
	})

	wfAura := shaman.RegisterAura(core.Aura{
		Label:    "Windfury Totem (Self)",
		ActionID: config.ActionID,
		Duration: duration,
	}).ApplyOnInit(func(aura *core.Aura, sim *core.Simulation) {
		mhConfig := *shaman.AutoAttacks.MHConfig()
		mhConfig.ActionID = mhConfig.ActionID.WithTag(25584)
		windfurySpell = shaman.GetOrRegisterSpell(mhConfig)
	}).AttachPeriodicAction(core.PeriodicActionOptions{
		Period:          time.Second * 5,
		TickImmediately: true,
		Priority:        core.ActionPriorityAuto,
		OnAction: func(sim *core.Simulation) {
			wfPartyWeaponBuffTrackingAura.Activate(sim)
			wfIntermediateAuraForExclusitivity.Activate(sim)
		},
	})

	wfIntermediateAuraForExclusitivity.NewExclusiveEffect(core.WindfuryTotemCategory, false, core.ExclusiveEffect{
		Priority: value,
		OnGain: func(_ *core.ExclusiveEffect, sim *core.Simulation) {
			wfProcTrigger.Activate(sim)
		},
		OnExpire: func(_ *core.ExclusiveEffect, sim *core.Simulation) {
			wfProcTrigger.Deactivate(sim)
			wfIntermediateAuraForExclusitivity.Deactivate(sim)
		},
	})

	config.ApplyEffects = shaman.dropTotem(AirTotem, wfAura)

	shaman.RegisterItemSwapCallback([]proto.ItemSlot{proto.ItemSlot_ItemSlotMainHand}, func(sim *core.Simulation, slot proto.ItemSlot) {
		wfIntermediateAuraForExclusitivity.Deactivate(sim)
	})

	shaman.RegisterSpell(config)
}

// Keeps the value of a totem's buff, which a set raises, right for the next totem. The totem on the ground keeps its own
// until it goes.
func setTotemValue(buffAura *core.Aura, setBonusAura *core.Aura, value func() float64) {
	setValue := func(sim *core.Simulation) {
		if buffAura.IsActive() {
			return
		}
		for _, effect := range buffAura.ExclusiveEffects {
			effect.SetPriority(sim, value())
		}
	}
	setValue(nil)
	onChange := func(_ *core.Aura, sim *core.Simulation) { setValue(sim) }
	setBonusAura.ApplyOnGain(onChange).ApplyOnExpire(onChange)
	buffAura.ApplyOnExpire(onChange)
}

func (shaman *Shaman) registerStrengthOfEarthTotemSpell() {
	duration := time.Second * 120
	config := shaman.newTotemSpellConfig(strengthOfEarthTotemRank.Cost, strengthOfEarthTotemRank.SpellID, SpellMaskBasicTotem, strengthOfEarthTotemRank.GCD)
	buffAura := shaman.RegisterAura(core.Aura{
		Label:    "Strength Of Earth Totem (Self)",
		ActionID: config.ActionID,
		Duration: duration,
	})
	core.MakeExclusiveFlatStatBuff(buffAura, stats.Strength, 0, core.StrengthOfEarthTotemCategory)
	setTotemValue(buffAura, shaman.T4Enh2P, func() float64 {
		return core.StrengthOfEarthTotemValue(shaman.Talents.EnhancingTotems, shaman.T4Enh2P.IsActive())
	})
	config.ApplyEffects = shaman.dropTotem(EarthTotem, buffAura)
	shaman.RegisterSpell(config)
}

func (shaman *Shaman) registerGraceOfAirTotemSpell() {
	duration := time.Second * 120
	value := 77 * []float64{1, 1.08, 1.15}[shaman.Talents.EnhancingTotems]
	config := shaman.newTotemSpellConfig(graceOfAirTotemRank.Cost, graceOfAirTotemRank.SpellID, SpellMaskBasicTotem, graceOfAirTotemRank.GCD)
	buffAura := shaman.RegisterAura(core.Aura{
		Label:    "Grace Of Air Totem (Self)",
		ActionID: config.ActionID,
		Duration: duration,
	})
	core.MakeExclusiveFlatStatBuff(buffAura, stats.Agility, value, core.GraceOfAirTotemCategory)
	config.ApplyEffects = shaman.dropTotem(AirTotem, buffAura)
	shaman.RegisterSpell(config)
}

func (shaman *Shaman) registerWrathOfAirTotemSpell() {
	duration := time.Second * 120
	config := shaman.newTotemSpellConfig(wrathOfAirTotemRank.Cost, wrathOfAirTotemRank.SpellID, SpellMaskBasicTotem, wrathOfAirTotemRank.GCD)
	buffAura := shaman.RegisterAura(core.Aura{
		Label:    "Wrath Of Air Totem (Self)",
		ActionID: config.ActionID,
		Duration: duration,
	})

	core.MakeExclusiveFlatStatBuff(buffAura, stats.SpellDamage, 0, core.WrathOfAirTotemCategory)
	core.MakeExclusiveFlatStatBuff(buffAura, stats.HealingPower, 0, core.WrathOfAirTotemCategory)
	setTotemValue(buffAura, shaman.T4Ele2P, func() float64 { return core.WrathOfAirTotemValue(shaman.T4Ele2P.IsActive()) })

	config.ApplyEffects = shaman.dropTotem(AirTotem, buffAura)
	shaman.RegisterSpell(config)
}

func (shaman *Shaman) registerManaSpringTotemSpell() {
	duration := time.Second * 120
	value := 50 * (1 + 0.05*float64(shaman.Talents.RestorativeTotems))
	config := shaman.newTotemSpellConfig(manaSpringTotemRank.Cost, manaSpringTotemRank.SpellID, SpellMaskBasicTotem, manaSpringTotemRank.GCD)
	buffAura := shaman.RegisterAura(core.Aura{
		Label:    "Mana Spring Totem (Self)",
		ActionID: config.ActionID,
		Duration: duration,
	})
	core.NewManaEnergizeExclusiveEffect(buffAura, core.ManaSpringTotemCategory, value)
	config.ApplyEffects = shaman.dropTotem(WaterTotem, buffAura)
	shaman.RegisterSpell(config)
}

/* func (shaman *Shaman) registerHealingStreamTotemSpell() {
	config := shaman.newTotemSpellConfig(3, 5394, SpellMaskBasicTotem, time.Second)
	hsHeal := shaman.RegisterSpell(core.SpellConfig{
		ActionID:         core.ActionID{SpellID: 5394},
		SpellSchool:      core.SpellSchoolNature,
		ProcMask:         core.ProcMaskEmpty,
		Flags:            core.SpellFlagHelpful | core.SpellFlagNoOnCastComplete | SpellFlagInstant,
		DamageMultiplier: 1,
		CritMultiplier:   1,
		ThreatMultiplier: 1,
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			healing := 28 + spell.HealingPower(target)*0.08272
			spell.CalcAndDealHealing(sim, target, healing, spell.OutcomeHealing)
		},
	})
	config.Hot = core.DotConfig{
		Aura: core.Aura{
			Label: "HealingStreamHot",
		},
		NumberOfTicks: 150,
		TickLength:    time.Second * 2,
		OnTick: func(sim *core.Simulation, target *core.Unit, dot *core.Dot) {
			hsHeal.Cast(sim, target)
		},
	}
	config.ApplyEffects = func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		shaman.TotemExpirations[WaterTotem] = sim.CurrentTime + time.Second*300
		for _, agent := range shaman.Party.Players {
			spell.Hot(&agent.GetCharacter().Unit).Activate(sim)
		}
	}
	shaman.HealingStreamTotem = shaman.RegisterSpell(config)
} */
