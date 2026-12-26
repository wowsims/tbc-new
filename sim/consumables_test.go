//go:build with_db

package sim

import (
	"math"
	"testing"
	"time"

	"github.com/wowsims/tbc/assets/database"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	superManaPotion, superHealingPotion, hastePotion, felManaPotion int32 = 22832, 22829, 22838, 31677
	superRejuvenationPotion, ironshieldPotion                       int32 = 22850, 22849
	madAlchemistsPotion, felBlossom, heroicPotion                   int32 = 34440, 22795, 22837
	majorFireProtectionPotion                                       int32 = 22841
	mightyRagePotion, thistleTea                                    int32 = 13442, 7676
	masterHealthstone, demonicRune, nightmareSeed                   int32 = 22105, 12662, 22797
	felIronBomb, crystalCharge, superSapper                         int32 = 23736, 11566, 23827
)

// A naked mage with the consumables against three targets, at the start of the fight, after the changes to the request.
func consumer(t *testing.T, profession proto.Profession, consumes *proto.ConsumesSpec, changes ...func(*proto.RaidSimRequest)) (*core.Simulation, *core.Character) {
	t.Helper()
	RegisterAll()
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	request := &proto.RaidSimRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, Profession1: profession,
			Equipment: &proto.EquipmentSpec{Items: items}, Consumables: consumes,
			Spec:     &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
			Rotation: &proto.APLRotation{},
		}, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 600, Targets: []*proto.Target{core.NewDefaultTarget(), core.NewDefaultTarget(), core.NewDefaultTarget()}},
		SimOptions: &proto.SimOptions{RandomSeed: 1},
	}
	for _, change := range changes {
		change(request)
	}
	sim := core.NewSim(request, simsignals.CreateSignals())
	sim.Reset()
	return sim, sim.Raid.Parties[0].Players[0].GetCharacter()
}

func use(t *testing.T, sim *core.Simulation, character *core.Character, itemID int32) *core.Spell {
	t.Helper()
	spell := character.GetSpell(core.ActionID{ItemID: itemID})
	if spell == nil {
		t.Fatalf("%d registers no spell", itemID)
	}
	if !spell.CanCast(sim, character.CurrentTarget) {
		t.Fatalf("%d cannot be used", itemID)
	}
	spell.Cast(sim, character.CurrentTarget)
	return spell
}

func timeToReady(character *core.Character, sim *core.Simulation, itemID int32) time.Duration {
	return character.GetSpell(core.ActionID{ItemID: itemID}).TimeToReady(sim)
}

// Each picked potion is a major cooldown, held until its whole gain fits. Another potion the request lists is only a
// spell. All of them wait for the same two minutes.
func TestPotionsShareTheirCooldown(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown,
		&proto.ConsumesSpec{ResourcePotId: superManaPotion, OffensivePotId: hastePotion, Potions: []int32{superHealingPotion, superManaPotion}})

	for itemID, want := range map[int32]bool{superManaPotion: true, hastePotion: true, superHealingPotion: false} {
		if got := mage.GetInitialMajorCooldown(core.ActionID{ItemID: itemID}).Spell != nil; got != want {
			t.Errorf("%d is a major cooldown: %v, want %v", itemID, got, want)
		}
	}
	mana := mage.GetInitialMajorCooldown(core.ActionID{ItemID: superManaPotion})
	if mana.ShouldActivate(sim, mage) {
		t.Error("the mana potion would be drunk at full mana")
	}
	mage.SpendMana(sim, mage.CurrentMana(), mage.NewManaMetrics(core.ActionID{SpellID: 1}))
	if !mana.ShouldActivate(sim, mage) {
		t.Error("the mana potion would not be drunk at no mana")
	}

	use(t, sim, mage, superManaPotion)
	if got := mage.CurrentMana(); got < 1800 || got > 3000 {
		t.Errorf("a Super Mana Potion gives %.0f mana, want 1800 to 3000", got)
	}
	for _, itemID := range []int32{superManaPotion, hastePotion, superHealingPotion} {
		if got := timeToReady(mage, sim, itemID); got != 2*time.Minute {
			t.Errorf("%d is ready in %v, want 2m0s", itemID, got)
		}
	}
}

// Every consumable of a profession, and not the explosives alone, does nothing for a character without it.
func TestConsumablesNeedTheirProfession(t *testing.T) {
	for itemID, profession := range map[int32]proto.Profession{
		madAlchemistsPotion: proto.Profession_Alchemy, felBlossom: proto.Profession_Herbalism, superSapper: proto.Profession_Engineering,
	} {
		for _, has := range []proto.Profession{profession, proto.Profession_Mining} {
			_, mage := consumer(t, has, &proto.ConsumesSpec{ExtraIds: []int32{itemID}})
			if got, want := mage.GetSpell(core.ActionID{ItemID: itemID}) != nil, has == profession; got != want {
				t.Errorf("a mage with %v can use %d: %v, want %v", has, itemID, got, want)
			}
		}
	}
}

// A mage has no bar for either, so nothing is registered that would fill one.
func TestRageAndEnergyNeedTheirBar(t *testing.T) {
	_, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{OffensivePotId: mightyRagePotion, ConjuredId: thistleTea})
	for _, itemID := range []int32{mightyRagePotion, thistleTea} {
		if mage.GetSpell(core.ActionID{ItemID: itemID}) != nil {
			t.Errorf("a mage can use %d", itemID)
		}
	}
}

// Makes the consumer a warrior, who has no mana.
func asWarrior(request *proto.RaidSimRequest) {
	player := request.Raid.Parties[0].Players[0]
	player.Class = proto.Class_ClassWarrior
	player.Spec = &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}
}

// Healing is used on its own once the missing health takes the largest heal, or at a tank's health percentage. A
// rejuvenation potion goes by the mana, and by the health as the defensive pick or without mana.
func TestHealingWaitsForMissingHealth(t *testing.T) {
	threshold := func(request *proto.RaidSimRequest) {
		request.Raid.Parties[0].Players[0].Cooldowns = &proto.Cooldowns{HpPercentForDefensives: 0.4}
	}
	for _, tc := range []struct {
		consumes *proto.ConsumesSpec
		itemID   int32
		missing  float64
		changes  []func(*proto.RaidSimRequest)
		want     bool
	}{
		{&proto.ConsumesSpec{DefensivePotId: superHealingPotion}, superHealingPotion, 2499, nil, false},
		{&proto.ConsumesSpec{DefensivePotId: superHealingPotion}, superHealingPotion, 2500, nil, true},
		{&proto.ConsumesSpec{DefensivePotId: superHealingPotion}, superHealingPotion, 0, []func(*proto.RaidSimRequest){threshold}, true},
		{&proto.ConsumesSpec{ConjuredId: masterHealthstone}, masterHealthstone, 2495, nil, false},
		{&proto.ConsumesSpec{ConjuredId: masterHealthstone}, masterHealthstone, 2496, nil, true},
		{&proto.ConsumesSpec{ResourcePotId: superRejuvenationPotion}, superRejuvenationPotion, 0, nil, true},
		{&proto.ConsumesSpec{DefensivePotId: superRejuvenationPotion}, superRejuvenationPotion, 2749, nil, false},
		{&proto.ConsumesSpec{DefensivePotId: superRejuvenationPotion}, superRejuvenationPotion, 2750, nil, true},
		{&proto.ConsumesSpec{DefensivePotId: superRejuvenationPotion}, superRejuvenationPotion, 0, []func(*proto.RaidSimRequest){threshold}, true},
		{&proto.ConsumesSpec{ResourcePotId: superRejuvenationPotion}, superRejuvenationPotion, 2749, []func(*proto.RaidSimRequest){asWarrior}, false},
		{&proto.ConsumesSpec{ResourcePotId: superRejuvenationPotion}, superRejuvenationPotion, 2750, []func(*proto.RaidSimRequest){asWarrior}, true},
	} {
		sim, mage := consumer(t, proto.Profession_ProfessionUnknown, tc.consumes, tc.changes...)
		mage.SpendMana(sim, mage.CurrentMana(), mage.NewManaMetrics(core.ActionID{SpellID: 1}))
		mage.RemoveHealth(sim, tc.missing)
		if got := mage.GetInitialMajorCooldown(core.ActionID{ItemID: tc.itemID}).ShouldActivate(sim, mage); got != tc.want {
			t.Errorf("%v with %.0f health missing would be used on its own: %v, want %v", tc.consumes, tc.missing, got, tc.want)
		}
	}
	_, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ResourcePotId: superRejuvenationPotion}, threshold)
	if got := mage.GetInitialMajorCooldown(core.ActionID{ItemID: superRejuvenationPotion}).Type; got != core.CooldownTypeMana {
		t.Errorf("a rejuvenation potion as the resource pick is a cooldown of type %v, want one for mana", got)
	}
}

// What only absorbs or raises armor is used on its own by whom a target attacks. A cast by name works for anyone. A
// Heroic Potion raises Strength beside its health, so it waits for nobody.
func TestDefensivePotionsWaitForATank(t *testing.T) {
	tank := func(request *proto.RaidSimRequest) {
		request.Raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	}
	for _, itemID := range []int32{majorFireProtectionPotion, ironshieldPotion} {
		consumes := &proto.ConsumesSpec{DefensivePotId: itemID}
		sim, mage := consumer(t, proto.Profession_ProfessionUnknown, consumes)
		if mage.GetInitialMajorCooldown(core.ActionID{ItemID: itemID}).ShouldActivate(sim, mage) {
			t.Errorf("a mage nobody attacks would drink %d on its own", itemID)
		}
		use(t, sim, mage, itemID)
		sim, mage = consumer(t, proto.Profession_ProfessionUnknown, consumes, tank)
		if !mage.GetInitialMajorCooldown(core.ActionID{ItemID: itemID}).ShouldActivate(sim, mage) {
			t.Errorf("a tank would not drink %d on its own", itemID)
		}
	}
	sim, warrior := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{OffensivePotId: heroicPotion}, asWarrior)
	if !warrior.GetInitialMajorCooldown(core.ActionID{ItemID: heroicPotion}).ShouldActivate(sim, warrior) {
		t.Error("a warrior nobody attacks would not drink a Heroic Potion on its own")
	}
}

// The drums are no consumable of db.json, whose entries state the profession they need.
func TestDrumsNeedLeatherworking(t *testing.T) {
	for profession, want := range map[proto.Profession]bool{proto.Profession_Leatherworking: true, proto.Profession_Mining: false} {
		_, mage := consumer(t, profession, &proto.ConsumesSpec{DrumsId: proto.Drums_GreaterDrumsOfBattle})
		if got := mage.GetSpell(core.ActionID{SpellID: 35476}) != nil; got != want {
			t.Errorf("a mage with %v can use drums: %v, want %v", profession, got, want)
		}
	}
}

// Fel Mana Potion leaves Fel Ache on the drinker: 25 less spell damage and healing for 15 min.
func TestFelManaPotionLeavesItsDebuff(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ResourcePotId: felManaPotion})
	before := mage.GetStat(stats.SpellDamage)
	use(t, sim, mage, felManaPotion)
	if got := mage.GetStat(stats.SpellDamage) - before; got != -25 {
		t.Errorf("the potion changes spell damage by %v, want -25", got)
	}
}

// Major Fire Protection Potion takes fire damage off its drinker, and no other school's.
func TestProtectionPotionAbsorbsItsSchool(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{DefensivePotId: majorFireProtectionPotion})
	hit := func(id int32, school core.SpellSchool) *core.Spell {
		return sim.Encounter.AllTargetUnits[0].RegisterSpell(core.SpellConfig{SpellID: id, SpellSchool: school,
			ProcMask: core.ProcMaskSpellDamage, Flags: core.SpellFlagIgnoreResists, DamageMultiplier: 1, ThreatMultiplier: 1})
	}
	lost := func(spell *core.Spell) float64 {
		health := mage.CurrentHealth()
		spell.CalcAndDealDamage(sim, &mage.Unit, 1000, spell.OutcomeAlwaysHit)
		return health - mage.CurrentHealth()
	}
	fire, frost := hit(1, core.SpellSchoolFire), hit(2, core.SpellSchoolFrost)
	use(t, sim, mage, majorFireProtectionPotion)
	if got := lost(fire); got != 0 {
		t.Errorf("a fire hit takes %.0f health through the potion, want 0", got)
	}
	if got := lost(frost); got != 1000 {
		t.Errorf("a frost hit takes %.0f health, want 1000", got)
	}
}

// The runes and the healthstones share a cooldown, and only the picked one is used on its own.
func TestConjuredItemsShareTheirCooldown(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown,
		&proto.ConsumesSpec{ConjuredId: demonicRune, ConjuredItems: []int32{masterHealthstone, demonicRune}})
	mage.SpendMana(sim, mage.CurrentMana(), mage.NewManaMetrics(core.ActionID{SpellID: 1}))
	mage.RemoveHealth(sim, mage.CurrentHealth()-1)

	for itemID, want := range map[int32]bool{demonicRune: true, masterHealthstone: false} {
		if got := mage.GetInitialMajorCooldown(core.ActionID{ItemID: itemID}).ShouldActivate(sim, mage); got != want {
			t.Errorf("%d would be used on its own: %v, want %v", itemID, got, want)
		}
	}
	mage.GainHealth(sim, mage.MaxHealth(), mage.NewHealthMetrics(core.ActionID{SpellID: 1}))
	use(t, sim, mage, demonicRune)
	if lost := mage.MaxHealth() - mage.CurrentHealth(); lost < 600 || lost > 1000 {
		t.Errorf("the rune takes %.0f health, want 600 to 1000", lost)
	}
	if got := timeToReady(mage, sim, masterHealthstone); got != 2*time.Minute {
		t.Errorf("the healthstone is ready in %v after the rune, want 2m0s", got)
	}
}

// A sapper keeps the bomb back for a minute and itself for five, and hits every enemy and its user.
func TestExplosivesShareTheirCooldown(t *testing.T) {
	consumes := &proto.ConsumesSpec{ExplosiveId: felIronBomb, ExtraIds: []int32{superSapper}}
	// Crystal Charge needs no profession.
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ExplosiveId: crystalCharge})
	use(t, sim, mage, crystalCharge)

	sim, mage = consumer(t, proto.Profession_Engineering, consumes)
	mage.AddStatDynamic(sim, stats.SpellHitPercent, 100)
	health := mage.CurrentHealth()
	sapper := use(t, sim, mage, superSapper)
	for _, target := range sim.Encounter.AllTargetUnits {
		if sapper.SpellMetrics[target.UnitIndex].Hits+sapper.SpellMetrics[target.UnitIndex].Crits != 1 {
			t.Errorf("the sapper does not hit %s once", target.Label)
		}
	}
	if mage.CurrentHealth() >= health {
		t.Error("the sapper does not hurt its user")
	}
	if got := timeToReady(mage, sim, superSapper); got != 5*time.Minute {
		t.Errorf("the sapper is ready in %v, want 5m0s", got)
	}
	if got := timeToReady(mage, sim, felIronBomb); got != time.Minute {
		t.Errorf("the bomb is ready in %v after the sapper, want 1m0s", got)
	}
}

// The sheet names what an elixir and an oil give against one mob type by the spell that gives it.
func TestSheetNamesConsumablesAgainstAMobType(t *testing.T) {
	const demonslaying, blessedWizardOil, dagger = 9224, 23123, 28768
	RegisterAll()
	items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
	for i := range items {
		items[i] = &proto.ItemSpec{}
	}
	items[proto.ItemSlot_ItemSlotMainHand].Id = dagger
	result := core.ComputeStats(&proto.ComputeStatsRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceGnome,
			Equipment: &proto.EquipmentSpec{Items: items}, Consumables: &proto.ConsumesSpec{BattleElixirId: demonslaying, MhImbueId: blessedWizardOil},
			Spec:     &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
			Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
		}, nil, nil, nil),
		Encounter: &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
	})
	want := map[proto.MobType]struct {
		id    core.ActionID
		stats stats.Stats
	}{
		proto.MobType_MobTypeDemon:  {core.ActionID{SpellID: 11406}, stats.Stats{stats.AttackPower: 265, stats.RangedAttackPower: 265}},
		proto.MobType_MobTypeUndead: {core.ActionID{SpellID: 28890}, stats.Stats{stats.SpellDamage: 60}},
	}
	bonuses := result.RaidStats.Parties[0].Players[0].MobTypeBonuses
	if len(bonuses) != len(want) {
		t.Errorf("the sheet lists %v, want one bonus each against demons and undead", bonuses)
	}
	for _, bonus := range bonuses {
		for _, s := range bonus.Sources {
			w := want[bonus.MobType]
			if id, got := core.ProtoToActionID(s.ActionId), stats.FromProtoMap(s.Stats); id != w.id || got != w.stats {
				t.Errorf("against %v the sheet lists %v from %v, want %v from %v", bonus.MobType, got, id, w.stats, w.id)
			}
		}
	}
}

// Nightmare Seed and Flame Cap hold the other conjured items back for three minutes, not two. In the logs no player uses
// one again sooner.
func TestNightmareSeedHoldsConjuredItemsForThreeMinutes(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ConjuredId: nightmareSeed, ConjuredItems: []int32{masterHealthstone}})
	use(t, sim, mage, nightmareSeed)
	for _, itemID := range []int32{nightmareSeed, masterHealthstone} {
		if got := timeToReady(mage, sim, itemID); got != 3*time.Minute {
			t.Errorf("%d is ready in %v after the seed, want 3m0s", itemID, got)
		}
	}
}

// An explosive rolls to hit an enemy like any spell, and its user is hit every time.
func TestExplosivesRollToHit(t *testing.T) {
	sim, mage := consumer(t, proto.Profession_Engineering, &proto.ConsumesSpec{ExtraIds: []int32{superSapper}})
	sapper := mage.GetSpell(core.ActionID{ItemID: superSapper})
	misses, hurt := int32(0), 0
	const uses = 300
	for range uses {
		mage.GainHealth(sim, mage.MaxHealth(), mage.NewHealthMetrics(core.ActionID{SpellID: 1}))
		sapper.ApplyEffects(sim, mage.CurrentTarget, sapper)
		if mage.CurrentHealth() < mage.MaxHealth() {
			hurt++
		}
	}
	for _, target := range sim.Encounter.AllTargetUnits {
		misses += sapper.SpellMetrics[target.UnitIndex].Misses
	}
	if rolls := int32(uses * len(sim.Encounter.AllTargetUnits)); misses < rolls*13/100 || misses > rolls*21/100 {
		t.Errorf("%d of %d hits on level 73 targets miss, want 17%%", misses, rolls)
	}
	if hurt != uses {
		t.Errorf("the sapper hurts its user %d of %d times, want every time", hurt, uses)
	}
}

// A bomb's stun makes it hit in full or not at all, and a sapper can be partly resisted.
func TestAStunningExplosiveIsBinary(t *testing.T) {
	_, mage := consumer(t, proto.Profession_Engineering, &proto.ConsumesSpec{ExplosiveId: felIronBomb, ExtraIds: []int32{superSapper}})
	for itemID, want := range map[int32]bool{felIronBomb: true, superSapper: false} {
		if got := mage.GetSpell(core.ActionID{ItemID: itemID}).Flags.Matches(core.SpellFlagBinary); got != want {
			t.Errorf("%d is binary: %v, want %v", itemID, got, want)
		}
	}
}

// Every explosive can be used by a warrior: a mage's rank that one casts costs the user no mana, and one whose spell
// states no defense type always lands and never crits, as a warrior has no base spell crit.
func TestEveryExplosiveWorksForAWarrior(t *testing.T) {
	used := 0
	for _, item := range database.Load().Consumables {
		if item.Type != proto.ConsumableType_ConsumableTypeExplosive {
			continue
		}
		sim, warrior := consumer(t, proto.Profession_Engineering, &proto.ConsumesSpec{ExplosiveId: item.Id}, func(request *proto.RaidSimRequest) {
			player := request.Raid.Parties[0].Players[0]
			player.Class, player.Race = proto.Class_ClassWarrior, proto.Race_RaceOrc
			player.Spec = &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{}}}}
		})
		explosive := warrior.GetSpell(core.ActionID{ItemID: item.Id})
		if explosive == nil {
			continue
		}
		used++
		if explosive.Cost != nil {
			t.Errorf("%s costs its user %d", item.Name, explosive.Cost.BaseCost)
			continue
		}
		explosive.BonusCritPercent = 100
		warrior.CurrentTarget.MobType = proto.MobType_MobTypeUndead // The Holy Waters reach no other.
		use(t, sim, warrior, item.Id)
		core.StepFor(t, sim, 5*time.Second)
		target := explosive.SpellMetrics[warrior.CurrentTarget.UnitIndex]
		if explosive.DefenseType == core.DefenseTypeNone {
			if target.Hits != 1 || target.Crits+target.Misses != 0 {
				t.Errorf("%s, with no defense type, does not hit once: %+v", item.Name, target)
			}
		} else if target.Crits+target.CritTicks+target.Misses == 0 {
			t.Errorf("%s has neither a crit nor a miss with 100%% crit: %+v", item.Name, target)
		}
	}
	if used == 0 {
		t.Fatal("no explosive is registered")
	}
}

// Stratholme Holy Water reaches only the Undead, and only they count toward the area cap: one among 40 enemies takes a
// whole roll, and the others are not even missed.
func TestHolyWaterReachesOnlyUndead(t *testing.T) {
	const holyWater = 13180
	sim, mage := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ExplosiveId: holyWater}, func(request *proto.RaidSimRequest) {
		request.Encounter.Targets = nil
		for range 40 {
			request.Encounter.Targets = append(request.Encounter.Targets, &proto.Target{Name: "target", Level: 70, MobType: proto.MobType_MobTypeDemon})
		}
	})
	undead := sim.Encounter.ActiveTargetUnits[3]
	undead.MobType = proto.MobType_MobTypeUndead
	water := mage.GetSpell(core.ActionID{ItemID: holyWater})
	water.Flags |= core.SpellFlagIgnoreResists
	use(t, sim, mage, holyWater)
	core.StepFor(t, sim, time.Second)

	for _, target := range sim.Encounter.ActiveTargetUnits {
		metrics := water.SpellMetrics[target.UnitIndex]
		if target != undead {
			if metrics.Hits+metrics.Crits+metrics.Misses != 0 {
				t.Errorf("target %d, a demon, is rolled for: %+v", target.UnitIndex, metrics)
			}
			continue
		}
		if damage := metrics.TotalDamage / float64(1+metrics.Crits); metrics.Hits+metrics.Crits != 1 || damage < 438 || damage > 562 {
			t.Errorf("the undead takes %.0f, want one roll of 438 to 562: %+v", damage, metrics)
		}
	}
}

// Damage without a defense type never misses and crits for 200% at the class base spell crit, whatever the crit of its
// caster: an explosive, a rune's hit on its user and a trinket's proc.
func TestDamageWithoutADefenseTypeCritsAtTheClassBase(t *testing.T) {
	const fertileBulb, darkmoonCardVengeance, vengeance, casts = 5013, 31858, 39445, 20000
	sim, paladin := consumer(t, proto.Profession_ProfessionUnknown, &proto.ConsumesSpec{ExplosiveId: fertileBulb, ConjuredId: demonicRune}, func(request *proto.RaidSimRequest) {
		player := request.Raid.Parties[0].Players[0]
		player.Class, player.Race = proto.Class_ClassPaladin, proto.Race_RaceHuman
		player.Equipment.Items[proto.ItemSlot_ItemSlotTrinket1].Id = darkmoonCardVengeance
		player.Spec = &proto.Player_RetributionPaladin{RetributionPaladin: &proto.RetributionPaladin{Options: &proto.RetributionPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}}
	})
	base := core.ExtraClassBaseStats[proto.Class_ClassPaladin][stats.SpellCritPercent]
	paladin.AddStatsDynamic(sim, stats.Stats{stats.Intellect: 2000, stats.SpellCritPercent: 40, stats.PhysicalCritPercent: 40})

	for name, hit := range map[string]struct {
		id     core.ActionID
		target *core.Unit
	}{
		"Fertile Bulb":  {core.ActionID{ItemID: fertileBulb}, paladin.CurrentTarget},
		"Demonic Rune":  {core.ActionID{ItemID: demonicRune, Tag: 1}, &paladin.Unit},
		"Darkmoon Card": {core.ActionID{SpellID: vengeance}, paladin.CurrentTarget},
	} {
		spell := paladin.GetSpell(hit.id)
		if spell == nil {
			t.Fatalf("%s registers no spell", name)
		}
		for range casts {
			spell.ApplyEffects(sim, hit.target, spell)
			paladin.GainHealth(sim, paladin.MaxHealth(), spell.HealthMetrics(&paladin.Unit))
		}
		metrics := spell.SpellMetrics[hit.target.UnitIndex]
		if metrics.Hits+metrics.Crits != casts {
			t.Errorf("%s lands %d of %d times", name, metrics.Hits+metrics.Crits, casts)
		}
		if rate := 100 * float64(metrics.Crits) / casts; math.Abs(rate-base) > 0.5 {
			t.Errorf("%s crits %.2f%% of the time, want the class base %.2f%%", name, rate, base)
		}
		mean := (metrics.TotalDamage - metrics.TotalCritDamage) / float64(metrics.Hits)
		if size := metrics.TotalCritDamage / float64(metrics.Crits) / mean; math.Abs(size-2) > 0.05 {
			t.Errorf("%s crits for %.2f times a hit, want 2", name, size)
		}
	}
}

// Superior Wizard Oil raises healing by as much as spell damage.
func TestWizardOilRaisesHealing(t *testing.T) {
	const superiorWizardOil, dagger = 22522, 28768
	RegisterAll()
	consumesStats := func(consumes *proto.ConsumesSpec) stats.Stats {
		items := make([]*proto.ItemSpec, proto.ItemSlot_ItemSlotRanged+1)
		for i := range items {
			items[i] = &proto.ItemSpec{}
		}
		items[proto.ItemSlot_ItemSlotMainHand].Id = dagger
		result := core.ComputeStats(&proto.ComputeStatsRequest{
			Raid: core.SinglePlayerRaidProto(&proto.Player{
				Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, Equipment: &proto.EquipmentSpec{Items: items}, Consumables: consumes,
				Spec:     &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
				Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
			}, nil, nil, nil),
			Encounter: &proto.Encounter{Duration: 60, Targets: []*proto.Target{core.NewDefaultTarget()}},
		})
		return stats.FromProtoArray(result.RaidStats.Parties[0].Players[0].ConsumesStats.Stats)
	}
	oil := consumesStats(&proto.ConsumesSpec{MhImbueId: superiorWizardOil}).Subtract(consumesStats(&proto.ConsumesSpec{}))
	if oil[stats.SpellDamage] != 42 || oil[stats.HealingPower] != 42 {
		t.Errorf("the oil gives %v spell damage and %v healing, want 42 of each", oil[stats.SpellDamage], oil[stats.HealingPower])
	}
}
