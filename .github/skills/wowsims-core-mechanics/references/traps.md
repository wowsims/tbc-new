# Traps in core

Each line is a trap of `sim/core` that a spell's row cannot warn about, under the section of `SKILL.md` it belongs to.

## What a cast uses

- **An item swap in the fight that moves a weapon slot extends the GCD to at least now + 1.5 s and stops both swing
  timers until now** (`SwapItems` in `sim/core/item_swaps.go`). A swap before the pull or in the reset does neither. An
  APL with swaps needs `enableItemSwap: true`.

## Hooks, tags and auras

- **An aura's `OnExpire` also runs at iteration teardown.** `doneIteration` in `sim/core/aura.go` deactivates every
  active aura, permanent ones included. So logic that must run only on a real expiry checks for it.
- **`GainHealth` fires no heal callback** (`sim/core/health.go`), so a heal that must roll procs or meet healing taken
  is a real heal spell. The leech heals are, through `RegisterLeechHeal` (EV-0012).
- **A PseudoStats change made in a post-finalize effect is gone after the first `Reset`.** `unit.finalize` saves
  `initialPseudoStats`, and the reset restores that copy (`sim/core/unit.go`). The post-finalize effects run after the
  units finalize (`sim/core/environment.go`). Set a fixed multiplier before finalize.
- **A spec's own metric row goes through `spell.RecordCustomMetric(target, key, value)`**, and a shield records
  through `spell.RecordShielding` (`sim/core/spell.go`).
- **`Target.Disable(sim, true)` and `Pet.Disable` expire only the active auras with a duration.** A `NeverExpires`
  aura never joins `auraListExpiring` (`sim/core/aura.go`), so a permanent aura on a target or pet survives the disable. A
  target AI takes the raid's debuffs off with `DisableRaidDebuffs`.

## Protos

- **A new proto3 bool decodes as false from saved settings**, so a default-on toggle shows off for returning users.
  Name the field for its off state, or migrate the saved settings.
