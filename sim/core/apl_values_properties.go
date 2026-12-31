package core

import (
	"time"

	"github.com/wowsims/tbc/sim/core/proto"
)

type APLValueChannelClipDelay struct {
	APLDurationValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueChannelClipDelay(config *proto.APLValueChannelClipDelay, _ *proto.UUID) APLValue {
	return &APLValueChannelClipDelay{
		unit: rot.unit,
	}
}

// During a channel, the channel's draw; otherwise the middle of the range, what the next channel draws on average.
func (value *APLValueChannelClipDelay) GetDuration(sim *Simulation) time.Duration {
	unit := value.unit
	if unit.ChanneledDot != nil {
		return unit.ChanneledDot.clipDelay
	}
	if unit.channelClipDelayMax > unit.ChannelClipDelay {
		return (unit.ChannelClipDelay + unit.channelClipDelayMax) / 2
	}
	return unit.ChannelClipDelay
}
func (value *APLValueChannelClipDelay) String() string {
	return "Channel Clip Delay()"
}

type APLValueInputDelay struct {
	APLDurationValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueInputDelay(config *proto.APLValueInputDelay, _ *proto.UUID) APLValue {
	return &APLValueInputDelay{
		unit: rot.unit,
	}
}
func (value *APLValueInputDelay) GetDuration(sim *Simulation) time.Duration {
	return value.unit.ReactionTime
}
func (value *APLValueInputDelay) String() string {
	return "Channel Clip Delay()"
}

type APLValueFrontOfTarget struct {
	APLBoolValue
	DefaultAPLValueImpl
	unit *Unit
}

func (rot *APLRotation) newValueFrontOfTarget(config *proto.APLValueFrontOfTarget, _ *proto.UUID) APLValue {
	return &APLValueFrontOfTarget{
		unit: rot.unit,
	}
}
func (value *APLValueFrontOfTarget) GetBool(sim *Simulation) bool {
	return value.unit.PseudoStats.InFrontOfTarget
}
func (value *APLValueFrontOfTarget) String() string {
	return "Front of Target()"
}
