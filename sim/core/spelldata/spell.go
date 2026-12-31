package spelldata

import (
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
)

// What Power answers for a bar the spell does not use. Shared, like Nil and NilEffect, so a caller
// must not write through it.
var nilPower = &Power{}

// The client marks 51 instants - the hunter's shots and stings among them - with a negative cast
// time, which is no cast at all.
func (s *Spell) CastTime() time.Duration {
	return max(0, core.DurationFromMillis(s.CastTimeMs))
}

// SpellCooldowns.RecoveryTime. A spell gated by its category instead - Fire Blast and Cone of Cold
// share one - states that in CategoryCooldown.
func (s *Spell) Cooldown() time.Duration {
	return core.DurationFromMillis(s.CooldownMs)
}

func (s *Spell) CategoryCooldown() time.Duration {
	return core.DurationFromMillis(s.CategoryCooldownMs)
}

func (s *Spell) GCD() time.Duration {
	return core.DurationFromMillis(s.GCDMs)
}

// The game files state a permanent aura as -1, which is core.NeverExpires here.
func (s *Spell) Duration() time.Duration {
	if s.DurationMs == -1 {
		return core.NeverExpires
	}
	return core.DurationFromMillis(s.DurationMs)
}

// SpellMisc.MinDuration, to the millisecond: the game files state it in seconds as a float.
func (s *Spell) MissileMinDuration() time.Duration {
	return core.DurationFromMillis(math.Round(float64(s.MinDuration) * 1000))
}

// SpellAuraOptions.ProcCategoryRecovery: the internal cooldown between two procs.
func (s *Spell) ICD() time.Duration {
	return core.DurationFromMillis(s.ICDMs)
}

func (s *Spell) SpellSchool() core.SpellSchool {
	return s.School
}

func (s *Spell) DefenseTypeCore() core.DefenseType {
	return s.DefenseType
}

// The i-th effect the row carries, counted from 1 by position rather than by the game files'
// EffectIndex, which has gaps. Out of range answers NilEffect.
func (s *Spell) EffectN(i int) *Effect {
	if i < 1 || i > len(s.Effects) {
		return NilEffect
	}
	return &s.Effects[i-1]
}

// The effect at the game files' EffectIndex i, or NilEffect when the row carries none there.
func (s *Spell) EffectAtIndex(i uint8) *Effect {
	for j := range s.Effects {
		if s.Effects[j].Index == i {
			return &s.Effects[j]
		}
	}
	return NilEffect
}

// The one effect with this aura and misc value. Panics when none matches, and when two do: reading
// the first of several silently is the bug this shape exists to prevent, and EffectN is the way past
// it.
func (s *Spell) Effect(aura dbcenums.EffectAuraType, misc int32) *Effect {
	found, matches := -1, 0
	for i := range s.Effects {
		if s.Effects[i].Aura == aura && s.Effects[i].Misc == misc {
			matches++
			if found < 0 {
				found = i
			}
		}
	}
	if matches > 1 {
		panic(fmt.Sprintf("spell %d has %d effects with aura %d misc %d - index them instead",
			s.ID, matches, aura, misc))
	}
	if found < 0 {
		panic(fmt.Sprintf("spell %d has no effect with aura %d misc %d, in %d effects",
			s.ID, aura, misc, len(s.Effects)))
	}
	return &s.Effects[found]
}

// The first effect matching all three, or NilEffect. Zero matches anything it is given as: an aura of
// 0 on a direct effect is what the game files state there.
func (s *Spell) FindEffect(typ dbcenums.SpellEffectType, aura dbcenums.EffectAuraType, misc int32) *Effect {
	for i := range s.Effects {
		e := &s.Effects[i]
		if e.Type == typ && e.Aura == aura && e.Misc == misc {
			return e
		}
	}
	return NilEffect
}

// The effect carrying the spell's direct damage, whether it states an amount or a weapon multiplier.
// It sits on any of the weapon effects as readily as on school damage: a weapon effect states a
// multiplier or a flat bonus rather than an amount.
// An E_HEALTH_LEECH deals its amount as damage too.
func (s *Spell) DamageEffect() *Effect {
	return s.firstOfType(directDamageEffects...)
}

var directDamageEffects = []dbcenums.SpellEffectType{dbcenums.E_SCHOOL_DAMAGE, dbcenums.E_WEAPON_DAMAGE,
	dbcenums.E_WEAPON_PERCENT_DAMAGE, dbcenums.E_NORMALIZED_WEAPON_DMG,
	dbcenums.E_WEAPON_DAMAGE_NOSCHOOL, dbcenums.E_HEALTH_LEECH}

// Whether the spell resists all or nothing: a hit or tick that lands takes no partial resist (EV-0015).
// That is a magic row on the magic hit table whose damage its own aura deals, as a damage shield or on
// the aura's trigger (Holy Shield, Blessing of Sanctuary), or that deals damage and, beside the damage,
// applies an aura other than a dummy to an enemy (itself or through a spell it triggers at the enemy, as
// Shadowburn's soul shard aura), interrupts, or carries a dummy, script, energize or area trigger effect
// on any target. A shield that triggers a damage spell instead, as Lightning Shield and Shadowguard do,
// takes partial resists. Whether the hit roll also resists a binary spell in full at the target's
// average resist is not settled (EV-0016).
func (s *Spell) IsBinary() bool {
	if slices.Contains(binaryByID, s.ID) {
		return true
	}
	if s.School == 0 || s.School.Matches(core.SpellSchoolPhysical) || s.DefenseType != core.DefenseTypeMagic {
		return false
	}
	damage, beside := false, false
	for i := range s.Effects {
		e := &s.Effects[i]
		switch {
		case AppliesAura(e.Type) && (e.Aura == dbcenums.A_DAMAGE_SHIELD || e.Aura == dbcenums.A_PROC_TRIGGER_DAMAGE):
			return true
		case dealsDamage(e):
			damage = true
		case e.Type == dbcenums.E_INTERRUPT_CAST, e.Type == dbcenums.E_DUMMY, e.Type == dbcenums.E_SCRIPT_EFFECT,
			e.Type == dbcenums.E_ENERGIZE, e.Type == dbcenums.E_CREATE_AREATRIGGER:
			beside = true
		case appliesAnEnemyAura(e):
			beside = true
		case e.Type == dbcenums.E_TRIGGER_SPELL && e.HitsAnEnemy() &&
			slices.ContainsFunc(e.Trigger().Effects, func(t Effect) bool { return appliesAnEnemyAura(&t) }):
			beside = true
		}
	}
	return damage && beside
}

// The binary spells no shape of their rows tells apart, so they are listed: Ignite's ticks (12654), a
// fire periodic beside a dummy aura, and Avenger's Shield's ranks, on the ranged hit table (EV-0015).
var binaryByID = []int32{12654, 31935, 32699, 32700}

// Whether the effect applies an aura other than a dummy to an enemy.
func appliesAnEnemyAura(e *Effect) bool {
	return AppliesAura(e.Type) && e.Aura != dbcenums.A_DUMMY && e.Aura != dbcenums.A_PERIODIC_DUMMY && e.HitsAnEnemy()
}

// Whether the effect deals damage, directly or as a damage aura.
func dealsDamage(e *Effect) bool {
	if e.Type == dbcenums.E_POWER_BURN || slices.Contains(directDamageEffects, e.Type) {
		return true
	}
	if !AppliesAura(e.Type) {
		return false
	}
	switch e.Aura {
	case dbcenums.A_PERIODIC_DAMAGE, dbcenums.A_PERIODIC_LEECH, dbcenums.A_PERIODIC_DAMAGE_PERCENT,
		dbcenums.A_DAMAGE_SHIELD, dbcenums.A_PROC_TRIGGER_DAMAGE, dbcenums.A_PERIODIC_MANA_LEECH, dbcenums.A_POWER_BURN:
		return true
	}
	return false
}

// The effect a proc deals its damage through: the row's damage effect, or the A_PROC_TRIGGER_DAMAGE
// aura of a proc that deals its amount off its own trigger, with no spell below it: the shield
// spikes' 20 to 30.
func (s *Spell) ProcDamageEffect() *Effect {
	if e := s.DamageEffect(); e != NilEffect {
		return e
	}
	return s.FirstAura(dbcenums.A_PROC_TRIGGER_DAMAGE)
}

// The spell a proc row fires: what its A_PROC_TRIGGER_SPELL triggers, or, on a dummy proc the server
// scripts, the one spell its tooltip names where that spell restores a resource. Idol of Longevity's
// 28847 names 28848, the mana it refunds; most dummy procs name the spell they listen for instead,
// which fires nothing. Nil where the row fires nothing the store carries.
func (s *Spell) FiredSpell() *Spell {
	if e := s.FirstAura(dbcenums.A_PROC_TRIGGER_SPELL); e != NilEffect {
		return e.Trigger()
	}
	if s.FirstAura(dbcenums.A_DUMMY) != NilEffect && len(s.RefIDs) == 1 {
		if ref := Find(s.RefIDs[0]); ref.EnergizeEffect() != NilEffect {
			return ref
		}
	}
	return Nil
}

// A weapon strike's damage: its flat weapon-damage roll, the weapon damage and extra, all scaled by
// the spell's weapon percent, or taken whole where it states none. In game the percent scales the
// flat part too: Backstab rank 10's tooltip states 150% weapon damage plus 255, its flat 170 at 150%.
func (s *Spell) WeaponStrike(sim *core.Simulation, spell *core.Spell, weaponDamage, extra float64) float64 {
	flat := s.firstOfType(dbcenums.E_NORMALIZED_WEAPON_DMG, dbcenums.E_WEAPON_DAMAGE_NOSCHOOL,
		dbcenums.E_WEAPON_DAMAGE)
	return (flat.RollAt(sim, spell.Unit.Level) + weaponDamage + extra) * s.WeaponPercent()
}

// The share of the weapon damage a weapon strike deals, 1 where the spell states none.
func (s *Spell) WeaponPercent() float64 {
	if p := s.firstOfType(dbcenums.E_WEAPON_PERCENT_DAMAGE); p != NilEffect {
		return p.Percent()
	}
	return 1
}

// The effect granting the caster extra attacks, whose BasePoints is how many.
func (s *Spell) ExtraAttacksEffect() *Effect {
	return s.firstOfType(dbcenums.E_ADD_EXTRA_ATTACKS)
}

// The E_SUMMON effect, whose Misc is the creature it puts up, Misc2 its SummonProperties row and BasePoints how many,
// or the creature's health under one of HealthSummonProperties; NilEffect where the spell summons none.
func (s *Spell) SummonEffect() *Effect {
	return s.firstOfType(dbcenums.E_SUMMON)
}

// The SummonProperties rows whose summon puts up one creature with its base points as health: Gnomish Battle
// Chicken's 6866. The game files database carries no SummonProperties table.
var HealthSummonProperties = []int32{6866}

func (s *Spell) HealEffect() *Effect {
	return s.firstOfType(dbcenums.E_HEAL)
}

// The effect a proc's heal lands through: E_HEAL_PCT, a percentage of the target's maximum health
// (Recovery 1248759 reads 5), E_HEAL, an amount the effect rolls, or an A_PERIODIC_HEAL aura that
// heals the amount it rolls every period (Julie's Blessing 8348 reads 13 every 2 s).
func (s *Spell) ProcHealEffect() *Effect {
	if e := s.firstOfType(dbcenums.E_HEAL_PCT, dbcenums.E_HEAL); e != NilEffect {
		return e
	}
	return s.FirstAura(dbcenums.A_PERIODIC_HEAL)
}

// The A_PERIODIC_DAMAGE aura the spell applies, or NilEffect where it applies none.
func (s *Spell) PeriodicDamageEffect() *Effect {
	return s.FirstAura(dbcenums.A_PERIODIC_DAMAGE)
}

// The A_PERIODIC_TRIGGER_SPELL aura on the caster whose triggered spell damages an enemy, or NilEffect where the
// spell keeps none.
func (s *Spell) DamageTickAura() *Effect {
	for i := range s.Effects {
		if e := &s.Effects[i]; e.Aura == dbcenums.A_PERIODIC_TRIGGER_SPELL && e.Target[0] == dbcenums.TARGET_UNIT_CASTER &&
			e.Trigger().DamageEffect().HitsAnEnemy() {
			return e
		}
	}
	return NilEffect
}

// Whether the spell deals damage to an enemy: a damage effect or a periodic damage effect that hits one.
func (s *Spell) DamagesAnEnemy() bool {
	for _, e := range []*Effect{s.DamageEffect(), s.PeriodicDamageEffect()} {
		if e != NilEffect && e.HitsAnEnemy() {
			return true
		}
	}
	return false
}

// The A_SCHOOL_ABSORB aura the spell applies, or NilEffect where it applies none. Its Misc is the mask
// of the schools it absorbs, in core.SpellSchool's bits.
func (s *Spell) AbsorbEffect() *Effect {
	return s.FirstAura(dbcenums.A_SCHOOL_ABSORB)
}

func (s *Spell) EnergizeEffect() *Effect {
	return s.firstOfType(dbcenums.E_ENERGIZE)
}

func (s *Spell) CategoryCooldownEffect() *Effect {
	return s.firstOfType(dbcenums.E_MODIFY_COOLDOWNS_BY_CATEGORY)
}

// The effect a resource gain lands through: E_ENERGIZE, an amount into the bar its misc value names
// (Burst of Energy 24532 reads 60 energy), or an A_PERIODIC_ENERGIZE aura that restores the amount
// every period (Earthen Sigil 24884 reads 40 mana every 1 s).
func (s *Spell) ProcEnergizeEffect() *Effect {
	if e := s.EnergizeEffect(); e != NilEffect {
		return e
	}
	return s.FirstAura(dbcenums.A_PERIODIC_ENERGIZE)
}

// The effect that ticks: an aura application whose aura carries a per-tick value, which is damage,
// healing, mana or a spell fired each tick.
func (s *Spell) PeriodicEffect() *Effect {
	for i := range s.Effects {
		e := &s.Effects[i]
		if e.Type != dbcenums.E_APPLY_AURA {
			continue
		}
		switch e.Aura {
		case dbcenums.A_PERIODIC_DAMAGE, dbcenums.A_PERIODIC_HEAL, dbcenums.A_PERIODIC_ENERGIZE,
			dbcenums.A_PERIODIC_TRIGGER_SPELL, dbcenums.A_PERIODIC_LEECH:
			return e
		}
	}
	return NilEffect
}

func (s *Spell) firstOfType(types ...dbcenums.SpellEffectType) *Effect {
	for i := range s.Effects {
		if slices.Contains(types, s.Effects[i].Type) {
			return &s.Effects[i]
		}
	}
	return NilEffect
}

func (s *Spell) FirstAura(auras ...dbcenums.EffectAuraType) *Effect {
	for i := range s.Effects {
		if e := &s.Effects[i]; e.Type == dbcenums.E_APPLY_AURA && slices.Contains(auras, e.Aura) {
			return e
		}
	}
	return NilEffect
}

// The cost out of this bar, or a zero Power where the spell does not use it. Both the row's own and
// the shared zero one are the store's, so a caller must not write through what it gets back.
func (s *Spell) Power(t dbcenums.PowerType) *Power {
	for i := range s.Powers {
		if s.Powers[i].Type == t {
			return &s.Powers[i]
		}
	}
	return nilPower
}

// The cost in the units the sim spends: rage off the game files' 0-1000 bar, everything else as
// stated.
func (s *Spell) PowerCost(t dbcenums.PowerType) float64 {
	cost := float64(s.Power(t).Cost)
	if t.InTenths() {
		return cost / 10
	}
	return cost
}

// The cost of the bar the spell spends - the first SpellPower row - in the units PowerCost converts
// to. 0 for a spell with no SpellPower row.
func (s *Spell) Cost() float64 {
	if len(s.Powers) == 0 {
		return 0
	}
	return s.PowerCost(s.Powers[0].Type)
}

// How many of the item each cast consumes; 0 when it is not one of the spell's reagents.
func (s *Spell) ReagentCount(item int32) int32 {
	count := int32(0)
	for _, r := range s.Reagents {
		if r.Item == item {
			count += int32(r.Count)
		}
	}
	return count
}

// Spell.NameSubtext_lang's "Rank N" as a number; 0 for a spell the game files show no rank on, whose
// subtext is "Passive" or empty.
func (s *Spell) RankNumber() int32 {
	return rankOf(s)
}

// The name with its "Rank N" subtext, "Holy Fire Rank 8"; a spell the game files show no rank on keeps
// its name.
func (s *Spell) RankedName() string {
	if s.RankNumber() == 0 {
		return s.Name
	}
	return s.Name + " " + s.Rank
}

// The ranked name with the caster's label, "Holy Fire Rank 8 - Priest (#1)".
func (s *Spell) RankedLabel(owner *core.Unit) string {
	return s.RankedName() + " - " + owner.Label
}

// The spells the tooltip names, in the order it names them. An id the store does not carry is left
// out rather than answered as Nil.
func (s *Spell) Refs() []*Spell {
	return resolve(s.RefIDs)
}

// The spell an A_OVERRIDE_ACTIONBAR_SPELLS effect of overrider puts on the action bar in place of
// this one. It panics when overrider does not replace this spell.
func (s *Spell) OverriddenBy(overrider *Spell) *Spell {
	return MustFind(int32(overrider.Effect(dbcenums.A_OVERRIDE_ACTIONBAR_SPELLS, s.ID).BaseValue()))
}

// The form an A_MOD_SHAPESHIFT effect puts the caster in, or none.
func (s *Spell) ShapeshiftForm() dbcenums.ShapeshiftForm {
	for i := range s.Effects {
		if s.Effects[i].Aura == dbcenums.A_MOD_SHAPESHIFT {
			return dbcenums.ShapeshiftForm(s.Effects[i].Misc)
		}
	}
	return 0
}

// The spells whose effects fire this one, from the trigger index.
func (s *Spell) Drivers() []*Spell {
	return resolve(drivers[s.ID])
}

// Every spell this one's effects fire, deduped, in effect order, and then the ones a server-side
// handler casts off it.
func (s *Spell) Triggered() []*Spell {
	var ids []int32
	for _, e := range s.Effects {
		if e.TriggerID != 0 && !slices.Contains(ids, e.TriggerID) {
			ids = append(ids, e.TriggerID)
		}
	}
	for _, id := range handTriggers[s.ID] {
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return resolve(ids)
}

// A tick of a damage over time. The hit is rolled once, when the dot is applied, so the tick rolls
// none: a crit only where the row states Periodic Can Crit, on the crit of the dot spell's defense
// type, and the partial resist its school takes unless the spell is binary (EV-0017). TBC's core has no
// crit-only tick outcome (Forever's OutcomeTickMagicCrit and OutcomeTickPhysicalCrit), so a tick that
// can crit takes the crit-only outcome of a direct hit, which counts it as a hit rather than a tick.
func (s *Spell) TickOutcome(dot *core.Dot) core.OutcomeApplier {
	switch tickOutcomeKind(s.PeriodicCanCrit(), dot.Spell.DefenseType == core.DefenseTypeMagic) {
	case tickOutcomeMagicCrit:
		return dot.Spell.OutcomeMagicCrit
	case tickOutcomePhysicalCrit:
		return dot.Spell.OutcomeMeleeSpecialCritOnly
	default:
		return dot.OutcomeTick
	}
}

// What a tick of a magic damage over time is expected to deal: the crit share counts where the row
// states Periodic Can Crit, as the tick rolls it.
func (s *Spell) ExpectedMagicTickOutcome(spell *core.Spell) core.OutcomeApplier {
	if s.PeriodicCanCrit() {
		return spell.OutcomeExpectedMagicCrit
	}
	return spell.OutcomeExpectedMagicAlwaysHit
}

// Which of the three ticks the two flags pick. Split out so the choice can be asserted without a Dot.
const (
	tickOutcomeMagicCrit = iota
	tickOutcomePhysicalCrit
	tickOutcomePlain
)

func tickOutcomeKind(canCrit bool, magic bool) int {
	switch {
	case canCrit && magic:
		return tickOutcomeMagicCrit
	case canCrit:
		return tickOutcomePhysicalCrit
	default:
		return tickOutcomePlain
	}
}

func resolve(ids []int32) []*Spell {
	var out []*Spell
	for _, id := range ids {
		if s := Find(id); s != Nil {
			out = append(out, s)
		}
	}
	return out
}
