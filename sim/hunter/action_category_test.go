package hunter

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
)

// What the settings, the gear and the talents register is filed under its own submenu in the APL pickers, for the
// hunter, the pet and the target. Bestial Wrath's buff on the pet is filed with the cooldowns, as the hunter's spell is.
func TestActionCategoriesOfABuiltHunter(t *testing.T) {
	const battleShout, bloodlust, dragonspineTrophy, rapidKilling, bestialWrath, curseOfElements, steadyShot = 2048, 2825, 28830, 35099, 19574, 27228, 34120
	result := core.ComputeStats(&proto.ComputeStatsRequest{
		Raid: core.SinglePlayerRaidProto(&proto.Player{
			Race:          proto.Race_RaceOrc,
			Class:         proto.Class_ClassHunter,
			Equipment:     core.GetGearSet("../../ui/specs/hunter/dps/gear_sets/phase_2/bm", "2h_6p").GearSet,
			TalentsString: DefaultBMTalents,
			Spec:          DefaultOptions,
			Consumables:   DefaultConsumables,
		}, &proto.PartyBuffs{BattleShout: proto.TristateEffect_TristateEffectRegular}, &proto.RaidBuffs{Bloodlust: true}, &proto.Debuffs{CurseOfElements: proto.TristateEffect_TristateEffectRegular}),
		Encounter: core.MakeSingleTargetEncounter(0),
	})
	if result.ErrorResult != "" {
		t.Fatal(result.ErrorResult)
	}
	player := result.RaidStats.Parties[0].Players[0]
	want := func(name string, got []proto.ActionCategory, want proto.ActionCategory) {
		t.Helper()
		if len(got) == 0 || got[0] != want {
			t.Errorf("%s is filed under %v, want %v", name, got, want)
		}
	}
	aurasOf := func(list []*proto.AuraStats, id int32) []proto.ActionCategory {
		return core.MapSlice(core.FilterSlice(list, func(aura *proto.AuraStats) bool {
			return aura.Id.GetSpellId() == id || aura.Id.GetItemId() == id
		}), func(aura *proto.AuraStats) proto.ActionCategory { return aura.Category })
	}
	spellsOf := func(id int32) []proto.ActionCategory {
		return core.MapSlice(core.FilterSlice(player.Metadata.Spells, func(spell *proto.SpellStats) bool { return spell.Id.GetSpellId() == id }),
			func(spell *proto.SpellStats) proto.ActionCategory { return spell.Category })
	}

	want("Battle Shout from the settings", aurasOf(player.Metadata.Auras, battleShout), proto.ActionCategory_ActionCategoryExternalBuff)
	want("Bloodlust from the settings", spellsOf(bloodlust), proto.ActionCategory_ActionCategoryExternalCooldown)
	want("Dragonspine Trophy's trigger", aurasOf(player.Metadata.IcdAuras, dragonspineTrophy), proto.ActionCategory_ActionCategoryItem)
	want("Rapid Killing", aurasOf(player.Metadata.Auras, rapidKilling), proto.ActionCategory_ActionCategoryTalent)
	want("Steady Shot", spellsOf(steadyShot), proto.ActionCategory_ActionCategoryUnknown)
	want("Bestial Wrath", spellsOf(bestialWrath), proto.ActionCategory_ActionCategoryCooldown)
	want("Bestial Wrath on the pet", aurasOf(player.Pets[0].Metadata.Auras, bestialWrath), proto.ActionCategory_ActionCategoryCooldown)
	want("Curse of the Elements on the target", aurasOf(result.EncounterStats.Targets[0].Metadata.Auras, curseOfElements), proto.ActionCategory_ActionCategoryExternalDebuff)
	if len(aurasOf(player.Metadata.Auras, dragonspineTrophy)) != 0 {
		t.Error("Dragonspine Trophy's trigger is listed with the auras, which no aura value finds it by")
	}
}
