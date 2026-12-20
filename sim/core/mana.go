package core

import (
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

const ThreatPerManaGained = 0.5

// Mana regenerates in whole 2 s ticks on a grid from the start of the prepull. The ticks are not events:
// a read or a change of the mana credits the ticks due up to it first, each at the rate and the
// five-second rule state of its own instant.
const manaTickDuration = time.Second * 2

// The tail of a regen gain's log line, which the timeline reads (ui/sim/proto/combat_log/parse.ts).
const regenStretchFormat = "regenerating from %0.6fs to %0.6fs in %d ticks from %0.6fs"

type manaBar struct {
	unit     *Unit
	BaseMana float64

	currentMana float64

	manaRegenMultiplier float64

	manaCastingMetrics    *ResourceMetrics
	manaNotCastingMetrics *ResourceMetrics

	manaRegenBoosts       map[*Aura]*ManaRegenBoost
	activeManaRegenBoosts []*ManaRegenBoost // In the order they were gained.
	// The regen per tick without the active boosts, as of the last rate change.
	unboostedTickWhileCasting    float64
	unboostedTickWhileNotCasting float64

	manaEnergizes     []*manaEnergize
	JowManaMetrics    *ResourceMetrics
	VtManaMetrics     *ResourceMetrics
	JowiseManaMetrics *ResourceMetrics

	ReplenishmentAura *Aura

	sim                 *Simulation   // The sim whose ticks the regen follows; nil while the bar does not regenerate.
	manaTicksCreditedTo time.Duration // The last tick the regen is credited for.

	// OOM while the rotation skips a spell it wants for its mana cost, whatever it casts instead. A pass
	// the unit starts free to act updates it.
	oom          bool
	oomStartedAt time.Duration
	costBlocked  bool // The current rotation pass, or the pick at a cast end it fires, skipped a spell for its mana cost.
}

// EnableManaBar will setup caster stat dependencies (int->mana and int->spellcrit)
// as well as enable the mana gain action to regenerate mana.
// It will then enable mana gain metrics for reporting.
func (character *Character) EnableManaBar() {
	character.EnableManaBarWithModifier()
	character.Unit.SetCurrentPowerBar(ManaBar)
}

func (character *Character) EnableManaBarWithModifier() {

	if character.Unit.Type == PlayerUnit {
		// Pets might have different scaling so let them handle their scaling
		character.AddStatDependency(stats.Intellect, stats.SpellCritPercent, CritPerIntMaxLevel[character.Class])

		// Assumes all units have >= 20 intellect.
		// See https://wowwiki-archive.fandom.com/wiki/Base_mana.
		// Subtract out the non-linear part of the formula separately, so that weird
		// mana values are not included when using the stat dependency manager.
		character.AddStat(stats.Mana, 20-15*20)
		character.AddStatDependency(stats.Intellect, stats.Mana, 15)
	}

	// Not a real spell, just holds metrics from mana gain threat.
	character.RegisterSpell(SpellConfig{
		OtherID: proto.OtherAction_OtherActionManaGain,
	})

	character.BaseMana = character.GetBaseStats()[stats.Mana]
	character.Unit.manaBar.unit = &character.Unit
	character.manaCastingMetrics = character.NewManaMetrics(ActionID{OtherID: proto.OtherAction_OtherActionManaRegen, Tag: 1})
	character.manaNotCastingMetrics = character.NewManaMetrics(ActionID{OtherID: proto.OtherAction_OtherActionManaRegen, Tag: 2})
}

func (unit *Unit) HasManaBar() bool {
	return unit.manaBar.unit != nil
}

// Gets the Maxiumum mana including bonus and temporary affects that would increase your mana pool.
func (unit *Unit) MaxMana() float64 {
	return unit.stats[stats.Mana]
}

// The mana, with the regen credited for the ticks due.
func (unit *Unit) CurrentMana() float64 {
	unit.creditManaTicks()
	return unit.currentMana
}
func (unit *Unit) CurrentManaPercent() float64 {
	return unit.CurrentMana() / unit.MaxMana()
}

func (unit *Unit) AddMana(sim *Simulation, amount float64, metrics *ResourceMetrics) {
	if amount < 0 {
		panic("Trying to add negative mana!")
	}

	oldMana := unit.CurrentMana()
	newMana := min(oldMana+amount, unit.MaxMana())

	metrics.AddEvent(amount, newMana-oldMana)

	if sim.Log != nil {
		unit.Log(sim, "Gained %0.3f mana from %s (%0.3f --> %0.3f) of %0.0f total.", amount, metrics.ActionID, oldMana, newMana, unit.MaxMana())
	}

	unit.currentMana = newMana
	unit.Metrics.ManaGained += newMana - oldMana
}

func (unit *Unit) SpendMana(sim *Simulation, amount float64, metrics *ResourceMetrics) {
	if amount < 0 {
		panic("Trying to spend negative mana!")
	}

	newMana := unit.CurrentMana() - amount
	metrics.AddEvent(-amount, -amount)

	if sim.Log != nil {
		unit.Log(sim, "Spent %0.3f mana from %s (%0.3f --> %0.3f) of %0.0f total.", amount, metrics.ActionID, unit.CurrentMana(), newMana, unit.MaxMana())
	}

	unit.currentMana = newMana
	unit.Metrics.ManaSpent += amount
}

func (mb *manaBar) doneIteration(sim *Simulation) {
	if mb.unit == nil {
		return
	}

	mb.creditManaTicksTo(sim.manaTicks.last(min(sim.CurrentTime, sim.endOfCombatDuration)))
	mb.EndOOMEvent(sim)

	manaGainSpell := mb.unit.GetSpell(ActionID{OtherID: proto.OtherAction_OtherActionManaGain})

	for _, resourceMetrics := range mb.unit.Metrics.resources {
		if resourceMetrics.Type != proto.ResourceType_ResourceTypeMana {
			continue
		}
		if resourceMetrics.ActionID.SameActionIgnoreTag(ActionID{OtherID: proto.OtherAction_OtherActionManaRegen}) ||
			resourceMetrics.ActionID.Tag == manaRegenBoostTag {
			continue
		}
		if resourceMetrics.ActionID.SameActionIgnoreTag(ActionID{SpellID: 34917}) {
			// Vampiric Touch mana threat goes to the priest, so it's handled in the priest code.
			continue
		}
		if resourceMetrics.ActualGainForCurrentIteration() <= 0 {
			continue
		}

		manaGainSpell.SpellMetrics[0].Casts += resourceMetrics.EventsForCurrentIteration()
		manaGainSpell.ApplyAOEThreatIgnoreMultipliers(resourceMetrics.ActualGainForCurrentIteration() * ThreatPerManaGained)
	}
}

// Returns the rate of mana regen per second from mp5.
func (unit *Unit) MP5ManaRegenPerSecond() float64 {
	return unit.stats[stats.MP5] / 5.0
}

// Returns the rate of mana regen per second from spirit.
func (unit *Unit) SpiritManaRegenPerSecond() float64 {
	return 0.001 + unit.stats[stats.Spirit]*math.Sqrt(unit.stats[stats.Intellect])*0.009327
}

// Returns the rate of mana regen per second, assuming this unit is
// considered to be casting.
func (unit *Unit) ManaRegenPerSecondWhileCasting() float64 {
	return unit.manaRegenPerSecondWhileCasting(unit.PseudoStats.SpiritRegenMultiplier, unit.PseudoStats.ForceFullSpiritRegen)
}

func (unit *Unit) manaRegenPerSecondWhileCasting(spiritRegenMultiplier float64, forceFullSpiritRegen bool) float64 {
	regenRate := unit.MP5ManaRegenPerSecond()

	spiritRegenRate := 0.0
	if unit.PseudoStats.SpiritRegenRateCasting != 0 || forceFullSpiritRegen {
		spiritRegenRate = unit.SpiritManaRegenPerSecond() * spiritRegenMultiplier
		if !forceFullSpiritRegen {
			spiritRegenRate *= unit.PseudoStats.SpiritRegenRateCasting
		}
	}
	regenRate += spiritRegenRate

	regenRate *= unit.manaRegenMultiplier

	return regenRate
}

// Returns the rate of mana regen per second, assuming this unit is
// considered to be not casting.
func (unit *Unit) ManaRegenPerSecondWhileNotCasting() float64 {
	return unit.manaRegenPerSecondWhileNotCasting(unit.PseudoStats.SpiritRegenMultiplier)
}

func (unit *Unit) manaRegenPerSecondWhileNotCasting(spiritRegenMultiplier float64) float64 {
	regenRate := unit.MP5ManaRegenPerSecond()

	regenRate += unit.SpiritManaRegenPerSecond() * spiritRegenMultiplier

	regenRate *= unit.manaRegenMultiplier

	return regenRate
}

// Recomputes the regen per tick, after crediting the ticks due at the old one. Without a Simulation
// there is no regen to credit yet.
func (unit *Unit) UpdateManaRegenRates(sim *Simulation) {
	if sim != nil {
		unit.creditManaTicks()
	}
	unit.manaTickWhileCasting = unit.ManaRegenPerSecondWhileCasting() * 2
	unit.manaTickWhileNotCasting = unit.ManaRegenPerSecondWhileNotCasting() * 2
	unit.updateUnboostedManaRegen()
	for _, energize := range unit.manaEnergizes {
		energize.ticking = energize.mp5
	}
}

// A buff that raises the mana regen for a while, such as Innervate. The regen it adds goes to the buff's
// own metrics, so the regen rows show the unit's own regen and the buff's row shows what it added. The
// mana the unit gains is the same either way.
type ManaRegenBoost struct {
	metrics *ResourceMetrics

	SpiritMult            float64 // Its factor on PseudoStats.SpiritRegenMultiplier.
	ForcesFullSpiritRegen bool    // Whether it sets PseudoStats.ForceFullSpiritRegen.

	// The regen per tick it adds, as of the last rate change.
	addedTickWhileCasting    float64
	addedTickWhileNotCasting float64
}

// The tag on the metrics of a buff's share of the regen, a boost's or an energize buff's. The aura
// often shares its spell's action ID, whose mana cost has metrics of its own (a druid's own
// Innervate), and two metrics under one ID do not combine. Regen makes no threat, so the iteration's
// mana gain threat leaves these rows out.
const manaRegenBoostTag = 99997

// The metrics for a buff's share of the regen, tagged manaRegenBoostTag. Every buff of one spell (the
// player's copy, the external one) shares them.
func (unit *Unit) regenBuffMetrics(actionID ActionID) *ResourceMetrics {
	id := actionID.WithTag(manaRegenBoostTag)
	for _, metrics := range unit.Metrics.resources {
		if metrics.ActionID == id && metrics.Type == proto.ResourceType_ResourceTypeMana {
			return metrics
		}
	}
	return unit.NewManaMetrics(id)
}

// The MP5 of the buffs of one spell that restore mana on a period, such as Mana Spring or Blessing of
// Wisdom. It is part of the unit's MP5. The regen credits its share to the spell's own metrics, so the
// results list it the way the combat log does.
type manaEnergize struct {
	mp5     float64
	ticking float64 // The MP5 the regen rates hold, as of the last rate change.
	metrics *ResourceMetrics
}

// The MP5 field of the spell's energize buffs on this unit, which the buffs add their MP5 to as they
// come and go.
func (unit *Unit) ManaEnergizeMP5(spellID int32) *float64 {
	metrics := unit.regenBuffMetrics(ActionID{SpellID: spellID})
	for _, energize := range unit.manaEnergizes {
		if energize.metrics == metrics {
			return &energize.mp5
		}
	}
	energize := &manaEnergize{metrics: metrics}
	unit.manaEnergizes = append(unit.manaEnergizes, energize)
	return &energize.mp5
}

// Makes the MP5 the aura gives an energize buff's, whose ticks go to its spell's own metrics.
func (unit *Unit) AttachManaEnergize(aura *Aura, mp5 float64) *Aura {
	field := unit.ManaEnergizeMP5(aura.ActionID.SpellID)
	return aura.ApplyOnGain(func(_ *Aura, sim *Simulation) {
		*field += mp5
		unit.UpdateManaRegenRates(sim)
	}).ApplyOnExpire(func(_ *Aura, sim *Simulation) {
		*field -= mp5
		unit.UpdateManaRegenRates(sim)
	})
}

// An exclusive MP5 effect of a buff that restores mana on a period: the strongest of the category gives
// its MP5, whose ticks go to the aura's spell's own metrics.
func NewManaEnergizeExclusiveEffect(aura *Aura, category string, mp5 float64) {
	field := aura.Unit.ManaEnergizeMP5(aura.ActionID.SpellID)
	aura.NewExclusiveEffect(category+stats.MP5.StatName()+"Add", false, ExclusiveEffect{
		Priority: mp5,
		OnGain: func(ee *ExclusiveEffect, sim *Simulation) {
			*field += mp5
			ee.Aura.Unit.AddStatDynamic(sim, stats.MP5, mp5)
		},
		OnExpire: func(ee *ExclusiveEffect, sim *Simulation) {
			*field -= mp5
			ee.Aura.Unit.AddStatDynamic(sim, stats.MP5, -mp5)
		},
	})
}

// The boost the aura gives, made on the first call. A caller that changes a regen field while the
// aura is up tells the boost the same change.
func (unit *Unit) ManaRegenBoost(aura *Aura) *ManaRegenBoost {
	if boost := unit.manaRegenBoosts[aura]; boost != nil {
		return boost
	}
	boost := &ManaRegenBoost{metrics: unit.regenBuffMetrics(aura.ActionID), SpiritMult: 1}
	if unit.manaRegenBoosts == nil {
		unit.manaRegenBoosts = make(map[*Aura]*ManaRegenBoost)
	}
	unit.manaRegenBoosts[aura] = boost

	// Listing and unlisting the boost credits the regen so far under the old split and then recomputes it.
	aura.ApplyOnGain(func(_ *Aura, sim *Simulation) {
		unit.creditManaTicks()
		unit.activeManaRegenBoosts = append(unit.activeManaRegenBoosts, boost)
		unit.UpdateManaRegenRates(sim)
	}).ApplyOnExpire(func(_ *Aura, sim *Simulation) {
		unit.creditManaTicks()
		unit.activeManaRegenBoosts = slices.DeleteFunc(unit.activeManaRegenBoosts, func(b *ManaRegenBoost) bool { return b == boost })
		unit.UpdateManaRegenRates(sim)
	})
	return boost
}

// Takes the active boosts' factors back out of the regen per tick, the most recently gained first: each
// boost adds the difference its own factors make on top of the boosts gained before it, and what is
// left is the unit's own regen. A boost whose factors are at 1 adds nothing, and so does one that lowers
// the regen: what it takes comes off the boosts gained before it and then off the unit's own regen, so
// the rows still add up to the regen.
func (unit *Unit) updateUnboostedManaRegen() {
	casting, notCasting := unit.manaTickWhileCasting, unit.manaTickWhileNotCasting
	spiritMult := unit.PseudoStats.SpiritRegenMultiplier
	lostCasting, lostNotCasting := 0.0, 0.0
	for i, boost := range slices.Backward(unit.activeManaRegenBoosts) {

		spiritMult /= boost.SpiritMult
		forceFull := slices.ContainsFunc(unit.activeManaRegenBoosts[:i], func(b *ManaRegenBoost) bool { return b.ForcesFullSpiritRegen })
		withoutCasting := unit.manaRegenPerSecondWhileCasting(spiritMult, forceFull) * 2
		withoutNotCasting := unit.manaRegenPerSecondWhileNotCasting(spiritMult) * 2
		addedCasting, addedNotCasting := casting-withoutCasting+lostCasting, notCasting-withoutNotCasting+lostNotCasting
		boost.addedTickWhileCasting, boost.addedTickWhileNotCasting = max(addedCasting, 0), max(addedNotCasting, 0)
		lostCasting, lostNotCasting = min(addedCasting, 0), min(addedNotCasting, 0)
		casting, notCasting = withoutCasting, withoutNotCasting
	}
	unit.unboostedTickWhileCasting, unit.unboostedTickWhileNotCasting = casting+lostCasting, notCasting+lostNotCasting
}

func (unit *Unit) MultiplyManaRegenSpeed(sim *Simulation, multiplier float64) {
	if sim != nil {
		unit.creditManaTicks()
	}
	unit.manaRegenMultiplier *= multiplier
	unit.UpdateManaRegenRates(sim)
}

// Credits the regen for the ticks due now.
func (mb *manaBar) creditManaTicks() {
	if mb.sim == nil || mb.sim.isResetting {
		return
	}
	mb.creditManaTicksTo(mb.sim.manaTicks.lastDue(mb.sim))
}

// Credits the regen for the ticks after the last one credited, up to the tick at to. A tick before the
// end of the five-second rule window comes at the casting rate, and one after it at the full rate.
func (mb *manaBar) creditManaTicksTo(to time.Duration) {
	if mb.sim == nil || to <= mb.manaTicksCreditedTo {
		return
	}
	from := mb.manaTicksCreditedTo
	mb.manaTicksCreditedTo = to
	if !mb.unit.IsEnabled() {
		return
	}

	castingTo := max(from, min(mb.sim.manaTicks.last(mb.unit.PseudoStats.FiveSecondRuleRefreshTime-1), to))
	if castingTo > from {
		mb.addRegenTicks(from, castingTo, true)
	}
	if to > castingTo {
		mb.addRegenTicks(castingTo, to, false)
	}
}

// Adds the regen of the ticks after from up to the tick at to, one tick at a time, each capped at max
// mana. Each tick's regen is split between the rows: each active boost's addition and each energize
// buff's share to their own metrics and the rest to the regen row, each with its share of what the cap
// let through. Regen makes no threat. The log line names the ticks, so the timeline can show the mana at
// each.
func (mb *manaBar) addRegenTicks(from, to time.Duration, casting bool) {
	unit := mb.unit
	perTick, own, metrics := unit.manaTickWhileNotCasting, mb.unboostedTickWhileNotCasting, mb.manaNotCastingMetrics
	if casting {
		perTick, own, metrics = unit.manaTickWhileCasting, mb.unboostedTickWhileCasting, mb.manaCastingMetrics
	}
	perTick = max(0, perTick)
	boosted := own < perTick
	own = min(max(own, 0), perTick)

	energizedMP5 := 0.0
	for _, energize := range mb.manaEnergizes {
		energizedMP5 += energize.ticking
	}
	split := perTick > 0 && (boosted || energizedMP5 > 0)
	// The energize buffs' ticks are what manaRegenMultiplier makes of their MP5 over a tick, at most all of
	// the unit's own regen.
	perMP5 := unit.manaRegenMultiplier * manaTickDuration.Seconds() / 5
	if energizedMP5 > 0 {
		perMP5 = min(perMP5, own/energizedMP5)
	}

	ticks := int32((to - from) / manaTickDuration)
	oldMana := mb.currentMana
	for range ticks {
		newMana := min(mb.currentMana+perTick, unit.MaxMana())
		gained := newMana - mb.currentMana
		if !split {
			metrics.AddEvent(perTick, gained)
		} else {
			mb.splitRegenTick(perTick, gained, own, perMP5, boosted, casting, metrics)
		}
		unit.Metrics.ManaGained += gained
		mb.currentMana = newMana
	}

	if sim := mb.sim; sim.Log != nil {
		buffs := ""
		if split && perTick > own {
			buffs = fmt.Sprintf(", %0.3f of it from regen buffs", (perTick-own)*float64(ticks))
		}
		unit.Log(sim, "Gained %0.3f mana from %s%s (%0.3f --> %0.3f) of %0.0f total, "+regenStretchFormat+".",
			perTick*float64(ticks), metrics.ActionID, buffs, oldMana, mb.currentMana, unit.MaxMana(),
			from.Seconds(), to.Seconds(), ticks, (from + manaTickDuration).Seconds())
	}
}

// Records one tick of regen, perTick of which gained made it under the cap, across the rows.
func (mb *manaBar) splitRegenTick(perTick, gained, own, perMP5 float64, boosted, casting bool, metrics *ResourceMetrics) {
	share := gained / perTick
	for _, energize := range mb.manaEnergizes {
		if ticked := energize.ticking * perMP5; ticked > 0 {
			energize.metrics.AddEvent(ticked, ticked*share)
			own -= ticked
		}
	}
	if own > 0 {
		metrics.AddEvent(own, own*share)
	}
	for _, boost := range mb.activeManaRegenBoosts {
		added := boost.addedTickWhileNotCasting
		if casting {
			added = boost.addedTickWhileCasting
		}
		if boosted && added > 0 {
			boost.metrics.AddEvent(added, added*share)
		}
	}
}

// Starts the regen over at the current time, as a summoned pet's bar does: the ticks due so far are not
// its own.
func (mb *manaBar) restartRegen() {
	if mb.sim != nil {
		mb.manaTicksCreditedTo = max(mb.manaTicksCreditedTo, mb.sim.manaTicks.lastDue(mb.sim))
	}
}

// Runs onTick at each mana tick, right after the tick's regen, so it reads the mana the tick leaves. For
// a gain that comes with the regen, such as Aspect of the Viper's.
func (unit *Unit) RegisterManaTickEffect(onTick func(sim *Simulation)) {
	unit.RegisterResetEffect(func(sim *Simulation) {
		pa := &PendingAction{
			NextActionAt: sim.manaTicks.first + manaTickDuration,
			Priority:     ActionPriorityRegen,
		}
		pa.OnAction = func(sim *Simulation) {
			if unit.IsEnabled() {
				unit.creditManaTicksTo(sim.CurrentTime)
				onTick(sim)
			}
			pa.NextActionAt = sim.CurrentTime + manaTickDuration
			sim.AddPendingAction(pa)
		}
		sim.AddPendingAction(pa)
	})
}

// Returns the amount of time this Unit would need to wait in order to reach
// the desired amount of mana, via mana regen.
//
// Assumes that desiredMana > currentMana. Calculation assumes the Unit
// will not take any actions during this period that would reset the 5-second rule.
func (unit *Unit) TimeUntilManaRegen(desiredMana float64) time.Duration {
	// +1 at the end is to deal with floating point math rounding errors.
	manaNeeded := desiredMana - unit.CurrentMana()
	regenTime := NeverExpires

	regenWhileCasting := unit.ManaRegenPerSecondWhileCasting()
	if regenWhileCasting != 0 {
		regenTime = DurationFromSeconds(manaNeeded/regenWhileCasting) + 1
	}

	// TODO: this needs to have access to the sim to see current time vs unit.PseudoStats.FiveSecondRule.
	//  it is possible that we have been waiting.
	//  In practice this function is always used right after a previous cast so no big deal for now.
	if regenTime > time.Second*5 {
		regenTime = time.Second * 5
		manaNeeded -= regenWhileCasting * 5
		// now we move into spirit based regen.
		regenTime += DurationFromSeconds(manaNeeded / unit.ManaRegenPerSecondWhileNotCasting())
	}

	return regenTime
}

// The grid the mana bars regenerate on, a tick every manaTickDuration from the start of the prepull.
type manaTicks struct {
	first time.Duration // The start of the prepull, where the grid starts. The first tick comes a tick later.

	// The time a pending action below ActionPriorityRegen last ran at. A tick lands at its time after the
	// swings, the tasks and the pending actions of ActionPriorityRegen and above, so a read at that time
	// sees it only from the first action below that on.
	belowRegenAt time.Duration
}

func (mt *manaTicks) reset(sim *Simulation) {
	mt.first = sim.Environment.PrepullStartTime()
	mt.belowRegenAt = NeverExpires
}

// The last tick at or before t.
func (mt *manaTicks) last(t time.Duration) time.Duration {
	return mt.first + (t-mt.first)/manaTickDuration*manaTickDuration
}

// The last tick a read now sees.
func (mt *manaTicks) lastDue(sim *Simulation) time.Duration {
	if mt.belowRegenAt == sim.CurrentTime {
		return mt.last(sim.CurrentTime)
	}
	return mt.last(sim.CurrentTime - 1)
}

// Starts the regen of every player's and pet's mana bar, counting from the start of the prepull.
func (sim *Simulation) enableManaTicks() {
	enable := func(mb *manaBar) {
		mb.sim = sim
		mb.manaTicksCreditedTo = sim.manaTicks.first
	}
	for _, party := range sim.Raid.Parties {
		for _, player := range party.Players {
			character := player.GetCharacter()
			if character.HasManaBar() {
				enable(&character.manaBar)
			}

			for _, petAgent := range character.PetAgents {
				if pet := petAgent.GetPet(); pet.HasManaBar() {
					enable(&pet.manaBar)
				}
			}
		}
	}
}

func (mb *manaBar) reset() {
	if mb.unit == nil {
		return
	}

	mb.currentMana = mb.unit.MaxMana()

	mb.manaRegenMultiplier = 1.0

	mb.oom = false
}

func (mb *manaBar) IsOOM() bool {
	return mb.oom
}

// Pets keep no OOM metrics, so they never go OOM.
func (mb *manaBar) StartOOMEvent(sim *Simulation) {
	if mb.oom || mb.unit.Type == PetUnit {
		return
	}
	mb.oom = true
	mb.oomStartedAt = sim.CurrentTime
	mb.unit.Metrics.MarkOOM(sim)
}
func (mb *manaBar) EndOOMEvent(sim *Simulation) {
	if !mb.oom {
		return
	}
	mb.oom = false
	mb.unit.Metrics.AddOOMTime(sim, sim.CurrentTime-mb.oomStartedAt)
}

type ManaCostOptions struct {
	BaseCostPercent float64 // The cost of the spell as a percentage (0-100) of the unit's base mana.
	FlatCost        int32   // Alternative to BaseCostPercent for giving a flat value.
	PercentModifier float64 // Will default to 1. PercentModifier stored as a float i.e. 40% reduction is (0.6 multiplier) to the base cost
}
type ManaCost struct {
	ResourceMetrics *ResourceMetrics
}

func newManaCost(spell *Spell, options ManaCostOptions) *SpellCost {
	return &SpellCost{
		spell:                   spell,
		BaseCost:                TernaryInt32(options.FlatCost > 0, options.FlatCost, int32(options.BaseCostPercent*spell.Unit.BaseMana)/100),
		PercentModifier:         TernaryFloat64(options.PercentModifier == 0, 1, options.PercentModifier),
		AdditivePercentModifier: 1,
		ResourceCostImpl: &ManaCost{
			ResourceMetrics: spell.Unit.NewManaMetrics(spell.ActionID),
		},
	}
}

// A running hardcast pays its cost when it completes; the mana left after that is what counts.
func (unit *Unit) manaAfterHardcast(sim *Simulation) float64 {
	mana := unit.CurrentMana()
	if unit.hardcastRuns(sim) {
		mana -= unit.Hardcast.Cost
	}
	return mana
}

// For a rotation that checks a mana cost itself: the current pass skips a spell it wants for its cost.
func (mb *manaBar) SkipForMana() {
	mb.costBlocked = true
}

func (mc *ManaCost) MeetsRequirement(sim *Simulation, spell *Spell) bool {
	spell.CurCast.Cost = spell.Cost.GetCurrentCost()
	return spell.CurCast.Cost <= 0 || spell.Unit.manaAfterHardcast(sim) >= spell.CurCast.Cost
}
func (mc *ManaCost) CostFailureReason(sim *Simulation, spell *Spell) string {
	return fmt.Sprintf("not enough mana (Mana After Cast = %0.03f, Mana Cost = %0.03f)", spell.Unit.manaAfterHardcast(sim), spell.CurCast.Cost)
}
func (mc *ManaCost) SpendCost(sim *Simulation, spell *Spell) {
	if spell.CurCast.Cost > 0 {
		spell.Unit.SpendMana(sim, spell.CurCast.Cost, mc.ResourceMetrics)
		spell.Unit.PseudoStats.FiveSecondRuleRefreshTime = max(sim.CurrentTime+time.Second*5, spell.Unit.Hardcast.Expires)
	}
}
func (mc *ManaCost) IssueRefund(_ *Simulation, _ *Spell) {}
