package rogue

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	SpellFlagBuilder  = core.SpellFlagAgentReserved2
	SpellFlagFinisher = core.SpellFlagAgentReserved3
	SpellFlagSealFate = core.SpellFlagAgentReserved4
)

var TalentTreeSizes = [3]int{21, 24, 22}

const RogueBleedTag = "RogueBleed"

type Rogue struct {
	core.Character

	ClassSpellScaling float64

	Talents              *proto.RogueTalents
	Options              *proto.RogueOptions
	AssassinationOptions *proto.Rogue_Options

	SliceAndDiceBonusFlat    float64 // The flat bonus Attack Speed bonus before Mastery is applied
	AdditiveEnergyRegenBonus float64

	sliceAndDiceDurations [6]time.Duration

	Backstab          *core.Spell
	BladeFlurry       *core.Spell
	DeadlyPoison      *core.Spell
	Feint             *core.Spell
	Garrote           *core.Spell
	Ambush            *core.Spell
	Hemorrhage        *core.Spell
	GhostlyStrike     *core.Spell
	WoundPoison       *core.Spell
	Mutilate          *core.Spell
	MutilateMH        *core.Spell
	MutilateOH        *core.Spell
	Shiv              *core.Spell
	SinisterStrike    *core.Spell
	Shadowstep        *core.Spell
	Preparation       *core.Spell
	Premeditation     *core.Spell
	ColdBlood         *core.Spell
	Vanish            *core.Spell
	AdrenalineRush    *core.Spell
	InstantPoison     *core.Spell
	ShivInstantPoison *core.Spell
	ShivDeadlyPoison  *core.Spell
	ShivWoundPoison   *core.Spell

	Envenom      *core.Spell
	Eviscerate   *core.Spell
	ExposeArmor  *core.Spell
	Rupture      *core.Spell
	SliceAndDice *core.Spell

	AdrenalineRushAura   *core.Aura
	BladeFlurryAura      *core.Aura
	ExposeArmorAuras     core.AuraArray
	SliceAndDiceAura     *core.Aura
	MasterOfSubtletyAura *core.Aura
	ShadowstepAura       *core.Aura
	StealthAura          *core.Aura

	WoundPoisonDebuffAuras core.AuraArray

	ruthlessnessMetrics      *core.ResourceMetrics
	ruthlessnessChance       float64
	relentlessStrikesMetrics *core.ResourceMetrics

	DeathmantleBonus          float64
	SliceAndDiceBonusDuration time.Duration

	LastFinisherPointSpend int32
}

// ApplyTalents implements core.Agent.
func (rogue *Rogue) ApplyTalents() {
	rogue.registerAssassinationTalents()
	rogue.registerCombatTalents()
	rogue.registerSubtletyTalents()
}

func (rogue *Rogue) GetCharacter() *core.Character {
	return &rogue.Character
}

func (rogue *Rogue) GetRogue() *Rogue {
	return rogue
}

func (rogue *Rogue) AddRaidBuffs(_ *proto.RaidBuffs)   {}
func (rogue *Rogue) AddPartyBuffs(_ *proto.PartyBuffs) {}

// Apply the effect of successfully casting a finisher to combo points
func (rogue *Rogue) ApplyFinisher(sim *core.Simulation, spell *core.Spell) {
	numPoints := rogue.ComboPoints()
	rogue.LastFinisherPointSpend = numPoints
	rogue.SpendComboPoints(sim, spell.ComboPointMetrics())

	// Relentless Strikes
	if rogue.Talents.RelentlessStrikes && sim.Proc(0.2*float64(numPoints), "Relentless Strikes") {
		rogue.AddEnergy(sim, 25, rogue.relentlessStrikesMetrics)
	}

	// Ruthlessness
	if rogue.Talents.Ruthlessness > 0 && sim.Proc(rogue.ruthlessnessChance, "Ruthlessness") {
		rogue.AddComboPoints(sim, 1, rogue.ruthlessnessMetrics)
	}
}

// What every finisher's cast has: it needs a combo point, and its metrics are split by the points it uses.
func (rogue *Rogue) finisher(config *core.SpellConfig) {
	config.ExtraCastCondition = func(_ *core.Simulation, _ *core.Unit) bool {
		return rogue.ComboPoints() > 0
	}
	config.MetricSplits = 6
	config.Cast.ModifyCast = func(_ *core.Simulation, spell *core.Spell, _ *core.Cast) {
		spell.SetMetricsSplit(rogue.ComboPoints())
	}
}

// The cost of a finisher that can miss: Quick Recovery refunds a share of it then.
func (rogue *Rogue) finisherCost(cost int32) core.EnergyCostOptions {
	return core.EnergyCostOptions{
		Cost:          cost,
		Refund:        spellData.QuickRecovery.Effect(shared.A_DUMMY, 0).FractionAt(rogue.Talents.QuickRecovery),
		RefundMetrics: rogue.EnergyRefundMetrics,
	}
}

// The strike of Ambush, Backstab and Sinister Strike: main-hand weapon damage and a flat bonus, for a combo point.
func (rogue *Rogue) weaponStrike(flatDamage float64) core.ApplySpellResults {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		rogue.BreakStealth(sim)
		baseDamage := flatDamage +
			spell.Unit.MHNormalizedWeaponDamage(sim, spell.MeleeAttackPower(target))

		result := spell.CalcAndDealDamage(sim, target, baseDamage, spell.OutcomeMeleeWeaponSpecialHitAndCrit)

		if result.Landed() {
			rogue.AddComboPoints(sim, 1, spell.ComboPointMetrics())
		} else {
			spell.IssueRefund(sim)
		}
	}
}

func (rogue *Rogue) GetBaseDamageFromCoefficient(c float64) float64 {
	return c * rogue.ClassSpellScaling
}

func (rogue *Rogue) Initialize() {
	rogue.registerAmbushSpell()
	rogue.registerBackstabSpell()
	rogue.registerEnvenom()
	rogue.registerEviscerate()
	rogue.registerExposeArmorSpell()
	rogue.registerGarrote()
	rogue.registerDeadlyPoisonSpell()
	rogue.registerInstantPoisonSpell()
	rogue.registerWoundPoisonSpell()
	rogue.applyPoisons()
	rogue.registerRupture()
	rogue.registerSinisterStrikeSpell()
	rogue.registerSliceAndDice()
	rogue.registerVanishSpell()
	rogue.registerShivSpell()
	rogue.registerStealthAura()

	rogue.ruthlessnessMetrics = rogue.NewComboPointMetrics(core.ActionID{SpellID: 14161})
	rogue.ruthlessnessChance = spellData.Ruthlessness.ProcChanceAt(rogue.Talents.Ruthlessness)
	rogue.relentlessStrikesMetrics = rogue.NewEnergyMetrics(core.ActionID{SpellID: 14179})
}

func (rogue *Rogue) ApplyAdditiveEnergyRegenBonus(sim *core.Simulation, increment float64) {
	oldBonus := rogue.AdditiveEnergyRegenBonus
	newBonus := oldBonus + increment
	rogue.AdditiveEnergyRegenBonus = newBonus
	rogue.MultiplyEnergyRegenSpeed(sim, (1.0+newBonus)/(1.0+oldBonus))
}

func (rogue *Rogue) Reset(sim *core.Simulation) {
	rogue.MultiplyEnergyRegenSpeed(sim, 1.0+rogue.AdditiveEnergyRegenBonus)
}

func (rogue *Rogue) OnEncounterStart(sim *core.Simulation) {
}

func NewRogue(character *core.Character, options *proto.Player, talents string) *Rogue {
	rogueOptions := options.GetRogue()
	rogue := &Rogue{
		Character: *character,
		Talents:   &proto.RogueTalents{},
		Options:   rogueOptions.Options.ClassOptions,
	}

	core.FillTalentsProto(rogue.Talents.ProtoReflect(), talents, TalentTreeSizes)

	// Passive rogue threat reduction: https://wotlk.wowhead.com/spell=21184/rogue-passive-dnd
	rogue.PseudoStats.ThreatMultiplier *= 0.71
	rogue.PseudoStats.CanParry = true

	maxEnergy := 100.0

	if rogue.Talents.Vigor {
		maxEnergy += 10
	}

	rogue.EnableEnergyBar(core.EnergyBarOptions{
		MaxComboPoints: 5,
		MaxEnergy:      maxEnergy,
		UnitClass:      proto.Class_ClassRogue,
	})

	rogue.EnableAutoAttacks(rogue, core.AutoAttackOptions{
		MainHand:       rogue.WeaponFromMainHand(),
		OffHand:        rogue.WeaponFromOffHand(),
		AutoSwingMelee: true,
	})

	rogue.AddStatDependency(stats.Strength, stats.AttackPower, 1)
	rogue.AddStatDependency(stats.Agility, stats.AttackPower, 1)
	rogue.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[character.Class])
	rogue.AddStatDependency(stats.Agility, stats.DodgeRating, 1.0/20*core.DodgeRatingPerDodgePercent)

	return rogue
}

// Deactivate Stealth if it is active. This must be added to all abilities that cause Stealth to fade.
func (rogue *Rogue) BreakStealth(sim *core.Simulation) {
	if rogue.StealthAura.IsActive() {
		rogue.StealthAura.Deactivate(sim)
		rogue.AutoAttacks.EnableAutoSwing(sim)
	}
}

// Does the rogue have a dagger equipped in the specified hand (main or offhand)?
func (rogue *Rogue) HasDagger(hand core.Hand) bool {
	if hand == core.MainHand && rogue.MainHand() != nil {
		return rogue.MainHand().WeaponType == proto.WeaponType_WeaponTypeDagger
	}

	if rogue.OffHand() != nil {
		return rogue.OffHand().WeaponType == proto.WeaponType_WeaponTypeDagger
	}

	return false
}

// Does the rogue have a thrown weapon equipped in the ranged slot?
func (rogue *Rogue) HasThrown() bool {
	weapon := rogue.Ranged()
	return weapon != nil && weapon.RangedWeaponType == proto.RangedWeaponType_RangedWeaponTypeThrown
}

// Check if the rogue is considered in "stealth" for the purpose of casting abilities
func (rogue *Rogue) IsStealthed() bool {
	return rogue.StealthAura.IsActive()
}

func RegisterRogue() {
	core.RegisterAgentFactory(
		proto.Player_Rogue{},
		proto.Spec_SpecRogue,
		func(character *core.Character, options *proto.Player, _ *proto.Raid) core.Agent {
			return NewRogue(character, options, options.TalentsString)
		},
	)
}

// Agent is a generic way to access underlying rogue on any of the agents.
type RogueAgent interface {
	GetRogue() *Rogue
}

const (
	RogueSpellFlagNone int64 = 0
	RogueSpellAmbush   int64 = 1 << iota
	RogueSpellBackstab
	RogueSpellEnvenom
	RogueSpellEviscerate
	RogueSpellExposeArmor
	RogueSpellFeint
	RogueSpellGarrote
	RogueSpellGouge
	RogueSpellRupture
	RogueSpellShiv
	RogueSpellSinisterStrike
	RogueSpellSliceAndDice
	RogueSpellStealth
	RogueSpellVanish
	RogueSpellHemorrhage
	RogueSpellPremeditation
	RogueSpellPreparation
	RogueSpellShadowstep
	RogueSpellAdrenalineRush
	RogueSpellBladeFlurry
	RogueSpellColdBlood
	RogueSpellMutilate
	RogueSpellMutilateHit
	RogueSpellGhostlyStrike
	RogueSpellInstantPoison
	RogueSpellWoundPoison
	RogueSpellDeadlyPoison

	RogueSpellLast
	RogueSpellActives = RogueSpellGhostlyStrike<<1 - 1

	RogueSpellPoisons        = RogueSpellWoundPoison | RogueSpellDeadlyPoison | RogueSpellInstantPoison
	RogueSpellLethality      = RogueSpellSinisterStrike | RogueSpellGouge | RogueSpellBackstab | RogueSpellGhostlyStrike | RogueSpellMutilateHit | RogueSpellShiv | RogueSpellHemorrhage
	RogueSpellColdBlooded    = RogueSpellSinisterStrike | RogueSpellBackstab | RogueSpellAmbush | RogueSpellEviscerate | RogueSpellHemorrhage | RogueSpellGhostlyStrike | RogueSpellShiv | RogueSpellMutilateHit | RogueSpellEnvenom
	RogueSpellDirectFinisher = RogueSpellEnvenom | RogueSpellEviscerate
	RogueSpellFinisher       = RogueSpellDirectFinisher | RogueSpellSliceAndDice | RogueSpellRupture | RogueSpellExposeArmor
)
