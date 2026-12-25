package shared

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
)

// Whether a consumable's spell hits the enemies in an area.
func ConsumableDamages(row *spelldata.Spell) bool {
	return row.DamagesAnEnemy()
}

// Why the explosives builder cannot run the spell, or nil where it can.
func ExplosiveUnsupported(row *spelldata.Spell) []string {
	if damage := row.DamageEffect(); !damage.HitsAnArea() {
		return []string{fmt.Sprintf("%d hits one enemy, and every explosive hits an area", row.ID)}
	}
	return nil
}

// An explosive used from the bar: the damage its on-use spell deals to every enemy, on the item's
// cooldown and the category cooldown the explosives and drums share. Bombs and grenades damage bosses but
// never stun them, and no explosive resets the swing timer (EV-0009).
// TODO: A melee swing due inside a grenade's 1 s cast is delayed or lost in game; here it lands (EV-0009).
func NewSpellDataExplosive(itemID int32) {
	core.NewSpellDataConsumableEffect(itemID, func(agent core.Agent) {
		character := agent.GetCharacter()
		if !character.HasProfession(proto.Profession_Engineering) {
			return
		}

		itemEffect := core.GetConsumableByID(itemID).OnUse()
		row := spelldata.MustFind(itemEffect.BuffId)
		damage, self := row.DamageEffect(), row.CasterDamageEffect()

		config := spelldata.SpellConfig(&character.Unit, row, spelldata.Magic(core.ProcMaskEmpty), spelldata.RemoveFlags(core.SpellFlagAPL|core.SpellFlagBinary))
		config.ActionID = core.ActionID{ItemID: itemID}
		config.Flags |= core.SpellFlagExplosive
		config.Cast = ConsumableCast(character, itemEffect, row)
		// The player walks up to use one, wherever the rotation stands.
		config.MaxRange = 0
		config.BonusHitPercent = 100
		config.MissileSpeed = core.TernaryFloat64(config.Cast.DefaultCast.CastTime > 0, 14, 0)
		config.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAoeDamage(sim, damage.Roll(sim)*sim.Encounter.AOECapMultiplier(), spell.OutcomeMagicHitAndCrit)
			if spell.MissileSpeed > 0 {
				spell.WaitTravelTime(sim, func(sim *core.Simulation) {
					spell.DealBatchedAoeDamage(sim)
				})
			} else {
				spell.DealBatchedAoeDamage(sim)
			}

			if self != spelldata.NilEffect {
				spell.CalcAndDealDamage(sim, &character.Unit, damage.Roll(sim), spell.OutcomeMagicHitAndCrit)
			}
		}

		character.AddMajorCooldown(core.MajorCooldown{
			Spell:    character.RegisterSpell(config),
			Type:     core.CooldownTypeDPS | core.CooldownTypeExplosive,
			Priority: explosivePriority(config.Cast.CD.Duration, damage),
		})
	})
}

// An explosive with a cooldown of its own, a sapper, goes before the ones only the shared category holds
// back, which would otherwise delay it. Of two alike the stronger goes first.
func explosivePriority(ownCooldown time.Duration, damage *spelldata.Effect) int32 {
	priority := core.CooldownPriorityLow + int32(damage.Average()/100)
	if ownCooldown > 0 {
		priority += 100
	}
	return priority
}
