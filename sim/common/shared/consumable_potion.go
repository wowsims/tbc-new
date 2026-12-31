package shared

import (
	"fmt"
	"slices"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/dbcenums"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
	"github.com/wowsims/tbc/sim/core/stats"
)

// Thistle Tea, whose tooltip takes 2 energy off its 100 for each level over 40.
const thistleTeaID int32 = 7676

// A consumable whose on-use spell the potion builder runs on the user, on the item's cooldown and the
// category it shares. A potion is a major cooldown only while the consumes pick it. The other potions
// are the rotation's. A conjured item is one only while it is the spec's chosen one. Any other is one
// whenever the spec names it.
func NewSpellDataOnUseConsumable(itemID int32) {
	core.NewSpellDataConsumableEffect(itemID, func(agent core.Agent) {
		character := agent.GetCharacter()
		consumable := core.GetConsumableByID(itemID)
		if unsupported := ConsumableUnsupported(spelldata.MustFind(consumable.OnUse().BuffId)); len(unsupported) > 0 {
			panic(fmt.Sprintf("consumable %d casts a spell the builder cannot run: %v", itemID, unsupported))
		}
		RegisterOnUseConsumable(character, consumable)
	})
}

// Why the potion builder cannot run the spell, or nil where it can.
func ConsumableUnsupported(row *spelldata.Spell) []string {
	_, unsupported := consumablePartsOf(row)
	return unsupported
}

// Whether the parts of a consumable's spell the builder models restore power, and whether they heal
// or absorb.
func ConsumableRestores(row *spelldata.Spell) (power, survival bool) {
	parts, _ := consumablePartsOf(row)
	survival = parts.absorb != nil
	for _, e := range parts.gains {
		if gainedResource(e) == proto.ResourceType_ResourceTypeHealth {
			survival = true
		} else {
			power = true
		}
	}
	return power, survival
}

type consumableParts struct {
	// The heals and the gains of mana, rage and energy.
	gains  []*spelldata.Effect
	absorb *spelldata.Effect
	// Whether the spell buffs a stat for its duration.
	buffs bool
	// The auras other spells it triggers put on the user: Fel Mana Potion's Fel Ache.
	triggered  []*spelldata.Spell
	selfDamage *spelldata.Effect
}

func consumablePartsOf(row *spelldata.Spell) (consumableParts, []string) {
	var parts consumableParts
	var unsupported []string
	if row == spelldata.Nil {
		return parts, []string{"the spell has no row in the store"}
	}

	for i := range row.Effects {
		e := &row.Effects[i]
		kind := e.Type.String()
		if e.Type == dbcenums.E_APPLY_AURA {
			kind = e.Aura.String()
		}

		ticks := e.Aura == dbcenums.A_PERIODIC_HEAL || e.Aura == dbcenums.A_PERIODIC_ENERGIZE
		switch {
		case e.Target[0] != dbcenums.TARGET_UNIT_CASTER:
			unsupported = append(unsupported, fmt.Sprintf("%s lands on implicit target %d, not the user", kind, e.Target[0]))
		case e.Type == dbcenums.E_HEAL, e.Type == dbcenums.E_ENERGIZE, ticks:
			if gainedResource(e) == proto.ResourceType_ResourceTypeNone {
				unsupported = append(unsupported, fmt.Sprintf("%s fills power type %d", kind, e.Misc))
				continue
			}
			parts.gains = append(parts.gains, e)
			if ticks && (e.PeriodMs <= 0 || row.DurationMs <= 0) {
				unsupported = append(unsupported, fmt.Sprintf("%s states no period or no duration to tick over", kind))
			}
		case e.Aura == dbcenums.A_SCHOOL_ABSORB:
			if parts.absorb != nil {
				unsupported = append(unsupported, "a second absorb")
			}
			parts.absorb = e
		case e.Type == dbcenums.E_SCHOOL_DAMAGE:
			if parts.selfDamage != nil {
				unsupported = append(unsupported, "a second hit on the user")
			}
			parts.selfDamage = e
		case e.Type == dbcenums.E_TRIGGER_SPELL && len(StatConsumableUnsupported(e.Trigger())) == 0 && putsAurasOnTheUser(e.Trigger()):
			parts.triggered = append(parts.triggered, e.Trigger())
		case e.ParsedAura():
			parts.buffs = true
		default:
			unsupported = append(unsupported, fmt.Sprintf("%s, which no consumable builder models", kind))
		}
	}

	if row.WhileSeated() {
		unsupported = append(unsupported, fmt.Sprintf("%d restores only while the user sits, out of combat", row.ID))
	}
	if (parts.buffs || parts.absorb != nil) && row.DurationMs <= 0 {
		unsupported = append(unsupported, fmt.Sprintf("%d states no duration for its aura", row.ID))
	}
	return parts, unsupported
}

// The resource a heal or an energize fills, or none for a bar the sim does not keep.
func gainedResource(e *spelldata.Effect) proto.ResourceType {
	if e.Type == dbcenums.E_HEAL || e.Aura == dbcenums.A_PERIODIC_HEAL {
		return proto.ResourceType_ResourceTypeHealth
	}
	switch dbcenums.PowerType(e.Misc) {
	case dbcenums.POWER_MANA:
		return proto.ResourceType_ResourceTypeMana
	case dbcenums.POWER_RAGE:
		return proto.ResourceType_ResourceTypeRage
	case dbcenums.POWER_ENERGY:
		return proto.ResourceType_ResourceTypeEnergy
	}
	return proto.ResourceType_ResourceTypeNone
}

// Registers the spell of an on-use consumable and its major cooldown. What ConsumableUnsupported names of its row
// is left to the caller. One that fills a rage or energy bar the character lacks registers nothing and returns nil:
// no class without the bar can use it.
func RegisterOnUseConsumable(character *core.Character, consumable core.Consumable) *core.Spell {
	itemEffect := consumable.OnUse()
	row := spelldata.MustFind(itemEffect.BuffId)
	parts, _ := consumablePartsOf(row)
	if !hasBarsFor(character, parts.gains) {
		return nil
	}
	actionID := core.ActionID{ItemID: consumable.Id}
	potion := consumable.Type == proto.ConsumableType_ConsumableTypePotion
	conjured := consumable.Type == proto.ConsumableType_ConsumableTypeConjured

	var uses []func(sim *core.Simulation)
	mcd := core.MajorCooldown{}
	var buff *core.StatBuffAura
	if parts.buffs {
		buff = character.NewTemporaryStatsAura(consumable.Name, actionID, consumable.Stats, row.Duration())
		mcd.Type = buff.InferCDType()
		uses = append(uses, buff.Activate)
		if potion {
			mcd.BuffAura = buff
		}
	}
	for _, debuff := range parts.triggered {
		aura := character.GetOrRegisterAura(spelldata.AuraConfig(debuff, spelldata.Label(fmt.Sprintf("%s Debuff (%d)", consumable.Name, debuff.ID))))
		spelldata.ParseEffects(character, aura, debuff)
		uses = append(uses, aura.Activate)
	}
	if parts.absorb != nil {
		shield := newConsumableShield(character, consumable, row, parts.absorb)
		mcd.Type = core.CooldownTypeSurvival
		uses = append(uses, shield)
	}

	if parts.selfDamage != nil {
		uses = append(uses, newConsumableSelfDamage(character, consumable, row, parts.selfDamage))
	}

	var gains []consumableGain
	for _, e := range parts.gains {
		gain := newConsumableGain(character, consumable, row, e)
		gains = append(gains, gain)
		uses = append(uses, gain.apply)
		switch {
		case gain.resource == proto.ResourceType_ResourceTypeHealth || mcd.Type == core.CooldownTypeSurvival:
			mcd.Type = core.CooldownTypeSurvival
		case gain.resource == proto.ResourceType_ResourceTypeMana:
			mcd.Type = core.CooldownTypeMana
		default:
			mcd.Type = core.CooldownTypeDPS
		}
	}

	config := core.SpellConfig{
		ActionID: actionID,
		Flags:    core.SpellFlagNoOnCastComplete | core.SpellFlagAPL,
		Cast:     ConsumableCast(character, itemEffect, row),
	}
	sharedCD := config.Cast.SharedCD.Duration
	switch {
	case potion:
		// Encounter only, so the prepull takes the potion placeholders instead of one potion, which keeps
		// the rotation in step with the consumes.
		config.Flags |= core.SpellFlagPotion | core.SpellFlagEncounterOnly
	case conjured:
		config.Flags |= core.SpellFlagConjured
	}
	config.ApplyEffects = func(sim *core.Simulation, _ *core.Unit, spell *core.Spell) {
		for _, use := range uses {
			use(sim)
		}
		if sim.CurrentTime < 0 && sharedCD > 0 {
			spell.SharedCD.Set(sim.CurrentTime + sharedCD)
			character.UpdateMajorCooldowns()
		}
	}

	spell := character.RegisterSpell(config)
	if buff != nil {
		spell.RelatedSelfBuff = buff.Aura
	}
	if potion && !character.IsPickedPotion(consumable.Id) {
		return spell
	}
	mcd.Spell = spell
	// One that heals waits for the missing health, and one that only absorbs or raises survival stats for a tank. On
	// anyone else either would spend the cooldown it shares with the mana items for nothing. A Heroic Potion raises
	// Strength beside its health, so anyone uses it.
	heals := func(gain consumableGain) bool { return gain.resource == proto.ResourceType_ResourceTypeHealth }
	restores := func(gain consumableGain) bool { return !heals(gain) }
	defends := len(gains) == 0 && (parts.absorb != nil || raisesSurvivalAlone(consumable.Stats))
	// A rejuvenation potion goes by the mana, unless it is the defensive pick or there is no mana.
	defensivePick := character.Consumables.DefensivePotId == consumable.Id && character.Consumables.ResourcePotId != consumable.Id
	byHealth := slices.ContainsFunc(gains, heals) && (!slices.ContainsFunc(gains, restores) || defensivePick || !character.HasManaBar())
	if slices.ContainsFunc(gains, heals) && !byHealth {
		mcd.Type = core.CooldownTypeMana // Not held back until a tank's HP % for defensive cooldowns.
	}
	mcd.ShouldActivate = func(_ *core.Simulation, character *core.Character) bool {
		switch {
		case conjured && character.Consumables.ConjuredId != consumable.Id:
			return false
		case defends:
			return character.Metrics.IsTanking()
		case byHealth && character.HasHpPercentForDefensives():
			return true
		}
		return !slices.ContainsFunc(gains, func(gain consumableGain) bool { return heals(gain) == byHealth && !gain.fits() })
	}
	character.AddMajorCooldown(mcd)
	return spell
}

func raisesSurvivalAlone(raised stats.Stats) bool {
	survival := false
	for stat, amount := range raised {
		if amount <= 0 {
			continue
		}
		if !slices.Contains(core.SurvivalStats, stats.Stat(stat)) {
			return false
		}
		survival = true
	}
	return survival
}

func hasBarsFor(character *core.Character, gains []*spelldata.Effect) bool {
	return !slices.ContainsFunc(gains, func(e *spelldata.Effect) bool {
		switch gainedResource(e) {
		case proto.ResourceType_ResourceTypeRage:
			return !character.HasRageBar()
		case proto.ResourceType_ResourceTypeEnergy:
			return !character.HasEnergyBar()
		}
		return false
	})
}

func newConsumableShield(character *core.Character, consumable core.Consumable, row *spelldata.Spell, absorb *spelldata.Effect) func(sim *core.Simulation) {
	schools := core.SpellSchool(absorb.Misc)
	config := spelldata.AuraConfig(row, spelldata.Label(consumable.Name))
	config.ActionID = core.ActionID{ItemID: consumable.Id}
	var amount float64
	shield := character.NewDamageAbsorptionAura(core.AbsorptionAuraConfig{
		Aura:                     config,
		ShieldStrengthCalculator: func(_ *core.Unit) float64 { return amount },
		ShouldApplyToResult: func(_ *core.Simulation, spell *core.Spell, _ *core.SpellResult, _ bool) bool {
			return spell.SpellSchool.Matches(schools)
		},
	})
	return func(sim *core.Simulation) {
		amount = absorb.Roll(sim)
		shield.Activate(sim)
	}
}

// The damage a rune deals to its user, a hit of its own under tag 1. The row has no defense type, so it always lands,
// meets no resistance and crits at the class base spell crit (EV-0045, EV-0046).
func newConsumableSelfDamage(character *core.Character, consumable core.Consumable, row *spelldata.Spell, damage *spelldata.Effect) func(sim *core.Simulation) {
	hit := character.RegisterSpell(core.SpellConfig{
		ItemID: consumable.Id, Tag: 1,
		SpellSchool:      core.SpellSchool(row.School),
		ProcMask:         core.ProcMaskEmpty,
		Flags:            core.SpellFlagNoOnCastComplete | core.SpellFlagPassiveSpell | core.SpellFlagIgnoreResists,
		DamageMultiplier: 1,
		ThreatMultiplier: 1,
		ApplyEffects: func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
			spell.CalcAndDealDamage(sim, target, damage.Roll(sim), spell.OutcomeBaseSpellCrit)
		},
	})
	return func(sim *core.Simulation) { hit.Cast(sim, &character.Unit) }
}

// One heal or gain of mana, rage or energy, at once or every period of the spell's duration.
type consumableGain struct {
	resource proto.ResourceType
	apply    func(sim *core.Simulation)
	// Whether the whole gain fits under the bar's maximum, allowing for five seconds of mana regen. Rage
	// always fits.
	fits func() bool
}

func newConsumableGain(character *core.Character, consumable core.Consumable, row *spelldata.Spell, e *spelldata.Effect) consumableGain {
	gain := consumableGain{resource: gainedResource(e), fits: func() bool { return true }}
	metrics := character.Metrics.NewResourceMetrics(core.ActionID{ItemID: consumable.Id}, gain.resource)

	bonus, less := 1.0, 0.0
	raisedByAlchStone := gain.resource == proto.ResourceType_ResourceTypeMana || gain.resource == proto.ResourceType_ResourceTypeHealth
	if raisedByAlchStone && consumable.Type == proto.ConsumableType_ConsumableTypePotion && character.HasAlchStone() {
		bonus = 1.4
	}
	if consumable.Id == thistleTeaID {
		less = 2 * max(0, core.CharacterLevel-40)
	}
	low, high := e.Min()-less, e.Max()-less

	restore := func(sim *core.Simulation) {
		amount := low
		if high > low {
			amount = sim.RollWithLabel(low, high, consumable.Name)
		}
		if gain.resource == proto.ResourceType_ResourceTypeHealth {
			amount *= character.PseudoStats.HealingTakenMultiplier
		}
		character.ExecuteResourceGain(sim, gain.resource, amount*bonus, metrics)
	}

	ticks := 1
	gain.apply = restore
	if e.PeriodMs > 0 {
		ticks = int(row.DurationMs / e.PeriodMs)
		gain.apply = func(sim *core.Simulation) {
			core.StartPeriodicAction(sim, core.PeriodicActionOptions{
				Period:   e.Period(),
				NumTicks: ticks,
				Priority: core.ActionPriorityDOT,
				OnAction: restore,
			})
		}
	}

	most := high * bonus * float64(ticks)
	switch gain.resource {
	case proto.ResourceType_ResourceTypeMana:
		gain.fits = func() bool {
			return character.MaxMana()-(character.CurrentMana()+character.ManaRegenPerSecondWhileCasting()*5) >= most
		}
	case proto.ResourceType_ResourceTypeEnergy:
		gain.fits = func() bool { return character.MaximumEnergy()-character.CurrentEnergy() >= most }
	case proto.ResourceType_ResourceTypeHealth:
		gain.fits = func() bool {
			return character.MaxHealth()-character.CurrentHealth() >= most*character.PseudoStats.HealingTakenMultiplier
		}
	}
	return gain
}

// The item's own cooldown and the category cooldown it shares. -1 on the item's effect, and a category
// of 0, defer to the spell.
type consumableCooldowns struct {
	cooldownMs, category, categoryMs int32
}

func consumableCooldownsOf(itemEffect *proto.ItemEffect, row *spelldata.Spell) consumableCooldowns {
	onUse := itemEffect.GetOnUse()
	c := consumableCooldowns{cooldownMs: onUse.CooldownMs, category: onUse.CategoryId, categoryMs: onUse.CategoryCooldownMs}
	if c.cooldownMs < 0 {
		c.cooldownMs = row.CooldownMs
	}
	if c.category <= 0 {
		c.category = int32(row.Category)
	}
	if c.categoryMs < 0 {
		c.categoryMs = row.CategoryCooldownMs
	}
	if c.category <= 0 || c.categoryMs <= 0 {
		c.category, c.categoryMs = 0, 0
	}
	return c
}

// The cast the spell states, on the item's cooldown and the category cooldown it shares.
func ConsumableCast(character *core.Character, itemEffect *proto.ItemEffect, row *spelldata.Spell) core.CastConfig {
	c := consumableCooldownsOf(itemEffect, row)
	cast := spelldata.Cast(row)
	if c.cooldownMs > 0 {
		cast.CD = core.Cooldown{Timer: character.NewTimer(), Duration: time.Millisecond * time.Duration(c.cooldownMs)}
	}
	if c.category > 0 {
		cast.SharedCD = core.Cooldown{Timer: character.GetOrInitSpellCategoryTimer(c.category), Duration: time.Millisecond * time.Duration(c.categoryMs)}
	}
	return cast
}
