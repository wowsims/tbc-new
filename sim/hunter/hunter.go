package hunter

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	HunterBaseMaxRange         = 35
	ThoridalTheStarsFuryItemID = 34334
	QuiverHasteCategory        = "QuiverHaste"
)

var TalentTreeSizes = [3]int{21, 20, 24}

type Hunter struct {
	core.Character

	ClassSpellScaling float64

	Talents *proto.HunterTalents
	Options *proto.HunterOptions

	Pet *HunterPet

	AmmoDPS         float64
	AmmoDamageBonus float64

	killCommandEnabledUntil time.Duration // Time that KC enablement expires.

	AimedShot        *core.Spell
	ArcaneShot       *core.Spell
	AspectOfTheHawk  *core.Spell
	AspectOfTheViper *core.Spell
	BestialWrath     *core.Spell
	KillCommand      *core.Spell
	MultiShot        *core.Spell
	RapidFire        *core.Spell
	RaptorStrike     *core.Spell
	Readiness        *core.Spell
	ScorpidSting     *core.Spell
	SerpentSting     *core.Spell
	SteadyShot       *core.Spell
	// HuntersMarkSpell *core.Spell

	AspectOfTheHawkAura  *core.Aura
	AspectOfTheViperAura *core.Aura
	GronnStalker2PcAura  *core.Aura
	TalonOfAlarAura      *core.Aura
	TheBeastWithinAura   *core.Aura
	quiverBonusAura      *core.Aura
}

func (hunter *Hunter) GetCharacter() *core.Character {
	return &hunter.Character
}

func (hunter *Hunter) GetHunter() *Hunter {
	return hunter
}

func RegisterHunter() {
	core.RegisterAgentFactory(
		proto.Player_Hunter{},
		proto.Spec_SpecHunter,
		func(character *core.Character, options *proto.Player, raid *proto.Raid) core.Agent {
			return NewHunter(character, options, options.GetHunter().Options.ClassOptions, raid)
		},
		func(player *proto.Player, spec interface{}) {
			playerSpec, ok := spec.(*proto.Player_Hunter)
			if !ok {
				panic("Invalid spec value for Hunter!")
			}
			player.Spec = playerSpec
		},
	)
	core.RegisterCharacterSheetExposeWeakness(proto.Class_ClassHunter, takesExposeWeakness)
}

// Whether a hunter's talent string takes Expose Weakness. The character sheet credits such a
// hunter their own agility for the debuff.
func takesExposeWeakness(talentsString string) (taken bool) {
	// A malformed string is the sim's problem to report, not the sheet's: it just credits the
	// configured value.
	defer func() {
		if recover() != nil {
			taken = false
		}
	}()
	talents := &proto.HunterTalents{}
	core.FillTalentsProto(talents.ProtoReflect(), talentsString, TalentTreeSizes)
	return talents.ExposeWeakness > 0
}

func NewHunter(character *core.Character, options *proto.Player, hunterOptions *proto.HunterOptions, raid *proto.Raid) *Hunter {
	hunter := &Hunter{
		Character: *character,
		Talents:   &proto.HunterTalents{},
		Options:   hunterOptions,
	}

	core.FillTalentsProto(hunter.Talents.ProtoReflect(), options.TalentsString, TalentTreeSizes)

	if raid.Debuffs != nil {
		if hunter.Options.PetType == proto.HunterOptions_Bat || hunter.Options.PetType == proto.HunterOptions_Owl {
			raid.Debuffs.Screech = false
		}

		if hunter.Talents.ExposeWeakness > 0 {
			raid.Debuffs.ExposeWeaknessHunterAgility = 0
			raid.Debuffs.ExposeWeaknessUptime = 0
		}
	}

	hunter.PseudoStats.CanParry = true

	hunter.EnableManaBar()

	rangedSlot := hunter.GetRangedWeapon()
	hunter.applyAmmoDPS()
	hunter.applyQuiverBonus(rangedSlot)

	hunter.EnableAutoAttacks(hunter, core.AutoAttackOptions{
		Ranged:          hunter.loadRangedWeapon(),
		MainHand:        hunter.WeaponFromMainHand(),
		OffHand:         hunter.WeaponFromOffHand(),
		ReplaceMHSwing:  hunter.TryRaptorStrike,
		AutoSwingRanged: true,
		AutoSwingMelee:  true,
	})

	mhConfig := hunter.AutoAttacks.MHConfig()
	applyEffects := mhConfig.ApplyEffects
	mhConfig.ApplyEffects = func(sim *core.Simulation, target *core.Unit, spell *core.Spell) {
		// Emit an "auto delayed" log line whenever the mh auto fired
		// later than it would have in an uncontested rotation. Below 1ms
		// is treated as rounding noise so the common case stays silent.
		delay := hunter.AutoAttacks.MainHandPendingSwingDelay()
		if sim.Log != nil && spell.ActionID.Tag == 1 && delay > time.Millisecond {
			hunter.Log(sim, "%s delayed by %s, was ready at %s", spell.ActionID, delay, sim.CurrentTime-delay)
		}

		applyEffects(sim, target, spell)
	}

	rangedConfig := hunter.AutoAttacks.RangedConfig()
	rangedConfig.MaxRange = HunterBaseMaxRange
	rangedConfig.ExtraCastCondition = hunter.holdsRangedWeapon

	hunter.AddStatDependencies()

	hunter.Pet = hunter.NewHunterPet()

	return hunter
}

var quiverHasteMultipliers = map[proto.HunterOptions_QuiverBonus]float64{
	proto.HunterOptions_Speed10: 1.1,
	proto.HunterOptions_Speed11: 1.11,
	proto.HunterOptions_Speed12: 1.12,
	proto.HunterOptions_Speed13: 1.13,
	proto.HunterOptions_Speed14: 1.14,
	proto.HunterOptions_Speed15: 1.15,
}

var quiverHasteSpellIDs = map[proto.HunterOptions_QuiverBonus]int32{
	proto.HunterOptions_Speed10: 29418,
	proto.HunterOptions_Speed11: 29417,
	proto.HunterOptions_Speed12: 29416,
	proto.HunterOptions_Speed13: 29413,
	proto.HunterOptions_Speed14: 29415,
	proto.HunterOptions_Speed15: 29414,
}

func (hunter *Hunter) applyQuiverBonus(weapon *core.Item) {
	if hunter.Options.QuiverBonus == proto.HunterOptions_QuiverNone {
		return
	}

	isThoridalEquipped := weapon != nil && weapon.ID == ThoridalTheStarsFuryItemID
	buildPhase := core.Ternary(
		isThoridalEquipped,
		core.CharacterBuildPhaseNone,
		core.CharacterBuildPhaseGear)

	hunter.quiverBonusAura = hunter.RegisterAura(core.Aura{
		Label:      "Haste",
		ActionID:   core.ActionID{SpellID: quiverHasteSpellIDs[hunter.Options.QuiverBonus]},
		Duration:   core.NeverExpires,
		BuildPhase: buildPhase,
	}).AttachMultiplicativePseudoStatBuff(
		&hunter.PseudoStats.RangedSpeedMultiplier,
		quiverHasteMultipliers[hunter.Options.QuiverBonus],
	)

	if !isThoridalEquipped {
		core.MakePermanent(hunter.quiverBonusAura)
	}
}

// Builds the equipped ranged weapon with Hawk Eye's range and the ammo's damage in it. Thori'dal needs no ammo.
func (hunter *Hunter) loadRangedWeapon() core.Weapon {
	hunter.AmmoDamageBonus = 0
	ranged := hunter.GetRangedWeapon()
	if ranged == nil {
		return core.Weapon{}
	}

	weapon := hunter.WeaponFromRanged()
	weapon.MaxRange += hunter.hawkEyeRange()
	if ranged.ID != ThoridalTheStarsFuryItemID {
		hunter.AmmoDamageBonus = hunter.AmmoDPS * weapon.SwingSpeed
	}
	weapon.BaseDamageMin += hunter.AmmoDamageBonus
	weapon.BaseDamageMax += hunter.AmmoDamageBonus
	return weapon
}

func (hunter *Hunter) applyAmmoDPS() {
	switch hunter.Options.Ammo {
	case proto.HunterOptions_TimelessArrow:
		hunter.AmmoDPS = 53
	case proto.HunterOptions_MysteriousArrow:
		hunter.AmmoDPS = 46.5
	case proto.HunterOptions_AdamantiteStinger:
		hunter.AmmoDPS = 43
	case proto.HunterOptions_WardensArrow:
		hunter.AmmoDPS = 37
	case proto.HunterOptions_HalaaniRazorshaft:
		hunter.AmmoDPS = 34
	case proto.HunterOptions_BlackflightArrow:
		hunter.AmmoDPS = 32
	}
}

// A shot needs a ranged weapon to start, and to go off at the end of its cast.
func (hunter *Hunter) holdsRangedWeapon(_ *core.Simulation, _ *core.Unit) bool {
	return hunter.GetRangedWeapon() != nil
}

func (hunter *Hunter) RegisterRangedSpell(config core.SpellConfig) *core.Spell {
	if config.MissileSpeed == 0 {
		config.MissileSpeed = 40
	}

	config.MinRange = core.MaxMeleeRange + 0.01
	config.MaxRange = HunterBaseMaxRange
	config.Cast.DefaultCast.GCD = core.GCDDefault
	config.Cast.IgnoreHaste = true

	if config.Cast.DefaultCast.CastTime > 0 {
		if config.Cast.ModifyCast == nil {
			config.Cast.ModifyCast = func(sim *core.Simulation, spell *core.Spell, cast *core.Cast) {
				cast.CastTime = spell.CastTime()
				hunter.AutoAttacks.DelayRangedUntil(sim, sim.CurrentTime+cast.CastTime+1)
			}
		}

		if config.Cast.CastTime == nil {
			config.Cast.CastTime = func(spell *core.Spell) time.Duration {
				return time.Duration(float64(spell.DefaultCast.CastTime) / hunter.TotalRangedHasteMultiplier())
			}
		}
	}

	config.ExtraCastCondition = hunter.holdsRangedWeapon

	if config.DamageMultiplier == 0 && config.DamageMultiplierAdditive == 0 {
		config.DamageMultiplier = 1

		if config.ThreatMultiplier == 0 {
			config.ThreatMultiplier = 1
		}
	}

	return hunter.RegisterSpell(config)
}

func (hunter *Hunter) Initialize() {
	hunter.RegisterItemSwapCallback([]proto.ItemSlot{proto.ItemSlot_ItemSlotRanged}, func(_ *core.Simulation, _ proto.ItemSlot) {
		hunter.AutoAttacks.SetRanged(hunter.loadRangedWeapon())
	})

	hunter.RegisterSpells()
	hunter.addPvpGloves()
}

func (hunter *Hunter) RegisterSpells() {
	hunter.registerArcaneShotSpell()
	hunter.registerAspects()
	hunter.registerKillCommandSpell()
	hunter.registerMultiShotSpell()
	hunter.registerRaptorStrikeSpell()
	hunter.registerRapidFireCD()
	hunter.registerScorpidStingSpell()
	hunter.registerSerpentStingSpell()
	hunter.registerSteadyShotSpell()
	// hunter.registerHuntersMarkSpell()
}

func (hunter *Hunter) AddStatDependencies() {
	hunter.AddStatDependency(stats.Strength, stats.AttackPower, 1)
	hunter.AddStatDependency(stats.Agility, stats.AttackPower, 1)
	hunter.AddStatDependency(stats.Agility, stats.RangedAttackPower, 1)
	hunter.AddStatDependency(stats.Agility, stats.PhysicalCritPercent, core.CritPerAgiMaxLevel[hunter.Class])
	hunter.AddStatDependency(stats.Agility, stats.DodgeRating, 1.0/25*core.DodgeRatingPerDodgePercent)
}

func (hunter *Hunter) AddRaidBuffs(raidBuffs *proto.RaidBuffs) {
}

func (hunter *Hunter) AddPartyBuffs(partyBuffs *proto.PartyBuffs) {
	if hunter.Talents.TrueshotAura {
		partyBuffs.TrueshotAura = true
	}
}

func (hunter *Hunter) Reset(_ *core.Simulation) {
	hunter.killCommandEnabledUntil = 0
}

func (hunter *Hunter) OnEncounterStart(sim *core.Simulation) {
}

const (
	HunterSpellFlagsNone int64 = 0
	SpellMaskSpellRanged int64 = 1 << iota
	HunterSpellAutoShot
	HunterSpellAimedShot
	HunterSpellArcaneShot
	HunterSpellAspectOfTheHawk
	HunterSpellAspectOfTheViper
	HunterSpellBestialWrath
	HunterSpellKillCommand
	HunterSpellKillCommandPet
	HunterSpellMultiShot
	HunterSpellRapidFire
	HunterSpellRaptorStrike
	HunterSpellRaptorStrikeQueue
	HunterSpellReadiness
	HunterSpellScorpidSting
	HunterSpellSerpentSting
	HunterSpellSteadyShot
	HunterSpellVolley
	HunterPetDamage
	HunterSpellsAll = HunterSpellAimedShot |
		HunterSpellArcaneShot | HunterSpellBestialWrath |
		HunterSpellKillCommand | HunterSpellMultiShot |
		HunterSpellRapidFire | HunterSpellRaptorStrike |
		HunterSpellScorpidSting | HunterSpellSerpentSting |
		HunterSpellSteadyShot | HunterSpellVolley
	HunterSpellsShotsAndStings = HunterSpellAimedShot |
		HunterSpellArcaneShot | HunterSpellMultiShot |
		HunterSpellScorpidSting | HunterSpellSerpentSting |
		HunterSpellSteadyShot | HunterSpellVolley
)

// Agent is a generic way to access underlying hunter on any of the agents.
type HunterAgent interface {
	GetHunter() *Hunter
}
