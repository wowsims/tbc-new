package core_test

import (
	"bytes"
	"math"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

// A pet owner with a pet and a guardian, each swinging a plain weapon, so a block holds pets to combine.
type combinerPetOwner struct {
	core.Character
}

type combinerPet struct {
	core.Pet
}

func (owner *combinerPetOwner) GetCharacter() *core.Character       { return &owner.Character }
func (owner *combinerPetOwner) Initialize()                         {}
func (owner *combinerPetOwner) ApplyTalents()                       {}
func (owner *combinerPetOwner) Reset(_ *core.Simulation)            {}
func (owner *combinerPetOwner) OnEncounterStart(_ *core.Simulation) {}

func (pet *combinerPet) GetPet() *core.Pet                        { return &pet.Pet }
func (pet *combinerPet) Initialize()                              {}
func (pet *combinerPet) Reset(_ *core.Simulation)                 {}
func (pet *combinerPet) OnEncounterStart(_ *core.Simulation)      {}
func (pet *combinerPet) ExecuteCustomRotation(_ *core.Simulation) {}

func init() {
	plainWeapon := core.Weapon{BaseDamageMin: 10, BaseDamageMax: 20, SwingSpeed: 2, NormalizedSwingSpeed: 2}
	core.RegisterAgentFactory(
		proto.Player_Hunter{},
		proto.Spec_SpecHunter,
		func(character *core.Character, _ *proto.Player, _ *proto.Raid) core.Agent {
			owner := &combinerPetOwner{Character: *character}
			for _, guardian := range []bool{false, true} {
				pet := &combinerPet{Pet: core.NewPet(core.PetConfig{
					Name:            core.Ternary(guardian, "Guardian", "Pet"),
					Owner:           &owner.Character,
					StatInheritance: func(stats.Stats) stats.Stats { return stats.Stats{} },
					EnabledOnStart:  true,
					IsGuardian:      guardian,
				})}
				pet.EnableAutoAttacks(pet, core.AutoAttackOptions{MainHand: plainWeapon, AutoSwingMelee: true})
				owner.AddPet(pet)
			}
			owner.EnableAutoAttacks(owner, core.AutoAttackOptions{MainHand: plainWeapon, AutoSwingMelee: true})
			return owner
		},
		func(player *proto.Player, spec any) {
			player.Spec = spec.(*proto.Player_Hunter)
		},
	)
}

// Three blocks at consecutive seeds and unequal counts of a hunter with pets tanking three targets until it dies.
func combinerBlocks(t *testing.T, debug bool) []*proto.RaidSimResult {
	t.Helper()
	var blocks []*proto.RaidSimResult
	seed := int64(100)
	for _, iterations := range []int32{7, 13, 5} {
		block := core.RunRaidSim(&proto.RaidSimRequest{
			SimOptions: &proto.SimOptions{RandomSeed: seed, Iterations: iterations, Debug: debug, SaveAllValues: true},
			Raid:       combinerBlocksRaid(),
			Encounter:  combinerBlocksEncounter(),
		})
		if block.Error != nil {
			t.Fatal(block.Error.Message)
		}
		blocks = append(blocks, block)
		seed += int64(iterations)
	}
	return blocks
}

func combinerBlocksRaid() *proto.Raid {
	return &proto.Raid{
		Parties: []*proto.Party{{Players: []*proto.Player{{
			Name:       "Tank",
			Race:       proto.Race_RaceHuman,
			Class:      proto.Class_ClassHunter,
			Spec:       &proto.Player_Hunter{},
			Equipment:  &proto.EquipmentSpec{},
			BonusStats: &proto.UnitStats{Stats: stats.Stats{stats.Health: 20000}.ToProtoArray()},
		}}}},
		Tanks: []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}},
	}
}

func combinerBlocksEncounter() *proto.Encounter {
	target := &proto.Target{Name: "target", Level: 73, MinBaseDamage: 300, SwingSpeed: 2, Stats: stats.Stats{stats.Health: 1e6}.ToProtoArray()}
	return &proto.Encounter{Duration: 60, Targets: []*proto.Target{target, googleProto.Clone(target).(*proto.Target), googleProto.Clone(target).(*proto.Target)}}
}

func marshalled(t *testing.T, result *proto.RaidSimResult) []byte {
	t.Helper()
	encoded, err := googleProto.MarshalOptions{Deterministic: true}.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	return encoded
}

// One block's result is the combined result itself, unchanged.
func TestCombinerKeepsOneBlockWhole(t *testing.T) {
	block := combinerBlocks(t, false)[0]
	before := marshalled(t, block)
	if got := core.CombineConcurrentSimResults([]*proto.RaidSimResult{block}, false); got != block || !bytes.Equal(marshalled(t, got), before) {
		t.Errorf("one block combined to %p, want the block %p unchanged", got, block)
	}
}

// Each block weighs into the means by its share of every block's iterations, not of those added before it, and the
// death seeds come out sorted.
func TestCombinerWeighsByTheFinalTotal(t *testing.T) {
	blocks := combinerBlocks(t, false)
	var total int32
	var seeds []int64
	for _, block := range blocks {
		total += block.IterationsDone
		seeds = append(seeds, block.RaidMetrics.Parties[0].Players[0].DeathSeeds...)
	}
	got := core.CombineConcurrentSimResults(blocks, false)
	for name, value := range map[string]func(*proto.RaidSimResult) float64{
		"raid DPS":           func(r *proto.RaidSimResult) float64 { return r.RaidMetrics.Dps.Avg },
		"chance of death":    func(r *proto.RaidSimResult) float64 { return r.RaidMetrics.Parties[0].Players[0].ChanceOfDeath },
		"a pet's DPS":        func(r *proto.RaidSimResult) float64 { return r.RaidMetrics.Parties[0].Players[0].Pets[0].Dps.Avg },
		"a target's DPS":     func(r *proto.RaidSimResult) float64 { return r.EncounterMetrics.Targets[2].Dps.Avg },
		"iteration duration": func(r *proto.RaidSimResult) float64 { return r.AvgIterationDuration },
	} {
		var want float64
		for _, block := range blocks {
			want += value(block) * (float64(block.IterationsDone) / float64(total))
		}
		if math.Float64bits(value(got)) != math.Float64bits(want) {
			t.Errorf("%s: %v, want %v", name, value(got), want)
		}
	}
	slices.Sort(seeds)
	player := got.RaidMetrics.Parties[0].Players[0]
	if len(seeds) == 0 || !slices.Equal(player.DeathSeeds, seeds) || player.ChanceOfDeath == 0 {
		t.Errorf("death seeds %v at a chance of death of %v, want every block's %v sorted", player.DeathSeeds, player.ChanceOfDeath, seeds)
	}
}

// Blocks at consecutive seeds roll the same iterations one run does, so their combined hit ranges count the same
// hits with the same lowest and highest values.
func TestCombinedHitRangesMatchOneRun(t *testing.T) {
	blocks := combinerBlocks(t, false)
	var total int32
	for _, block := range blocks {
		total += block.IterationsDone
	}
	whole := core.RunRaidSim(&proto.RaidSimRequest{
		SimOptions: &proto.SimOptions{RandomSeed: 100, Iterations: total, SaveAllValues: true},
		Raid:       combinerBlocksRaid(),
		Encounter:  combinerBlocksEncounter(),
	})
	if whole.Error != nil {
		t.Fatal(whole.Error.Message)
	}
	got := core.CombineConcurrentSimResults(blocks, false)

	checked := 0
	wantActions := whole.RaidMetrics.Parties[0].Players[0].Actions
	gotActions := got.RaidMetrics.Parties[0].Players[0].Actions
	for _, wantAction := range wantActions {
		i := slices.IndexFunc(gotActions, func(a *proto.ActionMetrics) bool { return googleProto.Equal(a.Id, wantAction.Id) })
		if i < 0 {
			t.Fatalf("the combined result lacks action %v", wantAction.Id)
		}
		for j, wantTarget := range wantAction.Targets {
			gotTarget := gotActions[i].Targets[j]
			for kind, want := range wantTarget.Ranges {
				gotRange := gotTarget.Ranges[kind]
				if gotRange.GetAggregatorData().GetN() != want.AggregatorData.N || gotRange.GetMin() != want.Min || gotRange.GetMax() != want.Max ||
					math.Abs(gotRange.GetAvg()-want.Avg) > 1e-9*want.Avg {
					t.Errorf("action %v target %d kind %d: combined %+v, one run %+v", wantAction.Id, j, kind, gotRange, want)
				}
				checked++
			}
		}
	}
	if checked == 0 {
		t.Fatal("the run recorded no hit ranges")
	}
}
