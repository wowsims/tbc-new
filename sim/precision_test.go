package sim

import (
	"fmt"
	"math"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/core/stats"
	googleProto "google.golang.org/protobuf/proto"
)

func presimTankRequest() *proto.RaidSimRequest {
	player := core.WithSpec(&proto.Player{
		Class:         proto.Class_ClassWarrior,
		Race:          proto.Race_RaceOrc,
		Equipment:     core.GetGearSet("../ui/specs/warrior/protection/gear_sets", "preraid").GearSet,
		Rotation:      core.GetAplRotation("../ui/specs/warrior/protection/apls", "default").Rotation,
		TalentsString: "35000301302-03-0055511033001101501351",
		Profession1:   proto.Profession_Engineering,
		Buffs:         core.FullTankIndividualBuffs,
		HealingModel: &proto.HealingModel{
			Hps:               0,
			CadenceSeconds:    0.3,
			CadenceVariation:  0.64,
			AbsorbFrac:        0.015,
			BurstWindow:       6,
			InspirationUptime: 0.25,
		},

		InFrontOfTarget: true,
		ReactionTimeMs:  100,
	}, &proto.Player_ProtectionWarrior{ProtectionWarrior: &proto.ProtectionWarrior{
		Options: &proto.ProtectionWarrior_Options{ClassOptions: &proto.WarriorOptions{
			StartingRage:  100,
			DefaultShout:  proto.WarriorShout_WarriorShoutCommanding,
			DefaultStance: proto.WarriorStance_WarriorStanceDefensive,
		}},
	}})
	raid := core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs)
	raid.Tanks = []*proto.UnitReference{{Type: proto.UnitReference_Player, Index: 0}}
	return &proto.RaidSimRequest{
		Raid:       raid,
		Encounter:  &proto.Encounter{Duration: 180, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: 500, RandomSeed: 101, IsTest: true},
	}
}

// Resolving a request's presims once gives the same sim as running them in the sim itself.
func TestResolvedPresimMatchesPresim(t *testing.T) {
	request := presimTankRequest()
	original := googleProto.Clone(request).(*proto.RaidSimRequest)

	result := core.ResolvePresims(request)
	if result.Error != nil {
		t.Fatalf("presim failed: %v", result.Error)
	}
	resolved := result.Request
	if !googleProto.Equal(request, original) {
		t.Fatal("resolving the presims changed the request it was given")
	}
	hps := resolved.Raid.Parties[0].Players[0].HealingModel.Hps
	if hps <= 0 {
		t.Fatalf("resolved Hps = %v, want > 0", hps)
	}
	if got := resolved.Raid.Parties[0].Players[0].HealingModel.CadenceSeconds; got != 0.3 {
		t.Fatalf("resolved CadenceSeconds = %v, want 0.3", got)
	}

	want := core.RunRaidSim(request)
	got := core.RunRaidSim(resolved)
	if want.Error != nil || got.Error != nil {
		t.Fatalf("sim errors: %v, %v", want.Error, got.Error)
	}
	wantMetrics := want.RaidMetrics.Parties[0].Players[0]
	gotMetrics := got.RaidMetrics.Parties[0].Players[0]
	if wantMetrics.Dtps.Avg != gotMetrics.Dtps.Avg {
		t.Errorf("DTPS avg = %v, want %v", gotMetrics.Dtps.Avg, wantMetrics.Dtps.Avg)
	}
	if wantMetrics.Tmi.Avg != gotMetrics.Tmi.Avg {
		t.Errorf("TMI avg = %v, want %v", gotMetrics.Tmi.Avg, wantMetrics.Tmi.Avg)
	}
	if wantMetrics.ChanceOfDeath != gotMetrics.ChanceOfDeath {
		t.Errorf("chance of death = %v, want %v", gotMetrics.ChanceOfDeath, wantMetrics.ChanceOfDeath)
	}
	if wantMetrics.Dps.Avg != gotMetrics.Dps.Avg {
		t.Errorf("DPS avg = %v, want %v", gotMetrics.Dps.Avg, wantMetrics.Dps.Avg)
	}
}

// The presim tank in a health fight: its presims are the healing model's and the fight's duration estimate.
func healthFightTankRequest() *proto.RaidSimRequest {
	request := presimTankRequest()
	request.Encounter.UseHealth = true
	request.Encounter.Targets[0].Stats[stats.Health] = 120000
	request.SimOptions.Iterations = 300
	return request
}

// Resolving a health fight's presims carries the duration estimate, so a sim of the resolved request runs no presim,
// and a run in blocks gives the sim that presims itself.
func TestHealthFightBlocksTakeTheResolvedEstimate(t *testing.T) {
	request := healthFightTankRequest()
	result := core.ResolvePresims(googleProto.Clone(request).(*proto.RaidSimRequest))
	if result.Error != nil || !result.HasPresim {
		t.Fatalf("presim ran %v, failed %v; want it run", result.HasPresim, result.Error)
	}
	if estimate := result.Request.SimOptions.HealthFightEstimate; estimate.GetAvgIterationDuration() <= 0 {
		t.Fatalf("resolved estimate %v, want a duration above 0", estimate)
	}
	if again := core.ResolvePresims(googleProto.Clone(result.Request).(*proto.RaidSimRequest)); again.Error != nil || again.HasPresim {
		t.Fatalf("resolving the resolved request presimmed %v, failed %v; want nothing left to presim", again.HasPresim, again.Error)
	}

	// A health fight with no healing model presims its duration alone.
	unmodelled := healthFightTankRequest()
	unmodelled.Raid.Parties[0].Players[0].HealingModel = nil
	if plain := core.ResolvePresims(unmodelled); !plain.HasPresim || plain.Request.SimOptions.HealthFightEstimate == nil {
		t.Fatalf("a health fight with no healing model presimmed %v, estimate %v; want both", plain.HasPresim, plain.Request.SimOptions.GetHealthFightEstimate())
	}

	one := core.RunRaidSim(googleProto.Clone(request).(*proto.RaidSimRequest))
	three := core.RunRaidSimConcurrent(googleProto.Clone(request).(*proto.RaidSimRequest))
	if one.Error != nil || three.Error != nil {
		t.Fatalf("sim errors: %v, %v", one.Error, three.Error)
	}
	core.CompareConcurrentSimResultsTest(t, "1 worker against 3 blocks", one, three, 1e-8, 1e-9)
}

// A request with nothing to presim comes back unchanged.
func TestResolvePresimsNothingToPresim(t *testing.T) {
	request := presimTankRequest()
	request.Raid.Parties[0].Players[0].HealingModel.Hps = 1000
	if result := core.ResolvePresims(request); result.Error != nil || !googleProto.Equal(result.Request, request) {
		t.Fatal("a request with nothing to presim should come back unchanged")
	}
}

// A setup that panics comes back with the panic as the result's error and no request.
func TestResolvePresimsPanicIsTheError(t *testing.T) {
	request := presimTankRequest()
	request.Raid.Parties[0].Players[0].Equipment.Items[0].Id = 999999999
	if result := core.ResolvePresims(request); !strings.HasPrefix(result.Error.GetMessage(), "No item with id: 999999999") || result.Request != nil {
		t.Fatalf("got %v, want the setup's panic as the error", result)
	}
}

// A tank that takes no damage presims to Hps 0, which the resolved config keeps as presimmed: a sim of it, a block of
// its lane included, presims nothing more, and runs as the sim that presims does.
func TestResolvePresimsMarksAZeroDamagePresim(t *testing.T) {
	request := presimTankRequest()
	request.Encounter.Targets[0].SwingSpeed = 0
	request.Encounter.Targets[0].MinBaseDamage = 0
	original := googleProto.Clone(request).(*proto.RaidSimRequest)

	result := core.ResolvePresims(request)
	if result.Error != nil || !result.HasPresim {
		t.Fatalf("presim ran %v, failed %v; want it run", result.HasPresim, result.Error)
	}
	resolved := result.Request
	if model := resolved.Raid.Parties[0].Players[0].HealingModel; model.Hps != 0 || !model.Presimmed {
		t.Fatalf("resolved model = %v, want Hps 0 marked as presimmed", model)
	}
	if again := core.ResolvePresims(googleProto.Clone(resolved).(*proto.RaidSimRequest)); again.Error != nil || again.HasPresim {
		t.Fatalf("resolving the resolved request presimmed %v, failed %v; want nothing left to presim", again.HasPresim, again.Error)
	}
	want := core.RunSimWithAPLHook(original, simsignals.CreateSignals(), nil).RaidMetrics.Parties[0].Players[0]
	got := core.RunSimWithAPLHook(resolved, simsignals.CreateSignals(), nil).RaidMetrics.Parties[0].Players[0]
	if want.Dps.Avg != got.Dps.Avg || want.Dtps.Avg != got.Dtps.Avg || want.Tmi.Avg != got.Tmi.Avg || want.ChanceOfDeath != got.ChanceOfDeath {
		t.Errorf("the resolved sim gives DPS %v, DTPS %v, TMI %v, death %v; the presimming sim %v, %v, %v, %v",
			got.Dps.Avg, got.Dtps.Avg, got.Tmi.Avg, got.ChanceOfDeath, want.Dps.Avg, want.Dtps.Avg, want.Tmi.Avg, want.ChanceOfDeath)
	}
}

func precisionWarriorRequest() *proto.RaidSimRequest {
	player := core.WithSpec(&proto.Player{
		Class:         proto.Class_ClassWarrior,
		Race:          proto.Race_RaceOrc,
		Equipment:     core.GetGearSet("../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet,
		Rotation:      core.GetAplRotation("../ui/specs/warrior/dps/apls", "fury").Rotation,
		TalentsString: "3500501130201-05050005505012050115",
		Buffs:         core.FullIndividualBuffs,
	}, &proto.Player_DpsWarrior{DpsWarrior: &proto.DpsWarrior{
		Options: &proto.DpsWarrior_Options{ClassOptions: &proto.WarriorOptions{
			DefaultShout:  proto.WarriorShout_WarriorShoutBattle,
			DefaultStance: proto.WarriorStance_WarriorStanceBerserker,
		}},
	}})
	return &proto.RaidSimRequest{
		Raid:      core.SinglePlayerRaidProto(player, core.FullPartyBuffs, core.FullRaidBuffs, core.FullDebuffs),
		Encounter: &proto.Encounter{Duration: 180, DurationVariation: 5, Targets: []*proto.Target{StandardTarget}},
		SimOptions: &proto.SimOptions{
			Iterations: 100000,
			RandomSeed: 101,
			IsTest:     true,
			Precision:  &proto.SimPrecision{TargetErrorPct: 0.5},
		},
	}
}

// The same request at a fixed iteration count.
func fixedAt(request *proto.RaidSimRequest, iterations int32) *proto.RaidSimRequest {
	fixed := googleProto.Clone(request).(*proto.RaidSimRequest)
	fixed.SimOptions.Precision = nil
	fixed.SimOptions.Iterations = iterations
	return fixed
}

// A Target ± run that stopped on its target, before the cap.
func checkStoppedEarly(t *testing.T, result *proto.RaidSimResult, cap int32) {
	t.Helper()
	if result.Error != nil {
		t.Fatalf("sim error: %v", result.Error)
	}
	if result.ErrorPct <= 0 || result.IterationsDone >= cap {
		t.Fatalf("ErrorPct %v after %d iterations, want above 0 and under the cap %d", result.ErrorPct, result.IterationsDone, cap)
	}
}

// A Target ± run stops at or under its target after at least the floor, on a whole number of blocks, with the DPS of
// the fixed run at its count and the first iteration's logs of the fixed run on one worker.
func TestPrecisionMatchesFixedAtSameCount(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.DebugFirstIteration = true
	got := core.RunRaidSimConcurrent(request)
	checkStoppedEarly(t, got, request.SimOptions.Iterations)
	if got.ErrorPct > 0.5 || got.IterationsDone < rounds.FloorIterations {
		t.Fatalf("ErrorPct %v after %d iterations, want at most 0.5 after at least %d", got.ErrorPct, got.IterationsDone, rounds.FloorIterations)
	}
	if got.IterationsDone%rounds.BlockIterations != 0 {
		t.Fatalf("IterationsDone %d is not a whole number of blocks", got.IterationsDone)
	}
	want := core.RunRaidSimConcurrent(fixedAt(request, got.IterationsDone))
	gotDps, wantDps := got.RaidMetrics.Parties[0].Players[0].Dps, want.RaidMetrics.Parties[0].Players[0].Dps
	if math.Abs(gotDps.Avg-wantDps.Avg) > 1e-9 || math.Abs(gotDps.Stdev-wantDps.Stdev) > 1e-9 {
		t.Fatalf("DPS %v ± %v, want the fixed run's %v ± %v", gotDps.Avg, gotDps.Stdev, wantDps.Avg, wantDps.Stdev)
	}
	if one := core.RunRaidSim(fixedAt(request, got.IterationsDone)); got.Logs == "" || got.Logs != one.Logs {
		t.Fatalf("first iteration logs: %d bytes, want the fixed run's %d", len(got.Logs), len(one.Logs))
	}
}

// 0.5 stops at the floor; 0.2 stops past it, where the blocks finish out of order before their rounds are decided.
func TestPrecisionReproducibleAcrossWorkers(t *testing.T) {
	for _, target := range []float64{0.5, 0.2} {
		request := precisionWarriorRequest()
		request.SimOptions.IsTest = false
		request.SimOptions.Precision.TargetErrorPct = target
		one := core.RunRaidSim(googleProto.Clone(request).(*proto.RaidSimRequest))
		many := core.RunRaidSimConcurrent(googleProto.Clone(request).(*proto.RaidSimRequest))
		checkStoppedEarly(t, one, request.SimOptions.Iterations)
		checkStoppedEarly(t, many, request.SimOptions.Iterations)
		oneDps, manyDps := one.RaidMetrics.Parties[0].Players[0].Dps.Avg, many.RaidMetrics.Parties[0].Players[0].Dps.Avg
		if one.IterationsDone != many.IterationsDone || oneDps != manyDps {
			t.Fatalf("target %v: 1 worker: %d iterations at %v DPS; many workers: %d at %v", target, one.IterationsDone, oneDps, many.IterationsDone, manyDps)
		}
	}
}

// The Fury warrior's native run at a 0.2 % target, run once for every test that reads it.
var precisionNativeResult *proto.RaidSimResult

func precisionNativeRun() *proto.RaidSimResult {
	if precisionNativeResult == nil {
		request := precisionWarriorRequest()
		request.SimOptions.Precision.TargetErrorPct = 0.2
		precisionNativeResult = core.RunRaidSimConcurrent(request)
	}
	return precisionNativeResult
}

func overTheWire[M googleProto.Message](t *testing.T, message M) M {
	t.Helper()
	bytes, err := googleProto.Marshal(message)
	if err != nil {
		t.Fatal(err)
	}
	decoded := message.ProtoReflect().New().Interface().(M)
	if err := googleProto.Unmarshal(bytes, decoded); err != nil {
		t.Fatal(err)
	}
	return decoded
}

// A block as the browser sends it to RoundDecide: the first player's values in the five metrics and the chance of death,
// as valuesBlockOf in ui/sim/wasm/round_runner.ts cuts it.
func browserBlock(lane int32, result *proto.RaidSimResult) *proto.RoundBlock {
	player := result.RaidMetrics.Parties[0].Players[0]
	values := func(metric *proto.DistributionMetrics) *proto.DistributionMetrics {
		return &proto.DistributionMetrics{AllValues: metric.AllValues}
	}
	return &proto.RoundBlock{Lane: lane, Player: &proto.UnitMetrics{
		Dps: values(player.Dps), Hps: values(player.Hps), Threat: values(player.Threat), Dtps: values(player.Dtps), Tmi: values(player.Tmi),
		ChanceOfDeath: player.ChanceOfDeath,
	}}
}

// A sim lists its actions in map order, so two runs of the same sim compare equal only once the actions are sorted.
func sortActions(result *proto.RaidSimResult) {
	marshal := googleProto.MarshalOptions{Deterministic: true}
	key := func(action *proto.ActionMetrics) string {
		id, _ := marshal.Marshal(action.Id)
		return string(id)
	}
	var sortUnit func(unit *proto.UnitMetrics)
	sortUnit = func(unit *proto.UnitMetrics) {
		slices.SortFunc(unit.Actions, func(a, b *proto.ActionMetrics) int { return strings.Compare(key(a), key(b)) })
		for _, pet := range unit.Pets {
			sortUnit(pet)
		}
	}
	for _, party := range result.RaidMetrics.Parties {
		for _, player := range party.Players {
			sortUnit(player)
		}
	}
	for _, target := range result.EncounterMetrics.Targets {
		sortUnit(target)
	}
}

func TestPrecisionOneWorkerEqualsThree(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.Precision.TargetErrorPct = 0.2
	one := core.RunRaidSim(googleProto.Clone(request).(*proto.RaidSimRequest))
	three := googleProto.Clone(precisionNativeRun()).(*proto.RaidSimResult)
	checkStoppedEarly(t, one, request.SimOptions.Iterations)
	if !slices.Equal(sortedBytes(t, one), sortedBytes(t, three)) {
		t.Fatalf("1 worker: %d iterations at %v DPS; 3 workers: %d at %v, or another field differs", one.IterationsDone,
			one.RaidMetrics.Dps.Avg, three.IterationsDone, three.RaidMetrics.Dps.Avg)
	}
}

// One worker sims a fixed count as one sim, and three workers as one block each, the count split evenly at consecutive
// seeds with the last block shorter, so the two agree within the float noise of combining blocks.
func TestFixedOneWorkerEqualsThree(t *testing.T) {
	request := fixedAt(precisionWarriorRequest(), 1250)
	one := core.RunRaidSim(googleProto.Clone(request).(*proto.RaidSimRequest))
	three := core.RunRaidSimConcurrent(googleProto.Clone(request).(*proto.RaidSimRequest))
	if one.Error != nil || one.IterationsDone != 1250 {
		t.Fatalf("1 worker: %d iterations, error %v; want 1,250", one.IterationsDone, one.Error)
	}
	core.CompareConcurrentSimResultsTest(t, "1 worker against 3", one, three, 1e-8, 1e-9)
	var blocks []*proto.RaidSimResult
	for k, iterations := range []int32{417, 417, 416} {
		block := fixedAt(request, iterations)
		block.SimOptions.RandomSeed += int64(k) * 417
		blocks = append(blocks, core.RunSim(block, nil, simsignals.CreateSignals()))
	}
	combined := core.CombineConcurrentSimResults(blocks, false)
	if !slices.Equal(sortedBytes(t, three), sortedBytes(t, combined)) {
		t.Fatalf("3 workers: %v DPS, want the blocks of 417, 417 and 416 combined, %v, in every field", three.RaidMetrics.Dps.Avg, combined.RaidMetrics.Dps.Avg)
	}
}

// A Target ± run that cannot reach its target stops at its cap, above the target: Max thousand iterations over the
// request's own, and the request's iterations without a Max, a short last block and a cap under one block included.
func TestPrecisionStopsAtItsCap(t *testing.T) {
	for name, c := range map[string]struct {
		multiplier, iterations int32
		want                   int32
	}{
		"a Max":                      {2, 100000, 2000},
		"no Max, the iterations":     {0, 1500, 1500},
		"no Max, a short last block": {0, 1550, 1550},
		"no Max, under one block":    {0, 50, 50},
	} {
		request := precisionWarriorRequest()
		request.SimOptions.Precision.TargetErrorPct = 0.001
		request.SimOptions.Precision.MaxIterationMultiplier = c.multiplier
		request.SimOptions.Iterations = c.iterations
		result := core.RunRaidSimConcurrent(request)
		if result.Error != nil {
			t.Fatalf("%s: sim error: %v", name, result.Error)
		}
		if result.IterationsDone != c.want || result.ErrorPct <= 0.001 {
			t.Errorf("%s: ErrorPct %v after %d iterations, want above 0.001 after the cap, %d", name, result.ErrorPct, result.IterationsDone, c.want)
		}
	}
}

// The APL hook's run, a count of one block or less and a count on one worker run the request's iterations as one sim,
// the hook hearing every action and a precision going unread. A count of 0 or below ends with an error on every entry.
func TestRunsThatStayOneSim(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.Iterations = 250
	var executed atomic.Int64
	hooked := core.RunSimWithAPLHook(request, simsignals.CreateSignals(), func(*core.Simulation, *core.APLAction) { executed.Add(1) })
	if hooked.Error != nil || hooked.IterationsDone != 250 || hooked.ErrorPct != 0 || executed.Load() == 0 {
		t.Errorf("the hook's run: %d iterations at ± %v, %d actions heard, error %v; want 250 at no ± and every action heard", hooked.IterationsDone, hooked.ErrorPct, executed.Load(), hooked.Error)
	}
	if oneWorker := core.RunRaidSim(fixedAt(request, 250)); !slices.Equal(sortedBytes(t, oneWorker), sortedBytes(t, hooked)) {
		t.Errorf("one worker at 250 iterations: %v DPS, want the hook's one sim, %v, in every field", oneWorker.RaidMetrics.GetDps().GetAvg(), hooked.RaidMetrics.Dps.Avg)
	}
	for _, iterations := range []int32{-5, 0, 1, 100} {
		for entry, run := range map[string]func(*proto.RaidSimRequest) *proto.RaidSimResult{"RunRaidSim": core.RunRaidSim, "RunRaidSimConcurrent": core.RunRaidSimConcurrent} {
			result := run(fixedAt(precisionWarriorRequest(), iterations))
			if iterations <= 0 {
				if result.Error.GetMessage() != "Iterations can't be 0 or negative!" {
					t.Errorf("%s at %d iterations: error %v, want the error for no iterations", entry, iterations, result.Error)
				}
			} else if result.Error != nil || result.IterationsDone != iterations {
				t.Errorf("%s at %d iterations: %d done, error %v; want %d", entry, iterations, result.IterationsDone, result.Error, iterations)
			}
		}
	}
}

// A sim that panics with IsTest set, here on an item no database holds, panics on the caller's goroutine, so the test
// that ran it fails under its own name, whichever goroutine ran the block.
func TestFixedSimPanicReachesTheCaller(t *testing.T) {
	for entry, run := range map[string]func(*proto.RaidSimRequest) *proto.RaidSimResult{"RunRaidSim": core.RunRaidSim, "RunRaidSimConcurrent": core.RunRaidSimConcurrent} {
		request := fixedAt(precisionWarriorRequest(), 500)
		request.Raid.Parties[0].Players[0].Equipment.Items[0].Id = 999999999
		func() {
			defer func() {
				if message := fmt.Sprint(recover()); !strings.HasPrefix(message, "No item with id: 999999999") {
					t.Errorf("%s: recovered %q, want the block's panic", entry, message)
				}
			}()
			run(request)
		}()
	}
}

func sortedBytes(t *testing.T, result *proto.RaidSimResult) []byte {
	t.Helper()
	sortActions(result)
	bytes, err := googleProto.MarshalOptions{Deterministic: true}.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	return bytes
}

type laneRecorder struct {
	decisions map[int32]rounds.Decision
	live      [][]int32
	blocks    [][]*proto.RaidSimResult
}

func (r *laneRecorder) Extract(_ int32, result *proto.RaidSimResult) *proto.RaidSimResult {
	return result
}

func (r *laneRecorder) Decide(round int32, live []int32, blocks []*proto.RaidSimResult) rounds.Decision {
	r.live = append(r.live, live)
	r.blocks = append(r.blocks, blocks)
	return r.decisions[round]
}

// The lanes as RunLanes builds them: each call a clone of the lane's request.
func laneClones(lanes []*proto.RaidSimRequest) func(int32) *proto.RaidSimRequest {
	return func(lane int32) *proto.RaidSimRequest { return googleProto.Clone(lanes[lane]).(*proto.RaidSimRequest) }
}

// Three copies of one request at seed 0 sim the same block in every round, so the seed is drawn once and block k of
// every lane runs at the same seed. Lane 2 leaves after round 1 and is in no later round.
func TestRunLanesPairsSeeds(t *testing.T) {
	lane := fixedAt(precisionWarriorRequest(), 400)
	lane.SimOptions.RandomSeed = 0
	rule := &laneRecorder{decisions: map[int32]rounds.Decision{1: {Leave: []int32{2}}}}
	err := core.RunLanes(core.RunLanesOptions[*proto.RaidSimResult]{
		LaneCount:     3,
		LaneRequest:   laneClones([]*proto.RaidSimRequest{lane, lane, lane}),
		MaxIterations: 400,
		Workers:       3,
		Rule:          rule,
		Signals:       simsignals.CreateSignals(),
	})
	if rounds := len(rule.blocks); err != nil || rounds != 4 {
		t.Fatalf("%d rounds, failed %v; want 4 rounds", rounds, err)
	}
	wantLive := [][]int32{{0, 1, 2}, {0, 1, 2}, {0, 1}, {0, 1}}
	if !slices.EqualFunc(rule.live, wantLive, slices.Equal) {
		t.Fatalf("live lanes by round %v, want %v", rule.live, wantLive)
	}
	for round, blocks := range rule.blocks {
		first := sortedBytes(t, blocks[0])
		for i, block := range blocks[1:] {
			if !slices.Equal(sortedBytes(t, block), first) {
				t.Errorf("round %d: lane %d's block differs from lane 0's", round, rule.live[round][i+1])
			}
		}
		if round > 0 && blocks[0].RaidMetrics.Dps.Avg == rule.blocks[round-1][0].RaidMetrics.Dps.Avg {
			t.Errorf("round %d sims the same DPS as round %d, want the next seed", round, round-1)
		}
	}
}

// A block's sim reports its finished iterations as it runs, and each block is byte for byte the fixed sim at its seed,
// which reports nothing. A ten-minute encounter makes a block of 100 iterations run past the first report.
func TestRunLanesReportsRunningBlocks(t *testing.T) {
	lane := fixedAt(precisionWarriorRequest(), 200)
	lane.Encounter.Duration = 600
	rule := &laneRecorder{decisions: map[int32]rounds.Decision{}}
	var reports []rounds.Progress
	if err := core.RunLanes(core.RunLanesOptions[*proto.RaidSimResult]{
		LaneCount:     1,
		LaneRequest:   laneClones([]*proto.RaidSimRequest{lane}),
		MaxIterations: 200,
		Workers:       1,
		Rule:          rule,
		OnProgress:    func(p rounds.Progress) { reports = append(reports, p) },
		Signals:       simsignals.CreateSignals(),
	}); err != nil {
		t.Fatalf("failed %v", err)
	}
	inBlock := slices.ContainsFunc(reports, func(p rounds.Progress) bool { return p.Completed%rounds.BlockIterations != 0 })
	if !inBlock || reports[len(reports)-1].Completed != 200 {
		t.Fatalf("reports %+v, want one inside a block and 200 at the end", reports)
	}
	if len(rule.blocks) != 2 {
		t.Fatalf("%d rounds decided, want 2", len(rule.blocks))
	}
	for round, blocks := range rule.blocks {
		fixed := fixedAt(lane, rounds.BlockIterations)
		fixed.SimOptions.RandomSeed += int64(round) * rounds.BlockIterations
		if !slices.Equal(sortedBytes(t, blocks[0]), sortedBytes(t, core.RunSim(fixed, nil, simsignals.CreateSignals()))) {
			t.Errorf("block %d differs from the fixed sim at its seed", round)
		}
	}
}

// A run's BlockIterations sizes its blocks: block k runs at seed RandomSeed + k·250, the last one shorter, each byte for
// byte the plain sim at its seed and count.
func TestRunLanesRunsTheRunsBlockSize(t *testing.T) {
	lane := fixedAt(precisionWarriorRequest(), 600)
	rule := &laneRecorder{decisions: map[int32]rounds.Decision{}}
	err := core.RunLanes(core.RunLanesOptions[*proto.RaidSimResult]{
		LaneCount:       1,
		LaneRequest:     laneClones([]*proto.RaidSimRequest{lane}),
		MaxIterations:   600,
		BlockIterations: 250,
		Workers:         3,
		Rule:            rule,
		Signals:         simsignals.CreateSignals(),
	})
	if decided := len(rule.blocks); err != nil || decided != 3 {
		t.Fatalf("%d rounds, failed %v; want 3 rounds", decided, err)
	}
	for round, iterations := range []int32{250, 250, 100} {
		plain := fixedAt(lane, iterations)
		plain.SimOptions.RandomSeed += int64(round) * 250
		if !slices.Equal(sortedBytes(t, rule.blocks[round][0]), sortedBytes(t, core.RunSim(plain, nil, simsignals.CreateSignals()))) {
			t.Errorf("block %d: %d iterations, want the plain sim of %d at seed + %d", round, rule.blocks[round][0].IterationsDone, iterations, round*250)
		}
	}
}

// A presimming lane above 0 resolves once, on the goroutine of its first block, and keeps only the healing models it
// resolved to: the run builds it once for its presim and once for each block, and each block is byte for byte the plain
// sim of the lane's resolved request at the block's seed.
func TestRunLanesBuildsAPresimmingLaneForEachBlock(t *testing.T) {
	tank := fixedAt(presimTankRequest(), 300)
	armored := googleProto.Clone(tank).(*proto.RaidSimRequest)
	armored.Raid.Parties[0].Players[0].BonusStats = &proto.UnitStats{Stats: stats.Stats{stats.Armor: 2000}.ToProtoArray()}
	lanes := []*proto.RaidSimRequest{tank, armored}
	resolved := make([]*proto.RaidSimRequest, len(lanes))
	for lane, request := range lanes {
		resolved[lane] = core.ResolvePresims(googleProto.Clone(request).(*proto.RaidSimRequest)).Request
	}
	if resolved[0].Raid.Parties[0].Players[0].HealingModel.Hps == resolved[1].Raid.Parties[0].Players[0].HealingModel.Hps {
		t.Fatal("both lanes presim to the same healing, so a lane that took lane 0's could not be told apart")
	}

	var built [2]atomic.Int32
	rule := &laneRecorder{decisions: map[int32]rounds.Decision{}}
	if err := core.RunLanes(core.RunLanesOptions[*proto.RaidSimResult]{
		LaneCount: 2,
		LaneRequest: func(lane int32) *proto.RaidSimRequest {
			built[lane].Add(1)
			return googleProto.Clone(lanes[lane]).(*proto.RaidSimRequest)
		},
		MaxIterations: 300,
		Workers:       3,
		Rule:          rule,
		Signals:       simsignals.CreateSignals(),
	}); err != nil {
		t.Fatalf("failed %v", err)
	}
	if got := []int32{built[0].Load(), built[1].Load()}; !slices.Equal(got, []int32{1, 1 + 3}) {
		t.Errorf("the lanes were built %v times, want lane 0 once and lane 1 once for its presim and once per block", got)
	}
	if len(rule.blocks) != 3 {
		t.Fatalf("%d rounds decided, want 3", len(rule.blocks))
	}
	for round, blocks := range rule.blocks {
		for lane, block := range blocks {
			plain := fixedAt(resolved[lane], rounds.BlockIterations)
			plain.SimOptions.RandomSeed += int64(round) * rounds.BlockIterations
			if !slices.Equal(sortedBytes(t, block), sortedBytes(t, core.RunSim(plain, nil, simsignals.CreateSignals()))) {
				t.Errorf("round %d, lane %d: the block differs from the plain sim of the lane's resolved request", round, lane)
			}
		}
	}
}

func TestRunLanesRejectsARunWithNoLanes(t *testing.T) {
	err := core.RunLanes(core.RunLanesOptions[*proto.RaidSimResult]{
		LaneRequest:   laneClones(nil),
		MaxIterations: 100,
		Workers:       1,
		Rule:          &laneRecorder{},
		Signals:       simsignals.CreateSignals(),
	})
	if err == nil || err.Message == "" {
		t.Errorf("failed %v, want an error", err)
	}
}

type recordedPrecisionTarget struct {
	*rounds.PrecisionTarget
	players   []*proto.UnitMetrics
	decisions []rounds.Decision
	errorPcts []float64
}

func (r *recordedPrecisionTarget) Decide(round int32, live []int32, blocks []rounds.PrecisionTargetBlock) rounds.Decision {
	r.players = append(r.players, blocks[0].Result.RaidMetrics.Parties[0].Players[0])
	decision := r.PrecisionTarget.Decide(round, live, blocks)
	r.decisions = append(r.decisions, decision)
	r.errorPcts = append(r.errorPcts, r.PrecisionTarget.ErrorPct)
	return decision
}

// The Fury warrior run's blocks stop where the native run stops, and decided through RoundDecide with only the metrics
// the browser sends and the state round-tripped as bytes, give the run's decision in every round.
func TestRoundDecideReplaysTheNativeRun(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.Precision.TargetErrorPct = 0.2
	rule := &recordedPrecisionTarget{PrecisionTarget: rounds.NewPrecisionTarget(request.SimOptions.Precision, request.SimOptions.Iterations)}
	err := core.RunLanes(core.RunLanesOptions[rounds.PrecisionTargetBlock]{
		LaneCount:     1,
		LaneRequest:   laneClones([]*proto.RaidSimRequest{request}),
		MaxIterations: request.SimOptions.Iterations,
		Workers:       3,
		Rule:          rule,
		Signals:       simsignals.CreateSignals(),
	})
	native := precisionNativeRun()
	checkStoppedEarly(t, native, request.SimOptions.Iterations)
	if native.IterationsDone <= rounds.FloorIterations {
		t.Fatalf("the native run stops at %d iterations, want a stop past the floor %d", native.IterationsDone, rounds.FloorIterations)
	}
	if decided := int32(len(rule.decisions)); err != nil || decided*rounds.BlockIterations != native.IterationsDone || rule.ErrorPct != native.ErrorPct {
		t.Fatalf("%d rounds at ± %v, failed %v; want the native run's %d iterations at ± %v", decided, rule.ErrorPct, err, native.IterationsDone, native.ErrorPct)
	}

	decideRule := &proto.RoundRule{MaxIterations: request.SimOptions.Iterations, Sim: request.SimOptions.Precision}
	var state *proto.RoundState
	for round, player := range rule.players {
		sent := &proto.UnitMetrics{Dps: player.Dps, Hps: player.Hps, Threat: player.Threat, Dtps: player.Dtps, Tmi: player.Tmi, ChanceOfDeath: player.ChanceOfDeath}
		got := core.RoundDecide(&proto.RoundDecideRequest{
			Rule:   decideRule,
			State:  state,
			Round:  int32(round),
			Live:   []int32{0},
			Blocks: []*proto.RoundBlock{{Lane: 0, Player: sent}},
		})
		want := rule.decisions[round]
		if got.Error != nil || got.End != want.End || got.ProjectedIterations != want.ProjectedIterations || got.PrecisionError != rule.errorPcts[round] {
			t.Fatalf("round %d: RoundDecide ends %v, projects %d at ± %v, failed %v; the run ends %v, projects %d at ± %v",
				round, got.End, got.ProjectedIterations, got.PrecisionError, got.Error, want.End, want.ProjectedIterations, rule.errorPcts[round])
		}
		state = overTheWire(t, got.State)
	}
}

func TestPrecisionDecidesOnTheChosenMetric(t *testing.T) {
	for _, metric := range []proto.PrecisionMetric{proto.PrecisionMetric_PrecisionMetricDps, proto.PrecisionMetric_PrecisionMetricTps} {
		request := precisionWarriorRequest()
		request.SimOptions.Precision.Metric = metric
		result := core.RunRaidSimConcurrent(request)
		checkStoppedEarly(t, result, request.SimOptions.Iterations)
		player := result.RaidMetrics.Parties[0].Players[0]
		m := core.Ternary(metric == proto.PrecisionMetric_PrecisionMetricTps, player.Threat, player.Dps)
		want := rounds.Z95 * m.Stdev / math.Sqrt(float64(result.IterationsDone)) / m.Avg * 100
		if math.Abs(result.ErrorPct-want) > 1e-9 {
			t.Errorf("%v: ErrorPct %v, want %v from the metric's ±", metric, result.ErrorPct, want)
		}
	}
}

func TestPrecisionAbort(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.Precision.TargetErrorPct = 0.001
	const requestId = "precision abort"
	progress := make(chan *proto.ProgressMetrics, 10)
	core.RunRaidSimConcurrentAsync(request, progress, requestId)

	timeout := time.After(2 * time.Minute)
	var last *proto.ProgressMetrics
	for open := true; open; {
		select {
		case msg, ok := <-progress:
			if !ok {
				open = false
				break
			}
			simsignals.AbortById(requestId)
			last = msg
		case <-timeout:
			t.Fatal("the progress channel did not close after the abort")
		}
	}
	if result := last.GetFinalRaidResult(); result.GetError().GetType() != proto.ErrorOutcomeType_ErrorOutcomeAborted {
		t.Fatalf("the last progress message carries %v, want the result with an abort", result)
	}
}

// An item the database lacks panics in the first block's setup, and the run ends with that error.
func TestPrecisionSetupErrorEndsRun(t *testing.T) {
	request := precisionWarriorRequest()
	request.SimOptions.IsTest = false
	request.Raid.Parties[0].Players[0].Equipment.Items[0].Id = 999999999
	returned := make(chan *proto.RaidSimResult, 1)
	go func() { returned <- core.RunRaidSimConcurrent(request) }()
	select {
	case result := <-returned:
		if result.Error == nil || result.Error.Message == "" {
			t.Fatalf("result error %v, want the sim's error", result.Error)
		}
	case <-time.After(2 * time.Minute):
		t.Fatal("the run did not return after the error")
	}
}

// Stat weights of the raid's first player in a test sim at seed 101, strength the reference.
func statWeightsRequestFor(raid *proto.RaidSimRequest, iterations int32, statsToWeigh []proto.Stat, target *proto.StatWeightsTarget) *proto.StatWeightsRequest {
	return &proto.StatWeightsRequest{
		Player:           raid.Raid.Parties[0].Players[0],
		PartyBuffs:       core.FullPartyBuffs,
		RaidBuffs:        core.FullRaidBuffs,
		Debuffs:          core.FullDebuffs,
		Encounter:        raid.Encounter,
		Tanks:            raid.Raid.Tanks,
		SimOptions:       &proto.SimOptions{Iterations: iterations, RandomSeed: 101, IsTest: true},
		StatsToWeigh:     statsToWeigh,
		EpReferenceStat:  proto.Stat_StatStrength,
		HpsReferenceStat: proto.Stat_StatStrength,
		Target:           target,
	}
}

// The tank's strength weights outside a test, where a panic ends the run as its error.
func tankWeightsRequest(tank *proto.RaidSimRequest) *proto.StatWeightsRequest {
	request := statWeightsRequestFor(tank, 200, []proto.Stat{proto.Stat_StatStrength}, nil)
	request.SimOptions.IsTest = false
	return request
}

// The final message of an async run, or a failure after two minutes.
func finalMessage(t *testing.T, progress chan *proto.ProgressMetrics, final func(*proto.ProgressMetrics) bool) *proto.ProgressMetrics {
	t.Helper()
	timeout := time.After(2 * time.Minute)
	for {
		select {
		case message, ok := <-progress:
			if !ok {
				t.Fatal("progress closed with no final message")
			}
			if final(message) {
				return message
			}
		case <-timeout:
			t.Fatal("the run did not end")
		}
	}
}

// A request that panics on the goroutine an async run starts, outside any sim, ends the run with the panic as its
// error.
func TestAsyncRunPanicIsTheError(t *testing.T) {
	weights := tankWeightsRequest(presimTankRequest())
	weights.Player = nil
	progress := make(chan *proto.ProgressMetrics, 100)
	core.StatWeightsAsync(weights, progress, "panic stat weights")
	if result := finalMessage(t, progress, func(m *proto.ProgressMetrics) bool { return m.FinalWeightResult != nil }).FinalWeightResult; result.GetError().GetMessage() == "" {
		t.Errorf("stat weights: error %v, want the panic", result.GetError())
	}
}

// The fraction never goes back, progress never reads past its total or the cap, ends on the result's count, and only a
// run with a presimmer reports a presim. Each report carries the target. Before the first decision its count runs against
// the cap with no average and no ±, and after it with the last decision's. The one-worker run reports from its first
// blocks on, while the projection still moves at each decision. The three-worker run stops while its other workers run
// blocks past the stop.
func TestPrecisionProgress(t *testing.T) {
	tank := presimTankRequest()
	tank.SimOptions.Iterations = 1550
	tank.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: 0.001}
	warrior := precisionWarriorRequest()
	warrior.SimOptions.Iterations = 1550
	warrior.SimOptions.Precision.TargetErrorPct = 0.001
	oneWorker := precisionWarriorRequest()
	oneWorker.SimOptions.Precision.TargetErrorPct = 0.2
	threeWorkers := googleProto.Clone(oneWorker).(*proto.RaidSimRequest)
	for name, tc := range map[string]struct {
		request    *proto.RaidSimRequest
		run        func(*proto.RaidSimRequest, chan *proto.ProgressMetrics, string)
		presim     bool
		stopsEarly bool // Stops on its target, before the cap; the others run to the cap of 1550.
	}{
		"tank":          {tank, core.RunRaidSimConcurrentAsync, true, false},
		"warrior":       {warrior, core.RunRaidSimConcurrentAsync, false, false},
		"one worker":    {oneWorker, core.RunRaidSimAsync, false, true},
		"three workers": {threeWorkers, core.RunRaidSimConcurrentAsync, false, true},
	} {
		cap := tc.request.SimOptions.Iterations
		progress := make(chan *proto.ProgressMetrics, 10)
		tc.run(tc.request, progress, "precision progress "+name)
		var presimFlags []bool
		var final *proto.RaidSimResult
		var last *proto.ProgressMetrics
		lastFraction := 0.0
		for msg := range progress {
			if msg.FinalRaidResult != nil {
				final = msg.FinalRaidResult
				if msg.PrecisionError != final.ErrorPct || msg.PrecisionTarget != tc.request.SimOptions.Precision.TargetErrorPct {
					t.Errorf("%s: the final message carries ± %v against %v, want the result's %v", name, msg.PrecisionError, msg.PrecisionTarget, final.ErrorPct)
				}
				continue
			}
			if msg.CompletedIterations > msg.TotalIterations || msg.TotalIterations > cap {
				t.Errorf("%s: progress %d of %d, want at most the total and the cap %d", name, msg.CompletedIterations, msg.TotalIterations, cap)
			}
			if msg.CompletedIterations == 0 {
				presimFlags = append(presimFlags, msg.PresimRunning)
				continue
			}
			if msg.PrecisionTarget != tc.request.SimOptions.Precision.TargetErrorPct {
				t.Errorf("%s: progress against %v, want the request's %v", name, msg.PrecisionTarget, tc.request.SimOptions.Precision.TargetErrorPct)
			}
			// Before the first decision the total is the cap, or what the blocks' spread forecasts once they say so.
			unforecast := msg.ProjectedIterations == 0 && msg.TotalIterations != cap
			if decided := msg.PrecisionError > 0; (decided && (msg.Dps <= 0 || msg.ProjectedIterations != 0)) || (!decided && (unforecast || (last != nil && last.PrecisionError > 0))) {
				t.Errorf("%s: progress %d of %d (forecast %d) at %v DPS and ± %v, want no ± before the first decision, against the cap or a forecast, and a ± with no forecast after", name, msg.CompletedIterations, msg.TotalIterations, msg.ProjectedIterations, msg.Dps, msg.PrecisionError)
			}
			fraction := float64(msg.CompletedIterations) / float64(msg.TotalIterations)
			if fraction < lastFraction {
				t.Errorf("%s: progress %d of %d went back from %v", name, msg.CompletedIterations, msg.TotalIterations, lastFraction)
			}
			lastFraction = fraction
			last = msg
		}
		if tc.stopsEarly {
			checkStoppedEarly(t, final, cap)
		} else if final == nil || final.Error != nil || final.IterationsDone != 1550 {
			t.Fatalf("%s: final result %v, want 1550 iterations", name, final)
		}
		if last == nil || last.CompletedIterations != final.IterationsDone || last.TotalIterations != final.IterationsDone || last.PrecisionError != final.ErrorPct {
			t.Errorf("%s: last progress %v, want the result's %d of %d at ± %v", name, last, final.IterationsDone, final.IterationsDone, final.ErrorPct)
		}
		wantFlags := map[bool][]bool{true: {true, false}, false: nil}[tc.presim]
		if !slices.Equal(presimFlags, wantFlags) {
			t.Errorf("%s: presim messages %v, want %v", name, presimFlags, wantFlags)
		}
	}
}

// Blocks that run long report before round 0 is decided: the run shows their average with no ± yet. From a forecast or
// the first decision on the fraction shown never falls.
func TestPrecisionProgressShowsTheBlocksAverageBeforeTheFirstDecision(t *testing.T) {
	request := precisionWarriorRequest()
	request.Encounter.Duration = 1000 // A block runs well past the 100 ms it first reports at.
	request.Encounter.DurationVariation = 0
	request.SimOptions.Iterations = 3000
	request.SimOptions.Precision.TargetErrorPct = 5 // Ends at the floor.
	progress := make(chan *proto.ProgressMetrics, 100)
	core.RunRaidSimConcurrentAsync(request, progress, "precision forecast")
	var before *proto.ProgressMetrics
	var final *proto.RaidSimResult
	shown := 0.0
	for msg := range progress {
		if msg.FinalRaidResult != nil {
			final = msg.FinalRaidResult
			continue
		}
		if msg.CompletedIterations > 0 && msg.PrecisionError == 0 {
			before = msg
		}
		if msg.ProjectedIterations > 0 || msg.PrecisionError > 0 {
			fraction := float64(msg.CompletedIterations) / float64(msg.TotalIterations)
			if fraction < shown {
				t.Errorf("progress %d of %d went back from %v", msg.CompletedIterations, msg.TotalIterations, shown)
			}
			shown = fraction
		}
	}
	if final == nil || final.Error != nil {
		t.Fatalf("final result %v, want a run without error", final)
	}
	if before == nil {
		t.Fatal("no progress came before the first decision")
	}
	if average := final.RaidMetrics.Dps.Avg; math.Abs(before.Dps/average-1) > 0.1 {
		t.Errorf("progress %d of %d before the first decision shows %v DPS, want the blocks' average so far, near the result's %v", before.CompletedIterations, before.TotalIterations, before.Dps, average)
	}
}

func TestPrecisionTankPresimMatchesFixed(t *testing.T) {
	request := presimTankRequest()
	request.SimOptions.Iterations = 100000
	request.SimOptions.Precision = &proto.SimPrecision{TargetErrorPct: 0.5}
	got := core.RunRaidSimConcurrent(request)
	checkStoppedEarly(t, got, request.SimOptions.Iterations)
	want := core.RunRaidSimConcurrent(fixedAt(request, got.IterationsDone))
	gotPlayer, wantPlayer := got.RaidMetrics.Parties[0].Players[0], want.RaidMetrics.Parties[0].Players[0]
	if math.Abs(gotPlayer.Dps.Avg-wantPlayer.Dps.Avg) > 1e-9 || math.Abs(gotPlayer.Dtps.Avg-wantPlayer.Dtps.Avg) > 1e-9 {
		t.Fatalf("DPS %v and DTPS %v, want the fixed run's %v and %v", gotPlayer.Dps.Avg, gotPlayer.Dtps.Avg, wantPlayer.Dps.Avg, wantPlayer.Dtps.Avg)
	}
}
