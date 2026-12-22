package sim

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

func init() {
	RegisterAll()
}

var SimOptions = &proto.SimOptions{
	Iterations: 1,
	IsTest:     true,
}

var StandardTarget = &proto.Target{
	Stats:   stats.Stats{stats.Armor: 7685}.ToProtoArray(),
	MobType: proto.MobType_MobTypeDemon,
}

var STEncounter = &proto.Encounter{
	Duration: 180,
	Targets: []*proto.Target{
		StandardTarget,
	},
}

var BasicRaid = &proto.Raid{
	Parties: []*proto.Party{
		{
			Players: []*proto.Player{},
		},
		{
			Players: []*proto.Player{},
		},
	},
}

// Tests that we don't crash with various combinations of empty parties / blank players.
func TestSparseRaid(t *testing.T) {
	sparseRaid := &proto.Raid{
		Parties: []*proto.Party{
			{},
			{
				Players: []*proto.Player{
					{},
					{},
				},
			},
			{
				Players: []*proto.Player{
					{},
					{},
				},
			},
		},
	}

	rsr := &proto.RaidSimRequest{
		Raid:       sparseRaid,
		Encounter:  STEncounter,
		SimOptions: SimOptions,
	}

	core.RunRaidSim(rsr)
	// Don't need to check results, as long as it doesn't crash we're fine.
}

func TestBasicRaid(t *testing.T) {
	t.Skip()
	rsr := &proto.RaidSimRequest{
		Raid:       BasicRaid,
		Encounter:  STEncounter,
		SimOptions: SimOptions,
	}

	core.RaidSimTest("P1 ST", t, rsr, 6323.79)
}

// To quickly debug raid sim issues, uncomment this test and copy in a request string.
/*
func testRaidString(t *testing.T, raidString string) {
	rsr := &proto.RaidSimRequest{}

	data := []byte(raidString)
	if err := protojson.Unmarshal(data, rsr); err != nil {
		panic(err)
	}

	core.RunRaidSim(rsr)
	//core.RaidSimTest("Fixed Raid", t, rsr, 10000.00)
}

func TestFixedRaid(t *testing.T) {
 	testRaidString(t, `
 	`)
}
*/

// The Dynamic Adds preset's targets.
func dynamicAddsTargets(t *testing.T) []*proto.Target {
	t.Helper()
	var preset *proto.PresetEncounter
	for _, encounter := range core.PresetEncounters {
		if encounter.Path == "Default/Dynamic Adds" {
			preset = encounter
		}
	}
	if preset == nil || len(preset.Targets) != 2 {
		t.Fatal("the Dynamic Adds preset encounter with its boss and add is not registered")
	}
	return []*proto.Target{googleProto.Clone(preset.Targets[0].Target).(*proto.Target), preset.Targets[1].Target}
}

// One caster with no gear and an empty rotation, so the fight runs fast and nothing damages the add.
var dynamicAddsRaid = core.SinglePlayerRaidProto(&proto.Player{
	Name:      "Mage",
	Class:     proto.Class_ClassMage,
	Race:      proto.Race_RaceTroll,
	Spec:      &proto.Player_Mage{Mage: &proto.Mage{Options: &proto.Mage_Options{ClassOptions: &proto.MageOptions{}}}},
	Equipment: &proto.EquipmentSpec{},
	Rotation:  &proto.APLRotation{Type: proto.APLRotation_TypeAPL},
}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{})

// A warrior with no gear whose rotation turns to the add whenever it is up, so its auto attacks hit the add.
var dynamicAddsAddHittingRaid = core.SinglePlayerRaidProto(&proto.Player{
	Name:  "Warrior",
	Class: proto.Class_ClassWarrior,
	Race:  proto.Race_RaceOrc,
	Spec: &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{Options: &proto.DpsWarrior_Options{
		ClassOptions: &proto.WarriorOptions{DefaultStance: proto.WarriorStance_WarriorStanceBerserker},
	}}},
	Equipment: &proto.EquipmentSpec{},
	Rotation: &proto.APLRotation{Type: proto.APLRotation_TypeAPL, PriorityList: []*proto.APLListItem{{Action: &proto.APLAction{
		Action: &proto.APLAction_ChangeTarget{ChangeTarget: &proto.APLActionChangeTarget{
			NewTarget: &proto.UnitReference{Type: proto.UnitReference_Target, Index: 1},
		}},
	}}}},
}, &proto.PartyBuffs{}, &proto.RaidBuffs{}, &proto.Debuffs{})

func runDynamicAdds(t *testing.T, duration float64, raid *proto.Raid) string {
	t.Helper()
	result := core.RunRaidSim(&proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: duration, Targets: dynamicAddsTargets(t)},
		SimOptions: &proto.SimOptions{Iterations: 1, IsTest: true, Debug: true},
	})
	if result.Error != nil {
		t.Fatalf("the Dynamic Adds encounter failed: %s", result.Error.Message)
	}
	return result.Logs
}

// The Dynamic Adds boss spawns its add 10 s in and every 30 s after, and the add dies 20 s after each spawn: a 180 s
// fight spawns at 10 s, 40 s, ... and the add dies at 30 s, 60 s, ... and at the fight's end.
func TestDynamicAddsPresetEncounter(t *testing.T) {
	logs := runDynamicAdds(t, 180, dynamicAddsRaid)
	spawns := logTimes(logs, "Spawned 1 adds")
	deaths := logTimes(logs, "Died (kill credited")
	wantSpawns := []float64{10, 40, 70, 100, 130, 160}
	wantDeaths := []float64{30, 60, 90, 120, 150, 180}
	if !slices.Equal(spawns, wantSpawns) {
		t.Errorf("the add spawned at %v, want %v", spawns, wantSpawns)
	}
	if !slices.Equal(deaths, wantDeaths) {
		t.Errorf("the add died at %v, want 20 s after each spawn: %v", deaths, wantDeaths)
	}
}

// A despawning add is the kill of the raid unit that last damaged it, within 3 s of the despawn: no one's while
// nothing hits it, and the warrior's while its auto attacks do.
func TestDynamicAddsKillCredit(t *testing.T) {
	logs := runDynamicAdds(t, 600, dynamicAddsRaid)
	if credited, not := len(logTimes(logs, "kill credited: true")), len(logTimes(logs, "kill credited: false")); credited != 0 || not < 15 {
		t.Errorf("with nothing hitting the add, %d deaths are credited and %d not, want none and about 20", credited, not)
	}

	logs = runDynamicAdds(t, 600, dynamicAddsAddHittingRaid)
	credited, toWarrior := len(logTimes(logs, "kill credited: true")), len(logTimes(logs, "kill credited: true, to Warrior"))
	if credited < 15 || toWarrior != credited {
		t.Errorf("with the warrior hitting the add, %d deaths are credited, %d to the warrior, want about 20, all the warrior's", credited, toWarrior)
	}
}

// The seconds of the debug log lines that contain text.
func logTimes(logs string, text string) []float64 {
	var times []float64
	for line := range strings.SplitSeq(logs, "\n") {
		if !strings.Contains(line, text) {
			continue
		}
		match := logTimeRegexp.FindStringSubmatch(line)
		if match == nil {
			continue
		}
		seconds, _ := strconv.ParseFloat(match[1], 64)
		times = append(times, seconds)
	}
	return times
}

var logTimeRegexp = regexp.MustCompile(`^\[(\d+(?:\.\d+)?)\]`)
