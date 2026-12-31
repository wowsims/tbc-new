package shared

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core"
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
		consumable := core.GetConsumableByID(itemID)
		itemEffect := consumable.OnUse()
		row := spelldata.MustFind(itemEffect.BuffId)
		damage, self, creatures := row.DamageEffect(), row.CasterDamageEffect(), row.TargetCreatureTypes()

		config := spelldata.SpellConfig(&character.Unit, row, spelldata.Magic(core.ProcMaskEmpty), spelldata.RemoveFlags(core.SpellFlagAPL))
		config.ActionID = core.ActionID{ItemID: itemID}
		config.Flags |= core.SpellFlagExplosive
		// The use is free, whatever its spell costs the class that casts it: Flash Bundle's is a mage's Flamestrike.
		config.ManaCost = core.ManaCostOptions{}
		config.Cast = ConsumableCast(character, itemEffect, row)
		// The player walks up to use one, wherever the rotation stands.
		config.MaxRange = 0
		config.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			outcome, selfOutcome := spell.OutcomeMagicHitAndCrit, spell.OutcomeMagicCrit
			if spell.DefenseType == core.DefenseTypeNone { // Fertile Bulb, the Holy Waters and Boom's Doom.
				outcome, selfOutcome = spell.OutcomeBaseSpellCrit, spell.OutcomeBaseSpellCrit
			}
			targets, areaCap := sim.Encounter.ActiveTargetUnits, sim.Encounter.AOECapMultiplier()
			if !creatures.IsEmpty() {
				// The Holy Waters reach only Undead. Another enemy takes no roll and does not count toward the cap.
				targets = core.FilterSlice(targets, creatures.Matches)
				areaCap = core.AOECapMultiplierOf(len(targets))
			}
			spell.CalcDamageOnEach(sim, targets, damage.Roll(sim)*areaCap, outcome)
			if spell.MissileSpeed > 0 {
				spell.WaitTravelTime(sim, func(sim *core.Simulation) {
					spell.DealBatchedAoeDamage(sim)
				})
			} else {
				spell.DealBatchedAoeDamage(sim)
			}

			if self != spelldata.NilEffect {
				spell.CalcAndDealDamage(sim, &character.Unit, self.Roll(sim), selfOutcome)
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
