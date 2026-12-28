package shaman

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

var TalentTreeSizes = [3]int{20, 21, 20}

const (
	SpellFlagShamanSpell = core.SpellFlagAgentReserved1
	SpellFlagShock       = core.SpellFlagAgentReserved2
	SpellFlagInstant     = core.SpellFlagAgentReserved3
	SpellFlagFocusable   = core.SpellFlagAgentReserved4
)

func NewShaman(character *core.Character, talents string, selfBuffs SelfBuffs) *Shaman {
	shaman := &Shaman{
		Character: *character,
		Talents:   &proto.ShamanTalents{},
		Totems:    &proto.ShamanTotems{},
		SelfBuffs: selfBuffs,
	}

	core.FillTalentsProto(shaman.Talents.ProtoReflect(), talents, TalentTreeSizes)

	// Add Shaman stat dependencies
	shaman.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[shaman.Class])
	shaman.AddStatDependency(stats.Agility, stats.DodgeRating, 1.0/25*core.DodgeRatingPerDodgePercent)
	shaman.EnableManaBarWithModifier()

	shaman.AddStatDependency(stats.Strength, stats.AttackPower, 2.0)
	shaman.AddStat(stats.AttackPower, -20)

	shaman.FireElemental = shaman.NewFireElemental()
	shaman.EarthElemental = shaman.NewEarthElemental()

	shaman.WindfuryAPBonus = 475.0 //Base Windfury Bonus

	return shaman
}

func (shaman *Shaman) GetImbueProcMask(imbue proto.ShamanImbue) core.ProcMask {
	var mask core.ProcMask
	if shaman.SelfBuffs.ImbueMH == imbue || shaman.SelfBuffs.ImbueMHSwap == imbue {
		mask |= core.ProcMaskMeleeMH
	}
	if shaman.SelfBuffs.ImbueOH == imbue {
		mask |= core.ProcMaskMeleeOH
	}
	return mask
}

// Which buffs this shaman is using.
type SelfBuffs struct {
	ShieldProcrate float64
	ImbueMH        proto.ShamanImbue
	ImbueOH        proto.ShamanImbue
	ImbueMHSwap    proto.ShamanImbue
	ImbueOHSwap    proto.ShamanImbue
}

// Indexes into NextTotemDrops for self buffs
const (
	AirTotem int = iota
	EarthTotem
	FireTotem
	WaterTotem
)

// Shaman represents a shaman character.
type Shaman struct {
	core.Character

	WindfuryAPBonus float64

	Talents   *proto.ShamanTalents
	SelfBuffs SelfBuffs

	Totems *proto.ShamanTotems

	// The expiration time of each totem (earth, air, fire, water).
	TotemExpirations [4]time.Duration

	LightningBoltOverloads map[int32]*core.Spell

	ChainLightningOverloads map[int32][]*core.Spell

	Stormstrike           *core.Spell
	StormstrikeCastResult *core.SpellResult

	LightningShieldAura *core.Aura
	WaterShieldAura     *core.Aura
	ShieldSelfProcSpell *core.Spell

	EarthShock *core.Spell
	FlameShock *core.Spell
	FrostShock *core.Spell

	FireElementalTotem *core.Spell
	FireElemental      *FireElemental

	EarthElementalTotem *core.Spell
	EarthElemental      *EarthElemental

	StormStrikeDebuffAuras core.AuraArray

	ElementalSharedCDTimer *core.Timer

	TotemOfWrath       *core.Spell
	MagmaTotem         *core.Spell
	HealingStreamTotem *core.Spell
	SearingTotem       *core.Spell
	TremorTotem        *core.Spell
	FireNovaTotemPA    *core.PendingAction
	SearingReplaced    bool // Used for cancelling searing dot if the totem is replaced during prepull

	// The buff of the totem dropped last in each slot. The fire totems end in cancelFireTotems.
	totemAuras [4]*core.Aura

	// Active while the pieces of the set are worn.
	Tidefury2P *core.Aura
	Tidefury4P *core.Aura
	T4Ele2P    *core.Aura
	T4Enh2P    *core.Aura
	T5Enh4P    *core.Aura
}

// Implemented by each Shaman spec.
type ShamanAgent interface {
	core.Agent

	// The Shaman controlled by this Agent.
	GetShaman() *Shaman
}

func (shaman *Shaman) GetCharacter() *core.Character {
	return &shaman.Character
}

func (shaman *Shaman) GetShaman() *Shaman {
	return shaman
}

func (shaman *Shaman) AddRaidBuffs(raidBuffs *proto.RaidBuffs) {
}

func (shaman *Shaman) Initialize() {
	shaman.registerChainLightningSpell()
	shaman.registerFireElementalTotem()
	shaman.registerEarthElementalTotem()
	shaman.registerLightningBoltSpell()
	shaman.registerShieldsSpells()
	shaman.registerMagmaTotemSpell()
	shaman.registerSearingTotemSpell()
	shaman.registerFireNovaTotemSpell()
	shaman.registerWindfuryTotemSpell()
	shaman.registerStrengthOfEarthTotemSpell()
	shaman.registerGraceOfAirTotemSpell()
	shaman.registerManaSpringTotemSpell()
	shaman.registerWrathOfAirTotemSpell()
	shaman.registerShocks()
	shaman.registerBloodlustCD()
}

func (shaman *Shaman) ApplyTalents() {
	shaman.ApplyElementalTalents()
	shaman.ApplyEnhancementTalents()
	shaman.ApplyRestorationTalents()
}

func (shaman *Shaman) Reset(sim *core.Simulation) {
	shaman.TotemExpirations[FireTotem] = -10 * time.Hour
	shaman.TotemExpirations[AirTotem] = -10 * time.Hour
	shaman.TotemExpirations[EarthTotem] = -10 * time.Hour
	shaman.TotemExpirations[WaterTotem] = -10 * time.Hour
}

func (shaman *Shaman) OnEncounterStart(sim *core.Simulation) {
	shaman.startShieldProcPeriodicAction(sim)
}

func (shaman *Shaman) GetOverloadChance() float64 {
	if shaman.Talents.LightningOverload == 0 {
		return 0.0
	}
	return spellData.LightningOverload.FractionAt(shaman.Talents.LightningOverload)
}

const (
	SpellMaskNone               int64 = 0
	SpellMaskFireElementalTotem int64 = 1 << iota
	SpellMaskEarthElementalTotem
	SpellMaskFireElementalMelee
	SpellMaskFlameShockDirect
	SpellMaskFlameShockDot
	SpellMaskLightningBolt
	SpellMaskLightningBoltOverload
	SpellMaskChainLightning
	SpellMaskChainLightningOverload
	SpellMaskEarthShock
	SpellMaskLightningShield
	SpellMaskMagmaTotem
	SpellMaskSearingTotem
	SpellMaskFireNovaTotem
	SpellMaskFlametongueTotem
	SpellMaskStormstrikeCast
	SpellMaskStormstrikeDamage
	SpellMaskEarthShield
	SpellMaskFrostShock
	SpellMaskFlametongueWeapon
	SpellMaskWindfuryWeapon
	SpellMaskFrostbrandWeapon
	SpellMaskRockbiterWeapon
	SpellMaskElementalMastery
	SpellMaskShamanisticRage
	SpellMaskBloodlust
	SpellMaskBasicTotem
	SpellMaskShieldSelfProc

	SpellMaskStormstrike  = SpellMaskStormstrikeCast | SpellMaskStormstrikeDamage
	SpellMaskFlameShock   = SpellMaskFlameShockDirect | SpellMaskFlameShockDot
	SpellMaskFire         = SpellMaskFlameShock
	SpellMaskNature       = SpellMaskLightningBolt | SpellMaskLightningBoltOverload | SpellMaskChainLightning | SpellMaskChainLightningOverload | SpellMaskEarthShock
	SpellMaskFrost        = SpellMaskFrostShock
	SpellMaskOverload     = SpellMaskLightningBoltOverload | SpellMaskChainLightningOverload
	SpellMaskShock        = SpellMaskFlameShock | SpellMaskEarthShock | SpellMaskFrostShock
	SpellMaskFireTotem    = SpellMaskMagmaTotem | SpellMaskSearingTotem | SpellMaskFireNovaTotem
	SpellMaskTotem        = SpellMaskFireTotem | SpellMaskFireElementalTotem | SpellMaskEarthElementalTotem | SpellMaskBasicTotem
	SpellMaskInstantSpell = SpellMaskBloodlust
	SpellMaskImbue        = SpellMaskFrostbrandWeapon | SpellMaskWindfuryWeapon | SpellMaskFlametongueWeapon | SpellMaskRockbiterWeapon
)
