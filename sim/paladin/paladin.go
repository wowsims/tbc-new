package paladin

import (
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var TalentTreeSizes = [3]int{20, 22, 22}

const JudgementAuraTag = "JudgementAura"

type Paladin struct {
	core.Character

	Talents *proto.PaladinTalents

	Forbearance *core.Aura

	PreviousSeal      *core.Aura
	PreviousJudgement *core.Spell
	PreviousSealSpell *core.Spell
	JudgedSealSpell   *core.Spell
	CurrentSeal       *core.Aura
	CurrentJudgement  *core.Spell
	CurrentSealSpell  *core.Spell

	// Timers for spells with multiple ranks
	consecrationTimer   *core.Timer
	hammerOfWrathTimer  *core.Timer
	holyShieldTimer     *core.Timer
	holyShockTimer      *core.Timer
	holyWrathTimer      *core.Timer
	exorcismTimer       *core.Timer
	avengersShieldTimer *core.Timer

	JudgementAuras []core.AuraArray
	lastJudgements core.AuraArray // The judgement debuff this paladin has on each target.

	T4Ret2P    *core.Aura
	T6_4pcAura *core.Aura
}

// Implemented by each Paladin spec.
type PaladinAgent interface {
	GetPaladin() *Paladin
}

func (paladin *Paladin) GetCharacter() *core.Character {
	return &paladin.Character
}

func (paladin *Paladin) GetPaladin() *Paladin {
	return paladin
}

func (paladin *Paladin) AddRaidBuffs(_ *proto.RaidBuffs) {
}

func (paladin *Paladin) AddPartyBuffs(_ *proto.PartyBuffs) {
}

func (paladin *Paladin) Initialize() {
	paladin.registerSpells()
	paladin.RegisterSpiritualAttunement()
}

func (paladin *Paladin) registerSpells() {
	// Core abilities
	paladin.registerJudgement()
	ConsecrationRankMap.RegisterAll(paladin.registerConsecration)
	HammerOfWrathRankMap.RegisterAll(paladin.registerHammerOfWrath)
	HolyWrathRankMap.RegisterAll(paladin.registerHolyWrath)
	ExorcismRankMap.RegisterAll(paladin.registerExorcism)
	paladin.registerAvengingWrath()
	paladin.registerRighteousFury()

	paladin.registerForbearance()

	// Seals
	paladin.registerSeals()
	paladin.registerJudgementRefresh()

	// Auras
	paladin.registerAuras()

	// // Blessings
	// paladin.registerBlessings()

	// Healing spells
	paladin.registerHealingSpells()
}

func (paladin *Paladin) Reset(sim *core.Simulation) {
	paladin.CurrentSeal = nil
	paladin.PreviousSeal = nil
	clear(paladin.lastJudgements)
}

func (paladin *Paladin) OnEncounterStart(sim *core.Simulation) {
}

// The ModifyCast of a spell whose cast time holds the melee swing back.
func (paladin *Paladin) stopMeleeForCast(sim *core.Simulation, spell *core.Spell, cast *core.Cast) {
	castTime := paladin.ApplyCastSpeedForSpell(cast.CastTime, spell)
	paladin.AutoAttacks.StopMeleeUntil(sim, sim.CurrentTime+castTime)
}

func NewPaladin(character *core.Character, talentsStr string, options *proto.PaladinOptions) *Paladin {
	paladin := &Paladin{
		Character: *character,
		Talents:   &proto.PaladinTalents{},
	}

	core.FillTalentsProto(paladin.Talents.ProtoReflect(), talentsStr, TalentTreeSizes)

	paladin.PseudoStats.CanParry = true
	paladin.PseudoStats.BaseDodgeChance += 0.0065

	paladin.EnableManaBar()

	paladin.EnableAutoAttacks(paladin, core.AutoAttackOptions{
		MainHand:       paladin.WeaponFromMainHand(),
		AutoSwingMelee: true,
	})

	paladin.AddStatDependency(stats.Strength, stats.AttackPower, 2)
	paladin.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[character.Class])
	paladin.AddStatDependency(stats.Agility, stats.DodgeRating, 1/25.0*core.DodgeRatingPerDodgePercent)

	return paladin
}
