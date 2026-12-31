package warlock

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

var infernoRow = spelldata.MustFind(1122)
var subjugateDemonRow = spelldata.MustFind(20882)
var infernalLandingRow = spelldata.MustFind(22703)
var infernalImmolationRow = spelldata.MustFind(19483)

// Level 70 readings in EV-0051.
const infernalSwingSpeed = 2.0
const infernalSwingAverage = 377.0
const infernalSwingVariance = 0.14
const infernalMeleeMultiplier = 2.6 // on attack power it gains, and already in the average swing
var infernalStats = stats.Stats{
	stats.Health: 6480,
	stats.Armor:  9657,
	// 5% crit, which loses 3 points to a level 73 target. The attack table takes 4.8.
	stats.PhysicalCritPercent: 5 + 1.8,
}

// The demon Inferno summons. It takes none of the warlock's stats or talents (EV-0051).
type InfernalPet struct {
	core.Pet
}

func (infernal *InfernalPet) GetPet() *core.Pet                   { return &infernal.Pet }
func (infernal *InfernalPet) Reset(_ *core.Simulation)            {}
func (infernal *InfernalPet) OnEncounterStart(_ *core.Simulation) {}

// An Infernal only swings and burns, which needs no rotation.
func (infernal *InfernalPet) ExecuteCustomRotation(sim *core.Simulation) {
	infernal.WaitUntil(sim, core.NeverExpires)
}

func (warlock *Warlock) newInfernal() *InfernalPet {
	infernal := &InfernalPet{Pet: core.NewPet(core.PetConfig{
		Name:            "Infernal",
		Owner:           &warlock.Character,
		BaseStats:       infernalStats,
		StatInheritance: func(_ stats.Stats) stats.Stats { return stats.Stats{} },
		IsGuardian:      true,
		TakesBloodlust:  true,
	})}
	const swing = infernalSwingAverage / infernalMeleeMultiplier
	infernal.EnableAutoAttacks(infernal, core.AutoAttackOptions{
		MainHand: core.Weapon{
			BaseDamageMin: swing * (1 - infernalSwingVariance),
			BaseDamageMax: swing * (1 + infernalSwingVariance),
			SwingSpeed:    infernalSwingSpeed,
			MaxRange:      core.MaxMeleeRange,
		},
		AutoSwingMelee: true,
	})
	infernal.AutoAttacks.MHConfig().DamageMultiplier *= infernalMeleeMultiplier
	warlock.AddPet(infernal)
	return infernal
}

// The Infernal hits the enemies around it as it lands, then burns them on Immolation's period. Subjugate Demon slows
// its swing. Before the pull no enemy is near.
func (infernal *InfernalPet) Initialize() {
	infernal.Pet.Initialize()

	landing := infernal.registerAreaHit(infernalLandingRow)
	burn := infernalImmolationRow.EffectN(1)
	immolation := infernal.registerAreaHit(burn.Trigger())

	subjugated := infernal.RegisterAura(spelldata.AuraConfig(subjugateDemonRow)).
		AttachMultiplyMeleeSpeed(core.SymmetricMultiplierFromPercent(subjugateDemonRow.EffectN(2).Average()))

	castInCombat := func(sim *core.Simulation, spell *core.Spell) {
		if sim.CurrentTime >= 0 {
			spell.Cast(sim, infernal.CurrentTarget)
		}
	}
	var burning *core.PendingAction
	infernal.OnPetEnable = func(sim *core.Simulation) {
		subjugated.Activate(sim)
		castInCombat(sim, landing)
		burning = core.StartPeriodicAction(sim, core.PeriodicActionOptions{
			Period:   burn.Period(),
			OnAction: func(sim *core.Simulation) { castInCombat(sim, immolation) },
		})
	}
	infernal.OnPetDisable = func(sim *core.Simulation) {
		burning.Cancel(sim)
	}
}

// Neither hit crits (EV-0051).
func (infernal *InfernalPet) registerAreaHit(row *spelldata.Spell) *core.Spell {
	config := spelldata.SpellConfig(&infernal.Unit, row, spelldata.Magic(core.ProcMaskSpellDamage), spelldata.Proc(), spelldata.Triggered())
	damage := row.DamageEffect()
	config.ApplyEffects = func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		spell.CalcAndDealAoeDamage(sim, damage.Roll(sim), spell.OutcomeMagicHit)
	}
	return infernal.RegisterSpell(config)
}

// The Infernal takes the place of the demon out and leaves Demonic Sacrifice's effect up. The demon goes as the cast ends,
// and the Infernal appears after the spell's fixed travel time (EV-0051). Left out: the Infernal Stone, that it needs open
// sky, and every raid buff but Bloodlust.
func (warlock *Warlock) registerInferno() {
	travelTime := time.Duration(float64(infernoRow.Speed) * float64(time.Second))

	config := spelldata.SpellConfig(&warlock.Unit, infernoRow, spelldata.Flags(core.SpellFlagAPL))
	config.ProcMask = core.ProcMaskEmpty
	config.ClassSpellMask = WarlockSpellSummonInfernal
	config.ApplyEffects = func(sim *core.Simulation, target *core.Unit, _ *core.Spell) {
		warlock.dismissDemon(sim)
		warlock.Infernal.CurrentTarget = target
		sim.RunAt(sim.CurrentTime+travelTime, core.ActionPriorityDOT, func(sim *core.Simulation) {
			warlock.Infernal.EnableWithTimeout(sim, warlock.Infernal, subjugateDemonRow.Duration())
		})
	}
	warlock.Inferno = warlock.RegisterSpell(config)
}
