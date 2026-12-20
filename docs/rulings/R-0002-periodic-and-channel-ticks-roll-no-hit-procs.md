# R-0002: Periodic and channel ticks roll no on-hit procs

- Skill: wowsims-procs
- Code: `sim/core/spell_result.go`, `dealDamageInternal`; `sim/druid/hurricane.go`, `registerHurricaneSpell`;
  `sim/mage/blizzard.go`, `registerBlizzardSpell`
- Pull request: #580
- Evidence: EV-0008

A tick, whether of a DoT, a bleed, a poison or a channel, rolls no on-hit proc: no weapon enchant, no item or trinket
hit proc, no Judgement of Wisdom and no talent that rolls on a spell's hit, such as Arcane Concentration. The cast that
starts a channel rolls them as any cast does.

- `dealDamageInternal` sends periodic damage to `OnPeriodicDamageDealt` and `OnPeriodicDamageTaken` alone, so no
  `OnSpellHitDealt` listener hears a tick. A proc the game rolls on periodic damage (Nightfall, Timbal's Focusing
  Crystal) listens on the periodic callback on purpose.
- Deal a channel's ticks as periodic damage. Where a channel's ticks cast a separate spell that deals direct damage,
  that spell's hits reach `OnSpellHitDealt` listeners, so keep on-hit procs off it.
- Hurricane's tick spell carries `SpellFlagProc`, which hides it from proc triggers that do not proc from procs; an
  aura that listens on `OnSpellHitDealt` directly still hears it.
- Blizzard's cast deals no hit, so nothing rolls on it. Its tick spell carries `SpellFlagProc` too, but Arcane
  Concentration listens on `OnSpellHitDealt` directly and still rolls on every tick. A TODO marks it.
- Arcane Missiles' missiles are direct damage too. The start of the channel rolls Arcane Concentration and the missiles do
  not, as their class mask is left out of the talent's (`MageSpellsAllDamaging`).
