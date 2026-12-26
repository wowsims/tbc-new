package tbc

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Consumables whose rows do not state all they do. The others are registered from their rows, in the
// generated files beside this one.
func init() {
	// Gift of Arthas
	// https://www.wowhead.com/tbc/item=9088/gift-of-arthas
	//
	// Increases resistance to shadow by 10. If an enemy strikes the imbiber, the attacker has a 30% chance of being
	// inflicted with disease that increases their damage taken by 8 for 3 min. Lasts for 30 min. Guardian Elixir.
	core.NewConsumableEffect(9088, func(agent core.Agent) {
		character := agent.GetCharacter()
		character.AddStat(stats.ShadowResistance, 10)
		auras := character.NewEnemyAuraArray(func(target *core.Unit) *core.Aura {
			return core.GiftOfArthasAura(target)
		})
		procSpell := character.RegisterSpell(core.SpellConfig{
			SpellID:     11374,
			SpellSchool: core.SpellSchoolNature,
			ProcMask:    core.ProcMaskEmpty,

			FlatThreatBonus: 90,

			ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
				spell.CalcAndDealOutcome(sim, target, spell.OutcomeAlwaysHit)
				auras.Get(target).Activate(sim)
			},
		})

		character.MakeProcTriggerAura(core.ProcTrigger{
			Name:       "Gift of Arthas - Trigger",
			ProcMask:   core.ProcMaskMelee,
			ProcChance: 0.3,
			Outcome:    core.OutcomeLanded,
			Callback:   core.CallbackOnSpellHitTaken,
			Handler: func(sim *core.Simulation, spell *core.Spell, _ *core.SpellResult) {
				procSpell.Cast(sim, spell.Unit)
			},
		})
	})

	// Flame Cap
	// https://www.wowhead.com/tbc/item=22788/flame-cap
	//
	// Chance to strike a ranged or melee target for 40 fire damage. Also increases fire spell damage by up to 80.
	// Lasts 1 min.
	core.NewConsumableEffect(22788, func(agent core.Agent) {
		character := agent.GetCharacter()
		use := shared.RegisterOnUseConsumable(character, core.GetConsumableByID(22788))

		proc := character.RegisterSpell(core.SpellConfig{
			ActionID:    use.ActionID,
			SpellSchool: core.SpellSchoolFire,
			DefenseType: core.DefenseTypeMagic, // Flamecap Fire (28715)
			ProcMask:    core.ProcMaskSpellDamage,
			Flags:       core.SpellFlagProc,

			DamageMultiplier: 1,
			ThreatMultiplier: 1,

			ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
				spell.CalcAndDealDamage(sim, target, 40, spell.OutcomeMagicHitAndCrit)
			},
		})
		use.RelatedSelfBuff.AttachDependentAura(character.MakeProcTriggerAura(core.ProcTrigger{
			Name:       "Flame Cap - Proc",
			ActionID:   use.ActionID,
			Duration:   time.Minute * 1,
			ProcChance: 0.185,
			ProcMask:   core.ProcMaskMeleeWhiteHit | core.ProcMaskRangedAuto,
			Outcome:    core.OutcomeLanded,
			Callback:   core.CallbackOnSpellHitDealt,
			Handler: func(sim *core.Simulation, _ *core.Spell, result *core.SpellResult) {
				proc.Cast(sim, result.Target)
			},
		}))
	})

	// Consecrated Sharpening Stone
	// https://www.wowhead.com/tbc/item=23122/consecrated-sharpening-stone
	//
	// While applied to target weapon it increases attack power against undead by 100. Lasts for 1 hour.
	//
	// The tooltip, enchantment 2684 "+100 Attack Power vs Undead" and the equip spell's name "Undead Slayer 100" state
	// 100. That spell, 28893, carries 108, which nothing else backs.
	core.NewConsumableEffect(23122, func(agent core.Agent) {
		shared.RegisterTemporaryEnchant(agent.GetCharacter(), core.GetConsumableByID(23122), func(_ *core.Character, aura *core.Aura) {
			aura.AttachMobTypeBonusStats(core.ActionID{SpellID: 28891}, stats.Stats{stats.AttackPower: 100, stats.RangedAttackPower: 100},
				proto.MobType_MobTypeUndead)
		})
	})
}
