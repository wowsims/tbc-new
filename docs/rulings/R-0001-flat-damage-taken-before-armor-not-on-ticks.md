# R-0001: Flat damage taken applies before armor and skips periodic damage except Deep Wounds

- Skill: wowsims-core-mechanics
- Code: `sim/core/spell_result.go`, `applyFlatDamageTaken`; `sim/core/flags.go`, `SpellFlagIncludeTargetBonusDamage`;
  `sim/core/buffs.go`, `BlessingOfSanctuaryAura`; `sim/warrior/talents_arms.go`, `registerDeepWounds`
- Pull request: #580
- Evidence: EV-0003

A flat change to damage taken (`BonusPhysicalDamageTaken` for physical damage, `BonusSpellDamageTaken` for every
other school) adds to each hit after the attacker's multipliers and before armor, resistances and the target's
multipliers. It does not drop the damage below 0. A spell with `SpellFlagIgnoreTargetModifiers` takes none of it.

- Periodic damage does not take it, unless the spell carries `SpellFlagIncludeTargetBonusDamage`. Deep Wounds carries
  it and reads the value at each tick. Give the flag to no other periodic spell without a measurement.
- Direct damage always takes it, auto attacks included; the flag does nothing there.
- Hemorrhage and Gift of Arthas add to the physical field. Blessing of Sanctuary subtracts 80 from both fields: the
  value and its spell side come from the game files.
- Add a flat damage-taken effect by adding to the field, never with `AttachMultiplicativePseudoStatBuff`: the fields
  start at 0.
