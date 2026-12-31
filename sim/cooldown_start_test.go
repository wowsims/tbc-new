//go:build with_db

package sim

import (
	"strings"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/spelldata"
)

// A spell with the attribute Cooldown On Event starts its cooldown when its buff ends, so it cannot be cast again before.
// Any other one starts it at the cast.
func TestCooldownStart(t *testing.T) {
	talent := func(place int) string { return strings.Repeat("0", place-1) + "1" }
	for name, tc := range map[string]struct {
		player  *proto.Player
		spellID int32
	}{
		"Amplify Curse": {&proto.Player{
			Class: proto.Class_ClassWarlock, Race: proto.Race_RaceOrc, TalentsString: talent(9),
			Spec: &proto.Player_Warlock{Warlock: &proto.Warlock{Options: &proto.Warlock_Options{ClassOptions: &proto.WarlockOptions{}}}},
		}, 18288},
		"Arcane Power": {&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: talent(20),
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
		}, 12042},
		"Cold Blood": {&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman, TalentsString: talent(13),
			Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}},
		}, 14177},
		"Combustion": {&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: "-" + talent(19),
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
		}, 11129},
		"Divine Favor": {&proto.Player{
			Class: proto.Class_ClassPaladin, Race: proto.Race_RaceHuman, TalentsString: talent(12),
			Spec: &proto.Player_HolyPaladin{HolyPaladin: &proto.HolyPaladin{Options: &proto.HolyPaladin_Options{ClassOptions: &proto.PaladinOptions{}}}},
		}, 20216},
		"Elemental Mastery": {&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, TalentsString: talent(17),
			Spec: &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
		}, 16166},
		"Inner Focus": {&proto.Player{
			Class: proto.Class_ClassPriest, Race: proto.Race_RaceUndead, TalentsString: talent(8),
			Spec: &proto.Player_DpsPriest{DpsPriest: &proto.DpsPriest{Options: &proto.DpsPriest_Options{ClassOptions: &proto.PriestOptions{}}}},
		}, 14751},
		"Nature's Swiftness": {&proto.Player{
			Class: proto.Class_ClassShaman, Race: proto.Race_RaceOrc, TalentsString: "--" + talent(13),
			Spec: &proto.Player_ElementalShaman{ElementalShaman: &proto.ElementalShaman{Options: &proto.ElementalShaman_Options{ClassOptions: &proto.ShamanOptions{}}}},
		}, 16188},
		"Presence of Mind": {&proto.Player{
			Class: proto.Class_ClassMage, Race: proto.Race_RaceTroll, TalentsString: talent(14),
			Spec: &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
		}, 12043},
		"Stealth": {&proto.Player{
			Class: proto.Class_ClassRogue, Race: proto.Race_RaceHuman,
			Spec: &proto.Player_Rogue{Rogue: &proto.Rogue{Options: &proto.Rogue_Options{ClassOptions: &proto.RogueOptions{}}}},
		}, 1784},
	} {
		waits := spelldata.MustFind(tc.spellID).CooldownOnEvent()
		sim, character := newGearFight(tc.player, nil, nil)
		spell := character.GetSpell(core.ActionID{SpellID: tc.spellID})
		castAt := -30 * time.Second // Stealth is cast before the pull alone.
		sim.CurrentTime = castAt
		if spell == nil || !spell.Cast(sim, character.CurrentTarget) {
			t.Fatalf("%s was not cast", name)
		}
		sim.CurrentTime += 2 * time.Second
		if waits {
			readyAt := spell.CD.ReadyAt()
			spell.CD.Reset()
			if spell.CanCast(sim, character.CurrentTarget) {
				t.Errorf("%s can be cast again a full cooldown later, with its buff still up", name)
			}
			spell.CD.Set(readyAt)
		}
		character.GetAuraByID(spell.ActionID).Deactivate(sim)
		want := castAt + spell.CD.Duration
		if waits {
			want = sim.CurrentTime + spell.CD.Duration
		}
		if got := spell.CD.ReadyAt(); got != want {
			t.Errorf("%s, cast at %v and ended at %v, is ready at %v, want %v", name, castAt, sim.CurrentTime, got, want)
		}
		if spell.CD.Reset(); !spell.CanCast(sim, character.CurrentTarget) {
			t.Errorf("%s cannot be cast after its buff and its cooldown", name)
		}
	}
}
