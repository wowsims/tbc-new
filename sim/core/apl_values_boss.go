package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

type APLValueBossSpellIsCasting struct {
	APLBoolValue
	spellValue
}

func (rot *APLRotation) newValueBossSpellIsCasting(config *proto.APLValueBossSpellIsCasting, _ *proto.UUID) APLValue {
	spell := rot.GetTargetAPLSpell(config.SpellId, rot.GetTargetUnit(config.TargetUnit))
	if spell == nil {
		return nil
	}
	return &APLValueBossSpellIsCasting{spell: spell, label: "Boss is Casting"}
}
func (value *APLValueBossSpellIsCasting) GetBool(sim *Simulation) bool {
	hc := &value.spell.Unit.Hardcast
	return hc.ActionID.SameAction(value.spell.ActionID) && hc.timeLeft(sim.CurrentTime) > 0
}

type APLValueBossSpellTimeToReady struct {
	APLDurationValue
	spellValue
}

func (rot *APLRotation) newValueBossSpellTimeToReady(config *proto.APLValueBossSpellTimeToReady, _ *proto.UUID) APLValue {
	spell := rot.GetTargetAPLSpell(config.SpellId, rot.GetTargetUnit(config.TargetUnit))
	if spell == nil {
		return nil
	}
	return &APLValueBossSpellTimeToReady{spell: spell, label: "Boss Spell Time to Ready"}
}
func (value *APLValueBossSpellTimeToReady) GetDuration(sim *Simulation) time.Duration {
	return value.spell.TimeToReady(sim)
}

type APLValueBossCurrentTarget struct {
	APLBoolValue
	DefaultAPLValueImpl
	player *Unit
	target UnitReference
}

func (rot *APLRotation) newValueBossCurrentTarget(config *proto.APLValueBossCurrentTarget, _ *proto.UUID) APLValue {
	unit := rot.GetSourceUnit(config.TargetUnit)
	if unit.Get() == nil {
		return nil
	}
	return &APLValueBossCurrentTarget{
		player: rot.unit,
		target: unit,
	}
}
func (value *APLValueBossCurrentTarget) GetBool(sim *Simulation) bool {
	return value.target.Get().CurrentTarget == value.player
}
func (value *APLValueBossCurrentTarget) String() string {
	return fmt.Sprintf("IsTanking(%s)", value.target.Get().Label)
}

type APLValueTargetIsMobType struct {
	APLBoolValue
	DefaultAPLValueImpl
	target  UnitReference
	mobType proto.MobType
}

func (rot *APLRotation) newValueTargetIsMobType(config *proto.APLValueTargetIsMobType, _ *proto.UUID) APLValue {
	target := rot.GetTargetUnit(config.TargetUnit)
	if target.Get() == nil {
		return nil
	}
	return &APLValueTargetIsMobType{
		target:  target,
		mobType: config.MobType,
	}
}
func (value *APLValueTargetIsMobType) GetBool(sim *Simulation) bool {
	return value.target.Get().MobType == value.mobType
}
func (value *APLValueTargetIsMobType) String() string {
	return fmt.Sprintf("Is Mob Type(%s, %s)", value.target.Get().Label, value.mobType)
}

type APLValueTargetIsBleedImmune struct {
	APLBoolValue
	DefaultAPLValueImpl
	target UnitReference
}

func (rot *APLRotation) newValueTargetIsBleedImmune(config *proto.APLValueTargetIsBleedImmune, _ *proto.UUID) APLValue {
	target := rot.GetTargetUnit(config.TargetUnit)
	if target.Get() == nil {
		return nil
	}
	return &APLValueTargetIsBleedImmune{target: target}
}
func (value *APLValueTargetIsBleedImmune) GetBool(_ *Simulation) bool {
	return value.target.Get().BleedImmune
}
func (value *APLValueTargetIsBleedImmune) String() string {
	return fmt.Sprintf("Is Bleed Immune(%s)", value.target.Get().Label)
}
