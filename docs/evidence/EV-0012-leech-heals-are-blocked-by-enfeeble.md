# EV-0012: Leech heals take the healer's healing-taken modifiers

- Claim: Siphon Life's and Vampiric Embrace's heals are subject to the caster's healing taken: Enfeeble's −100 % blocks
  them completely, and a blocked heal logs no event.
- Sources: the Prince fights 1H6Df4awpzhAbLBd:103, GxZbtvKHrRnAyd2D:82 and NcDf7MBTCAVqW1Pv:89
- Game build: not recorded (TBC Anniversary, public Warcraft Logs reports; the client build and hotfix are not in the
  logs)
- Date: 2026-12-12 to 2026-12-16
- Pull request: #580

Enfeeble (30843) cuts healing received by 100 %. Take its debuff windows, every heal event and the leeching player's
own damage. This count was made once and not repeated.

- Siphon Life (GxZbtvKHrRnAyd2D:82): inside an Enfeeble window from 7923472 to 7932487 ms, the warlock's Siphon Life
  ticks land at 7923837, 7926854 and 7929854 ms with no heal event; outside it every tick has its heal.
- Vampiric Embrace (NcDf7MBTCAVqW1Pv:89): 17 shadow hits by a shadow priest inside two Enfeeble windows and no
  Vampiric Embrace heal; outside them a heal follows almost every shadow hit.
- All heals: none of any kind lands on an enfeebled player across the 55 windows of the three fights.
- Partial reductions: not tested. Mortal Strike, Mortal Wound and Wound Poison landed only on tanks and melee here.
  Siphon Life's heal plus overheal is 1.2 times its tick's damage (288 to 345, 240 to 287), so a 50 % healing debuff
  would show as half that.
