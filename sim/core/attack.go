package core

import (
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

// ReplaceMHSwing is called right before a main hand auto attack fires.
// It must never return nil, but either a replacement spell or the passed in regular mhSwingSpell.
// This allows for abilities that convert a white attack into a yellow attack.
type ReplaceMHSwing func(sim *Simulation, mhSwingSpell *Spell) *Spell

// Represents a generic weapon. Pets / unarmed / various other cases don't use
// actual weapon items so this is an abstraction of a Weapon.
type Weapon struct {
	BaseDamageMin        float64
	BaseDamageMax        float64
	StoneDamage          float64 // The flat damage of the wearer's weapon stones, on top of the base damage.
	AttackPowerPerDPS    float64
	SwingSpeed           float64
	NormalizedSwingSpeed float64
	SpellSchool          SpellSchool
	MinRange             float64
	MaxRange             float64
}

func (weapon *Weapon) DPS() float64 {
	if weapon.SwingSpeed == 0 {
		return 0
	}
	return weapon.AverageDamage() / weapon.SwingSpeed
}

func newWeaponFromUnarmed() Weapon {
	// These numbers are probably wrong but nobody cares.
	return Weapon{
		BaseDamageMin:        0,
		BaseDamageMax:        0,
		SwingSpeed:           1,
		NormalizedSwingSpeed: 1,
		AttackPowerPerDPS:    DefaultAttackPowerPerDPS,
		MaxRange:             MaxMeleeRange,
	}
}

func getWeaponMaxRange(item *Item) float64 {
	switch item.RangedWeaponType {
	case proto.RangedWeaponType_RangedWeaponTypeUnknown:
		return MaxMeleeRange
	case proto.RangedWeaponType_RangedWeaponTypeWand:
	case proto.RangedWeaponType_RangedWeaponTypeThrown:
		return 30
	default:
		return 35
	}

	return 35
}

func getWeaponMinRange(item *Item) float64 {
	switch item.RangedWeaponType {
	case proto.RangedWeaponType_RangedWeaponTypeThrown:
	case proto.RangedWeaponType_RangedWeaponTypeUnknown:
	case proto.RangedWeaponType_RangedWeaponTypeWand:
		return 0.
	default:
		// TODO: Hunters swing and shoot from one spot, 5.8 yards center to center, with no 8 yard dead
		// zone; here melee range (up to 5) and this minimum (over 5) never overlap (EV-0011).
		return 5
	}

	return 0
}

func newWeaponFromItem(item *Item, bonusDps float64) Weapon {
	normalizedWeaponSpeed := 2.4
	if item.WeaponType == proto.WeaponType_WeaponTypeDagger {
		normalizedWeaponSpeed = 1.7
	} else if item.HandType == proto.HandType_HandTypeTwoHand {
		normalizedWeaponSpeed = 3.3
	} else if item.RangedWeaponType != proto.RangedWeaponType_RangedWeaponTypeUnknown {
		normalizedWeaponSpeed = 2.8
	}

	return Weapon{
		BaseDamageMin:        item.WeaponDamageMin + item.Enchant.WeaponDamage + bonusDps*item.SwingSpeed,
		BaseDamageMax:        item.WeaponDamageMax + item.Enchant.WeaponDamage + bonusDps*item.SwingSpeed,
		SwingSpeed:           item.SwingSpeed,
		NormalizedSwingSpeed: normalizedWeaponSpeed,
		AttackPowerPerDPS:    DefaultAttackPowerPerDPS,
		MinRange:             getWeaponMinRange(item),
		MaxRange:             getWeaponMaxRange(item),
	}
}

// Returns weapon stats using the main hand equipped weapon.
func (character *Character) WeaponFromMainHand() Weapon {
	if weapon := character.GetMHWeapon(); weapon != nil {
		return newWeaponFromItem(weapon, character.PseudoStats.BonusMHDps)
	} else {
		return newWeaponFromUnarmed()
	}
}

// Returns weapon stats using the off-hand equipped weapon.
func (character *Character) WeaponFromOffHand() Weapon {
	if weapon := character.GetOHWeapon(); weapon != nil {
		return newWeaponFromItem(weapon, character.PseudoStats.BonusOHDps)
	} else {
		return Weapon{}
	}
}

// Returns weapon stats using the ranged equipped weapon.
func (character *Character) WeaponFromRanged() Weapon {
	if weapon := character.GetRangedWeapon(); weapon != nil {
		return newWeaponFromItem(weapon, character.PseudoStats.BonusRangedDps)
	} else {
		return Weapon{}
	}
}

func (weapon *Weapon) GetSpellSchool() SpellSchool {
	if weapon.SpellSchool == SpellSchoolNone {
		return SpellSchoolPhysical
	} else {
		return weapon.SpellSchool
	}
}

func (weapon *Weapon) EnemyWeaponDamage(sim *Simulation, attackPower float64, damageSpread float64) float64 {
	// Maximum damage range is 133% of minimum damage; AP contribution is % of minimum damage roll.
	// Patchwerk follows special damage range rules.
	// TODO: Scrape more logs to determine these values more accurately. AP defined in constants.go

	rand := 1 + damageSpread*sim.RandomFloat("Enemy Weapon Damage")
	return weapon.BaseDamageMin * (rand + max(0, attackPower*EnemyAutoAttackAPCoefficient))
}

func (weapon *Weapon) BaseDamage(sim *Simulation) float64 {
	return weapon.BaseDamageMin + (weapon.BaseDamageMax-weapon.BaseDamageMin)*sim.RandomFloat("Weapon Base Damage") + weapon.StoneDamage
}

func (weapon *Weapon) AverageDamage() float64 {
	return (weapon.BaseDamageMin+weapon.BaseDamageMax)/2 + weapon.StoneDamage
}

func (weapon *Weapon) CalculateWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return weapon.BaseDamage(sim) + (weapon.SwingSpeed*attackPower)/weapon.AttackPowerPerDPS
}

func (weapon *Weapon) CalculateAverageWeaponDamage(attackPower float64) float64 {
	return weapon.AverageDamage() + (weapon.SwingSpeed*attackPower)/weapon.AttackPowerPerDPS
}

func (weapon *Weapon) CalculateNormalizedWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return weapon.BaseDamage(sim) + (weapon.NormalizedSwingSpeed*attackPower)/weapon.AttackPowerPerDPS
}

func (unit *Unit) MHWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return unit.AutoAttacks.mh.CalculateWeaponDamage(sim, attackPower)
}
func (unit *Unit) MHNormalizedWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return unit.AutoAttacks.mh.CalculateNormalizedWeaponDamage(sim, attackPower)
}

func (unit *Unit) OHWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return 0.5 * unit.AutoAttacks.oh.CalculateWeaponDamage(sim, attackPower)
}
func (unit *Unit) OHNormalizedWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return 0.5 * unit.AutoAttacks.oh.CalculateNormalizedWeaponDamage(sim, attackPower)
}
func (unit *Unit) RangedNormalizedWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return unit.AutoAttacks.ranged.CalculateNormalizedWeaponDamage(sim, attackPower)
}

func (unit *Unit) RangedWeaponDamage(sim *Simulation, attackPower float64) float64 {
	return unit.AutoAttacks.ranged.CalculateWeaponDamage(sim, attackPower)
}

// The damage a point of attack power adds to the weapon damage helpers above.
func (unit *Unit) MHWeaponDamagePerAttackPower() float64 {
	return unit.AutoAttacks.mh.SwingSpeed / unit.AutoAttacks.mh.AttackPowerPerDPS
}
func (unit *Unit) MHNormalizedWeaponDamagePerAttackPower() float64 {
	return unit.AutoAttacks.mh.NormalizedSwingSpeed / unit.AutoAttacks.mh.AttackPowerPerDPS
}
func (unit *Unit) OHNormalizedWeaponDamagePerAttackPower() float64 {
	return 0.5 * unit.AutoAttacks.oh.NormalizedSwingSpeed / unit.AutoAttacks.oh.AttackPowerPerDPS
}

type MeleeDamageCalculator func(attackPower float64, bonusWeaponDamage float64) float64

// Returns whether this hit effect is associated with the main-hand weapon.
func (spell *Spell) IsMH() bool {
	return spell.ProcMask.Matches(ProcMaskMeleeMH)
}

// Returns whether this hit effect is associated with the off-hand weapon.
func (spell *Spell) IsOH() bool {
	return spell.ProcMask.Matches(ProcMaskMeleeOH)
}

// Returns whether this hit effect is associated with either melee weapon.
func (spell *Spell) IsMelee() bool {
	return spell.ProcMask.Matches(ProcMaskMelee)
}

// Returns whether this hit effect is associated with a ranged weapon.
func (spell *Spell) IsRanged() bool {
	return spell.ProcMask.Matches(ProcMaskRanged)
}

func (aa *AutoAttacks) MH() *Weapon {
	return aa.mh.getWeapon()
}

func (aa *AutoAttacks) SetMH(weapon Weapon) {
	weapon.StoneDamage = aa.character.weaponStoneDamage
	aa.mh.setWeapon(weapon)
}

func (aa *AutoAttacks) OH() *Weapon {
	return aa.oh.getWeapon()
}

func (aa *AutoAttacks) SetOH(weapon Weapon) {
	weapon.StoneDamage = aa.character.weaponStoneDamage
	aa.oh.setWeapon(weapon)
}

func (aa *AutoAttacks) Ranged() *Weapon {
	return aa.ranged.getWeapon()
}

func (aa *AutoAttacks) SetRanged(weapon Weapon) {
	weapon.StoneDamage = aa.character.weaponStoneDamage
	aa.ranged.Weapon = weapon
	// The weapon taken off or put on may change the haste.
	aa.ranged.updateSwingDuration(aa.ranged.unit.TotalRangedHasteMultiplier())
	aa.ranged.spell.MinRange = weapon.MinRange
	if weapon.SwingSpeed == 0 {
		aa.ranged.swingAt = NeverExpires
	}
}

func (aa *AutoAttacks) MHAuto() *Spell {
	return aa.mh.spell
}

func (aa *AutoAttacks) SetMHSpell(spell *Spell) {
	aa.mh.spell = spell
}

func (aa *AutoAttacks) OHAuto() *Spell {
	return aa.oh.spell
}

func (aa *AutoAttacks) SetOHSpell(spell *Spell) {
	aa.oh.spell = spell
}

func (aa *AutoAttacks) RangedAuto() *Spell {
	return aa.ranged.spell
}

func (aa *AutoAttacks) MainhandSwingAt() time.Duration {
	return aa.mh.swingAt
}

func (aa *AutoAttacks) MainhandPreviousSwing() time.Duration {
	return aa.mh.previousSwing
}

func (aa *AutoAttacks) OffhandSwingAt() time.Duration {
	return aa.oh.swingAt
}

func (aa *AutoAttacks) OffhandPreviousSwing() time.Duration {
	return aa.oh.previousSwing
}

// Returns the time at which the next ranged attack will occur.
func (aa *AutoAttacks) NextRangedAttackAt() time.Duration {
	return aa.ranged.swingAt
}

func (aa *AutoAttacks) PreviousRangedAttack() time.Duration {
	return aa.ranged.previousSwing
}

// Ranged swings have a 0.5s 'windup' time before they can fire, affected by haste.
// This function computes the amount of windup time based on the current haste.
func (aa *AutoAttacks) RangedSwingWindup() time.Duration {
	return time.Duration(float64(time.Millisecond*500) / aa.character.TotalRangedHasteMultiplier())
}

func (aa *AutoAttacks) SetOffhandSwingAt(offhandSwingAt time.Duration) {
	aa.oh.swingAt = offhandSwingAt
}

func (aa *AutoAttacks) SetReplaceMHSwing(replaceSwing ReplaceMHSwing) {
	aa.mh.replaceSwing = replaceSwing
}

func (aa *AutoAttacks) SetReplaceOHSwing(replaceSwing ReplaceMHSwing) {
	aa.oh.replaceSwing = replaceSwing
}

func (aa *AutoAttacks) MHConfig() *SpellConfig {
	return &aa.mh.config
}

func (aa *AutoAttacks) OHConfig() *SpellConfig {
	return &aa.oh.config
}

func (aa *AutoAttacks) RangedConfig() *SpellConfig {
	return &aa.ranged.config
}

type WeaponAttack struct {
	Weapon

	agent Agent
	unit  *Unit

	config SpellConfig
	spell  *Spell

	replaceSwing ReplaceMHSwing

	swingAt       time.Duration
	previousSwing time.Duration

	// When the next swing would naturally be ready in an uncontested
	// rotation, ignoring DelayRangedUntil / DelayMeleeBy / PauseMeleeBy.
	// Used to compute the "auto delay" reported on the timeline.
	naturalReadyAt time.Duration

	// Set by swing() immediately before firing the cast, read by the ranged
	// auto-attack ModifyCast to populate cast.AutoSwingDelay.
	pendingSwingDelay time.Duration

	curSwingSpeed    float64
	curSwingDuration time.Duration
	enabled          bool
}

func (wa *WeaponAttack) getWeapon() *Weapon {
	return &wa.Weapon
}

func (wa *WeaponAttack) setWeapon(weapon Weapon) {
	wa.Weapon = weapon
	wa.updateSwingDuration(wa.curSwingSpeed)
}

// inlineable stub for swing
func (wa *WeaponAttack) trySwing(sim *Simulation) time.Duration {
	if sim.CurrentTime < wa.swingAt {
		return wa.swingAt
	}
	return wa.swing(sim)
}

func (wa *WeaponAttack) swing(sim *Simulation) time.Duration {
	// The swing of the other hand at this same instant can swap to a set without a weapon for this one.
	if !wa.enabled {
		return NeverExpires
	}

	attackSpell := wa.spell

	if wa.replaceSwing != nil {
		// Need to check APL here to allow last-moment HS queue casts.
		wa.unit.ReactToEvent(sim, false, false)

		// Need to check this again in case the DoNextAction call swapped items.
		if wa.replaceSwing != nil {
			// Allow MH swing to be overridden for abilities like Heroic Strike.
			attackSpell = wa.replaceSwing(sim, attackSpell)
		}
	}

	// Update swing timer BEFORE the cast, so that APL checks for TimeToNextAuto behave correctly
	// if the attack causes APL evaluations (e.g. from rage gain).
	wa.previousSwing = wa.swingAt
	wa.swingAt = sim.CurrentTime + wa.curSwingDuration

	// Capture how late this swing is vs. when it would have been ready in an
	// uncontested rotation, then advance naturalReadyAt for the next cycle.
	// Clamped to >=0 because parry haste can bring a swing in before its uncontested time.
	wa.pendingSwingDelay = max(0, sim.CurrentTime-wa.naturalReadyAt)
	wa.naturalReadyAt = wa.swingAt
	wa.logSwingDelay(sim, attackSpell)

	attackSpell.Cast(sim, wa.unit.CurrentTarget)

	if !sim.Options.Interactive && (wa.unit.Rotation != nil) && !wa.unit.Metrics.isTanking {
		wa.unit.ReactToEvent(sim, false, true)
	}

	return wa.swingAt
}

// logSwingDelay logs how late a player's melee swing went off against an uncontested rotation, for the
// timeline's delay band. It names the spell the swing casts, so a queued Heroic Strike or Raptor Strike
// carries the delay too. Under 1ms is rounding and stays silent. Auto Shot logs its own delay when its
// windup starts.
func (wa *WeaponAttack) logSwingDelay(sim *Simulation, spell *Spell) {
	if sim.Log == nil || wa.unit.Type != PlayerUnit || wa.pendingSwingDelay <= time.Millisecond || wa == &wa.unit.AutoAttacks.ranged {
		return
	}
	if readyAt := sim.CurrentTime - wa.pendingSwingDelay; readyAt > 0 {
		wa.unit.Log(sim, "%s delayed by %s, was ready at %s", spell.ActionID, wa.pendingSwingDelay, readyAt)
	}
}

func (wa *WeaponAttack) updateSwingDuration(curSwingSpeed float64) {
	wa.curSwingSpeed = curSwingSpeed
	wa.curSwingDuration = DurationFromSeconds(wa.SwingSpeed / wa.curSwingSpeed)
}

func (wa *WeaponAttack) addWeaponAttack(sim *Simulation, swingSpeed float64) {
	if !wa.enabled {
		return
	}

	wa.updateSwingDuration(swingSpeed)
	sim.addWeaponAttack(wa)
	sim.rescheduleWeaponAttack(wa.swingAt)
}

type AutoAttacks struct {
	AutoSwingMelee    bool
	AutoSwingRanged   bool
	RandomMeleeOffset bool

	IsDualWielding bool

	character *Character

	mh     WeaponAttack
	oh     WeaponAttack
	ranged WeaponAttack // Runs its own timer: melee swings neither reset nor delay it (EV-0011).

	// Wakes a melee-weaver's rotation when an out-of-range MH swing comes ready.
	meleeWeaveWakeup *PendingAction
}

// Options for initializing auto attacks.
type AutoAttackOptions struct {
	MainHand        Weapon
	OffHand         Weapon
	Ranged          Weapon
	AutoSwingMelee  bool // If true, core engine will handle calling SwingMelee() for you.
	AutoSwingRanged bool // If true, core engine will handle calling SwingRanged() for you.
	ReplaceMHSwing  ReplaceMHSwing
	ProcMask        ProcMask // If set will replace the ProcMask for any weapon spells configured.
}

func (unit *Unit) EnableAutoAttacks(agent Agent, options AutoAttackOptions) {
	if options.MainHand.AttackPowerPerDPS == 0 {
		options.MainHand.AttackPowerPerDPS = DefaultAttackPowerPerDPS
	}
	if options.OffHand.AttackPowerPerDPS == 0 {
		options.OffHand.AttackPowerPerDPS = DefaultAttackPowerPerDPS
	}

	unit.AutoAttacks = AutoAttacks{
		AutoSwingMelee:    options.AutoSwingMelee,
		AutoSwingRanged:   options.AutoSwingRanged,
		RandomMeleeOffset: true,

		IsDualWielding: options.OffHand.SwingSpeed != 0,

		character: agent.GetCharacter(),

		mh: WeaponAttack{
			agent:        agent,
			unit:         unit,
			Weapon:       options.MainHand,
			replaceSwing: options.ReplaceMHSwing,
		},
		oh: WeaponAttack{
			agent:  agent,
			unit:   unit,
			Weapon: options.OffHand,
		},
		ranged: WeaponAttack{
			agent:  agent,
			unit:   unit,
			Weapon: options.Ranged,
		},
	}

	unit.AutoAttacks.mh.config = SpellConfig{
		OtherID: proto.OtherAction_OtherActionAttack, Tag: 1,
		SpellSchool: options.MainHand.GetSpellSchool(),
		DefenseType: DefenseTypeMelee,
		ProcMask:    Ternary(options.ProcMask == ProcMaskUnknown, ProcMaskMeleeMHAuto, options.ProcMask),
		Flags:       SpellFlagMeleeMetrics | SpellFlagNoOnCastComplete,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: 1,

		ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
			baseDamage := spell.Unit.MHWeaponDamage(sim, spell.MeleeAttackPower(target))

			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWhite)
		},

		ExpectedInitialDamage: func(sim *Simulation, target *Unit, spell *Spell, _ bool) *SpellResult {
			baseDamage := spell.Unit.AutoAttacks.MH().CalculateAverageWeaponDamage(spell.MeleeAttackPower(target))
			return spell.CalcDamage(sim, target, baseDamage, spell.OutcomeExpectedMeleeWhite)
		},
	}

	unit.AutoAttacks.oh.config = SpellConfig{
		OtherID: proto.OtherAction_OtherActionAttack, Tag: 2,
		SpellSchool: options.OffHand.GetSpellSchool(),
		DefenseType: DefenseTypeMelee,
		ProcMask:    Ternary(options.ProcMask == ProcMaskUnknown, ProcMaskMeleeOHAuto, options.ProcMask),
		Flags:       SpellFlagMeleeMetrics | SpellFlagNoOnCastComplete,

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,

		BonusCoefficient: 1,

		ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
			baseDamage := spell.Unit.OHWeaponDamage(sim, spell.MeleeAttackPower(target))

			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWhite)
		},
	}

	unit.AutoAttacks.ranged.config = SpellConfig{
		OtherID:      proto.OtherAction_OtherActionShoot,
		SpellSchool:  options.Ranged.GetSpellSchool(),
		DefenseType:  DefenseTypeRanged,
		ProcMask:     Ternary(options.ProcMask == ProcMaskUnknown, ProcMaskRangedAuto, options.ProcMask),
		Flags:        SpellFlagMeleeMetrics,
		MissileSpeed: 40,
		MinRange:     unit.AutoAttacks.ranged.MinRange,
		MaxRange:     unit.AutoAttacks.ranged.MaxRange,

		Cast: CastConfig{
			DefaultCast: Cast{
				CastTime: 1,
			},

			ModifyCast: func(sim *Simulation, spell *Spell, cast *Cast) {
				cast.CastTime = spell.CastTime()

				// Emit an "auto delayed" log line whenever the ranged auto fired
				// later than it would have in an uncontested rotation. Below 1ms
				// is treated as rounding noise so the common case stays silent.
				delay := unit.AutoAttacks.RangedPendingSwingDelay()
				readyAt := sim.CurrentTime - delay
				if sim.Log != nil && delay > time.Millisecond && readyAt > 0 {
					spell.Unit.Log(sim, "%s delayed by %s, was ready at %s", spell.ActionID, delay, readyAt)
				}
			},

			CastTime: func(spell *Spell) time.Duration {
				return unit.AutoAttacks.RangedSwingWindup()
			},
		},

		DamageMultiplier:         1,
		DamageMultiplierAdditive: 1,
		ThreatMultiplier:         1,
		BonusCoefficient:         1,

		ApplyEffects: func(sim *Simulation, target *Unit, spell *Spell) {
			baseDamage := spell.Unit.RangedWeaponDamage(sim, spell.RangedAttackPower(target))

			result := spell.CalcDamage(sim, target, baseDamage, spell.OutcomeRangedHitAndCrit)

			spell.WaitTravelTime(sim, func(sim *Simulation) {
				spell.DealDamage(sim, result)
			})

			// Have to react an extra time here to allow for movement actions (melee weaving)
			unit.ReactToEvent(sim, false, true)
		},
	}

	if unit.Type == EnemyUnit {
		unit.AutoAttacks.mh.config.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			ap := max(0, spell.Unit.stats[stats.AttackPower])
			baseDamage := spell.Unit.AutoAttacks.mh.EnemyWeaponDamage(sim, ap, spell.Unit.PseudoStats.DamageSpread)

			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeEnemyMeleeWhite)
		}
		unit.AutoAttacks.oh.config.ApplyEffects = func(sim *Simulation, target *Unit, spell *Spell) {
			ap := max(0, spell.Unit.stats[stats.AttackPower])
			baseDamage := spell.Unit.AutoAttacks.mh.EnemyWeaponDamage(sim, ap, spell.Unit.PseudoStats.DamageSpread) * 0.5

			spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeEnemyMeleeWhite)
		}
	}
}

func (aa *AutoAttacks) finalize() {
	if aa.AutoSwingMelee {
		aa.mh.spell = aa.mh.unit.GetOrRegisterSpell(aa.mh.config)

		// Will keep keep the OH spell registered for Item swapping
		aa.oh.spell = aa.oh.unit.GetOrRegisterSpell(aa.oh.config)
	}
	if aa.AutoSwingRanged {
		aa.ranged.spell = aa.ranged.unit.GetOrRegisterSpell(aa.ranged.config)
	}
}

// Whether there is a ranged weapon to swing. An empty slot has no swing speed.
func (aa *AutoAttacks) canSwingRanged() bool {
	return aa.AutoSwingRanged && aa.ranged.SwingSpeed > 0
}

func (aa *AutoAttacks) anyEnabled() bool {
	return aa.mh.enabled || aa.oh.enabled || aa.ranged.enabled
}

func (aa *AutoAttacks) reset(sim *Simulation) {
	if !aa.AutoSwingMelee && !aa.AutoSwingRanged {
		return
	}

	aa.meleeWeaveWakeup = nil

	aa.mh.enabled = false
	aa.oh.enabled = false
	aa.ranged.enabled = false

	aa.mh.previousSwing = -NeverExpires
	aa.mh.swingAt = NeverExpires
	aa.oh.previousSwing = -NeverExpires
	aa.oh.swingAt = NeverExpires

	if aa.AutoSwingMelee {
		aa.mh.updateSwingDuration(aa.mh.unit.TotalMeleeHasteMultiplier())
		aa.mh.previousSwing = -aa.MainhandSwingSpeed()
		aa.mh.swingAt = 0
		aa.mh.naturalReadyAt = 0

		if aa.IsDualWielding {
			aa.resetOffHandSwing()
		}

		// Each enemy opens at its own point in its swing timer, so a pack does not swing in volleys.
		if aa.mh.unit.Type == EnemyUnit {
			offset := time.Duration(sim.RandomFloat("Enemy Swing Offset") * float64(aa.MainhandSwingSpeed()))
			aa.mh.previousSwing += offset
			aa.mh.swingAt += offset
			aa.mh.naturalReadyAt += offset
			if aa.IsDualWielding {
				aa.oh.previousSwing += offset
				aa.oh.swingAt += offset
				aa.oh.naturalReadyAt += offset
			}
		}
	}

	aa.ranged.previousSwing = -NeverExpires
	aa.ranged.swingAt = NeverExpires

	if aa.canSwingRanged() {
		aa.ranged.updateSwingDuration(aa.ranged.unit.TotalRangedHasteMultiplier())
		aa.ranged.previousSwing = -aa.RangedSwingSpeed()
		aa.ranged.swingAt = 0
		aa.ranged.naturalReadyAt = 0
	}
}

// The off hand opens half its weapon speed into the fight, a full swing after its last one.
func (aa *AutoAttacks) resetOffHandSwing() {
	aa.oh.updateSwingDuration(aa.oh.unit.TotalMeleeHasteMultiplier())
	aa.oh.previousSwing = -aa.OffhandSwingSpeed()
	aa.oh.swingAt = DurationFromSeconds(aa.oh.SwingSpeed / 2)
	aa.oh.naturalReadyAt = aa.oh.swingAt
}

func (aa *AutoAttacks) startPull(sim *Simulation) {
	if !aa.AutoSwingMelee && !aa.AutoSwingRanged {
		return
	}

	if aa.mh.unit.CurrentTarget == nil {
		return
	}

	if aa.anyEnabled() {
		return
	}

	if aa.AutoSwingMelee {
		if aa.mh.swingAt == NeverExpires {
			aa.mh.swingAt = 0
			aa.mh.naturalReadyAt = 0
		}

		if aa.IsDualWielding {
			if aa.oh.IsInRange() {
				aa.oh.enabled = true
				aa.oh.addWeaponAttack(sim, aa.oh.unit.TotalMeleeHasteMultiplier())
			}
		}

		if aa.mh.IsInRange() {
			aa.mh.enabled = true
			aa.mh.addWeaponAttack(sim, aa.mh.unit.TotalMeleeHasteMultiplier())
		}
	}

	if aa.canSwingRanged() {
		if aa.ranged.swingAt == NeverExpires {
			aa.ranged.swingAt = 0
			aa.ranged.naturalReadyAt = 0
		}
		if aa.ranged.IsInRange() {
			aa.ranged.enabled = true
			aa.ranged.addWeaponAttack(sim, aa.ranged.unit.TotalRangedHasteMultiplier())
		}
	}
}

func (wa *WeaponAttack) IsInRange() bool {
	return (wa.MinRange == 0. || wa.MinRange < wa.unit.DistanceFromTarget) && (wa.MaxRange == 0. || wa.MaxRange >= wa.unit.DistanceFromTarget)
}

// Stops the auto swing action for the rest of the iteration. Used for pets
// after being disabled.
func (aa *AutoAttacks) CancelAutoSwing(sim *Simulation) {
	aa.CancelMeleeSwing(sim)
	aa.CancelRangedSwing(sim)
}

// Re-enables the auto swing action for the iteration
func (aa *AutoAttacks) EnableAutoSwing(sim *Simulation) {
	aa.EnableMeleeSwing(sim)
	aa.EnableRangedSwing(sim)
}

func (aa *AutoAttacks) EnableMeleeSwing(sim *Simulation) {
	if !aa.AutoSwingMelee || sim.isInPrepull {
		return
	}

	if aa.mh.unit.CurrentTarget == nil {
		return
	}

	aa.mh.swingAt = max(aa.mh.swingAt, sim.CurrentTime, 0)
	if aa.mh.IsInRange() && !aa.mh.enabled {
		aa.mh.enabled = true
		aa.mh.addWeaponAttack(sim, aa.mh.unit.TotalMeleeHasteMultiplier())
	}

	if aa.IsDualWielding && !aa.oh.enabled {
		var offset time.Duration
		// When entering melee range from ranged, the offhand will start at half the swing duration
		if aa.AutoSwingRanged {
			aa.oh.updateSwingDuration(aa.oh.unit.TotalMeleeHasteMultiplier())
			offset = aa.oh.curSwingDuration / 2
		}
		aa.oh.swingAt = max(aa.oh.swingAt, sim.CurrentTime+offset, 0)
		if aa.oh.IsInRange() {
			aa.oh.enabled = true
			aa.oh.addWeaponAttack(sim, aa.oh.unit.TotalMeleeHasteMultiplier())
		}
	}

	if !aa.IsDualWielding {
		if aa.oh.enabled {
			sim.removeWeaponAttack(&aa.oh)
			aa.oh.enabled = false
		}
		aa.oh.swingAt = NeverExpires
	}
}

func (aa *AutoAttacks) EnableRangedSwing(sim *Simulation) {
	if !aa.canSwingRanged() || aa.ranged.enabled || sim.isInPrepull {
		return
	}

	if aa.ranged.unit.CurrentTarget == nil {
		return
	}

	aa.ranged.swingAt = max(aa.ranged.swingAt, sim.CurrentTime, 0)
	aa.ranged.naturalReadyAt = aa.ranged.swingAt
	if aa.ranged.IsInRange() {
		aa.ranged.enabled = true
		aa.ranged.addWeaponAttack(sim, aa.ranged.unit.TotalRangedHasteMultiplier())
	}
}

// Starts the ranged swing where the weapon in hand reaches the target and stops it where it does not.
func (aa *AutoAttacks) updateRangedSwing(sim *Simulation) {
	if aa.canSwingRanged() && aa.ranged.IsInRange() {
		aa.EnableRangedSwing(sim)
	} else {
		aa.CancelRangedSwing(sim)
	}
}

func (aa *AutoAttacks) CancelMeleeSwing(sim *Simulation) {
	if !aa.AutoSwingMelee {
		return
	}

	if aa.mh.enabled {
		sim.removeWeaponAttack(&aa.mh)
		aa.mh.enabled = false
	}

	if aa.IsDualWielding && aa.oh.enabled {
		aa.oh.enabled = false
		sim.removeWeaponAttack(&aa.oh)
	}
}

func (aa *AutoAttacks) CancelRangedSwing(sim *Simulation) {
	if !aa.AutoSwingRanged || !aa.ranged.enabled {
		return
	}

	aa.ranged.enabled = false
	sim.removeWeaponAttack(&aa.ranged)
}

// scheduleMeleeWeaveWakeup wakes the rotation when the out-of-range MH swing comes
// ready, so a weaver parked behind its GCD can move back into melee on time.
func (aa *AutoAttacks) scheduleMeleeWeaveWakeup(sim *Simulation) {
	if !aa.AutoSwingMelee || !aa.AutoSwingRanged {
		return
	}
	aa.cancelMeleeWeaveWakeup(sim)
	pa := &PendingAction{
		NextActionAt: max(aa.mh.swingAt, sim.CurrentTime),
		Priority:     ActionPriorityAuto,
		OnAction: func(sim *Simulation) {
			if !aa.mh.IsInRange() {
				aa.mh.unit.ReactToEvent(sim, false, true)
			}
		},
	}
	aa.meleeWeaveWakeup = pa
	sim.AddPendingAction(pa)
}

func (aa *AutoAttacks) cancelMeleeWeaveWakeup(sim *Simulation) {
	if aa.meleeWeaveWakeup != nil && !aa.meleeWeaveWakeup.consumed {
		aa.meleeWeaveWakeup.Cancel(sim)
	}
	aa.meleeWeaveWakeup = nil
}

// weaveWakeupAfterCast wakes the rotation the instant a hardcast finishes so a
// weaver can move in for a pending out-of-range swing during GCD downtime. Gated
// on an outstanding weave wakeup, which is only scheduled for ranged-swing units
// mid-excursion (so turret/non-weaving units are never woken).
func (aa *AutoAttacks) weaveWakeupAfterCast(sim *Simulation) {
	if aa.meleeWeaveWakeup != nil && aa.mh.swingAt <= sim.CurrentTime {
		aa.mh.unit.ReactToEvent(sim, false, true)
	}
}

// The amount of time between two MH swings.
func (aa *AutoAttacks) MainhandSwingSpeed() time.Duration {
	return aa.mh.curSwingDuration
}

// The amount of time between two OH swings.
func (aa *AutoAttacks) OffhandSwingSpeed() time.Duration {
	return aa.oh.curSwingDuration
}

// The amount of time between two Ranged swings.
func (aa *AutoAttacks) RangedSwingSpeed() time.Duration {
	return aa.ranged.curSwingDuration
}

func (aa *AutoAttacks) MainHandPendingSwingDelay() time.Duration {
	return aa.mh.pendingSwingDelay
}

func (aa *AutoAttacks) RangedPendingSwingDelay() time.Duration {
	return aa.ranged.pendingSwingDelay
}

// Optionally replaces the given swing spell with an Agent-specified MH Swing replacer.
// This is for effects like Heroic Strike or Raptor Strike.
func (aa *AutoAttacks) MaybeReplaceMHSwing(sim *Simulation, mhSwingSpell *Spell) *Spell {
	if aa.mh.replaceSwing == nil {
		return mhSwingSpell
	}

	// Allow MH swing to be overridden for abilities like Heroic Strike.
	return aa.mh.replaceSwing(sim, mhSwingSpell)
}

func (aa *AutoAttacks) UpdateSwingTimers(sim *Simulation) {
	if !aa.anyEnabled() {
		return
	}

	if aa.AutoSwingRanged && aa.ranged.enabled {
		aa.ranged.updateSwingDuration(aa.ranged.unit.TotalRangedHasteMultiplier())
		// ranged attack speed changes aren't applied mid-"swing"
	}

	if aa.AutoSwingMelee && aa.mh.enabled {
		oldSwingSpeed := aa.mh.curSwingSpeed
		aa.mh.updateSwingDuration(aa.mh.unit.TotalMeleeHasteMultiplier())
		f := oldSwingSpeed / aa.mh.curSwingSpeed
		aa.mh.rescaleSwing(sim, f)

		if aa.IsDualWielding && aa.oh.enabled {
			aa.oh.updateSwingDuration(aa.oh.unit.TotalMeleeHasteMultiplier())
			aa.oh.rescaleSwing(sim, f)
		}
	}
}

// Stretches what is left of the running swing by the attack speed factor f. The uncontested ready time
// stretches with it, so a haste change does not count as a swing delay.
func (wa *WeaponAttack) rescaleSwing(sim *Simulation, f float64) {
	rescale := func(at time.Duration) time.Duration {
		if remaining := at - sim.CurrentTime; remaining > 0 {
			return sim.CurrentTime + time.Duration(float64(remaining)*f)
		}
		return at
	}
	wa.swingAt = rescale(wa.swingAt)
	wa.naturalReadyAt = rescale(wa.naturalReadyAt)
	sim.rescheduleWeaponAttack(wa.swingAt)
}

// Desyncs the offhand swing
func (aa *AutoAttacks) DesyncOffHand(sim *Simulation, readyAt time.Duration) {
	if !aa.AutoSwingMelee { // if not auto swinging, don't auto restart.
		return
	}
	if aa.IsDualWielding {
		aa.oh.swingAt = readyAt + aa.oh.curSwingDuration
		aa.oh.swingAt += aa.oh.curSwingDuration / 2
		sim.rescheduleWeaponAttack(aa.oh.swingAt)
	}
}

// StopMeleeUntil should be used whenever a non-melee spell is cast. It stops melee, then restarts it
// at end of cast, but with a reset swing timer (as if swings had just landed).
func (aa *AutoAttacks) StopMeleeUntil(sim *Simulation, readyAt time.Duration) {
	if !aa.AutoSwingMelee { // if not auto swinging, don't auto restart.
		return
	}

	aa.mh.swingAt = readyAt + aa.mh.curSwingDuration
	sim.rescheduleWeaponAttack(aa.mh.swingAt)

	if aa.IsDualWielding {
		aa.oh.swingAt = readyAt + aa.oh.curSwingDuration
		sim.rescheduleWeaponAttack(aa.oh.swingAt)
	}
}

func (aa *AutoAttacks) StopRangedUntil(sim *Simulation, readyAt time.Duration) {
	if !aa.canSwingRanged() { // if not auto swinging, don't auto restart.
		return
	}

	aa.ranged.swingAt = readyAt + aa.ranged.curSwingDuration
	sim.rescheduleWeaponAttack(aa.ranged.swingAt)
}

// Delays all swing timers for the specified amount.
func (aa *AutoAttacks) DelayMeleeBy(sim *Simulation, delay time.Duration) {
	if delay <= 0 {
		return
	}

	aa.mh.swingAt += delay
	sim.rescheduleWeaponAttack(aa.mh.swingAt)

	if aa.IsDualWielding {
		aa.oh.swingAt += delay
		sim.rescheduleWeaponAttack(aa.oh.swingAt)
	}
}

// PauseMeleeBy will prevent any swing from completing for the specified time.
// This replicates a /stopattack and /startattack with a brief "pause" in the middle.
// It's possible that no swing time is lost if the pauseTime is less than the remaining swing time.
// Used by Rogue Gouge
func (aa *AutoAttacks) PauseMeleeBy(sim *Simulation, pauseTime time.Duration) {
	if !aa.AutoSwingMelee {
		return
	}

	timeToResume := sim.CurrentTime + pauseTime
	if aa.mh.swingAt < timeToResume {
		aa.mh.swingAt = timeToResume
		sim.rescheduleWeaponAttack(aa.mh.swingAt)
	}
	if aa.IsDualWielding && aa.oh.swingAt < timeToResume {
		aa.oh.swingAt = timeToResume
		sim.rescheduleWeaponAttack(aa.oh.swingAt)
	}
}

func (aa *AutoAttacks) DelayRangedUntil(sim *Simulation, readyAt time.Duration) {
	if readyAt <= aa.ranged.swingAt {
		return
	}

	aa.ranged.swingAt = readyAt
	sim.rescheduleWeaponAttack(aa.ranged.swingAt)
}

// SwingAt reports when the main hand, off hand and ranged swings are due, so a
// caller that is about to pause them can put them back if the pause ends early.
func (aa *AutoAttacks) SwingAt() (mhAt time.Duration, ohAt time.Duration, rangedAt time.Duration) {
	return aa.mh.swingAt, aa.oh.swingAt, aa.ranged.swingAt
}

// ResumeMeleeAt undoes the unused part of a PauseMeleeBy, restoring the swing
// times it pushed out. The swing timer is treated as having kept running, so a
// swing that came due during the pause fires as soon as it ends. Swings are
// only ever moved earlier, never past their original time and never into the
// past.
func (aa *AutoAttacks) ResumeMeleeAt(sim *Simulation, mhAt time.Duration, ohAt time.Duration) {
	if !aa.AutoSwingMelee {
		return
	}

	if resumeAt := max(sim.CurrentTime, mhAt); resumeAt < aa.mh.swingAt {
		aa.mh.swingAt = resumeAt
		sim.rescheduleWeaponAttack(aa.mh.swingAt)
	}

	if aa.IsDualWielding {
		if resumeAt := max(sim.CurrentTime, ohAt); resumeAt < aa.oh.swingAt {
			aa.oh.swingAt = resumeAt
			sim.rescheduleWeaponAttack(aa.oh.swingAt)
		}
	}
}

// ResumeRangedAt is ResumeMeleeAt for the ranged swing.
func (aa *AutoAttacks) ResumeRangedAt(sim *Simulation, readyAt time.Duration) {
	if resumeAt := max(sim.CurrentTime, readyAt); resumeAt < aa.ranged.swingAt {
		aa.ranged.swingAt = resumeAt
		sim.rescheduleWeaponAttack(aa.ranged.swingAt)
	}
}

// Returns the time at which the next melee attack will occur.
func (aa *AutoAttacks) NextAttackAt() time.Duration {
	return min(aa.mh.swingAt, aa.oh.swingAt)
}

// Returns the time at which the next attack will occur.
func (aa *AutoAttacks) NextAnyAttackAt() time.Duration {
	return min(min(aa.mh.swingAt, aa.oh.swingAt), aa.ranged.swingAt)
}

// Used to prevent artificial Haste breakpoints arising from APL evaluations after autos occurring at
// locally optimal timings.
func (aa *AutoAttacks) RandomizeMeleeTiming(sim *Simulation) {
	if !aa.AutoSwingMelee || (aa.character != nil && aa.character.DistanceFromTarget > MaxMeleeRange) {
		return
	}

	reactionTime := 100 * time.Millisecond
	if aa.character != nil {
		reactionTime = aa.character.ReactionTime
	}

	randomAutoOffset := time.Duration(sim.RandomFloat("Melee Timing")*float64(reactionTime.Milliseconds())) * time.Millisecond
	aa.DelayMeleeBy(sim, randomAutoOffset)
}

// Returns whether a PPM-based effect procced.
// Using NewPPMManager() is preferred; this function should only be used when
// the attacker is not known at initialization time.
func (aa *AutoAttacks) PPMProc(sim *Simulation, ppm float64, procMask ProcMask, label string, spell *Spell) bool {
	if !aa.AutoSwingMelee && !aa.AutoSwingRanged {
		return false
	}

	switch {
	case spell.ProcMask.Matches(procMask &^ ProcMaskMeleeOH &^ ProcMaskRanged):
		return sim.RandomFloat(label) < ppm*aa.mh.SwingSpeed/60.0
	case spell.ProcMask.Matches(procMask & ProcMaskMeleeOH):
		return sim.RandomFloat(label) < ppm*aa.oh.SwingSpeed/60.0
	case spell.ProcMask.Matches(procMask & ProcMaskRanged):
		return sim.RandomFloat(label) < ppm*aa.ranged.SwingSpeed/60.0
	}
	return false
}

func (unit *Unit) applyParryHaste() {
	if !unit.PseudoStats.ParryHaste || !unit.AutoAttacks.AutoSwingMelee {
		return
	}

	unit.RegisterAura(Aura{
		Label:    "Parry Haste",
		Duration: NeverExpires,
		OnReset: func(aura *Aura, sim *Simulation) {
			aura.Activate(sim)
		},
		OnSpellHitTaken: func(aura *Aura, sim *Simulation, spell *Spell, result *SpellResult) {
			if !result.Outcome.Matches(OutcomeParry) {
				return
			}

			remainingTime := aura.Unit.AutoAttacks.mh.swingAt - sim.CurrentTime
			swingSpeed := aura.Unit.AutoAttacks.mh.curSwingDuration
			minRemainingTime := time.Duration(float64(swingSpeed) * 0.2) // 20% of Swing Speed
			defaultReduction := minRemainingTime * 2                     // 40% of Swing Speed

			if remainingTime <= minRemainingTime {
				return
			}

			parryHasteReduction := min(defaultReduction, remainingTime-minRemainingTime)
			newReadyAt := aura.Unit.AutoAttacks.mh.swingAt - parryHasteReduction
			if sim.Log != nil {
				aura.Unit.Log(sim, "MH Swing reduced by %s due to parry haste, will now occur at %s", parryHasteReduction, newReadyAt)
			}

			aura.Unit.AutoAttacks.mh.swingAt = newReadyAt
			sim.rescheduleWeaponAttack(newReadyAt)
		},
	})
}
