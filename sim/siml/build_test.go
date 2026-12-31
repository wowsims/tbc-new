package siml

import (
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
)

// A build's encounter keeps the defaults' healing model where the build sets none, as the site's applyBuild does, and
// replaces it where the build sets one.
func TestLoadBuildKeepsTheHealingModelAnEncounterLeavesOut(t *testing.T) {
	defaults := &proto.HealingModel{Hps: 1200}
	s := &proto.IndividualSimSettings{Player: &proto.Player{HealingModel: defaults}}
	LoadBuild(s, &proto.IndividualSimSettings{Player: &proto.Player{}, Encounter: &proto.Encounter{Duration: 120}})
	if s.Player.HealingModel != defaults {
		t.Errorf("healing model %v under a build with no healing model, want the defaults' %v", s.Player.HealingModel, defaults)
	}

	own := &proto.HealingModel{Hps: 900}
	LoadBuild(s, &proto.IndividualSimSettings{Player: &proto.Player{HealingModel: own}, Encounter: &proto.Encounter{Duration: 120}})
	if s.Player.HealingModel != own {
		t.Errorf("healing model %v, want the build's own %v", s.Player.HealingModel, own)
	}
}

// A build that names no Shattrath faction reads as Aldor, so it leaves the player's alone.
func TestLoadBuildFaction(t *testing.T) {
	const aldor, scryers = proto.ShattrathFaction_ShattrathFactionAldor, proto.ShattrathFaction_ShattrathFactionScryer
	for _, tc := range []struct{ live, build, want proto.ShattrathFaction }{{aldor, scryers, scryers}, {scryers, aldor, scryers}} {
		s := &proto.IndividualSimSettings{Player: &proto.Player{ShattFaction: tc.live}}
		LoadBuild(s, &proto.IndividualSimSettings{Player: &proto.Player{
			ShattFaction: tc.build,
			Spec:         &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{}}},
		}})
		if s.Player.ShattFaction != tc.want {
			t.Errorf("a %s build over %s gives %s, want %s", tc.build, tc.live, s.Player.ShattFaction, tc.want)
		}
	}
}
