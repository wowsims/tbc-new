package encounters

import (
	"time"

	"github.com/wowsims/tbc/sim/core"
	"github.com/wowsims/tbc/sim/core/proto"
	"github.com/wowsims/tbc/sim/core/stats"
)

const (
	dynamicBossID int32 = 99999
	dynamicAddID  int32 = 99998
)

func addDynamicAddsAI() {
	createDynamicAddsAIPreset()
}

func createDynamicAddsAIPreset() {
	bossName := "Dynamic Boss"
	addName := "Dynamic Add"

	core.AddPresetTarget(&core.PresetTarget{
		PathPrefix: "Default",

		Config: &proto.Target{
			Id:        dynamicBossID,
			Name:      bossName,
			Level:     73,
			MobType:   proto.MobType_MobTypeMechanical,
			TankIndex: 0,

			Stats: stats.Stats{
				stats.Armor:       7685,
				stats.AttackPower: 320,
			}.ToProtoArray(),

			SpellSchool:   proto.SpellSchool_SpellSchoolPhysical,
			SwingSpeed:    2.0,
			MinBaseDamage: 15113,
			DamageSpread:  0.5,
			ParryHaste:    true,
			CanCrush:      true,
			TargetInputs:  dynamicAddsTargetInputs(),
		},

		AI: makeDynamicAddsAI(true),
	})

	core.AddPresetTarget(&core.PresetTarget{
		PathPrefix: "Default",

		Config: &proto.Target{
			Id:        dynamicAddID,
			Name:      addName,
			Level:     72,
			MobType:   proto.MobType_MobTypeMechanical,
			TankIndex: 1,

			Stats: stats.Stats{
				stats.Armor:       6193,
				stats.AttackPower: 320,
			}.ToProtoArray(),

			SpellSchool:   proto.SpellSchool_SpellSchoolPhysical,
			SwingSpeed:    1.5,
			MinBaseDamage: 5240,
			DamageSpread:  0.4,
			TargetInputs:  []*proto.TargetInput{},
		},

		AI: makeDynamicAddsAI(false),
	})

	core.AddPresetEncounter("Dynamic Adds", []string{
		"Default/" + bossName,
		"Default/" + addName,
	})
}

func dynamicAddsTargetInputs() []*proto.TargetInput {
	return []*proto.TargetInput{
		{
			Label:       "Add(s) respawn Time",
			Tooltip:     "Time for add(s) to respawn after previous died (in seconds)",
			InputType:   proto.InputType_Number,
			NumberValue: 10,
		},
		{
			Label:       "Add(s) lifetime",
			Tooltip:     "How long the add(s) stay alive (in seconds)",
			InputType:   proto.InputType_Number,
			NumberValue: 20,
		},
		{
			Label:       "Add(s) spawn delay",
			Tooltip:     "Initial delay before the add(s) spawn (in seconds)",
			InputType:   proto.InputType_Number,
			NumberValue: 10,
		},
		{
			Label:     "Apply debuffs to adds",
			Tooltip:   "Whether the add(s) get the debuffs from the Debuffs panel. Your own debuffs land as you cast them.",
			InputType: proto.InputType_Bool,
			BoolValue: true,
		},
		{
			Label:     "Debuff delay",
			Tooltip:   "Time after each spawn before the add(s) get the debuffs from the Debuffs panel (in seconds)",
			InputType: proto.InputType_Number,
			ShownBy:   "Apply debuffs to adds",
		},
		{
			Label:     "Debuff jitter",
			Tooltip:   "Random change to the debuff delay, up to this much earlier or later, for each add at each spawn (in seconds). The debuffs never land before the spawn.",
			InputType: proto.InputType_Number,
			ShownBy:   "Apply debuffs to adds",
		},
	}
}

func makeDynamicAddsAI(isBoss bool) core.AIFactory {
	return func() core.TargetAI {
		return &DynamicAddsAI{
			isBoss: isBoss,
		}
	}
}

type DynamicAddsAI struct {
	Target   *core.Target
	BossUnit *core.Unit
	AddUnits []*core.Unit

	// Static parameters associated with a given preset
	isBoss bool

	respawnTime time.Duration
	addLifetime time.Duration
	spawnDelay  time.Duration

	applyDebuffs bool // Whether the adds get the raid's debuffs, debuffDelay ± debuffJitter after each spawn; on for a boss saved without the input.
	debuffDelay  time.Duration
	debuffJitter time.Duration

	lifeStartAt time.Duration // The start of the adds' current life, or of their next one while they are down.
}

func (ai *DynamicAddsAI) Initialize(target *core.Target, config *proto.Target) {
	ai.Target = target
	ai.Target.AutoAttacks.MHConfig().ActionID.Tag = core.TernaryInt32(ai.isBoss, dynamicBossID, dynamicAddID)

	ai.BossUnit = target.Env.Encounter.AllTargetUnits[0]
	ai.AddUnits = target.Env.Encounter.AllTargetUnits[1:]

	if ai.isBoss {
		for _, addTarget := range target.Env.Encounter.AllTargets[1:] {
			addTarget.Schedule = ai
		}
	}

	if ai.isBoss && len(config.TargetInputs) >= 3 {
		ai.addLifetime = core.DurationFromSeconds(config.TargetInputs[1].NumberValue)
		ai.respawnTime = core.DurationFromSeconds(config.TargetInputs[0].NumberValue)
		ai.spawnDelay = core.DurationFromSeconds(config.TargetInputs[2].NumberValue)
	}

	ai.applyDebuffs = true
	if debuffInputs := dynamicAddsDebuffInputs(config.TargetInputs); ai.isBoss && debuffInputs != nil {
		ai.applyDebuffs = debuffInputs[0].BoolValue
		ai.debuffDelay = core.DurationFromSeconds(max(debuffInputs[1].NumberValue, 0))
		ai.debuffJitter = core.DurationFromSeconds(max(debuffInputs[2].NumberValue, 0))
	}
}

// The boss's Apply debuffs to adds, Debuff delay and Debuff jitter inputs, or nil for a boss saved without them. They
// sit at 3-5, or at 4-6 behind the Kill share % number input of an encounter saved before it went. They are read by
// position, so the Bool input says which.
func dynamicAddsDebuffInputs(inputs []*proto.TargetInput) []*proto.TargetInput {
	for _, first := range []int{3, 4} {
		if len(inputs) >= first+3 && inputs[first].InputType == proto.InputType_Bool {
			return inputs[first : first+3]
		}
	}
	return nil
}

func (ai *DynamicAddsAI) NextActiveAt(_ *core.Simulation) time.Duration {
	return ai.lifeStartAt
}

func (ai *DynamicAddsAI) DiesAt(_ *core.Simulation) time.Duration {
	return ai.lifeStartAt + ai.addLifetime
}

func (ai *DynamicAddsAI) Reset(sim *core.Simulation) {
	ai.Target.AutoAttacks.RandomizeMeleeTiming(sim)

	if !ai.isBoss {
		return
	}

	for _, addUnit := range ai.AddUnits {
		addTarget := sim.Encounter.AllTargets[addUnit.Index]
		addTarget.Disable(sim, true)
		addTarget.DisableRaidDebuffs(sim)
	}

	if ai.spawnDelay > 0 {
		ai.lifeStartAt = ai.spawnDelay
		pa := sim.GetConsumedPendingActionFromPool()
		pa.NextActionAt = ai.spawnDelay
		pa.Priority = core.ActionPriorityDOT
		pa.OnAction = func(sim *core.Simulation) {
			ai.spawnAdds(sim)
		}
		sim.AddPendingAction(pa)
	} else {
		ai.spawnAdds(sim)
	}
}

func (ai *DynamicAddsAI) spawnAdds(sim *core.Simulation) {
	for _, addUnit := range ai.AddUnits {
		addTarget := sim.Encounter.AllTargets[addUnit.Index]
		addTarget.Enable(sim)
		sim.Encounter.ScheduleAddRaidDebuffs(sim, addTarget, ai.applyDebuffs, ai.debuffDelay, ai.debuffJitter)
	}

	if sim.Log != nil {
		sim.Log("Spawned %d adds at %s.", len(ai.AddUnits), sim.CurrentTime)
	}

	ai.lifeStartAt = sim.CurrentTime
	pa := sim.GetConsumedPendingActionFromPool()
	pa.NextActionAt = ai.lifeStartAt + ai.addLifetime
	pa.Priority = core.ActionPriorityDOT
	pa.OnAction = func(sim *core.Simulation) {
		ai.despawnAdds(sim)
	}
	sim.AddPendingAction(pa)
}

func (ai *DynamicAddsAI) despawnAdds(sim *core.Simulation) {
	for _, addUnit := range ai.AddUnits {
		addTarget := sim.Encounter.AllTargets[addUnit.Index]
		addTarget.Die(sim)
		addTarget.DisableRaidDebuffs(sim)
	}

	if sim.Log != nil {
		sim.Log("Despawned %d adds at %s.", len(ai.AddUnits), sim.CurrentTime)
	}

	// Only schedule next spawn if there is a respawn time
	if ai.respawnTime > 0 {
		ai.lifeStartAt = sim.CurrentTime + ai.respawnTime
		pa := sim.GetConsumedPendingActionFromPool()
		pa.NextActionAt = ai.lifeStartAt
		pa.Priority = core.ActionPriorityDOT
		pa.OnAction = func(sim *core.Simulation) {
			ai.spawnAdds(sim)
		}
		sim.AddPendingAction(pa)
	} else {
		ai.spawnAdds(sim)
	}
}

func (ai *DynamicAddsAI) ExecuteCustomRotation(sim *core.Simulation) {
	ai.Target.ExtendGCDUntil(sim, sim.CurrentTime+core.BossGCD)
}
