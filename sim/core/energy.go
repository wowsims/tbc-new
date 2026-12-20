package core

import (
	"fmt"
	"math"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

type energyBar struct {
	unit *Unit

	maxEnergy      float64
	currentEnergy  float64
	maxComboPoints int32
	comboPoints    int32
	nextEnergyTick time.Duration // The first tick not yet credited.
	energyCarry    float64       // The fraction of a whole energy the ticks so far have earned and not paid.
	sim            *Simulation   // The sim whose clock the ticks follow; nil while the bar does not regenerate.

	// Time between Energy ticks, and the energy a tick earns: 10 a second, paid in whole energy with the fraction
	// carried to the next tick (EV-0033).
	EnergyTickDuration time.Duration
	EnergyPerTick      float64

	// Scales the total Energy regen from ticks.
	energyRegenMultiplier float64

	regenMetrics          *ResourceMetrics
	EncounterStartMetrics *ResourceMetrics
	EnergyRefundMetrics   *ResourceMetrics

	ownerClass proto.Class
	hasNoRegen bool // some units have an energy bar but do not require regen ticks
}
type EnergyBarOptions struct {
	MaxComboPoints int32
	MaxEnergy      float64
	UnitClass      proto.Class
	HasNoRegen     bool
}

func (unit *Unit) EnableEnergyBar(options EnergyBarOptions) {
	unit.SetCurrentPowerBar(EnergyBar)

	unit.energyBar = energyBar{
		unit:                  unit,
		maxEnergy:             max(10, options.MaxEnergy),
		maxComboPoints:        options.MaxComboPoints,
		EnergyTickDuration:    time.Microsecond * 2024500,
		EnergyPerTick:         10 * 2.0245,
		energyRegenMultiplier: 1,
		regenMetrics:          unit.NewEnergyMetrics(ActionID{OtherID: proto.OtherAction_OtherActionEnergyRegen}),
		EnergyRefundMetrics:   unit.NewEnergyMetrics(ActionID{OtherID: proto.OtherAction_OtherActionRefund}),
		EncounterStartMetrics: unit.NewEnergyMetrics(ActionID{OtherID: proto.OtherAction_OtherActionEncounterStart}),
		ownerClass:            options.UnitClass,
		hasNoRegen:            options.HasNoRegen,
	}

}

func (unit *Unit) HasEnergyBar() bool {
	return unit.energyBar.unit != nil
}

func (eb *energyBar) CurrentEnergy() float64 {
	eb.creditEnergyTicks()
	return eb.currentEnergy
}

func (eb *energyBar) MaximumEnergy() float64 {
	return eb.maxEnergy
}

// Sets the most energy the bar holds. A raised maximum grants no energy. Energy above a lowered one is
// lost and counted against the metrics. Without a Simulation there is no energy yet to lose.
func (eb *energyBar) SetMaximumEnergy(sim *Simulation, maxEnergy float64, metrics *ResourceMetrics) {
	eb.creditEnergyTicks()
	eb.maxEnergy = maxEnergy

	if sim != nil && eb.currentEnergy > maxEnergy {
		eb.SpendEnergy(sim, eb.currentEnergy-maxEnergy, metrics)
	}
}

func (eb *energyBar) NextEnergyTickAt() time.Duration {
	eb.creditEnergyTicks()
	return eb.nextEnergyTick
}

func (eb *energyBar) MultiplyEnergyRegenSpeed(sim *Simulation, multiplier float64) {
	eb.ResetEnergyTick(sim)
	eb.energyRegenMultiplier *= multiplier
}

func (eb *energyBar) TimeToNextEnergyTick(sim *Simulation) time.Duration {
	eb.creditEnergyTicks()
	return max(eb.nextEnergyTick-sim.CurrentTime, 0)
}

func (eb *energyBar) TimeToTargetEnergy(sim *Simulation, targetEnergy float64) time.Duration {
	eb.creditEnergyTicks()
	if eb.currentEnergy >= targetEnergy {
		return time.Duration(0)
	}

	energyPerTick := eb.EnergyPerTick * eb.energyRegenMultiplier
	if !eb.IsTicking(sim) || energyPerTick <= 0 || targetEnergy > eb.maxEnergy {
		return NeverExpires
	}

	// Energy only arrives in whole energy at the ticks, so round up to the first tick whose pay with the carry
	// puts us at or above the target.
	ticksNeeded := math.Ceil((math.Ceil(targetEnergy-eb.currentEnergy) - eb.energyCarry) / energyPerTick)
	return eb.TimeToNextEnergyTick(sim) + time.Duration(ticksNeeded-1)*eb.EnergyTickDuration
}

func (eb *energyBar) CurrentEnergyRegenMultiplier() float64 {
	return eb.energyRegenMultiplier
}

func (eb *energyBar) AddEnergy(sim *Simulation, amount float64, metrics *ResourceMetrics) {
	if amount < 0 {
		panic("Trying to add negative energy!")
	}
	eb.creditEnergyTicks()

	newEnergy := min(eb.currentEnergy+amount, eb.maxEnergy)
	metrics.AddEvent(amount, newEnergy-eb.currentEnergy)

	if sim.Log != nil {
		eb.unit.Log(sim, "Gained %0.3f energy from %s (%0.3f --> %0.3f) of %0.0f total.", amount, metrics.ActionID, eb.currentEnergy, newEnergy, eb.maxEnergy)
	}

	eb.currentEnergy = newEnergy
}

func (eb *energyBar) SpendEnergy(sim *Simulation, amount float64, metrics *ResourceMetrics) {
	if amount < 0 {
		panic("Trying to spend negative energy!")
	}
	eb.creditEnergyTicks()

	newEnergy := eb.currentEnergy - amount
	metrics.AddEvent(-amount, -amount)

	if sim.Log != nil {
		eb.unit.Log(sim, "Spent %0.3f energy from %s (%0.3f --> %0.3f) of %0.0f total.", amount, metrics.ActionID, eb.currentEnergy, newEnergy, eb.maxEnergy)
	}

	eb.currentEnergy = newEnergy
}

func (eb *energyBar) ComboPoints() int32 {
	return eb.comboPoints
}

func (eb *energyBar) SetMaxComboPoints(maxComboPoints int32) {
	eb.maxComboPoints = maxComboPoints
	if eb.maxComboPoints < eb.comboPoints {
		eb.comboPoints = eb.maxComboPoints
	}
}

func (eb *energyBar) MaxComboPoints() int32 {
	return eb.maxComboPoints
}

func (eb *energyBar) IsReset(sim *Simulation) bool {
	eb.creditEnergyTicks()
	return (eb.nextEnergyTick != 0) && (eb.nextEnergyTick-sim.CurrentTime <= eb.EnergyTickDuration)
}

func (eb *energyBar) IsTicking(sim *Simulation) bool {
	return eb.IsReset(sim) && (sim.CurrentTime <= eb.nextEnergyTick) && !eb.hasNoRegen
}

// Restarts the tick timer: the next tick comes a whole tick from now, and the time since the last tick earns
// nothing (EV-0033). During the reset the timer has just started on the iteration's phase, which stays.
func (eb *energyBar) ResetEnergyTick(sim *Simulation) {
	if sim.isResetting || !eb.IsTicking(sim) {
		return
	}

	eb.nextEnergyTick = sim.CurrentTime + eb.EnergyTickDuration
}

// Used for dynamic updates to maximum Energy, such as from the Druid Primal Madness talent
func (eb *energyBar) UpdateMaxEnergy(sim *Simulation, bonusEnergy float64, metrics *ResourceMetrics) {
	if !eb.IsReset(sim) {
		eb.maxEnergy += bonusEnergy
	} else {
		eb.updateMaxEnergyInternal(sim, bonusEnergy, metrics)
	}
}

func (eb *energyBar) updateMaxEnergyInternal(sim *Simulation, bonusEnergy float64, metrics *ResourceMetrics) {
	// Reset tick timer first so that Energy is properly zeroed out when
	// bonusEnergy < -currentEnergy.
	eb.ResetEnergyTick(sim)

	eb.maxEnergy += bonusEnergy

	if bonusEnergy >= 0 {
		eb.AddEnergy(sim, bonusEnergy, metrics)
	} else {
		eb.SpendEnergy(sim, min(-bonusEnergy, eb.currentEnergy), metrics)
	}
}

func (eb *energyBar) AddComboPoints(sim *Simulation, pointsToAdd int32, metrics *ResourceMetrics) {
	newComboPoints := min(eb.comboPoints+pointsToAdd, eb.maxComboPoints)
	metrics.AddEvent(float64(pointsToAdd), float64(newComboPoints-eb.comboPoints))

	if sim.Log != nil {
		eb.unit.Log(sim, "Gained %d combo points from %s (%d --> %d) of %0.0f total.", pointsToAdd, metrics.ActionID, eb.comboPoints, newComboPoints, eb.maxComboPoints)
	}

	eb.comboPoints = newComboPoints
}

func (eb *energyBar) SpendPartialComboPoints(sim *Simulation, pointsToSpend int32, metrics *ResourceMetrics) {
	eb.spendComboPointsInternal(sim, pointsToSpend, metrics)
}

func (eb *energyBar) SpendComboPoints(sim *Simulation, metrics *ResourceMetrics) {
	eb.spendComboPointsInternal(sim, eb.comboPoints, metrics)
}

func (eb *energyBar) spendComboPointsInternal(sim *Simulation, pointsToSpend int32, metrics *ResourceMetrics) {
	pointsToSpend = min(pointsToSpend, eb.comboPoints)
	newComboPoints := eb.comboPoints - pointsToSpend
	if sim.Log != nil {
		eb.unit.Log(sim, "Spent %d combo points from %s (%d --> %d) of %0.0f total.", pointsToSpend, metrics.ActionID, eb.comboPoints, newComboPoints, eb.maxComboPoints)
	}
	metrics.AddEvent(float64(-pointsToSpend), float64(-pointsToSpend))
	eb.comboPoints = newComboPoints
}

// A tick is a point in time, not an event: a read or a change of the energy credits the ticks due first.
// A tick lands at its time after the swings and before the pending actions, so a read at that time sees it
// from the first pending action on. During the sim's reset the clock still reads 0 while the ticks start
// at the prepull, so none are due yet.
func (eb *energyBar) creditEnergyTicks() {
	if eb.sim == nil || eb.sim.isResetting {
		return
	}
	if eb.sim.pendingActionsRanAt == eb.sim.CurrentTime {
		eb.creditEnergyTicksTo(eb.sim.CurrentTime)
	} else {
		eb.creditEnergyTicksTo(eb.sim.CurrentTime - 1)
	}
}

// Credits the ticks up to until, one tick at a time with the cap at each, and each an event of the regen
// metrics. A tick pays the whole energy it and the carry make, and carries the fraction on. The log line names
// the ticks, so the timeline can show the energy at each of them.
func (eb *energyBar) creditEnergyTicksTo(until time.Duration) {
	if eb.nextEnergyTick > until {
		return
	}
	sim := eb.sim
	first := eb.nextEnergyTick
	oldEnergy := eb.currentEnergy
	perTick := eb.EnergyPerTick * eb.energyRegenMultiplier
	paid := 0.0
	ticks := 0
	for ; eb.nextEnergyTick <= until; eb.nextEnergyTick += eb.EnergyTickDuration {
		eb.energyCarry += perTick
		pay := math.Floor(eb.energyCarry)
		eb.energyCarry -= pay
		newEnergy := min(eb.currentEnergy+pay, eb.maxEnergy)
		eb.regenMetrics.AddEvent(pay, newEnergy-eb.currentEnergy)
		eb.currentEnergy = newEnergy
		paid += pay
		ticks++
	}
	if sim.Log != nil {
		last := eb.nextEnergyTick - eb.EnergyTickDuration
		eb.unit.Log(sim, "Gained %0.3f energy from %s (%0.3f --> %0.3f) of %0.0f total, regenerating from %0.6fs to %0.6fs in %d ticks from %0.6fs.",
			paid, eb.regenMetrics.ActionID, oldEnergy, eb.currentEnergy, eb.maxEnergy,
			(first - eb.EnergyTickDuration).Seconds(), last.Seconds(), ticks, first.Seconds())
	}
}

// Credits the ticks the fight held; a fight cut short by its targets dying ends before the sim's duration.
func (eb *energyBar) doneIteration(sim *Simulation) {
	if eb.sim != nil {
		eb.creditEnergyTicksTo(min(sim.CurrentTime, sim.endOfCombatDuration))
	}
}

func (eb *energyBar) ResetComboPoints(sim *Simulation, comboPointsToKeep int32) {
	if eb.comboPoints > comboPointsToKeep {
		eb.SpendPartialComboPoints(sim, eb.comboPoints-comboPointsToKeep, eb.EncounterStartMetrics)
	} else if comboPointsToKeep > eb.comboPoints {
		eb.AddComboPoints(sim, comboPointsToKeep-eb.comboPoints, eb.EncounterStartMetrics)
	}
}

func (eb *energyBar) reset(sim *Simulation) {
	if eb.unit == nil {
		return
	}

	eb.currentEnergy = eb.maxEnergy
	eb.comboPoints = 0
	eb.energyRegenMultiplier = 1.0

	if eb.unit.Type != PetUnit {
		eb.enable(sim, sim.Environment.PrepullStartTime())
	}
}

func (eb *energyBar) enable(sim *Simulation, startAt time.Duration) {
	if eb.hasNoRegen {
		return
	}

	eb.sim = sim
	eb.energyCarry = 0
	eb.nextEnergyTick = startAt + time.Duration(sim.RandomFloat("Energy Tick")*float64(eb.EnergyTickDuration))
}

func (eb *energyBar) disable(sim *Simulation) {
	eb.creditEnergyTicks()
	eb.nextEnergyTick = NeverExpires
}

type EnergyCostOptions struct {
	Cost int32

	Refund        float64
	RefundMetrics *ResourceMetrics // Optional, will default to unit.EnergyRefundMetrics if not supplied.
}
type EnergyCost struct {
	Refund            float64
	RefundMetrics     *ResourceMetrics
	ResourceMetrics   *ResourceMetrics
	ComboPointMetrics *ResourceMetrics
}

func newEnergyCost(spell *Spell, options EnergyCostOptions, energyBar *energyBar) *SpellCost {
	if options.Refund > 0 && options.RefundMetrics == nil {
		options.RefundMetrics = spell.Unit.EnergyRefundMetrics
	}

	return &SpellCost{
		spell:                   spell,
		BaseCost:                options.Cost,
		PercentModifier:         1,
		AdditivePercentModifier: 1,
		ResourceCostImpl: &EnergyCost{
			Refund:            options.Refund,
			RefundMetrics:     options.RefundMetrics,
			ResourceMetrics:   spell.Unit.NewEnergyMetrics(spell.ActionID),
			ComboPointMetrics: spell.Unit.NewComboPointMetrics(spell.ActionID),
		},
	}
}

func (ec *EnergyCost) MeetsRequirement(_ *Simulation, spell *Spell) bool {
	spell.CurCast.Cost = spell.Cost.GetCurrentCost()
	return spell.Unit.CurrentEnergy() >= spell.CurCast.Cost
}
func (ec *EnergyCost) CostFailureReason(_ *Simulation, spell *Spell) string {
	return fmt.Sprintf("not enough energy (Current Energy = %0.03f, Energy Cost = %0.03f)", spell.Unit.CurrentEnergy(), spell.CurCast.Cost)
}
func (ec *EnergyCost) SpendCost(sim *Simulation, spell *Spell) {
	spell.Unit.SpendEnergy(sim, spell.CurCast.Cost, ec.ResourceMetrics)
}
func (ec *EnergyCost) IssueRefund(sim *Simulation, spell *Spell) {
	if ec.Refund > 0 && spell.CurCast.Cost > 0 {
		spell.Unit.AddEnergy(sim, ec.Refund*spell.CurCast.Cost, ec.RefundMetrics)
	}
}

func (spell *Spell) EnergyMetrics() *ResourceMetrics {
	return spell.Cost.ResourceCostImpl.(*EnergyCost).ResourceMetrics
}

func (spell *Spell) ComboPointMetrics() *ResourceMetrics {
	return spell.Cost.ResourceCostImpl.(*EnergyCost).ComboPointMetrics
}
