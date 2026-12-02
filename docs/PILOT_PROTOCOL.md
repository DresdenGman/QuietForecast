# Pilot protocol: designing the briefing with the people who will use it

Goal: 5–10 adults who are older and/or have low vision help decide what QuietForecast says and how it sounds, and tell us whether they understand and trust it. This is a design study, not a test of whether people stay safe.

## Before starting

- **Partner organization.** Run sessions through an organization that already serves these adults (a low-vision service organization, a senior center, a library program). Their staff member is present or reachable at every in-person session.
- **Adult supervisor.** If the researcher is under 18, an adult (teacher, mentor, or partner staff) supervises recruitment and sessions.
- **Ethics review.** Ask the partner whether their own review applies. If the work will be entered in a science fair, human-participant projects need approval **before** any session (for LACSEF, pre-approval closed on 2026-11-06, so this pilot cannot be part of a 2027 LACSEF entry).
- **No data that identifies anyone.** Participants get a code (P01, P02…). No names, addresses, or recordings of voices are stored with answers.

## Safety rules (read to every participant)

1. QuietForecast is a student research prototype. It is **not** an official alert service.
2. Keep using official alerts, your utility's notices, and anyone who already checks on you.
3. In an emergency, call 911.
4. A family member, caregiver, or staff member knows you are trying it.
5. You can stop at any time without giving a reason.

## Consent script (short form)

> "I'm testing a tool that reads weather and power-outage risk aloud. I'll play some short messages and ask what you think they mean and what you would do. It takes about 45 minutes. I won't write down your name. You can skip any question or stop anytime. This tool doesn't replace official alerts. Is it OK to go ahead?"

Spanish and Chinese versions are read from the same text by a fluent speaker; the app's own wording already exists in all three languages.

## Session 1 (about 45 minutes)

1. **Sounds (10 min).** Play the four sounds from "What the sounds mean" twice each. Then play them in random order and ask which one it was. Record correct / incorrect.
2. **Scripted briefings (20 min).** Open the app with `?demo=` scenarios in this fixed shuffled order: `elevated, calm, uncertain, high, heat, nodata, cold`. After each one ask:
   - "In your own words, what did it say?" (comprehension: correct / partly / wrong)
   - "What, if anything, would you do?" (record the answer)
   - For `uncertain` and `nodata`: "How did you feel when it said it was not sure?"
3. **Wording and speed (10 min).** Ask what words were confusing; let them change the speed slider; note the setting they choose.
4. **Set-up (5 min).** If they want to keep using it, set it up on their device or a caregiver's with their place selected.

## Between sessions (2–4 weeks)

Participants who keep it use it as they like. If they are willing, once a week they (or a caregiver) answer the in-app question "Did your power go out in the last 24 hours?". These answers are participant-reported outcomes (see PREREGISTRATION.md).

## Session 2 (about 20 minutes)

- "How often did you listen?" (never / a few times / most days)
- "Did it ever say something that turned out wrong?" (describe)
- "When it said 'not sure', was that useful, annoying, or both?"
- "Would you keep using it?" (yes / maybe / no, and why)
- Export the log CSV together (with permission).

## What gets reported

Counts only: number of participants, sound recognition rate, comprehension rate per scenario, what people said they would do, how many kept using it after 2–4 weeks, and every wording change that came from participants. Negative results are reported the same way as positive ones.

## Recording sheet (one row per participant per item)

| code | session | item | response | correct? | note |
|---|---|---|---|---|---|
| P01 | 1 | sound: uncertain | "the one that keeps going" | yes | |
