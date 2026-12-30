package dps

import (
	"testing"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/simsignals"
	googleProto "google.golang.org/protobuf/proto"
)

const solariansSapphire = 30446

// A warrior who only casts Battle Shout, wearing the given trinkets and swapping to the others. With the
// Commanding Presence of the Fury talents a shout is worth 382 attack power, 470 with Solarian's Sapphire.
func battleShoutRequest(worn *proto.ItemSpec, swap *proto.ItemSpec) *proto.RaidSimRequest {
	gear := googleProto.Clone(core.GetGearSet("../../../ui/specs/warrior/dps/gear_sets", "p1_fury").GearSet).(*proto.EquipmentSpec)
	gear.Items[proto.ItemSlot_ItemSlotTrinket1] = worn
	gear.Items[proto.ItemSlot_ItemSlotTrinket2] = &proto.ItemSpec{}
	player := &proto.Player{
		Class:         proto.Class_ClassWarrior,
		Race:          proto.Race_RaceOrc,
		TalentsString: DefaultFuryTalents,
		Equipment:     gear,
		Spec:          DefaultOptions,
		Rotation: core.APLRotationFromJsonString(`{"type": "TypeAPL", "priorityList": [
			{"action": {"condition": {"auraIsInactive": {"auraId": {"spellId": 2048}}}, "castSpell": {"spellId": {"spellId": 2048}}}}
		]}`),
	}
	if swap != nil {
		items := core.EmptyItemSpecs()
		items[proto.ItemSlot_ItemSlotTrinket1] = swap
		player.EnableItemSwap = true
		player.ItemSwap = &proto.ItemSwap{Items: items}
	}
	return &proto.RaidSimRequest{
		Raid:       core.SinglePlayerRaidProto(player, nil, nil, nil),
		Encounter:  &proto.Encounter{Duration: 300, Targets: []*proto.Target{core.FreshDefaultTargetConfig()}},
		SimOptions: &proto.SimOptions{Iterations: 3, RandomSeed: 101, IsTest: true},
	}
}

// Every shout of a long fight carries the worn trinket's attack power: 470 of it raises white damage more than 382.
func TestSolariansSapphireLongFight(t *testing.T) {
	dps := func(trinket *proto.ItemSpec) float64 {
		result := core.RunRaidSim(battleShoutRequest(trinket, nil))
		if result.Error != nil {
			t.Fatalf("the sim failed: %s", result.Error.Message)
		}
		return result.RaidMetrics.Dps.Avg
	}

	// The trinket's own stats do nothing for damage.
	bare, worn := dps(&proto.ItemSpec{}), dps(&proto.ItemSpec{Id: solariansSapphire})
	if worn <= bare {
		t.Errorf("%0.2f DPS with Solarian's Sapphire, %0.2f with an empty slot, want more", worn, bare)
	}
}

// A shout keeps the attack power of the trinkets worn at its cast.
func TestSolariansSapphireSnapshot(t *testing.T) {
	request := battleShoutRequest(&proto.ItemSpec{Id: 29383}, &proto.ItemSpec{Id: solariansSapphire})
	sim := core.NewSim(request, simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	target := sim.GetTargetUnitByIndex(0)
	aura := warrior.GetAura("Battle Shout (Player)")

	shout := func() {
		warrior.GCD.Reset()
		warrior.AddRage(sim, 10, warrior.RageRefundMetrics)
		warrior.BattleShout.Cast(sim, target)
	}
	swap := func(set proto.APLActionItemSwap_SwapSet) { warrior.ItemSwap.SwapItems(sim, set, false) }
	expect := func(when string, want float64) {
		t.Helper()
		if got := aura.ExclusiveEffects[0].Priority; !aura.IsActive() || got != want {
			t.Errorf("%s: the shout is worth %0.0f attack power, want %0.0f", when, got, want)
		}
	}

	sim.CurrentTime = -10 * core.GCDDefault
	shout()
	expect("cast without the trinket", 382)
	swap(proto.APLActionItemSwap_Swap1)
	expect("trinket put on after the cast", 382)
	shout()
	expect("recast with the trinket on", 470)
	swap(proto.APLActionItemSwap_Main)
	expect("trinket taken off after the cast", 470)
}

// Without a default shout the warrior's own cast shares the external shout's aura and must not weaken it.
func TestOwnShoutKeepsStrongerExternalShout(t *testing.T) {
	request := battleShoutRequest(&proto.ItemSpec{}, nil)
	player := request.Raid.Parties[0].Players[0]
	options := googleProto.Clone(player.GetDpsWarrior()).(*proto.DpsWarrior)
	options.Options.ClassOptions.DefaultShout = proto.WarriorShout_WarriorShoutNone
	player.Spec = &proto.Player_DpsWarrior{DpsWarrior: options}
	request.Raid.Parties[0].Buffs = &proto.PartyBuffs{BattleShout: proto.TristateEffect_TristateEffectImproved, BsSolarianSapphire: true}

	sim := core.NewSim(request, simsignals.CreateSignals())
	sim.Reset()
	warrior := sim.Raid.Parties[0].Players[0].(*DpsWarrior)
	sim.CurrentTime = -2 * core.GCDDefault
	warrior.AddRage(sim, 10, warrior.RageRefundMetrics)
	warrior.BattleShout.Cast(sim, sim.GetTargetUnitByIndex(0))

	aura := warrior.GetAura("Battle Shout (External)")
	if got := aura.ExclusiveEffects[0].Priority; !aura.IsActive() || got != 470 {
		t.Errorf("the external shout is worth %0.0f attack power after the warrior's own, want 470", got)
	}
}

// A shout is no attack, so the Thorns of the teammate it is aimed at strikes back at nobody. Its threat stays.
func TestShoutsDrawNoThorns(t *testing.T) {
	request := battleShoutRequest(&proto.ItemSpec{}, nil)
	teammate := googleProto.Clone(request.Raid.Parties[0].Players[0]).(*proto.Player)
	request.Raid.Parties[0].Players = []*proto.Player{request.Raid.Parties[0].Players[0], teammate}
	request.Raid.Buffs = &proto.RaidBuffs{Thorns: proto.TristateEffect_TristateEffectRegular}

	sim := core.NewSim(request, simsignals.CreateSignals())
	sim.Reset()
	party := sim.Raid.Parties[0].Players
	warrior, mate := party[0].(*DpsWarrior), party[1].GetCharacter()
	if !mate.HasActiveAura("Thorns") {
		t.Fatal("the teammate's Thorns is not up")
	}
	strikeBack := mate.GetSpell(core.ActionID{SpellID: 26992})
	if strikeBack == nil {
		t.Fatal("the teammate's Thorns registered no spell to strike back with")
	}

	sim.CurrentTime = 1
	for _, shout := range []*core.Spell{warrior.BattleShout, warrior.CommandingShout} {
		shout.SkipCastAndApplyEffects(sim, &mate.Unit)
		core.StepFor(t, sim, 2*core.SpellBatchWindow)
		if strikes := strikeBack.SpellMetrics[warrior.UnitIndex].Casts; strikes != 0 {
			t.Errorf("%s: the teammate's Thorns struck the shouting warrior %d times, want 0", shout.ActionID, strikes)
		}
		if threat := shout.SpellMetrics[mate.UnitIndex].TotalThreat; threat <= 0 {
			t.Errorf("%s gives %0.1f threat, want some", shout.ActionID, threat)
		}
	}
}
