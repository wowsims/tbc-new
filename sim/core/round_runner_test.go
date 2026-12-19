package core

import (
	"maps"
	"math"
	"math/rand/v2"
	"slices"
	"strings"
	"testing"

	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/rounds"
	"github.com/wowsims/tbc/sim/core/stats"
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

// Runs the stat weights rule held in memory and, beside it, RoundDecide with the state round-tripped as bytes and each
// block cut to what the browser sends, and fails on the first round where the two decide apart. The run that drives it
// hands in a round's blocks before it decides that round and none of the next.
type statWeightsDecideTwin struct {
	t       *testing.T
	held    *statWeightRule
	rule    *proto.RoundRule
	state   *proto.RoundState
	players map[int32]*proto.UnitMetrics
}

func (twin *statWeightsDecideTwin) Extract(lane int32, result *proto.RaidSimResult) statWeightBlock {
	player := result.RaidMetrics.Parties[0].Players[0]
	values := func(metric *proto.DistributionMetrics) *proto.DistributionMetrics {
		return &proto.DistributionMetrics{AllValues: metric.AllValues}
	}
	twin.players[lane] = &proto.UnitMetrics{
		Dps: values(player.Dps), Hps: values(player.Hps), Threat: values(player.Threat), Dtps: values(player.Dtps), Tmi: values(player.Tmi),
		ChanceOfDeath: player.ChanceOfDeath,
	}
	return twin.held.Extract(lane, result)
}

func (twin *statWeightsDecideTwin) Decide(round int32, live []int32, blocks []statWeightBlock) rounds.Decision {
	t := twin.t
	request := &proto.RoundDecideRequest{Rule: twin.rule, State: twin.state, Round: round, Live: live}
	for _, lane := range live {
		request.Blocks = append(request.Blocks, &proto.RoundBlock{Lane: lane, Player: twin.players[lane]})
	}
	got := RoundDecide(request)
	want := twin.held.Decide(round, live, blocks)
	if got.Error != nil {
		t.Fatalf("round %d: RoundDecide failed %v", round, got.Error)
	}
	if got.End != want.End || got.ProjectedIterations != want.ProjectedIterations || !slices.Equal(got.Leave, want.Leave) ||
		math.Float64bits(got.PrecisionError) != math.Float64bits(twin.held.errorCi) {
		t.Fatalf("round %d: RoundDecide ends %v, projects %d, leaves %v at ± %v; the rule ends %v, projects %d, leaves %v at ± %v",
			round, got.End, got.ProjectedIterations, got.Leave, got.PrecisionError, want.End, want.ProjectedIterations, want.Leave, twin.held.errorCi)
	}
	if (got.WeightsCalc != nil) != want.End {
		t.Fatalf("round %d: RoundDecide carries weights inputs %v where the run ends %v", round, got.WeightsCalc != nil, want.End)
	}
	if want.End {
		gotBytes, _ := googleProto.MarshalOptions{Deterministic: true}.Marshal(got.WeightsCalc)
		wantBytes, _ := googleProto.MarshalOptions{Deterministic: true}.Marshal(twin.held.calc())
		if !slices.Equal(gotBytes, wantBytes) {
			t.Fatalf("round %d: RoundDecide's weights inputs %v, want the rule's %v", round, got.WeightsCalc, twin.held.calc())
		}
	}
	held := twin.held.Save()
	held.Rounds = round + 1
	if !googleProto.Equal(got.State, held) {
		t.Fatalf("round %d: RoundDecide's state %v, want the rule's %v", round, got.State, held)
	}
	twin.state = roundTrip(t, got.State)
	return want
}

// Every round's decision, and the weights' inputs at the end, of the stateless decision equal the rule's held in memory:
// with a target, where stats leave in different rounds, the deaths count over the floor and a metric leaves the target,
// and at a fixed count.
func TestRoundDecideMatchesTheStatWeightsRule(t *testing.T) {
	intellect := stats.UnitStatFromStat(stats.Intellect)
	requests := madeUpStatWeightRequests([]proto.Stat{proto.Stat_StatAgility, proto.Stat_StatIntellect, proto.Stat_StatMeleeHitRating, proto.Stat_StatStrength, proto.Stat_StatStamina}, proto.Stat_StatAgility, proto.Stat_StatIntellect)
	madeUp := map[stats.UnitStat]madeUpStat{
		agilityUnitStat:   {dps: 1, hps: 1, dpsNoise: noisy, hpsNoise: quiet},
		intellect:         {hps: 2, hpsNoise: noisy},
		hitRatingUnitStat: {dps: 3, dpsNoise: quiet},
		strengthUnitStat:  {dps: 2, dpsNoise: 3 * noisy},
		staminaUnitStat:   {repeatsBaseline: true},
	}
	chance := func(lane, round int32) float64 { return float64((lane*7+round*3)%10) / 100 }
	precisionTarget := &proto.StatWeightsTarget{EpCi: 0.05, Metrics: []proto.StatWeightsTargetMetric{
		proto.StatWeightsTargetMetric_StatWeightsTargetMetricDps, proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps,
	}}
	// Agility, the DPS reference, repeats the baseline, so it has no samples and its EP ± is not a number.
	noReference := maps.Clone(madeUp)
	noReference[agilityUnitStat] = madeUpStat{repeatsBaseline: true}
	// Intellect, the HPS reference, has an HPS weight inside its 50 % band of 0 in a round from the floor on, so HPS leaves the target.
	// Intellect's noisy DPS keeps its lanes running, its HPS weight ends clear of 0, and only the saved state keeps HPS out.
	noHpsReference := maps.Clone(madeUp)
	noHpsReference[intellect] = madeUpStat{dps: 2, hps: 0.06, dpsNoise: 2 * noisy, hpsNoise: noisy}
	for _, c := range []struct {
		name    string
		rule    *statWeightRule
		madeUp  map[stats.UnitStat]madeUpStat
		dropped []proto.StatWeightsTargetMetric
	}{
		{"Target ±", madeUpStatWeightRule(requests, precisionTarget, math.MaxInt32), madeUp, nil},
		{"Target ± at the cap", madeUpStatWeightRule(requests, precisionTarget, 1550), madeUp, nil},
		{"fixed", statWeightRuleOver(requests, nil, 1250, 1250), madeUp, nil},
		{"a ± that is not a number", madeUpStatWeightRule(requests, precisionTarget, math.MaxInt32), noReference, nil},
		{"a metric that leaves the target", madeUpStatWeightRule(requests, precisionTarget, math.MaxInt32), noHpsReference, []proto.StatWeightsTargetMetric{proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps}},
	} {
		name, rule := c.name, c.rule
		roundRule := &proto.RoundRule{MaxIterations: rule.maxIterations, Weights: rule.precision}
		twin := &statWeightsDecideTwin{t: t, held: rule, rule: roundRule, players: map[int32]*proto.UnitMetrics{}}
		decided := decideMadeUpRun(t, rule, madeUpRun{stats: c.madeUp, chanceOfDeath: chance, decider: twin})
		if !slices.Equal(rule.dropped, c.dropped) {
			t.Errorf("%s: the rule dropped %v, want %v", name, rule.dropped, c.dropped)
		}
		if c.dropped != nil {
			weights, err := calcStatWeights(rule.calc())
			if err != nil {
				t.Fatalf("%s: %s", name, err.Message)
			}
			weight, ci := weights.Hps.Weights.Get(intellect), rounds.HalfWidth(rounds.Z50, weights.Hps.WeightsStdev.Get(intellect), weights.SampleCounts.Get(intellect))
			if math.Abs(weight) < ci {
				t.Errorf("%s: intellect's HPS weight ends at %v ± %v, want it clear of 0, so only the saved state keeps HPS out", name, weight, ci)
			}
		}
		if c.madeUp[agilityUnitStat].repeatsBaseline {
			weights, _ := calcStatWeights(rule.calc())
			epStdev := statWeightEpStdev(weights, rule.precision.EpReferenceStat, rule.precision.HpsReferenceStat, proto.StatWeightsTargetMetric_StatWeightsTargetMetricDps, agilityUnitStat)
			if ci := rounds.Z90 * epStdev / math.Sqrt(weights.SampleCounts.Get(agilityUnitStat)); !math.IsNaN(ci) {
				t.Errorf("%s: agility's EP ± is %v, want one that is not a number", name, ci)
			}
		}
		leftIn := map[int32]bool{}
		for _, round := range decided.leftIn {
			leftIn[round] = true
		}
		if name == "Target ±" && len(leftIn) < 3 {
			t.Errorf("%s: lanes left in rounds %v, want at least three rounds to compare", name, decided.leftIn)
		}
		if calc := rule.calc(); calc.BaseChanceOfDeath == 0 {
			t.Errorf("%s: no deaths counted, want some to compare", name)
		}
	}
}

// A stat weights round whose lanes are not lane 0 and the lanes of every stat not done, whose state is another run's,
// whose rule or block lacks data, or whose block count is not the baseline's fails with a message.
func TestRoundDecideRejectsAStatWeightsRoundItCannotDecide(t *testing.T) {
	rule := agilityHitRequests().Rule
	request := func(state *proto.RoundState, round int32, live []int32, counts ...int) *proto.RoundDecideRequest {
		request := &proto.RoundDecideRequest{Rule: rule, State: state, Round: round, Live: live}
		for i, lane := range live {
			values := make([]float64, counts[i])
			request.Blocks = append(request.Blocks, &proto.RoundBlock{Lane: lane, Player: statWeightRunWithHps(values, values).RaidMetrics.Parties[0].Players[0]})
		}
		return request
	}
	every := []int32{0, 1, 2, 3}
	first := RoundDecide(request(nil, 0, every, 100, 100, 100, 100))
	if first.Error != nil {
		t.Fatalf("a whole round fails with %v", first.Error)
	}
	// Hit rating, the second stat, has left: its lane 3 is not live in round 1.
	hitDone := roundTrip(t, first.State)
	hitDone.DoneStats = []int32{1}
	if got := RoundDecide(request(hitDone, 1, []int32{0, 1, 2}, 100, 100, 100)); got.Error != nil {
		t.Fatalf("the round after hit rating left fails with %v", got.Error)
	}
	pastTheStats := roundTrip(t, first.State)
	pastTheStats.DoneStats = []int32{7}
	unlistedMetric := roundTrip(t, first.State)
	unlistedMetric.DroppedMetrics = []proto.StatWeightsTargetMetric{proto.StatWeightsTargetMetric_StatWeightsTargetMetricHps}
	nilStat := request(nil, 0, every, 100, 100, 100, 100)
	nilStat.Rule = googleProto.Clone(rule).(*proto.RoundRule)
	nilStat.Rule.Weights.Stats[1] = nil
	noTmi := request(nil, 0, every, 100, 100, 100, 100)
	noTmi.Blocks[2].Player.Tmi = nil
	for name, request := range map[string]*proto.RoundDecideRequest{
		"no baseline":                       request(nil, 0, []int32{1, 2, 3}, 100, 100, 100),
		"a lane past the rule's":            request(nil, 0, []int32{0, 4}, 100, 100),
		"a missing lane":                    request(nil, 0, []int32{0, 1, 2}, 100, 100, 100),
		"a lane twice":                      request(nil, 0, []int32{0, 1, 1, 2, 3}, 100, 100, 100, 100, 100),
		"a lane that left":                  request(hitDone, 1, every, 100, 100, 100, 100),
		"a done stat past the rule's":       request(pastTheStats, 1, every, 100, 100, 100, 100),
		"a dropped metric it does not list": request(unlistedMetric, 1, every, 100, 100, 100, 100),
		"a stat with no data":               nilStat,
		"a block with no TMI":               noTmi,
		"another run's state":               request(&proto.RoundState{Rounds: 1, WeightLanes: make([]*proto.StatWeightsLaneState, 2)}, 1, every, 100, 100, 100, 100),
		"a short block":                     request(nil, 0, every, 100, 100, 99, 100),
		"a baseline of 0 values":            request(nil, 0, every, 0, 0, 0, 0),
	} {
		if got := RoundDecide(request); got.Error.GetMessage() == "" || strings.Contains(got.Error.GetMessage(), "Stack Trace") || got.State != nil {
			t.Errorf("%s: got %v, want an error message", name, got)
		}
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
	bothRules.Rule.Weights = agilityHitRequests().Rule.Weights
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

// A made-up sweep lane: every iteration's five values, uniform around the metric's mean with the lane's spread. Lanes
// with the same key repeat each other's values, and a spread of +Inf makes values whose stdev is not a number.
type madeUpSweepLane struct {
	key    int32
	spread float64
}

func (lane madeUpSweepLane) player(round, maxIterations int32) *proto.UnitMetrics {
	start := int(round) * rounds.BlockIterations
	n := min(rounds.BlockIterations, int(maxIterations)-start)
	metric := func(index int) *proto.DistributionMetrics {
		values := make([]float64, n)
		for i := range values {
			x := uint64(lane.key+1)*0x9E3779B97F4A7C15 ^ uint64(start+i+1)*0xBF58476D1CE4E5B9 ^ uint64(index+1)*0x94D049BB133111EB
			x ^= x >> 31
			x *= 0xBF58476D1CE4E5B9
			x ^= x >> 27
			values[i] = 1000*float64(index+1) + 10*float64(lane.key) + lane.spread*(float64(x>>11)/(1<<53)-0.5)
		}
		return &proto.DistributionMetrics{AllValues: values}
	}
	return &proto.UnitMetrics{Dps: metric(0), Hps: metric(1), Threat: metric(2), Dtps: metric(3), Tmi: metric(4)}
}

// A spread whose 90 % ± comes down to 1 at about this many iterations.
func sweepSpreadFor(iterations float64) float64 {
	return math.Sqrt(12) * math.Sqrt(iterations) / rounds.Z90
}

// Runs the sweep rule held in memory and, beside it, RoundDecide with the state round-tripped as bytes, until the run
// ends, and fails on the first round where the two decide apart or report other lanes. Returns the rounds decided and
// the last round's lanes.
func checkRoundDecideMatchesTheSweepRule(t *testing.T, name string, rule *proto.RoundRule, lanes []madeUpSweepLane) (int32, *proto.StatSweepResult) {
	t.Helper()
	held := rounds.NewSweep(rule)
	var state *proto.RoundState
	for round := range int32(10000) {
		live := held.Live()
		request := &proto.RoundDecideRequest{Rule: rule, State: state, Round: round, Live: live}
		blocks := make([]rounds.MetricValues, len(live))
		for i, lane := range live {
			player := lanes[lane].player(round, rule.MaxIterations)
			request.Blocks = append(request.Blocks, &proto.RoundBlock{Lane: lane, Player: player})
			blocks[i] = held.Extract(lane, onePlayerResult(player))
		}
		got := RoundDecide(request)
		want := held.Decide(round, live, blocks)
		if got.Error != nil {
			t.Fatalf("%s, round %d: RoundDecide failed %v", name, round, got.Error)
		}
		if got.End != want.End || got.ProjectedIterations != want.ProjectedIterations || !slices.Equal(got.Leave, want.Leave) ||
			math.Float64bits(got.PrecisionError) != math.Float64bits(held.ErrorCi) {
			t.Fatalf("%s, round %d: RoundDecide ends %v, projects %d, leaves %v at ± %v; the rule ends %v, projects %d, leaves %v at ± %v",
				name, round, got.End, got.ProjectedIterations, got.Leave, got.PrecisionError, want.End, want.ProjectedIterations, want.Leave, held.ErrorCi)
		}
		if (got.PrecisionError > 0) != (rule.Sweep.TargetCi > 0) {
			t.Fatalf("%s, round %d: RoundDecide carries ± %v at a target of %v", name, round, got.PrecisionError, rule.Sweep.TargetCi)
		}
		gotBytes, _ := googleProto.MarshalOptions{Deterministic: true}.Marshal(got.Sweep)
		wantBytes, _ := googleProto.MarshalOptions{Deterministic: true}.Marshal(held.Result())
		if !slices.Equal(gotBytes, wantBytes) {
			t.Fatalf("%s, round %d: RoundDecide reports %v, the rule %v", name, round, got.Sweep, held.Result())
		}
		if want.End {
			return round + 1, got.Sweep
		}
		state = roundTrip(t, got.State)
	}
	t.Fatalf("%s: the run never ended", name)
	return 0, nil
}

// Every round's decision and lanes of the stateless decision equal the rule's held in memory: with a target, where lanes
// leave in different rounds, at the cap, at a count with a short last block, for a capped stat and for a lane whose
// stdev is not a number.
func TestRoundDecideMatchesTheSweepRule(t *testing.T) {
	sweepRule := func(lanes []madeUpSweepLane, upward int32, target float64, maxIterations int32, metric proto.PrecisionMetric) *proto.RoundRule {
		return &proto.RoundRule{MaxIterations: maxIterations, Sweep: &proto.StatSweepRule{
			Metric: metric, TargetCi: target, Lanes: int32(len(lanes)), UpwardLanes: upward,
		}}
	}
	apart := []madeUpSweepLane{{0, sweepSpreadFor(1500)}, {1, sweepSpreadFor(3000)}, {2, sweepSpreadFor(500)}, {3, sweepSpreadFor(6000)}, {4, sweepSpreadFor(2200)}}
	capped := []madeUpSweepLane{{0, sweepSpreadFor(2500)}, {1, sweepSpreadFor(2500)}, {2, sweepSpreadFor(1200)}, {2, sweepSpreadFor(1200)}, {2, sweepSpreadFor(1200)}, {2, sweepSpreadFor(1200)}, {6, sweepSpreadFor(4000)}}
	notANumber := []madeUpSweepLane{{0, math.Inf(1)}, {1, sweepSpreadFor(2000)}, {2, sweepSpreadFor(3000)}}
	tps := proto.PrecisionMetric_PrecisionMetricTps
	for _, c := range []struct {
		name       string
		rule       *proto.RoundRule
		lanes      []madeUpSweepLane
		minRounds  int32
		cappedLane int
	}{
		{"Target ±", sweepRule(apart, 3, 1, math.MaxInt32, tps), apart, 50, -1},
		{"Target ± at the cap", sweepRule(apart, 3, 1, 2250, tps), apart, 23, -1},
		{"fixed with a short last block", sweepRule(apart, 3, 0, 1250, tps), apart, 13, -1},
		{"a capped stat, Target ±", sweepRule(capped, 6, 1, math.MaxInt32, proto.PrecisionMetric_PrecisionMetricDps), capped, 30, 2},
		{"a capped stat, fixed", sweepRule(capped, 6, 0, 1250, proto.PrecisionMetric_PrecisionMetricDps), capped, 13, 2},
		{"a stdev that is not a number", sweepRule(notANumber, 3, 1, math.MaxInt32, proto.PrecisionMetric_PrecisionMetricTmi), notANumber, 20, -1},
	} {
		decided, result := checkRoundDecideMatchesTheSweepRule(t, c.name, c.rule, c.lanes)
		if decided < c.minRounds {
			t.Errorf("%s: the run ended after %d rounds, want at least %d to compare", c.name, decided, c.minRounds)
		}
		if c.cappedLane >= 0 && (!result.Lanes[c.cappedLane].Capped || !result.Lanes[c.cappedLane+3].Dropped) {
			t.Errorf("%s: %v, want lane %d capped and lane %d dropped", c.name, result.Lanes, c.cappedLane, c.cappedLane+3)
		}
	}
}

// A stat sweep round whose lanes are not the lanes the state has not seen leave, whose state is another run's, whose
// rule's lanes do not add up, or whose block lacks a metric or holds another count than the round's fails with a message.
func TestRoundDecideRejectsASweepRoundItCannotDecide(t *testing.T) {
	lanes := []madeUpSweepLane{{0, 40}, {1, 40}, {2, 40}, {3, 40}}
	rule := &proto.RoundRule{MaxIterations: 1000, Sweep: &proto.StatSweepRule{Lanes: 3, UpwardLanes: 2}}
	request := func(state *proto.RoundState, round int32, live ...int32) *proto.RoundDecideRequest {
		request := &proto.RoundDecideRequest{Rule: rule, State: state, Round: round, Live: live}
		for _, lane := range live {
			request.Blocks = append(request.Blocks, &proto.RoundBlock{Lane: lane, Player: lanes[lane].player(round, rule.MaxIterations)})
		}
		return request
	}
	first := RoundDecide(request(nil, 0, 0, 1, 2))
	if first.Error != nil {
		t.Fatalf("a whole round fails with %v", first.Error)
	}
	laneOneLeft := roundTrip(t, first.State)
	laneOneLeft.SweepLanes[1].Left = true
	if got := RoundDecide(request(laneOneLeft, 1, 0, 2)); got.Error != nil {
		t.Fatalf("the round after lane 1 left fails with %v", got.Error)
	}
	noUpwardLane := request(nil, 0, 0, 1, 2)
	noUpwardLane.Rule = &proto.RoundRule{MaxIterations: 1000, Sweep: &proto.StatSweepRule{Lanes: 3}}
	noTmi := request(nil, 0, 0, 1, 2)
	noTmi.Blocks[1].Player.Tmi = nil
	short := request(nil, 0, 0, 1, 2)
	short.Blocks[2].Player.Dtps.AllValues = short.Blocks[2].Player.Dtps.AllValues[1:]
	sixMetrics := roundTrip(t, first.State)
	sixMetrics.SweepLanes[1].Metrics = append(sixMetrics.SweepLanes[1].Metrics, &proto.MetricSums{})
	noMetrics := roundTrip(t, first.State)
	noMetrics.SweepLanes[2].Metrics = nil
	for name, request := range map[string]*proto.RoundDecideRequest{
		"a missing lane":          request(nil, 0, 0, 2),
		"a lane that left":        request(laneOneLeft, 1, 0, 1, 2),
		"another run's state":     request(&proto.RoundState{Rounds: 1, SweepLanes: make([]*proto.StatSweepLaneState, 2)}, 1, 0, 1, 2),
		"a lane with six metrics": request(sixMetrics, 1, 0, 1, 2),
		"a lane with no metrics":  request(noMetrics, 1, 0, 1, 2),
		"no upward lane":          noUpwardLane,
		"a block with no TMI":     noTmi,
		"a short block":           short,
		"a lane past the rule":    request(nil, 0, 0, 1, 2, 3),
	} {
		if got := RoundDecide(request); got.Error.GetMessage() == "" || strings.Contains(got.Error.GetMessage(), "Stack Trace") || got.State != nil {
			t.Errorf("%s: got %v, want an error message", name, got)
		}
	}
}

// The progress counts stay in the int32 range and keep their ratio past it, and carry no total before a Target ± run's
// first decision.
func TestLaneProgressCountsFitInt32(t *testing.T) {
	if done, total := progressCounts(rounds.Progress{Completed: 250, Total: 1000}, false); done != 250 || total != 1000 {
		t.Errorf("progress 250/1000 = %v/%v, want it as is", done, total)
	}
	total := 3 * int64(math.MaxInt32)
	done, scaledTotal := progressCounts(rounds.Progress{Completed: total / 3, Total: total}, false)
	if scaledTotal != math.MaxInt32 || done <= 0 || math.Abs(float64(done)/float64(scaledTotal)-1.0/3) > 1e-6 {
		t.Errorf("progress %v/%v = %v/%v, want a third of MaxInt32", total/3, total, done, scaledTotal)
	}
	if done, total := progressCounts(rounds.Progress{Completed: total, Total: total}, true); done != math.MaxInt32 || total != 0 {
		t.Errorf("progress before the first decision = %v/%v, want the count held to MaxInt32 and no total", done, total)
	}
}
