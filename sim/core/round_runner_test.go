package core

import (
	"math"
	"math/rand/v2"
	"slices"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	googleProto "google.golang.org/protobuf/proto"
)

// The state crosses to the browser and back as bytes between two rounds.
func roundTrip(t *testing.T, state *proto.RoundState) *proto.RoundState {
	t.Helper()
	bytes, err := googleProto.Marshal(state)
	if err != nil {
		t.Fatal(err)
	}
	loaded := &proto.RoundState{}
	if err := googleProto.Unmarshal(bytes, loaded); err != nil {
		t.Fatal(err)
	}
	return loaded
}

func randomPlayer(rng *rand.Rand, mean, sd float64, n int32) *proto.UnitMetrics {
	metric := func(avg float64) *proto.DistributionMetrics {
		return &proto.DistributionMetrics{Avg: avg, AggregatorData: &proto.AggregatorData{N: n, SumSq: float64(n) * (sd*sd*(0.5+rng.Float64()) + avg*avg)}}
	}
	return &proto.UnitMetrics{
		Dps:    metric(mean + rng.NormFloat64()*sd/10),
		Hps:    metric(mean/2 + rng.NormFloat64()*sd/10),
		Threat: metric(mean*2 + rng.NormFloat64()*sd/10),
	}
}

func onePlayerResult(player *proto.UnitMetrics) *proto.RaidSimResult {
	return &proto.RaidSimResult{RaidMetrics: &proto.RaidMetrics{Parties: []*proto.PartyMetrics{{Players: []*proto.UnitMetrics{player}}}}}
}

// Runs the players through the Target ± rule held in memory and through RoundDecide with its state round-tripped as
// bytes, round by round, until the rule ends the run, and fails on the first round where the two differ.
func checkRoundDecideMatchesRule(t *testing.T, precision *proto.SimPrecision, maxIterations int32, players []*proto.UnitMetrics) {
	t.Helper()
	held := rounds.NewPrecisionTarget(precision, maxIterations)
	rule := &proto.RoundRule{MaxIterations: maxIterations, Sim: precision}
	var state *proto.RoundState
	for round, player := range players {
		want := held.Decide(int32(round), []int32{0}, []rounds.PrecisionTargetBlock{held.Extract(0, onePlayerResult(player))})
		got := RoundDecide(&proto.RoundDecideRequest{
			Rule:   rule,
			State:  state,
			Round:  int32(round),
			Live:   []int32{0},
			Blocks: []*proto.RoundBlock{{Lane: 0, Player: player}},
		})
		if got.Error != nil {
			t.Fatalf("round %d: failed %v", round, got.Error)
		}
		if got.End != want.End || got.ProjectedIterations != want.ProjectedIterations || !slices.Equal(got.Leave, want.Leave) ||
			math.Float64bits(got.PrecisionError) != math.Float64bits(held.ErrorPct) {
			t.Fatalf("round %d: RoundDecide ends %v, projects %d, leaves %v at ± %v; the rule ends %v, projects %d, leaves %v at ± %v",
				round, got.End, got.ProjectedIterations, got.Leave, got.PrecisionError, want.End, want.ProjectedIterations, want.Leave, held.ErrorPct)
		}
		if got.State.Rounds != int32(round+1) {
			t.Fatalf("round %d: the state holds %d rounds, want %d", round, got.State.Rounds, round+1)
		}
		if want.End {
			return
		}
		state = roundTrip(t, got.State)
	}
}

func TestRoundDecideMatchesTheRuleOnRandomBlocks(t *testing.T) {
	rng := rand.New(rand.NewPCG(1, 2))
	metrics := []proto.PrecisionMetric{proto.PrecisionMetric_PrecisionMetricDps, proto.PrecisionMetric_PrecisionMetricHps, proto.PrecisionMetric_PrecisionMetricTps}
	for trial := range 300 {
		precision := &proto.SimPrecision{TargetErrorPct: []float64{0.05, 0.1, 0.2, 0.5, 1}[trial%5], Metric: metrics[trial%3]}
		maxIterations := []int32{50, 500, 1550, 4000, 1 << 30}[trial/5%5]
		count := int(min(int64(60), (int64(maxIterations)+rounds.BlockIterations-1)/rounds.BlockIterations))
		mean, sd := 100+rng.Float64()*900, rng.Float64()*50
		players := make([]*proto.UnitMetrics, count)
		for k := range players {
			players[k] = randomPlayer(rng, mean, sd, min(rounds.BlockIterations, maxIterations-int32(k)*rounds.BlockIterations))
		}
		checkRoundDecideMatchesRule(t, precision, maxIterations, players)
	}
}

func decideRequest(round int32, state *proto.RoundState, blocks ...*proto.RoundBlock) *proto.RoundDecideRequest {
	live := make([]int32, len(blocks))
	for i, block := range blocks {
		live[i] = block.Lane
	}
	return &proto.RoundDecideRequest{
		Rule:   &proto.RoundRule{MaxIterations: 10000, Sim: &proto.SimPrecision{TargetErrorPct: 0.1}},
		State:  state,
		Round:  round,
		Live:   live,
		Blocks: blocks,
	}
}

func TestRoundDecideEndsOnAnErroredBlock(t *testing.T) {
	failure := &proto.ErrorOutcome{Message: "block failed"}
	player := randomPlayer(rand.New(rand.NewPCG(5, 6)), 500, 20, 100)
	first := RoundDecide(decideRequest(0, nil, &proto.RoundBlock{Lane: 0, Player: player}))
	if first.Error != nil || first.End {
		t.Fatalf("round 0: got %v, want the run to go on", first)
	}
	got := RoundDecide(decideRequest(1, roundTrip(t, first.State), &proto.RoundBlock{Lane: 0, Error: failure}))
	if !googleProto.Equal(got.Error, failure) || got.State != nil {
		t.Fatalf("got %v, want the block's error and no state", got)
	}
}

func TestRoundDecideRejectsARoundItCannotDecide(t *testing.T) {
	player := randomPlayer(rand.New(rand.NewPCG(7, 8)), 500, 20, 100)
	block := &proto.RoundBlock{Lane: 0, Player: player}
	noRule := decideRequest(0, nil, block)
	noRule.Rule = nil
	neitherRule := decideRequest(0, nil, block)
	neitherRule.Rule.Sim = nil
	bothRules := decideRequest(0, nil, block)
	bothRules.Rule.Weights = &proto.StatWeightsRule{}
	noIterations := decideRequest(0, nil, block)
	noIterations.Rule.MaxIterations = 0
	noBlocks := decideRequest(0, nil, block)
	noBlocks.Blocks = nil
	otherLane := decideRequest(0, nil, block)
	otherLane.Live = []int32{1}
	noHps := decideRequest(0, nil, &proto.RoundBlock{Lane: 0, Player: &proto.UnitMetrics{Dps: player.Dps}})
	noHps.Rule.Sim.Metric = proto.PrecisionMetric_PrecisionMetricHps
	for name, request := range map[string]*proto.RoundDecideRequest{
		"no rule":                 noRule,
		"neither rule":            neitherRule,
		"both rules":              bothRules,
		"no iterations":           noIterations,
		"round 1 with no state":   decideRequest(1, nil, block),
		"round 0 after one round": decideRequest(0, &proto.RoundState{Rounds: 1}, block),
		"no live lane":            decideRequest(0, nil),
		"two live lanes":          decideRequest(0, nil, block, &proto.RoundBlock{Lane: 1, Player: player}),
		"a block per live lane":   noBlocks,
		"another lane's block":    otherLane,
		"no player":               decideRequest(0, nil, &proto.RoundBlock{Lane: 0}),
		"no metric of the rule's": noHps,
	} {
		if got := RoundDecide(request); got.Error.GetMessage() == "" || got.State != nil {
			t.Errorf("%s: got %v, want an error", name, got)
		}
	}
}
