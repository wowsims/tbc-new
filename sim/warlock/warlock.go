package warlock

import (
	"time"

	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var TalentTreeSizes = [3]int{21, 22, 21}

type Warlock struct {
	core.Character
	Talents *proto.WarlockTalents
	Options *proto.WarlockOptions

	// Base Spells
	Corruption  *core.Spell
	DrainLife   *core.Spell
	Hellfire    *core.Spell
	Immolate    *core.Spell
	Inferno     *core.Spell
	Incinerate  *core.Spell
	SearingPain *core.Spell
	ShadowBolt  *core.Spell
	Soulfire    *core.Spell

	LifeTap *core.Spell

	// Curses
	CurseOfAgony             *core.Spell
	CurseOfDoom              *core.Spell
	CurseOfElements          *core.Spell
	CurseOfElementsAuras     core.AuraArray
	CurseOfRecklessness      *core.Spell
	CurseOfRecklessnessAuras core.AuraArray

	// Talent Tree Spells
	AmplifyCurse       *core.Spell
	Conflagrate        *core.Spell
	Shadowburn         *core.Spell
	Shadowfury         *core.Spell
	SiphonLife         *core.Spell
	UnstableAffliction *core.Spell

	// Auras
	AmplifyCurseAura       *core.Aura
	NightfallProcAura      *core.Aura
	ImpShadowboltAura      *core.Aura
	ShadowEmbraceAura      *core.Aura
	DemonicKnowledgeAura   *core.Aura
	MasterDemonologistAura *core.Aura
	SoulLinkAura           *core.Aura

	// Pets
	ActivePet  *WarlockPet
	Felhunter  *WarlockPet
	Felguard   *WarlockPet
	Imp        *WarlockPet
	Infernal   *InfernalPet
	Succubus   *WarlockPet
	Voidwalker *WarlockPet

	// Armors
	FelArmor   *core.Aura
	DemonArmor *core.Aura

	serviceTimer *core.Timer

	currentActiveCurse *core.Spell

	SeedOfCorruptionBonusDamage float64
	CorruptionTickBaseDamage    float64
	ImmolateTickBaseDamage      float64
	T5_4PC_Multiplier           map[int32]map[*core.Spell]float64
}

func (warlock *Warlock) GetCharacter() *core.Character {
	return &warlock.Character
}

func (warlock *Warlock) GetWarlock() *Warlock {
	return warlock
}

func RegisterWarlock() {
	core.RegisterAgentFactory(
		proto.Player_Warlock{},
		proto.Spec_SpecWarlock,
		func(character *core.Character, options *proto.Player, raid *proto.Raid) core.Agent {
			return NewWarlock(character, options, options.GetWarlock().Options.ClassOptions, raid)
		},
	)
}

func (warlock *Warlock) ApplyTalents() {
	warlock.applyAfflictionTalents()
	warlock.applyDemonologyTalents()
	warlock.applyDestructionTalents()
}

func (warlock *Warlock) Initialize() {

	// Curses
	warlock.registerCurseOfElements()
	warlock.registerCurseOfDoom()
	warlock.registerCurseOfAgony()
	warlock.registerCurseOfRecklessness()

	warlock.registerCorruption()
	warlock.registerDeathCoil()
	warlock.registerSeed()
	warlock.registerDrainLife()
	warlock.registerHellfire()
	warlock.registerImmolate()
	warlock.registerIncinerate()
	warlock.registerInferno()
	warlock.registerLifeTap()
	warlock.registerShadowBolt()
	warlock.registerSearingPain()
	warlock.registerSiphonLifeSpell()
	warlock.registerSoulfire()

	warlock.registerArmors()

	warlock.PseudoStats.SelfHealingMultiplier = 1.0
}

func (warlock *Warlock) AddRaidBuffs(raidBuffs *proto.RaidBuffs) {

}

func (warlock *Warlock) AddPartyBuffs(partyBuffs *proto.PartyBuffs) {

}

func (warlock *Warlock) Reset(sim *core.Simulation) {
}

func (warlock *Warlock) OnEncounterStart(sim *core.Simulation) {}

func NewWarlock(character *core.Character, options *proto.Player, warlockOptions *proto.WarlockOptions, raid *proto.Raid) *Warlock {
	warlock := &Warlock{
		Character: *character,
		Talents:   &proto.WarlockTalents{},
		Options:   warlockOptions,
	}

	core.FillTalentsProto(warlock.Talents.ProtoReflect(), options.TalentsString, TalentTreeSizes)

	if raid.Debuffs != nil {
		switch warlock.Options.CurseOptions {
		case proto.WarlockOptions_Elements:
			if raid.Debuffs.CurseOfElements != proto.TristateEffect_TristateEffectMissing {
				raid.Debuffs.CurseOfElements = proto.TristateEffect_TristateEffectMissing
			}
		case proto.WarlockOptions_Recklessness:
			raid.Debuffs.CurseOfRecklessness = false
		}
	}

	warlock.EnableManaBar()
	warlock.AddStatDependency(stats.Strength, stats.AttackPower, 1)
	warlock.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[character.Class])

	if !warlock.Options.SacrificeSummon {
		warlock.registerPets()
	}
	warlock.Infernal = warlock.newInfernal()

	warlock.T5_4PC_Multiplier = make(map[int32]map[*core.Spell]float64)

	return warlock
}

func (warlock *Warlock) AfflictionCount(target *core.Unit) float64 {
	return float64(len(target.GetAurasWithTag("Affliction")))
}

func (warlock *Warlock) DeactivateOtherCurses(sim *core.Simulation, newCurse *core.Spell, target *core.Unit) {
	if warlock.currentActiveCurse != nil {
		if warlock.currentActiveCurse.Dot(target) != nil {
			warlock.currentActiveCurse.Dot(target).Deactivate(sim)
		}
		if warlock.currentActiveCurse.RelatedAuraArrays != nil {
			for _, auraArray := range warlock.currentActiveCurse.RelatedAuraArrays {
				auraArray.Get(target).Deactivate(sim)
			}
		}
	}

	warlock.currentActiveCurse = newCurse
}

// The cast of a curse: where it lands it ends the warlock's other curse and puts itself up, before its outcome is dealt.
func (warlock *Warlock) castCurse(onLand core.ApplySpellResults) core.ApplySpellResults {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		result := spell.CalcOutcome(sim, target, spell.OutcomeMagicHit)
		if result.Landed() {
			warlock.DeactivateOtherCurses(sim, spell, target)
			onLand(sim, target, spell)
		}
		spell.DealOutcome(sim, result)
	}
}

// What the dot is expected to deal per second, from one tick.
func expectedTickPerSecond(tick shared.SpellDataPeriodic) core.ExpectedDamageCalculator {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell, useSnapshot bool) *core.SpellResult {
		dot := spell.Dot(target)
		if useSnapshot {
			result := dot.CalcSnapshotDamage(sim, target, dot.OutcomeTick)
			result.Damage /= dot.TickPeriod().Seconds()
			return result
		}
		result := spell.CalcPeriodicDamage(sim, target, tick.Tick, spell.OutcomeExpectedMagicHit)
		result.Damage /= dot.CalcTickPeriod().Round(time.Millisecond).Seconds()
		return result
	}
}

// Agent is a generic way to access underlying warlock on any of the agents.
type WarlockAgent interface {
	GetWarlock() *Warlock
}

const (
	WarlockSpellFlagNone    int64 = 0
	WarlockSpellConflagrate int64 = 1 << iota
	WarlockSpellShadowBolt
	WarlockSpellImmolate
	WarlockSpellImmolateDot
	WarlockSpellIncinerate
	WarlockSpellSoulFire
	WarlockSpellShadowBurn
	WarlockSpellLifeTap
	WarlockSpellCorruption
	WarlockSpellUnstableAffliction
	WarlockSpellCurseOfAgony
	WarlockSpellCurseOfElements
	WarlockSpellDrainLife
	WarlockSpellSeedOfCorruption
	WarlockSpellSeedOfCorruptionExplosion
	WarlockSpellHellfire
	WarlockSpellImmolationAura
	WarlockSpellSearingPain
	WarlockSpellSummonDoomguard
	WarlockSpellDoomguardDoomBolt
	WarlockSpellSummonFelguard
	WarlockSpellSummonImp
	WarlockSpellImpFireBolt
	WarlockSpellSummonFelhunter
	WarlockSpellFelHunterShadowBite
	WarlockSpellSummonSuccubus
	WarlockSpellSuccubusLashOfPain
	WarlockSpellVoidwalkerTorment
	WarlockSpellSummonInfernal
	WarlockSpellRainOfFire
	WarlockSpellCurseOfDoom
	WarlockSpellCurseOfRecklessness
	WarlockSpellCurseOfWeakness
	WarlockSpellSiphonLife
	WarlockSpellDrainSoul
	WarlockSpellShadowFury
	WarlockSpellDeathCoil
	WarlockSpellFelguardCleave
	WarlockSpellAll int64 = 1<<iota - 1

	WarlockShadowDamage = WarlockSpellCorruption | WarlockSpellUnstableAffliction | WarlockSpellDrainLife | WarlockSpellCurseOfAgony |
		WarlockSpellShadowBolt | WarlockSpellSeedOfCorruptionExplosion | WarlockSpellSeedOfCorruption | WarlockSpellShadowBurn | WarlockSpellSiphonLife |
		WarlockSpellShadowFury | WarlockSpellDeathCoil

	WarlockPeriodicShadowDamage = WarlockSpellCorruption | WarlockSpellUnstableAffliction |
		WarlockSpellDrainLife | WarlockSpellCurseOfAgony

	WarlockFireDamage = WarlockSpellConflagrate | WarlockSpellImmolate | WarlockSpellIncinerate | WarlockSpellSoulFire |
		WarlockSpellSearingPain | WarlockSpellImmolateDot | WarlockSpellHellfire

	WarlockDoT = WarlockSpellCorruption | WarlockSpellUnstableAffliction |
		WarlockSpellDrainLife | WarlockSpellCurseOfAgony | WarlockSpellImmolateDot

	WarlockSummonSpells = WarlockSpellSummonImp | WarlockSpellSummonSuccubus | WarlockSpellSummonFelhunter |
		WarlockSpellSummonFelguard

	WarlockAllSummons = WarlockSummonSpells | WarlockSpellSummonInfernal | WarlockSpellSummonDoomguard

	WarlockContagionSpells = WarlockSpellCurseOfAgony | WarlockSpellCorruption | WarlockSpellSeedOfCorruption | WarlockSpellSeedOfCorruptionExplosion

	WarlockShadowEmbraceSpells = WarlockSpellCorruption | WarlockSpellCurseOfAgony | WarlockSpellSiphonLife | WarlockSpellSeedOfCorruption

	WarlockCurses = WarlockSpellCurseOfAgony | WarlockSpellCurseOfDoom | WarlockSpellCurseOfElements | WarlockSpellCurseOfRecklessness

	WarlockSoulLeechSpells = WarlockSpellShadowBolt | WarlockSpellShadowBurn | WarlockSpellSoulFire |
		WarlockSpellIncinerate | WarlockSpellSearingPain | WarlockSpellConflagrate

	WarlockAfflictionSpells = WarlockSpellCorruption | WarlockSpellCurseOfAgony | WarlockSpellCurseOfDoom | WarlockSpellCurseOfRecklessness | WarlockSpellCurseOfElements |
		WarlockSpellDrainLife | WarlockSpellSiphonLife | WarlockSpellUnstableAffliction |
		WarlockSpellSeedOfCorruption | WarlockSpellSeedOfCorruptionExplosion | WarlockSpellDeathCoil

	WarlockDemonologySpells = WarlockAllSummons

	WarlockDestructionSpells = WarlockSpellHellfire | WarlockSpellImmolate | WarlockSpellIncinerate | WarlockSpellRainOfFire | WarlockSpellSearingPain |
		WarlockSpellShadowBolt | WarlockSpellSoulFire | WarlockSpellConflagrate | WarlockSpellShadowFury | WarlockSpellShadowBurn
)

// Called to handle custom resources
type WarlockSpellCastedCallback func(resultList core.SpellResultSlice, spell *core.Spell, sim *core.Simulation)
