package core

import (
	"testing"
	"time"
)

func TestHardcastPushback(t *testing.T) {
	ms := time.Millisecond

	tests := []struct {
		name       string
		castTime   time.Duration
		hits       []time.Duration // Times since cast start.
		wantDelays []time.Duration
	}{
		{
			name:       "full step after a second",
			castTime:   3000 * ms,
			hits:       []time.Duration{1500 * ms},
			wantDelays: []time.Duration{1000 * ms},
		},
		{
			name:       "capped by time cast",
			castTime:   3000 * ms,
			hits:       []time.Duration{508 * ms},
			wantDelays: []time.Duration{508 * ms},
		},
		{
			// Seed of Corruption: 182 + min(800, 560-182) = 560.
			name:       "cap counts pushback already taken",
			castTime:   2000 * ms,
			hits:       []time.Duration{182 * ms, 560 * ms},
			wantDelays: []time.Duration{182 * ms, 378 * ms},
		},
		{
			// Steady Shot: 585 + min(800, 1220-585) = 1220.
			name:       "second hit capped",
			castTime:   1500 * ms,
			hits:       []time.Duration{585 * ms, 1220 * ms},
			wantDelays: []time.Duration{585 * ms, 635 * ms},
		},
		{
			name:       "steps down to 0.2s",
			castTime:   10000 * ms,
			hits:       []time.Duration{5000 * ms, 5100 * ms, 5200 * ms, 5300 * ms, 5400 * ms, 5500 * ms, 5600 * ms},
			wantDelays: []time.Duration{1000 * ms, 800 * ms, 600 * ms, 400 * ms, 200 * ms, 200 * ms, 200 * ms},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			hc := Hardcast{Expires: test.castTime, CastTime: test.castTime}
			for i, hit := range test.hits {
				if hc.Expires <= hit {
					t.Fatalf("hit %d at %s lands after the cast ended at %s", i, hit, hc.Expires)
				}
				if got := hc.pushback(hit); got != test.wantDelays[i] {
					t.Fatalf("hit %d at %s: pushback %s, want %s", i, hit, got, test.wantDelays[i])
				}
			}
		})
	}
}
