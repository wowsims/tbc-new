package paladin

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

func init() {
	// https://www.wowhead.com/tbc/item=27484/libram-of-avengement
	// Your Judgement spells grant +53 melee and spell crit rating for 5s.
	newLibramProc(27484, "Libram of Avengement", 34258, func(paladin *Paladin) *core.StatBuffAura {
		return paladin.NewTemporaryStatsAura(
			"Justice",
			core.ActionID{SpellID: 34260},
			stats.Stats{stats.MeleeCritRating: 53, stats.SpellCritRating: 53},
			time.Second*5,
		)
	}, core.ProcTrigger{
		Callback:       core.CallbackOnSpellHitDealt,
		ClassSpellMask: SpellMaskJudgementOfCommand | SpellMaskJudgementOfRighteousness | SpellMaskJudgementOfBlood | SpellMaskJudgementOfVengeance,
	})

	// https://www.wowhead.com/tbc/item=22401/libram-of-hope
	// Reduces the base mana cost of your Seal spells by 20.
	newLibramMod(22401, "Libram of Hope", 27848, core.SpellModConfig{
		ClassMask: SpellMaskAllSeals,
		Kind:      core.SpellMod_PowerCost_Flat,
		IntValue:  -20,
	})

	LibramMap{
		// https://www.wowhead.com/tbc/item=23203/libram-of-fervor
		// Increases the melee attack power bonus of your Seal of the Crusader by 48 and the Holy damage increase of your Judgement of the Crusader by 33.
		{ItemID: 23203, AuraID: 28852, StatValue: 48, Label: "Libram of Fervor"},

		// Increases the melee attack power bonus of your Seal of the Crusader by 68 and the Holy damage increase of your Judgement of the Crusader by 47.
		// https://www.wowhead.com/tbc/item=27949/libram-of-zeal
		{ItemID: 27949, AuraID: 33557, StatValue: 68, Label: "Libram of Zeal"},
		// https://www.wowhead.com/tbc/item=27983/libram-of-zeal
		{ItemID: 27983, AuraID: 33557, StatValue: 68, Label: "Libram of Zeal"},
	}.RegisterAll(func(config LibramConfig) {
		core.NewItemEffect(config.ItemID, func(agent core.Agent) {
			paladin := agent.(PaladinAgent).GetPaladin()

			aura := paladin.GetAura(config.Label)
			if aura == nil {
				aura = paladin.NewTemporaryStatsAura(
					config.Label,
					core.ActionID{SpellID: config.AuraID},
					stats.Stats{stats.AttackPower: config.StatValue},
					core.NeverExpires,
				).Aura
				// Bonus judge damage implemented in sim/paladin/seals.go
			}

			paladin.activateLibramDuring(SpellMaskSealOfTheCrusader, config.ItemID, aura)

			// Only the seal starts it, so a swap to the libram must not.
			paladin.RegisterItemSwapCallback([]proto.ItemSlot{proto.ItemSlot_ItemSlotRanged}, func(sim *core.Simulation, _ proto.ItemSlot) {
				if paladin.Ranged().ID != config.ItemID {
					aura.Deactivate(sim)
				}
			})
		})
	})

	// https://www.wowhead.com/tbc/item=27917/libram-of-the-eternal-rest
	// Increases the damage of your Consecration spell by up to 47.
	// For some ungodly reason, Libram of the Eternal Rest has its own spell coeff...
	// This means the coef has to be divided by the default Consecration spell coefficient
	// to get the correct damage increase when it's then being multiplied in the dmg calc...
	coef := 0.09525 / ConsecrationRankMap.HighestRank().Periodic.BonusCoefficient()
	newLibramMod(27917, "Libram of the Eternal Rest", 34252, core.SpellModConfig{
		ClassMask:  SpellMaskConsecration,
		Kind:       core.SpellMod_BaseDamage_Flat,
		FloatValue: 47.0 * coef,
	})

	// https://www.wowhead.com/tbc/item=28065/libram-of-wracking
	// Increases the damage done by your Exorcism and Holy Wrath spells by up to 120.
	newLibramMod(28065, "Libram of Wracking", 33695, core.SpellModConfig{
		ClassMask:  SpellMaskExorcism | SpellMaskHolyWrath,
		Kind:       core.SpellMod_BaseDamage_Flat,
		FloatValue: 120.0,
	})

	// https://www.wowhead.com/tbc/item=29388/libram-of-repentance
	// Increases your block rating by 42 while Holy Shield is active.
	core.NewItemEffect(29388, func(agent core.Agent) {
		paladin := agent.(PaladinAgent).GetPaladin()

		if !paladin.Talents.HolyShield {
			return
		}

		aura := paladin.NewTemporaryStatsAura(
			"Libram of Repentance",
			core.ActionID{SpellID: 37742},
			stats.Stats{stats.BlockRating: 42},
			core.NeverExpires,
		)

		paladin.activateLibramDuring(SpellMaskHolyShield, 29388, aura.Aura)
	})

	// https://www.wowhead.com/tbc/item=31033/libram-of-righteous-power
	// Increases the damage dealt by Crusader Strike by 36.
	newLibramMod(31033, "Libram of Righteous Power", 37763, core.SpellModConfig{
		ClassMask:  SpellMaskCrusaderStrike,
		Kind:       core.SpellMod_BaseDamage_Flat,
		FloatValue: 36.0,
	})

	// https://www.wowhead.com/tbc/item=33503/libram-of-divine-judgement
	// Your Judgement of Command ability has a chance to grant 200 attack power for 10s.
	newLibramProc(33503, "Libram of Divine Judgement", 43745, func(paladin *Paladin) *core.StatBuffAura {
		return paladin.NewTemporaryStatsAura(
			"Crusader's Command",
			core.ActionID{SpellID: 43747},
			stats.Stats{stats.AttackPower: 200},
			time.Second*10,
		)
	}, core.ProcTrigger{
		Callback:       core.CallbackOnSpellHitDealt,
		ClassSpellMask: SpellMaskJudgementOfCommand,
		ProcChance:     0.4,
	})

	// https://www.wowhead.com/tbc/item=33504/libram-of-divine-purpose
	// Increases the damage done by your Seal of Righteousness and Judgement of Righteousness abilities by up to 94.
	newLibramMod(33504, "Libram of Divine Purpose", 43743, core.SpellModConfig{
		ClassMask:  SpellMaskSealOfRighteousness | SpellMaskJudgementOfRighteousness,
		Kind:       core.SpellMod_BaseDamage_Flat,
		FloatValue: 94.0,
	})

	LibramMap{
		// Judgement grants resilience for 6s. It reports no cast itself, so the judgement it releases stands in.
		// https://www.wowhead.com/tbc/item=33936/gladiators-libram-of-fortitude
		{ItemID: 33936, AuraID: 43839, TriggerID: 43850, StatValue: 26, Label: "Gladiator's Libram of Fortitude", SpellMask: SpellMaskAllJudgements},
		// https://www.wowhead.com/tbc/item=33937/merciless-gladiators-libram-of-fortitude
		{ItemID: 33937, AuraID: 43848, TriggerID: 43851, StatValue: 31, Label: "Merciless Gladiator's Libram of Fortitude", SpellMask: SpellMaskAllJudgements},
		// https://www.wowhead.com/tbc/item=33938/vengeful-gladiators-libram-of-fortitude
		{ItemID: 33938, AuraID: 43849, TriggerID: 43852, StatValue: 34, Label: "Vengeful Gladiator's Libram of Fortitude", SpellMask: SpellMaskAllJudgements},
		// https://www.wowhead.com/tbc/item=35039/brutal-gladiators-libram-of-fortitude
		{ItemID: 35039, AuraID: 46089, TriggerID: 46091, StatValue: 39, Label: "Brutal Gladiator's Libram of Fortitude", SpellMask: SpellMaskAllJudgements},

		// Holy Shield grants resilience for 6s.
		// https://www.wowhead.com/tbc/item=33948/gladiators-libram-of-vengeance
		{ItemID: 33948, AuraID: 43839, TriggerID: 43854, StatValue: 26, Label: "Gladiator's Libram of Vengeance", SpellMask: SpellMaskHolyShield},
		// https://www.wowhead.com/tbc/item=33949/merciless-gladiators-libram-of-vengeance
		{ItemID: 33949, AuraID: 43848, TriggerID: 43855, StatValue: 31, Label: "Merciless Gladiator's Libram of Vengeance", SpellMask: SpellMaskHolyShield},
		// https://www.wowhead.com/tbc/item=33950/vengeful-gladiators-libram-of-vengeance
		{ItemID: 33950, AuraID: 43849, TriggerID: 43856, StatValue: 34, Label: "Vengeful Gladiator's Libram of Vengeance", SpellMask: SpellMaskHolyShield},
		// https://www.wowhead.com/tbc/item=35041/brutal-gladiators-libram-of-vengeance
		{ItemID: 35041, AuraID: 46089, TriggerID: 46095, StatValue: 39, Label: "Brutal Gladiator's Libram of Vengeance", SpellMask: SpellMaskHolyShield},
	}.RegisterAll(func(config LibramConfig) {
		newLibramProc(config.ItemID, config.Label+" Trigger", config.TriggerID, func(paladin *Paladin) *core.StatBuffAura {
			return paladin.NewTemporaryStatsAura(
				config.Label,
				core.ActionID{SpellID: config.AuraID},
				stats.Stats{stats.ResilienceRating: config.StatValue},
				time.Second*6,
			)
		}, core.ProcTrigger{
			Callback:       core.CallbackOnCastComplete,
			ClassSpellMask: config.SpellMask,
		})
	})
}

// A libram that is one spell mod while it is worn.
func newLibramMod(itemID int32, label string, spellID int32, config core.SpellModConfig) {
	core.NewItemEffect(itemID, func(agent core.Agent) {
		paladin := agent.(PaladinAgent).GetPaladin()
		aura := core.MakePermanent(paladin.RegisterAura(core.Aura{
			Label:    label,
			ActionID: core.ActionID{SpellID: spellID},
		}).AttachSpellMod(config))

		paladin.ItemSwap.RegisterProc(itemID, aura)
	})
}

// A libram whose trigger puts a stat buff up.
func newLibramProc(itemID int32, label string, spellID int32, newBuff func(*Paladin) *core.StatBuffAura, trigger core.ProcTrigger) {
	core.NewItemEffect(itemID, func(agent core.Agent) {
		paladin := agent.(PaladinAgent).GetPaladin()
		trigger := trigger
		trigger.Handler = core.ActivateAura(newBuff(paladin).Aura)
		aura := core.MakePermanent(paladin.RegisterAura(core.Aura{
			Label:    label,
			ActionID: core.ActionID{SpellID: spellID},
		}).AttachProcTrigger(trigger))

		paladin.ItemSwap.RegisterProc(itemID, aura)
	})
}

// Keeps a libram's aura up with the buff of the spell in the mask, while the libram is worn at the cast. A cast that
// renews the buff counts for a libram swapped in since the last.
func (paladin *Paladin) activateLibramDuring(classMask int64, itemID int32, aura *core.Aura) {
	paladin.OnSpellRegistered(func(spell *core.Spell) {
		if !spell.Matches(classMask) {
			return
		}

		applyEffects := spell.ApplyEffects
		spell.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			applyEffects(sim, target, spell)
			if paladin.Ranged().ID == itemID {
				aura.Activate(sim)
			}
		}
		spell.RelatedSelfBuff.ApplyOnExpire(func(_ *core.Aura, sim *core.Simulation) {
			aura.Deactivate(sim)
		})
	})
}

type LibramConfig struct {
	ItemID    int32
	AuraID    int32
	TriggerID int32
	StatValue float64
	Label     string
	SpellMask int64
}

type LibramMap []LibramConfig
type LibramFactory func(config LibramConfig)

func (librams LibramMap) RegisterAll(factory LibramFactory) {
	for _, libramConfig := range librams {
		factory(libramConfig)
	}
}
