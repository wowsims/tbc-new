package main

import (
	"bufio"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	_ "net/http/pprof"
	"os"
	"os/signal"
	"runtime/debug"
	"runtime/pprof"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/pkg/browser"
	dist "github.com/wowsims/tbc/binary_dist"
	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/bulk"
	proto "github.com/wowsims/tbc/sim/core/proto"
	reforgeoptimizer "github.com/wowsims/tbc/sim/core/reforge_optimizer"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/siml"

	googleProto "google.golang.org/protobuf/proto"
)

func init() {
	sim.RegisterAll()
}

var (
	Version  string
	outdated int
)

func main() {
	if Version == "" {
		Version = "development"
	}
	var useFS = flag.Bool("usefs", false, "Use local file system for client files. Set to true during development.")
	var wasm = flag.Bool("wasm", false, "Use wasm for sim instead of web server apis. Can only be used with usefs=true")
	var simName = flag.String("sim", "", "Name of simulator to launch (ex: balance_druid, elemental_shaman, etc)")
	var host = flag.String("host", "localhost:3333", "URL to host the interface on.")
	var launch = flag.Bool("launch", true, "auto launch browser")
	var skipVersionCheck = flag.Bool("nvc", false, "set true to skip version check")

	flag.Parse()

	fmt.Printf("Version: %s\n", Version)
	if !*skipVersionCheck && Version != "development" {
		go func() {
			resp, err := http.Get("https://api.github.com/repos/wowsims/tbc-new/releases/latest")
			if err != nil {
				return
			}

			body, err := io.ReadAll(resp.Body)
			if err != nil {
				return
			}

			result := struct {
				Tag  string `json:"tag_name"`
				URL  string `json:"html_url"`
				Name string `json:"name"`
			}{}
			if err := json.Unmarshal(body, &result); err != nil {
				return
			}

			if result.Tag != Version {
				outdated = 2
				fmt.Printf("New version of simulator available: %s\n\tDownload at: %s\n", result.Name, result.URL)
			} else {
				outdated = 1
			}
		}()
	}

	// Warm up the reforge optimizer's HiGHS WASM runtime in the background so the one-time
	// module compile happens at startup instead of stalling the first /reforgeOptimizeAsync request.
	go func() {
		if err := reforgeoptimizer.WarmUp(); err != nil {
			fmt.Printf("reforge optimizer warm-up failed: %v\n", err)
		}
	}()

	s := &server{
		progMut:         sync.RWMutex{},
		asyncProgresses: map[string]*asyncProgress{},
	}
	s.runServer(*useFS, *host, *launch, *simName, *wasm, bufio.NewReader(os.Stdin))
}

// Handlers to decode and handle each proto function
var handlers = map[string]apiHandler{
	"/raidSim": {msg: func() googleProto.Message { return &proto.RaidSimRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return core.RunRaidSim(msg.(*proto.RaidSimRequest))
	}},
	"/statWeights": {msg: func() googleProto.Message { return &proto.StatWeightsRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return core.StatWeights(msg.(*proto.StatWeightsRequest))
	}},
	"/statWeightRequests": {msg: func() googleProto.Message { return &proto.StatWeightsRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return core.StatWeightRequests(msg.(*proto.StatWeightsRequest))
	}},
	"/statWeightCompute": {msg: func() googleProto.Message { return &proto.StatWeightsCalcRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return core.StatWeightCompute(msg.(*proto.StatWeightsCalcRequest))
	}},
	"/computeStats": {msg: func() googleProto.Message { return &proto.ComputeStatsRequest{} }, handle: func(msg googleProto.Message) (result googleProto.Message) {
		// As sim/wasm answers a panic.
		defer core.RecoverUnlessTest(false, func(err *proto.ErrorOutcome) { result = &proto.ComputeStatsResult{ErrorResult: err.Message} })
		return core.ComputeStats(msg.(*proto.ComputeStatsRequest))
	}},
	"/bulkCombinationCount": {msg: func() googleProto.Message { return &proto.BulkCombinationCountRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return bulk.BulkCombinationCount(msg.(*proto.BulkCombinationCountRequest))
	}},
	"/bulkCandidates": {msg: func() googleProto.Message { return &proto.BulkCandidatesRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		return bulk.BulkCandidates(msg.(*proto.BulkCandidatesRequest))
	}},
	"/abortById": {msg: func() googleProto.Message { return &proto.AbortRequest{} }, handle: func(msg googleProto.Message) googleProto.Message {
		requestId := msg.(*proto.AbortRequest).RequestId
		triggered := simsignals.AbortById(requestId)
		return &proto.AbortResponse{RequestId: requestId, WasTriggered: triggered}
	}},
	"/simlParse": simlHandler(func() *proto.SimlParseRequest { return &proto.SimlParseRequest{} }, siml.ParseRequest,
		func(err string) *proto.SimlParseResult { return &proto.SimlParseResult{Error: err} }),
	"/simlPrint": simlHandler(func() *proto.SimlPrintRequest { return &proto.SimlPrintRequest{} }, siml.PrintRequest,
		func(err string) *proto.SimlPrintResult { return &proto.SimlPrintResult{Error: err} }),
}

// The site the server serves, which holds the name table SIML requests read with.
var siteFS fs.FS

var (
	simlNamesMu    sync.Mutex
	simlNamesTable *siml.Names
)

// sim/siml/names.json, as the site serves it, read on the first SIML request that finds it: the server is built
// without the with_db tag, so it holds no table of its own.
func simlNames() (*siml.Names, error) {
	simlNamesMu.Lock()
	defer simlNamesMu.Unlock()
	if simlNamesTable != nil {
		return simlNamesTable, nil
	}
	data, err := fs.ReadFile(siteFS, "tbc/siml_names.json")
	if err != nil {
		return nil, err
	}
	names, err := siml.ParseNames(data)
	if err == nil {
		simlNamesTable = names
	}
	return names, err
}

// The handler of a SIML request. A name table that does not read answers with the reason, from failed.
func simlHandler[Req, Res googleProto.Message](newReq func() Req, handle func(Req, *siml.Names) Res, failed func(string) Res) apiHandler {
	return apiHandler{msg: func() googleProto.Message { return newReq() }, handle: func(msg googleProto.Message) googleProto.Message {
		names, err := simlNames()
		if err != nil {
			return failed(fmt.Sprintf("the SIML name table does not read: %s", err))
		}
		return handle(msg.(Req), names)
	}}
}

var asyncAPIHandlers = map[string]asyncAPIHandler{
	"/raidSimAsync": {msg: func() googleProto.Message { return &proto.RaidSimRequest{} }, handle: func(msg googleProto.Message, reporter chan *proto.ProgressMetrics, requestId string) {
		core.RunRaidSimConcurrentAsync(msg.(*proto.RaidSimRequest), reporter, requestId)
	}, errorProgress: func(errorOutcome *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalRaidResult: &proto.RaidSimResult{Error: errorOutcome}}
	}},
	"/statWeightsAsync": {msg: func() googleProto.Message { return &proto.StatWeightsRequest{} }, handle: func(msg googleProto.Message, reporter chan *proto.ProgressMetrics, requestId string) {
		core.StatWeightsAsync(msg.(*proto.StatWeightsRequest), reporter, requestId)
	}, errorProgress: func(errorOutcome *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalWeightResult: &proto.StatWeightsResult{Error: errorOutcome}}
	}},
	"/statSweepAsync": {msg: func() googleProto.Message { return &proto.StatSweepRequest{} }, handle: func(msg googleProto.Message, reporter chan *proto.ProgressMetrics, requestId string) {
		core.StatSweepAsync(msg.(*proto.StatSweepRequest), reporter, requestId)
	}, errorProgress: func(errorOutcome *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalSweepResult: &proto.StatSweepResult{Error: errorOutcome}}
	}},
	"/bulkSimAsync": {msg: func() googleProto.Message { return &proto.BulkSimRequest{} }, handle: func(msg googleProto.Message, reporter chan *proto.ProgressMetrics, requestId string) {
		BulkSimAsync(msg.(*proto.BulkSimRequest), reporter, requestId)
	}, errorProgress: func(errorOutcome *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalBulkSimResult: &proto.BulkSimResult{Error: errorOutcome}}
	}},
	"/reforgeOptimizeAsync": {msg: func() googleProto.Message { return &proto.ReforgeOptimizeRequest{} }, handle: func(msg googleProto.Message, reporter chan *proto.ProgressMetrics, requestId string) {
		ReforgeOptimizeAsync(msg.(*proto.ReforgeOptimizeRequest), reporter, requestId)
	}, errorProgress: func(errorOutcome *proto.ErrorOutcome) *proto.ProgressMetrics {
		return &proto.ProgressMetrics{FinalReforgeResult: &proto.ReforgeOptimizeResult{Error: errorOutcome}}
	}},
}

const asyncProgressSilenceTimeout = 10 * time.Minute

// A run whose progress no one reads for this long, and a tenth more, is aborted: its page went away without sending the
// abort, as after a crash or a killed browser. The page polls from a dedicated Web Worker every 50 ms. Even throttled as
// Chrome throttles a hidden page's own timers, to one wake a minute, it polls several times within this.
const asyncProgressPollTimeout = 5 * time.Minute

func ReforgeOptimizeAsync(request *proto.ReforgeOptimizeRequest, progress chan *proto.ProgressMetrics, requestId string) {
	if requestId == "" {
		requestId = request.GetRequestId()
	}
	signals, err := simsignals.RegisterWithId(requestId)
	if err != nil {
		progress <- &proto.ProgressMetrics{
			FinalReforgeResult: &proto.ReforgeOptimizeResult{
				Error: &proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()},
			},
		}
		close(progress)
		return
	}

	go func() {
		defer simsignals.UnregisterId(requestId)
		defer close(progress)
		defer func() {
			if err := recover(); err != nil {
				errStr := fmt.Sprint(err) + "\nStack Trace:\n" + string(debug.Stack())
				log.Printf("[ERROR] Reforge optimization panicked: %s", errStr)
				progress <- &proto.ProgressMetrics{
					FinalReforgeResult: &proto.ReforgeOptimizeResult{Error: &proto.ErrorOutcome{Message: errStr}},
				}
			}
		}()
		progress <- &proto.ProgressMetrics{
			FinalReforgeResult: reforgeoptimizer.OptimizeAsync(request, signals),
		}
	}()
}

type server struct {
	progMut         sync.RWMutex
	asyncProgresses map[string]*asyncProgress
}

type apiHandler struct {
	msg    func() googleProto.Message
	handle func(googleProto.Message) googleProto.Message
}
type asyncAPIHandler struct {
	msg    func() googleProto.Message
	handle func(googleProto.Message, chan *proto.ProgressMetrics, string)
	// errorProgress wraps a request-level failure (e.g. a parse error) in the endpoint's own
	// final result type, so the client's consumer for this endpoint sees the error.
	errorProgress func(*proto.ErrorOutcome) *proto.ProgressMetrics
}

func (s *server) handleAsyncAPI(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(r.Body)
	if err != nil {
		return
	}
	endpoint := r.URL.Path
	handler, ok := asyncAPIHandlers[endpoint]
	if !ok {
		log.Printf("Invalid Endpoint: %s", endpoint)
		w.WriteHeader(http.StatusNotFound)
		return
	}

	msg := handler.msg()
	if err := googleProto.Unmarshal(body, msg); err != nil {
		message := fmt.Sprintf("Failed to parse %s request: %s (%s)", endpoint, err.Error(), protoParsePreview(body))
		log.Print(message)
		simProgress := s.addNewSim()
		simProgress.latestProgress.Store(handler.errorProgress(&proto.ErrorOutcome{Message: message}))
		// With no run behind it, a poll reads the error, or the poll check drops it unread.
		go s.drainAsync(simProgress, nil, "", asyncProgressPollTimeout)
		s.writeAsyncAPIResult(w, simProgress.id)
		return
	}

	// reporter channel is handed into the core simulation.
	//  as the simulation advances it will push changes to the channel
	//  these changes will be consumed by the goroutine below so the asyncProgress endpoint can fetch the results.
	reporter := make(chan *proto.ProgressMetrics, 100)
	requestId := r.URL.Query().Get("requestId")
	handler.handle(msg, reporter, requestId)

	// Generate a new async simulation
	simProgress := s.addNewSim()

	// Now launch a background process that pulls progress reports off the reporter channel
	// and pushes it into the async progress cache.
	go s.drainAsync(simProgress, reporter, requestId, asyncProgressPollTimeout)

	s.writeAsyncAPIResult(w, simProgress.id)
}

// Stores each progress the run reports, until a poll reads the final one. If no one reads its progress for pollTimeout
// and a tenth more, the run is aborted, and a final progress no one reads for as long is dropped. A run that reports
// nothing for asyncProgressSilenceTimeout and a tenth more is aborted and dropped, polled or not.
func (s *server) drainAsync(simProgress *asyncProgress, reporter chan *proto.ProgressMetrics, requestId string, pollTimeout time.Duration) {
	defer func() {
		s.progMut.Lock()
		delete(s.asyncProgresses, simProgress.id)
		s.progMut.Unlock()
	}()
	silence := time.NewTimer(asyncProgressSilenceTimeout)
	defer silence.Stop()
	pollCheck := time.NewTimer(pollTimeout)
	defer pollCheck.Stop()
	inGrace, silenceGrace := false, false
	for {
		select {
		case <-simProgress.finalRead:
			return
		case <-silence.C:
			if !silenceGrace {
				// On waking, as for the poll check, the run gets a tenth more to report again.
				silenceGrace = true
				silence.Reset(asyncProgressSilenceTimeout / 10)
				break
			}
			// Nothing drains reporter after this, so the pipeline behind it would block
			// on a full buffer for the process lifetime.
			if requestId != "" {
				simsignals.AbortById(requestId)
			}
			return
		case <-pollCheck.C:
			since := time.Since(*simProgress.lastPoll.Load())
			switch {
			case since < pollTimeout:
				inGrace = false
				pollCheck.Reset(pollTimeout - since)
			case !inGrace:
				// Go's timers on Windows count the time a machine sleeps, so one fires on waking, before the
				// page's next poll.
				inGrace = true
				pollCheck.Reset(pollTimeout / 10)
			case reporter == nil || requestId == "":
				// An unread final progress, or a run with no signal to abort, is dropped.
				return
			default:
				// The entry stays a timeout more, so a page that comes back reads the aborted outcome. The run keeps
				// reporting until its abort lands, so this keeps draining reporter. A bulk sim registers its id
				// twice, and an abort between the two misses, so it is tried again a timeout and a tenth later.
				simsignals.AbortById(requestId)
				inGrace = false
				pollCheck.Reset(pollTimeout)
			}
		case progMetric := <-reporter:
			if progMetric == nil {
				return
			}
			silenceGrace = false
			silence.Reset(asyncProgressSilenceTimeout)
			if progMetric.RankingStep == proto.BulkRankingStep_BulkRankingStepReforge && len(progMetric.OptimizedCandidates) > 0 {
				simProgress.appendPendingOptimizedCandidates(progMetric.OptimizedCandidates)
				// Build the candidate-free copy directly: cloning the message first would
				// deep-copy the whole candidate batch just to drop it again.
				simProgress.latestProgress.Store(&proto.ProgressMetrics{
					RankingStep:         progMetric.RankingStep,
					CompletedSims:       progMetric.CompletedSims,
					TotalSims:           progMetric.TotalSims,
					CompletedIterations: progMetric.CompletedIterations,
					TotalIterations:     progMetric.TotalIterations,
					Dps:                 progMetric.Dps,
					Hps:                 progMetric.Hps,
					PresimRunning:       progMetric.PresimRunning,
					FinalBulkSimResult:  progMetric.FinalBulkSimResult,
				})
			} else {
				simProgress.latestProgress.Store(progMetric)
			}
			if isFinalProgress(progMetric) {
				// What is left is a poll reading the final progress, or the poll check dropping it a timeout and a
				// tenth from now, as a page gone quiet gets after an abort.
				reporter = nil
				silence.Stop()
				inGrace = false
				pollCheck.Reset(pollTimeout)
			}
		}
	}
}

// isFinalProgress reports whether progress carries any endpoint's final result, i.e. the async
// run is finished. Keep in sync with the wasm copy in sim/wasm/main.go.
func isFinalProgress(progress *proto.ProgressMetrics) bool {
	return progress.FinalRaidResult != nil || progress.FinalWeightResult != nil || progress.FinalBulkSimResult != nil || progress.FinalReforgeResult != nil ||
		progress.FinalSweepResult != nil
}

func (s *server) writeAsyncAPIResult(w http.ResponseWriter, progressId string) {
	protoResult := &proto.AsyncAPIResult{ProgressId: progressId}
	outbytes, err := googleProto.Marshal(protoResult)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		w.WriteHeader(http.StatusInternalServerError)
		return
	}

	w.Header().Add("Content-Type", "application/x-protobuf")
	w.Write(outbytes)
}

func (s *server) setupAsyncServer() {
	// All async handlers here will call the addNewSim, generating a new UUID and cached progress state.
	for route := range asyncAPIHandlers {
		http.Handle(route, corsMiddleware(http.HandlerFunc(s.handleAsyncAPI)))
	}

	// asyncProgress will fetch the current progress of a simulation by its UUID.
	http.Handle("/asyncProgress", corsMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			return
		}
		msg := &proto.AsyncAPIResult{}
		if err := googleProto.Unmarshal(body, msg); err != nil {
			log.Printf("Failed to parse /asyncProgress request: %s (%s)", err.Error(), protoParsePreview(body))
			w.WriteHeader(http.StatusInternalServerError)
			return
		}

		// Read lock the map of all progress statuses, fetching current one.
		s.progMut.RLock()
		progress, ok := s.asyncProgresses[msg.ProgressId]
		s.progMut.RUnlock()
		if !ok {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		latest := progress.latestProgress.Load().(*proto.ProgressMetrics)
		pendingOptimizedCandidates := progress.peekPendingOptimizedCandidates()
		// The stored message may be served again on a later poll, so clone before mutating -
		// but at most once, since after the first clone we own the copy (the clone's
		// sub-messages included).
		ownedCopy := false
		ensureOwnedCopy := func() {
			if !ownedCopy {
				latest = googleProto.Clone(latest).(*proto.ProgressMetrics)
				ownedCopy = true
			}
		}
		if latest.FinalBulkSimResult != nil && len(latest.FinalBulkSimResult.OptimizedCandidates) > 0 {
			remainingOptimizedCandidates := progress.filterUndeliveredOptimizedCandidates(latest.FinalBulkSimResult.OptimizedCandidates)
			ensureOwnedCopy()
			latest.FinalBulkSimResult.OptimizedCandidates = remainingOptimizedCandidates
		}
		if len(pendingOptimizedCandidates) > 0 {
			ensureOwnedCopy()
			latest.OptimizedCandidates = pendingOptimizedCandidates
		}
		outbytes, err := googleProto.Marshal(latest)
		if err != nil {
			log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
			w.WriteHeader(http.StatusInternalServerError)
			return
		}

		w.Header().Add("Content-Type", "application/x-protobuf")
		if _, err := w.Write(outbytes); err != nil {
			// Nothing reached the client, so leave both the pending candidates and the
			// cached progress in place for the next poll rather than dropping them.
			log.Printf("[ERROR] Failed to write async progress response: %s", err.Error())
			return
		}
		progress.markOptimizedCandidatesDelivered(pendingOptimizedCandidates)
		progress.polled()

		// If this was the last result, delete the cache for this simulation.
		if isFinalProgress(latest) {
			s.progMut.Lock()
			if _, ok := s.asyncProgresses[msg.ProgressId]; ok {
				delete(s.asyncProgresses, msg.ProgressId)
				close(progress.finalRead)
			}
			s.progMut.Unlock()
		}
	})))
}

func protoParsePreview(body []byte) string {
	previewLen := min(len(body), 16)
	return fmt.Sprintf("len=%d first_bytes=% x ascii=%q", len(body), body[:previewLen], body[:previewLen])
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
		w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization")
		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}
		next.ServeHTTP(w, r)
	})
}
func (s *server) runServer(useFS bool, host string, launchBrowser bool, simName string, wasm bool, inputReader *bufio.Reader) {
	s.setupAsyncServer()

	var fs http.Handler
	if useFS {
		log.Printf("Using local file system for development.")
		fs = http.FileServer(http.Dir("./dist"))
		siteFS = os.DirFS("./dist")
	} else {
		log.Printf("Embedded file server running.")
		fs = http.FileServer(http.FS(dist.FS))
		siteFS = dist.FS
	}

	for route := range handlers {
		http.Handle(route, corsMiddleware(http.HandlerFunc(handleAPI)))
	}

	http.HandleFunc("/version", func(resp http.ResponseWriter, req *http.Request) {
		msg := fmt.Sprintf(`{"version": "%s", "outdated": %d}`, Version, outdated)
		resp.Write([]byte(msg))
	})
	http.HandleFunc("/", func(resp http.ResponseWriter, req *http.Request) {
		if req.URL.Path == "/" {
			http.Redirect(resp, req, "/tbc/", http.StatusPermanentRedirect)
			return
		}
		resp.Header().Add("Cache-Control", "no-cache")
		if strings.HasSuffix(req.URL.Path, ".wasm") {
			resp.Header().Set("Content-Type", "application/wasm")
		}
		if strings.HasSuffix(req.URL.Path, ".js") {
			resp.Header().Set("Content-Type", "application/javascript")
		}
		if !useFS || (useFS && !wasm) {
			if strings.HasSuffix(req.URL.Path, "sim_worker.js") {
				req.URL.Path = strings.Replace(req.URL.Path, "sim_worker.js", "net_worker.js", 1)
			}
		}
		fs.ServeHTTP(resp, req)
	})

	if launchBrowser {
		if strings.HasPrefix(host, ":") {
			host = "localhost" + host
		}
		url := fmt.Sprintf("http://%s/tbc/%s", host, simName)
		log.Printf("Launching interface on %s", url)
		go func() {
			err := browser.OpenURL(url)
			if err != nil {
				fmt.Printf("Error launching browser: %#v\n", err.Error())
				fmt.Printf("You will need to manually open your web browser to %s\n", url)
			}
		}()
	}

	go func() {
		// Launch server!
		if err := http.ListenAndServe(host, nil); err != nil {
			log.Printf("Failed to shutdown server: %s", err)
			os.Exit(1)
		}
		log.Printf("Server shutdown successfully.")
		os.Exit(0)
	}()

	// used to read a CTRL+C
	c := make(chan os.Signal, 10)
	signal.Notify(c, syscall.SIGINT)

	go func() {
		<-c
		log.Printf("Shutting down")
		os.Exit(0)
	}()
	fmt.Printf("Enter Command... '?' for list\n")
	for {
		fmt.Printf("> ")
		text, err := inputReader.ReadString('\n')
		if err != nil {
			// block forever
			<-c
			os.Exit(-1)
		}
		if len(text) == 0 {
			continue
		}
		command := strings.TrimSpace(text)
		switch command {
		case "profile":
			filename := fmt.Sprintf("profile_%d.cpu", time.Now().Unix())
			fmt.Printf("Running profiling for 15 seconds, output to %s\n", filename)
			f, err := os.Create(filename)
			if err != nil {
				log.Fatal("could not create CPU profile: ", err)
			}
			if err := pprof.StartCPUProfile(f); err != nil {
				log.Fatal("could not start CPU profile: ", err)
			}
			go func() {
				time.Sleep(time.Second * 15)
				pprof.StopCPUProfile()
				f.Close()
				fmt.Printf("Profiling complete.\n> ")
			}()
		case "heap_profile":
			filename := fmt.Sprintf("profile_%d.heap", time.Now().Unix())
			fmt.Printf("Capturing heap snapshot, output to %s\n", filename)
			f, err := os.Create(filename)
			if err != nil {
				log.Fatal("could not create output file: ", err)
			}
			if err := pprof.WriteHeapProfile(f); err != nil {
				log.Fatal("could not capture heap profile: ", err)
			}
			go func() {
				time.Sleep(time.Second)
				f.Close()
				fmt.Printf("Profiling complete.\n> ")
			}()
		case "sims":
			s.progMut.RLock()
			fmt.Printf("Total Sims Running: %d\n", len(s.asyncProgresses))
			for _, v := range s.asyncProgresses {
				latest := (v.latestProgress.Load()).(*proto.ProgressMetrics)
				fmt.Printf("Process: %s (%d sims)\n\t  Progress: %d/%d\n", v.id, latest.TotalSims, latest.CompletedIterations, latest.TotalIterations)
			}
			s.progMut.RUnlock()
		case "quit":
			os.Exit(1)
		case "?":
			fmt.Printf("Commands:\n\tsims - Lists all active async sims running currently.\n\tprofile - start a CPU profile for debugging performance\n\theap_profile - capture a memory snapshot for debugging performance\n\tquit - exits\n\n")
		case "":
			// nothing.
		default:
			fmt.Printf("Unknown command: '%s'", command)
		}
	}
}

// handleAPI is generic handler for any api function using protos.
func handleAPI(w http.ResponseWriter, r *http.Request) {
	endpoint := r.URL.Path

	body, err := io.ReadAll(r.Body)
	if err != nil {
		return
	}
	handler, ok := handlers[endpoint]
	if !ok {
		log.Printf("Invalid Endpoint: %s", endpoint)
		w.WriteHeader(http.StatusNotFound)
		return
	}

	msg := handler.msg()
	if err := googleProto.Unmarshal(body, msg); err != nil {
		log.Printf("Failed to parse request: %s", err.Error())
		w.WriteHeader(http.StatusInternalServerError)
		return
	}

	if googleProto.Equal(msg, msg.ProtoReflect().New().Interface()) {
		log.Printf("Request is empty")
		w.WriteHeader(http.StatusBadRequest)
		return
	}

	result := handler.handle(msg)

	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		w.WriteHeader(http.StatusInternalServerError)
		return
	}

	w.Header().Add("Content-Type", "application/x-protobuf")
	w.Write(outbytes)
}
