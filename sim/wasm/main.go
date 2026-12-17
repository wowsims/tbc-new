//go:build wasm

package main

import (
	"fmt"
	"log"
	"runtime/debug"
	"syscall/js"

	"github.com/wowsims/tbc/sim"
	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/bulk"
	proto "github.com/wowsims/tbc/sim/core/proto"
	reforgeoptimizer "github.com/wowsims/tbc/sim/core/reforge_optimizer"
	"github.com/wowsims/tbc/sim/core/simsignals"
	"github.com/wowsims/tbc/sim/siml"
	protojson "google.golang.org/protobuf/encoding/protojson"
	googleProto "google.golang.org/protobuf/proto"
)

func init() {
	core.SetRunningInWasm()
	sim.RegisterAll()
}

func main() {
	c := make(chan struct{})

	js.Global().Set("computeStats", js.FuncOf(computeStats))
	js.Global().Set("computeStatsJson", js.FuncOf(computeStatsJson))
	js.Global().Set("reforgeOptimize", js.FuncOf(reforgeOptimize))
	js.Global().Set("reforgeOptimizeAsync", js.FuncOf(reforgeOptimizeAsync))
	js.Global().Set("raidSim", js.FuncOf(raidSim))
	js.Global().Set("raidSimJson", js.FuncOf(raidSimJson))
	js.Global().Set("raidSimAsync", js.FuncOf(raidSimAsync))
	js.Global().Set("raidSimRequestSplit", js.FuncOf(raidSimRequestSplit))
	js.Global().Set("raidSimResultCombination", js.FuncOf(raidSimResultCombination))
	js.Global().Set("bulkCombinationCount", js.FuncOf(bulkCombinationCount))
	js.Global().Set("bulkCandidates", js.FuncOf(bulkCandidates))
	js.Global().Set("statWeights", js.FuncOf(statWeights))
	js.Global().Set("statWeightsAsync", js.FuncOf(statWeightsAsync))
	js.Global().Set("statWeightRequests", js.FuncOf(statWeightRequests))
	js.Global().Set("statWeightCompute", js.FuncOf(statWeightCompute))
	js.Global().Set("roundDecide", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return protoCall(args, &proto.RoundDecideRequest{}, core.RoundDecide)
	}))
	js.Global().Set("resolvePresims", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return protoCall(args, &proto.RaidSimRequest{}, core.ResolvePresims)
	}))
	js.Global().Set("raidSimResultCombinationOpen", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return protoCall(args, &proto.RaidSimResultCombinationOpenRequest{}, core.RaidSimResultCombinationOpen)
	}))
	js.Global().Set("raidSimResultCombinationAdd", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return protoCall(args, &proto.RaidSimResultCombinationAddRequest{}, core.RaidSimResultCombinationAdd)
	}))
	js.Global().Set("raidSimResultCombinationClose", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return protoCall(args, &proto.RaidSimResultCombinationCloseRequest{}, core.RaidSimResultCombinationClose)
	}))
	js.Global().Set("abortById", js.FuncOf(abortById))
	js.Global().Set("simlNames", js.FuncOf(setSimlNames))
	js.Global().Set("simlParse", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return simlCall(args, &proto.SimlParseRequest{}, siml.ParseRequest)
	}))
	js.Global().Set("simlPrint", js.FuncOf(func(_ js.Value, args []js.Value) any {
		return simlCall(args, &proto.SimlPrintRequest{}, siml.PrintRequest)
	}))
	js.Global().Call("wasmready")
	<-c
}

func computeStats(this js.Value, args []js.Value) (response any) {
	defer func() {
		if err := recover(); err != nil {
			errStr := ""
			switch errt := err.(type) {
			case string:
				errStr = errt
			case error:
				errStr = errt.Error()
			}

			errStr += "\nStack Trace:\n" + string(debug.Stack())
			result := &proto.ComputeStatsResult{
				ErrorResult: errStr,
			}
			outbytes, err := googleProto.Marshal(result)
			if err != nil {
				log.Printf("[ERROR] Failed to marshal error (%s) result: %s", errStr, err.Error())
				return
			}
			outArray := js.Global().Get("Uint8Array").New(len(outbytes))
			js.CopyBytesToJS(outArray, outbytes)
			response = outArray
		}
	}()
	csr := &proto.ComputeStatsRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), csr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	result := core.ComputeStats(csr)

	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}

	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	response = outArray
	return response
}

func computeStatsJson(this js.Value, args []js.Value) (response any) {
	defer func() {
		if err := recover(); err != nil {
			errStr := ""
			switch errt := err.(type) {
			case string:
				errStr = errt
			case error:
				errStr = errt.Error()
			}

			errStr += "\nStack Trace:\n" + string(debug.Stack())
			result := &proto.ComputeStatsResult{
				ErrorResult: errStr,
			}

			output, err := protojson.MarshalOptions{EmitUnpopulated: true}.Marshal(result)
			if err != nil {
				log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
			}
			response = js.ValueOf(string(output))
		}
	}()
	csr := &proto.ComputeStatsRequest{}
	log.Printf("Compute stats request: %s", getArgsJson(args[0]))
	if err := protojson.Unmarshal(getArgsJson(args[0]), csr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	result := core.ComputeStats(csr)

	output, err := protojson.MarshalOptions{EmitUnpopulated: true}.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}
	response = js.ValueOf(string(output))
	return response
}

func reforgeOptimize(this js.Value, args []js.Value) (response any) {
	defer func() {
		if err := recover(); err != nil {
			errStr := ""
			switch errt := err.(type) {
			case string:
				errStr = errt
			case error:
				errStr = errt.Error()
			}

			errStr += "\nStack Trace:\n" + string(debug.Stack())
			result := &proto.ReforgeOptimizeResult{Error: &proto.ErrorOutcome{Message: errStr}}
			outbytes, err := googleProto.Marshal(result)
			if err != nil {
				log.Printf("[ERROR] Failed to marshal error (%s) result: %s", errStr, err.Error())
				return
			}
			outArray := js.Global().Get("Uint8Array").New(len(outbytes))
			js.CopyBytesToJS(outArray, outbytes)
			response = outArray
		}
	}()
	req := &proto.ReforgeOptimizeRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), req); err != nil {
		log.Printf("Failed to parse ReforgeOptimizeRequest: %s", err)
		return nil
	}
	signals, err := simsignals.RegisterWithId(req.GetRequestId())
	if err != nil {
		result := &proto.ReforgeOptimizeResult{Error: &proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()}}
		outbytes, err := googleProto.Marshal(result)
		if err != nil {
			log.Printf("[ERROR] Failed to marshal ReforgeOptimizeResult: %s", err.Error())
			return nil
		}
		outArray := js.Global().Get("Uint8Array").New(len(outbytes))
		js.CopyBytesToJS(outArray, outbytes)
		response = outArray
		return response
	}
	defer simsignals.UnregisterId(req.GetRequestId())
	result := reforgeoptimizer.OptimizeAsync(req, signals)

	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal ReforgeOptimizeResult: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	response = outArray
	return response
}

func reforgeOptimizeAsync(this js.Value, args []js.Value) any {
	req := &proto.ReforgeOptimizeRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), req); err != nil {
		log.Printf("Failed to parse ReforgeOptimizeRequest: %s", err)
		return nil
	}

	requestId := readRequestId(args[2])

	reporter := make(chan *proto.ProgressMetrics, 100)
	go func() {
		// An unrecovered panic here kills the whole wasm instance, not just this call.
		defer func() {
			if err := recover(); err != nil {
				errStr := fmt.Sprint(err) + "\nStack Trace:\n" + string(debug.Stack())
				reporter <- &proto.ProgressMetrics{
					FinalReforgeResult: &proto.ReforgeOptimizeResult{Error: &proto.ErrorOutcome{Message: errStr}},
				}
				close(reporter)
			}
		}()
		signals, err := simsignals.RegisterWithId(requestId)
		if err != nil {
			reporter <- &proto.ProgressMetrics{
				FinalReforgeResult: &proto.ReforgeOptimizeResult{
					Error: &proto.ErrorOutcome{Message: "Couldn't register for signal API: " + err.Error()},
				},
			}
			close(reporter)
			return
		}
		defer simsignals.UnregisterId(requestId)
		result := reforgeoptimizer.OptimizeAsync(req, signals)
		reporter <- &proto.ProgressMetrics{FinalReforgeResult: result}
		close(reporter)
	}()
	go processAsyncProgress(args[1], reporter)
	return js.Undefined()
}

func raidSim(this js.Value, args []js.Value) any {
	rsr := &proto.RaidSimRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), rsr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	result := core.RunRaidSim(rsr)

	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}

	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func raidSimJson(this js.Value, args []js.Value) any {
	rsr := &proto.RaidSimRequest{}
	if err := protojson.Unmarshal(getArgsJson(args[0]), rsr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	result := core.RunRaidSim(rsr)

	output, err := protojson.MarshalOptions{EmitUnpopulated: true}.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}
	response := js.ValueOf(string(output))
	return response
}

func raidSimAsync(this js.Value, args []js.Value) any {
	rsr := &proto.RaidSimRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), rsr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}

	requestId := readRequestId(args[2])

	reporter := make(chan *proto.ProgressMetrics, 100)

	go core.RunRaidSimAsync(rsr, reporter, requestId)
	go processAsyncProgress(args[1], reporter)
	return js.Undefined()
}

func statWeights(this js.Value, args []js.Value) any {
	swr := &proto.StatWeightsRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), swr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	result := core.StatWeights(swr)

	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}

	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func statWeightsAsync(this js.Value, args []js.Value) any {
	rsr := &proto.StatWeightsRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), rsr); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}

	requestId := readRequestId(args[2])

	reporter := make(chan *proto.ProgressMetrics, 100)
	go core.StatWeightsAsync(rsr, reporter, requestId)
	go processAsyncProgress(args[1], reporter)
	return js.Undefined()
}

func statWeightRequests(this js.Value, args []js.Value) any {
	req := &proto.StatWeightsRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), req); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}

	res := core.StatWeightRequests(req)

	outbytes, err := googleProto.Marshal(res)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func statWeightCompute(this js.Value, args []js.Value) any {
	req := &proto.StatWeightsCalcRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), req); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}

	res := core.StatWeightCompute(req)

	outbytes, err := googleProto.Marshal(res)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func raidSimRequestSplit(this js.Value, args []js.Value) any {
	splitRequest := &proto.RaidSimRequestSplitRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), splitRequest); err != nil {
		log.Printf("Failed to parse RaidSimRequestSplitRequest: %s", err)
		return nil
	}

	splitRes := core.SplitSimRequestForConcurrency(splitRequest.Request, splitRequest.SplitCount)

	outbytes, err := googleProto.Marshal(splitRes)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal RaidSimRequestSplitResult: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func raidSimResultCombination(this js.Value, args []js.Value) any {
	combRequest := &proto.RaidSimResultCombinationRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), combRequest); err != nil {
		log.Printf("Failed to parse RaidSimResultCombinationRequest: %s", err)
		return nil
	}

	combineRes := func() (res *proto.RaidSimResult) {
		defer func() {
			if err := recover(); err != nil {
				errStr := ""
				switch errt := err.(type) {
				case string:
					errStr = errt
				case error:
					errStr = errt.Error()
				}
				errStr += "\nStack Trace:\n" + string(debug.Stack())
				res = &proto.RaidSimResult{Error: &proto.ErrorOutcome{Message: errStr}}
			}
		}()
		return core.CombineConcurrentSimResults(combRequest.Results, combRequest.Debug)
	}()

	outbytes, err := googleProto.Marshal(combineRes)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal RaidSimResult: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

func bulkCombinationCount(this js.Value, args []js.Value) any {
	request := &proto.BulkCombinationCountRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), request); err != nil {
		log.Printf("Failed to parse BulkCombinationCountRequest: %s", err)
		return nil
	}

	result := bulk.BulkCombinationCount(request)
	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal BulkCombinationCountResult: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)
	return outArray
}

func bulkCandidates(this js.Value, args []js.Value) any {
	request := &proto.BulkCandidatesRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), request); err != nil {
		log.Printf("Failed to parse BulkCandidatesRequest: %s", err)
		return nil
	}

	result := bulk.BulkCandidates(request)
	outbytes, err := googleProto.Marshal(result)
	if err != nil {
		log.Printf("[ERROR] Failed to marshal BulkCandidatesResult: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)
	return outArray
}

func abortById(this js.Value, args []js.Value) any {
	abortRequest := &proto.AbortRequest{}
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), abortRequest); err != nil {
		log.Printf("Failed to parse AbortRequest: %s", err)
		return nil
	}

	success := simsignals.AbortById(abortRequest.RequestId)

	outbytes, err := googleProto.Marshal(&proto.AbortResponse{
		RequestId:    abortRequest.RequestId,
		WasTriggered: success,
	})
	if err != nil {
		log.Printf("[ERROR] Failed to marshal AbortResponse: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)

	return outArray
}

// Assumes args[0] is a Uint8Array
// readRequestId extracts the string request id from a JS argument. A missing argument
// renders as js.Value strings like "<undefined>", which must be treated as no id (an empty
// id makes the signal API return its error).
func readRequestId(arg js.Value) string {
	if arg.Type() != js.TypeString {
		return ""
	}
	return arg.String()
}

// The name table SIML requests read and write names with: lib.wasm is built without the with_db tag,
// so it holds none of its own.
var simlNames *siml.Names

// Reads args[0], the bytes of sim/siml/names.json, as the name table. Gives the error, or "" once it is read.
func setSimlNames(this js.Value, args []js.Value) any {
	names, err := siml.ParseNames(getArgsBinary(args[0]))
	if err != nil {
		return js.ValueOf(err.Error())
	}
	simlNames = names
	return js.ValueOf("")
}

// Answers the SIML request in args[0] with handle, or nil when the request does not unmarshal.
func simlCall[Req, Res googleProto.Message](args []js.Value, req Req, handle func(Req, *siml.Names) Res) any {
	return protoCall(args, req, func(req Req) Res { return handle(req, simlNames) })
}

// Answers the request in args[0] with handle as a Uint8Array, or nil when the request does not unmarshal.
func protoCall[Req, Res googleProto.Message](args []js.Value, req Req, handle func(Req) Res) any {
	if err := googleProto.Unmarshal(getArgsBinary(args[0]), req); err != nil {
		log.Printf("Failed to parse request: %s", err)
		return nil
	}
	outbytes, err := googleProto.Marshal(handle(req))
	if err != nil {
		log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
		return nil
	}
	outArray := js.Global().Get("Uint8Array").New(len(outbytes))
	js.CopyBytesToJS(outArray, outbytes)
	return outArray
}

func getArgsBinary(value js.Value) []byte {
	data := make([]byte, value.Get("length").Int())
	js.CopyBytesToGo(data, value)
	return data
}

func getArgsJson(value js.Value) []byte {
	str := value.String()
	return []byte(str)
}

func processAsyncProgress(progFunc js.Value, reporter chan *proto.ProgressMetrics) {
	for progMetric := range reporter {
		outbytes, err := googleProto.Marshal(progMetric)
		if err != nil {
			log.Printf("[ERROR] Failed to marshal result: %s", err.Error())
			return
		}

		outArray := js.Global().Get("Uint8Array").New(len(outbytes))
		js.CopyBytesToJS(outArray, outbytes)
		progFunc.Invoke(outArray)

		if progMetric.FinalWeightResult != nil || progMetric.FinalRaidResult != nil || progMetric.FinalBulkSimResult != nil || progMetric.FinalReforgeResult != nil {
			return
		}
	}
}
