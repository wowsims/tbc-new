package priest

import (
	"github.com/wowsims/tbc/sim/common/shared"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var TalentTreeSizes = [3]int{22, 21, 21}

type Priest struct {
	core.Character
	SelfBuffs
	Talents *proto.PriestTalents

	Latency float64

	ShadowfiendAura *core.Aura
	ShadowfiendPet  *Shadowfiend

	Shadowfiend    *core.Spell
	InnerFocusAura *core.Aura

	VampiricEmbrace *core.Spell
}

type SelfBuffs struct {
	UseShadowfiend bool
	PreShadowform  bool
	Armor          proto.PriestOptions_Armor
}

func (priest *Priest) GetCharacter() *core.Character {
	return &priest.Character
}
func (priest *Priest) GetPriest() *Priest {
	return priest
}

func (priest *Priest) AddPartyBuffs(_ *proto.PartyBuffs) {
}

func (priest *Priest) Initialize() {
	priest.registerRanksOnOneCooldown(MindBlastRankMap, priest.registerMindBlastSpell)
	ShadowWordPainRankMap.RegisterAll(priest.registerShadowWordPainSpell)
	priest.registerRanksOnOneCooldown(ShadowWordDeathRankMap, priest.registerShadowWordDeathSpell)
	SmiteRankMap.RegisterAll(priest.registerSmiteSpell)
	priest.registerShadowfiendSpell()

	if priest.Race == proto.Race_RaceNightElf {
		priest.registerRanksOnOneCooldown(StarshardsRankMap, priest.registerStarshardsSpell)
	}
	if priest.Race == proto.Race_RaceUndead {
		priest.registerRanksOnOneCooldown(DevouringPlagueRankMap, priest.registerDevouringPlagueSpell)
	}
}

func (priest *Priest) registerRanksOnOneCooldown(ranks shared.SpellDataTable, register func(rank shared.SpellData, cdTimer *core.Timer)) {
	cdTimer := priest.NewTimer()
	ranks.RegisterAll(func(rank shared.SpellData) { register(rank, cdTimer) })
}

func expectedTick(tick shared.SpellDataPeriodic) core.ExpectedDamageCalculator {
	return func(sim *core.Simulation, target *core.Unit, spell *core.Spell, useSnapshot bool) *core.SpellResult {
		if useSnapshot {
			return spell.Dot(target).CalcSnapshotDamage(sim, target, spell.OutcomeExpectedMagicHit)
		}
		return spell.CalcPeriodicDamage(sim, target, tick.Tick, spell.OutcomeExpectedMagicHit)
	}
}

func (priest *Priest) ApplyTalents() {
	// Discipline
	priest.applyInnerFocus()
	priest.applyMeditation()
	priest.applyMentalAgility()
	priest.applyMentalStrength()
	priest.applyEnlightenment()
	priest.applyFocusedPower()
	priest.applyForceOfWill()
	priest.applySilentResolve()
	priest.applyPowerInfusion()

	// Holy
	priest.applyHolyNova()
	priest.applyDivineFury()
	priest.applySearingLight()
	priest.applySurgeOfLight()
	priest.applySpiritualGuidance()
	priest.applySpiritOfRedemption()

	// Shadow
	priest.applySpiritTap()
	priest.applyMindFlay()
	priest.applyDarkness()
	priest.applyShadowFocus()
	priest.applyImprovedShadowWordPain()
	priest.applyFocusedMind()
	priest.applyShadowAffinity()
	priest.applyShadowPower()
	priest.applyShadowWeaving()
	priest.applyMisery()
	priest.applyShadowform()
	priest.applyVampiricEmbrace()
	priest.applyVampiricTouch()
	priest.applyImprovedMindBlast()
}

func (priest *Priest) Reset(_ *core.Simulation) {

}

func (priest *Priest) OnEncounterStart(sim *core.Simulation) {
}

func New(char *core.Character, selfBuffs SelfBuffs, talents string) *Priest {
	priest := &Priest{
		Character: *char,
		SelfBuffs: selfBuffs,
		Talents:   &proto.PriestTalents{},
	}

	core.FillTalentsProto(priest.Talents.ProtoReflect(), talents, TalentTreeSizes)
	priest.EnableManaBar()
	if selfBuffs.Armor == proto.PriestOptions_InnerFire {
		// Inner Fire rank 7: +1580 armor. The charges never run out on a caster that is not hit.
		priest.AddStat(stats.Armor, 1580)
	}
	priest.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[char.Class])
	priest.ShadowfiendPet = priest.NewShadowfiend()

	return priest
}

// Agent is a generic way to access underlying priest on any of the agents.
type PriestAgent interface {
	GetPriest() *Priest
}

func NewPriest(character *core.Character, options *proto.Player) *Priest {
	classOptions := options.GetDpsPriest().GetOptions().GetClassOptions()
	selfBuffs := SelfBuffs{
		UseShadowfiend: true,
		PreShadowform:  classOptions.GetPreShadowform(),
		Armor:          classOptions.GetArmor(),
	}

	basePriest := New(character, selfBuffs, options.TalentsString)
	basePriest.Latency = float64(basePriest.ChannelClipDelay.Milliseconds())

	return basePriest
}

func RegisterPriest() {
	core.RegisterAgentFactory(
		proto.Player_DpsPriest{},
		proto.Spec_SpecDpsPriest,
		func(character *core.Character, options *proto.Player, _ *proto.Raid) core.Agent {
			return NewPriest(character, options)
		},
	)
}

const (
	PriestSpellFlagNone        int64 = 0
	PriestSpellDevouringPlague int64 = 1 << iota
	PriestSpellDevouringPlagueDoT
	PriestSpellDevouringPlagueHeal
	PriestSpellHolyNova
	PriestSpellHolyFire
	PriestSpellMindBlast
	PriestSpellMindFlay
	PriestSpellPowerInfusion
	PriestSpellStarshards
	PriestSpellShadowform
	PriestSpellShadowWordDeath
	PriestSpellShadowWordPain
	PriestSpellShadowFiend
	PriestSpellVampiricEmbrace
	PriestSpellVampiricTouch
	PriestSpellFade
	PriestSpellSmite

	PriestSpellLast
	PriestSpellsAll    = PriestSpellLast<<1 - 1
	PriestSpellDoT     = PriestSpellDevouringPlague | PriestSpellHolyFire | PriestSpellMindFlay | PriestSpellShadowWordPain | PriestSpellVampiricTouch | PriestSpellStarshards
	PriestSpellInstant = PriestSpellDevouringPlague |
		PriestSpellFade |
		PriestSpellHolyNova |
		PriestSpellPowerInfusion |
		PriestSpellShadowWordDeath |
		PriestSpellShadowWordPain |
		PriestSpellVampiricEmbrace |
		PriestSpellShadowFiend |
		PriestSpellStarshards |
		PriestSpellShadowform |
		PriestSpellPowerInfusion
	PriestShadowSpells = PriestSpellDevouringPlague |
		PriestSpellShadowWordDeath |
		PriestSpellShadowform |
		PriestSpellShadowWordPain |
		PriestSpellMindFlay |
		PriestSpellMindBlast |
		PriestSpellVampiricTouch |
		PriestSpellShadowFiend |
		PriestSpellVampiricEmbrace
	PriestHolySpells = PriestSpellSmite | PriestSpellHolyFire | PriestSpellHolyNova
)
