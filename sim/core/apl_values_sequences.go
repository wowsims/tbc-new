package core

import (
	"fmt"
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

// What a value that reads the sequence with a name holds. The label is its name in String.
type sequenceValue struct {
	DefaultAPLValueImpl
	name     string
	sequence *APLActionSequence
	label    string
}

func (value *sequenceValue) Finalize(rot *APLRotation) {
	value.sequence = rot.findSequence(value.name)
	if value.sequence == nil {
		rot.ValidationMessageByUUID(value.Uuid, proto.LogLevel_Warning, "No sequence with name: '%s'", value.name)
	}
}
func (value *sequenceValue) String() string {
	return fmt.Sprintf("%s(%s)", value.label, value.name)
}

// The value build makes for the sequence's name, nil with a warning when the config gives none.
func (rot *APLRotation) newSequenceValue(label string, name string, uuid *proto.UUID, build func(sequenceValue) APLValue) APLValue {
	if name == "" {
		rot.ValidationMessageByUUID(uuid, proto.LogLevel_Warning, "%s() must provide a sequence name", label)
		return nil
	}
	return build(sequenceValue{name: name, label: label})
}

type APLValueSequenceIsComplete struct {
	APLBoolValue
	sequenceValue
}

func (rot *APLRotation) newValueSequenceIsComplete(config *proto.APLValueSequenceIsComplete, uuid *proto.UUID) APLValue {
	return rot.newSequenceValue("Sequence Is Complete", config.SequenceName, uuid, func(base sequenceValue) APLValue { return &APLValueSequenceIsComplete{sequenceValue: base} })
}
func (value *APLValueSequenceIsComplete) GetBool(sim *Simulation) bool {
	if value.sequence == nil {
		return false
	}

	return value.sequence.curIdx >= len(value.sequence.subactions)
}

type APLValueSequenceIsReady struct {
	APLBoolValue
	sequenceValue
}

func (rot *APLRotation) newValueSequenceIsReady(config *proto.APLValueSequenceIsReady, uuid *proto.UUID) APLValue {
	return rot.newSequenceValue("Sequence Is Ready", config.SequenceName, uuid, func(base sequenceValue) APLValue { return &APLValueSequenceIsReady{sequenceValue: base} })
}
func (value *APLValueSequenceIsReady) GetBool(sim *Simulation) bool {
	if value.sequence == nil {
		return false
	}

	return value.sequence.IsReady(sim)
}

type APLValueSequenceTimeToReady struct {
	APLDurationValue
	sequenceValue
}

func (rot *APLRotation) newValueSequenceTimeToReady(config *proto.APLValueSequenceTimeToReady, uuid *proto.UUID) APLValue {
	return rot.newSequenceValue("Sequence Time To Ready", config.SequenceName, uuid, func(base sequenceValue) APLValue { return &APLValueSequenceTimeToReady{sequenceValue: base} })
}
func (value *APLValueSequenceTimeToReady) GetDuration(sim *Simulation) time.Duration {
	if value.sequence == nil || value.sequence.curIdx >= len(value.sequence.subactions) {
		return NeverExpires
	} else if subaction, ok := value.sequence.subactions[value.sequence.curIdx].impl.(*APLActionCastSpell); ok {
		return subaction.spell.TimeToReady(sim)
	} else if value.sequence.IsReady(sim) {
		return 0
	} else {
		return 3 * time.Second
	}
}
