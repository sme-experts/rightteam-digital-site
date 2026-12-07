# Join form: UX research plan and expert review

Written 2026-12-07 for `rightteam.in/join`. This covers the flow the team decided on (private details first, Instagram last, picture saved right after Join, optional extras on the thank-you screen). Part A is an expert review: what good form practice and our own test runs already tell us. Part B is how to check it with real creators. Nothing in Part A is a measured result yet.

**Contents:** 1. Goal · 2. Who fills it in · 3. Journey, start to end · 4. Field-by-field review · 5. Findings ranked · 6. Research plan (event data, 5-creator test, interview guide) · 7. How we'll know it worked

## 1. Goal

A creator who got our Instagram DM joins in **under 90 seconds on a phone**, without being surprised, blocked late or confused, and the team gets data it can trust.

Research questions:
1. Where do creators slow down, hesitate or give up?
2. Which questions feel too personal (WhatsApp, date of birth, rate), and does explaining why help?
3. With Instagram moved to the end, how often is someone blocked there (personal account, wrong handle), and how do they react?
4. How many add optional details on the thank-you screen, and which ones?

## 2. Who fills it in

- Indian Instagram creators, mostly nano and micro (a few thousand to ~100K followers), many outside the metros. Gujarati, Hindi and English speakers.
- They arrive from **our DM**, on a **phone**, often inside Instagram's own in-app browser, sometimes on slow mobile data and low-end Android phones.
- **Job to be done:** "Get onto a list that brings me paid brand work, without much effort and without being scammed."
- **What worries them:** sharing a phone number and birth date with an unknown company; being asked to pay; wasting time on a form that goes nowhere.

## 3. Journey, start to end

| Stage | What the creator does | What they think and feel | Risk |
|---|---|---|---|
| DM | Reads our message, taps the link | "Is this real?" | Link opens in Instagram's in-app browser |
| Landing | Sees the heading and intro | "How long will this take? What do they want?" | Doesn't know they need a Creator or Business account |
| About you | WhatsApp, state, city, niches, rate, date of birth | "Why do they need my birthday? What should I charge?" | Hesitation on private fields; date picker scrolling |
| Instagram (end) | Types the handle, sees "Is this you?" | Reassured when they see their own picture | **Blocked late** if the account is personal or the handle is misspelt |
| Consent + Join | Ticks the box, presses Join | Long legal text gets skipped | Taps Join twice; mobile data drops |
| Thank-you | "You're in", optional extras | "Done. Do I have to do more?" | Long extras list feels like a second form; they leave |
| After | Waits for our WhatsApp | "Did it work? When will I hear?" | Doesn't save our number; misses the message |

## 4. Field-by-field review

Keep / change / add, with the reason. "Evidence" names the source: our own test runs, or long-standing form guidance (GOV.UK Design System, Baymard Institute, Nielsen Norman Group), stated in general terms.

| Part | Today | Recommendation | Why |
|---|---|---|---|
| Entry link | `rightteam.in/join` | **Add:** personalised DM link `…/join?h=<handle>` that pre-fills the Instagram handle | The team already knows the handle when it DMs. No typing, no typos, fewer "not found" blocks at the end. A forwarded link only pre-fills; it can be changed |
| Intro | Heading + two paragraphs | **Change:** one line + a 3-item "you'll need" list: a Creator or Business Instagram account, your WhatsApp number, 1 minute | With Instagram at the end, people must know the account requirement *before* they start, not after |
| Page chrome | Full site menu and large marketing footer | **Change:** on /join, a minimal header (logo only) and no marketing footer | Fewer exits and less scrolling; common checkout practice |
| WhatsApp | `type=tel`, "+91" placeholder | **Change:** fixed "+91" prefix next to a 10-digit box, digits only, spaced as typed (98765 43210) | Placeholder vanishes on typing; a fixed prefix tells people not to type it twice. Validate when they leave the box |
| State | List of 36 | **Keep** (native list on phones works well) | — |
| City or town | Free text | **Keep**, autocomplete off | A city list for all of India is large; free text is fine for review |
| Niches | 12 chips, max 3, others greyed out at 3 | **Change:** add a live "2 of 3 picked" line; keep greyed chips | Greyed chips with no explanation look broken (seen in our screenshot) |
| Rate band | 6 chips "for one reel" | **Decide:** add "I haven't charged yet" | New creators who never charged must guess or quit; a guess is worse data than "not yet" |
| Date of birth | Native date picker | **Change:** three number boxes, Day / Month / Year, with a one-line reason ("Brands need age for campaigns. Under 18? A parent must agree.") | Native pickers start at today's date; scrolling back 20 years on Android is slow. GOV.UK uses three boxes for known dates such as birthdays |
| Instagram handle (end) | Box + Check + "Is this you?" | **Keep**, and pre-filled from the DM link | Seeing their own picture is the strongest trust moment; at the end it doubles as a reward |
| "Is this you?" | Passive card | **Keep passive** (no extra "Yes" tap) | An extra confirmation tap adds friction; the card already says "Not you? Change the handle" |
| Not found (end) | Message + how to switch | **Change:** say clearly "Your answers are saved on this phone. Switch, then come back to this page and press Check." | Being blocked late is the main risk of the new order; the saved draft makes it recoverable, but only if they know |
| Consent | 7-line paragraph | **Change:** 2 short lines + a "What this means" fold-out with the full text | Long text above a button gets skipped; the full text stays one tap away |
| Join | One button | **Keep**; double-tap guard exists | — |
| Errors | All shown at once after an empty Join | **Keep** on Join, **add** check-on-leave for WhatsApp and date of birth | Catch typos where they happen, not at the end |
| After Join | "You're in", WhatsApp promise | **Add:** "Save our WhatsApp number so you see our message" (tap-to-save link) and the day they'll hear by | The next touch-point is WhatsApp; an unknown number may be ignored |
| Extras (thank-you) | ~15 fields in one list | **Change:** top 3 first (exact rates, languages, email), rest under "More (optional)", plus a "Profile strength" bar | A long second form after "You're done" feels like a trick; a progress bar makes each extra feel worth it |
| Language | English only | **Test** whether Hindi/Gujarati labels help (Part B) | Unknown; don't build before evidence |

## 5. Findings ranked (impact vs effort)

| # | Change | Impact | Effort |
|---|---|---|---|
| 1 | DM link pre-fills the handle | High: removes typing and most late blocks | Low |
| 2 | "You'll need a Creator/Business account" upfront | High: the new order depends on it | Low |
| 3 | Date of birth as Day / Month / Year | High on Android | Low |
| 4 | Clear "your answers are saved" message when blocked | Medium | Low |
| 5 | Fixed +91 prefix for WhatsApp | Medium | Low |
| 6 | Shorter consent with fold-out | Medium | Low |
| 7 | Minimal header/footer on /join | Medium | Low |
| 8 | "2 of 3 picked" counter | Low | Low |
| 9 | Thank-you: top 3 first + profile strength | Medium (more complete profiles) | Medium |
| 10 | "Save our number" after Join | Medium (fewer missed messages) | Low |
| 11 | "Haven't charged yet" rate option | Medium (data quality) | Low (needs a migration value) |
| 12 | Hindi/Gujarati labels | Unknown | Medium: test first |

### Decisions (team, 2026-12-07)

- **Built:** 2 (You'll need box), 3 (Day / Month / Year), 4 (shorter wording: "We couldn't find @x. Check the spelling, or switch to a Creator or Business account (how), then press Check."), 6, 7, 8, 9, 11, and 12 as a wider **pan-India + international** language list on the thank-you screen (the form stays in English).
- **Changed:** 5. No fixed +91, because creators can be outside India: free text with "Include your country code". A country field was added (India preselected).
- **Decided by the AI (item 10):** no "save our number" step for now; the thank-you screen says to look out for a WhatsApp message from Right Team within 3 working days. Revisit when the team's WhatsApp number is public.
- **Dropped:** 1. The DM sender copy-pastes one message to everyone, so a link per creator is extra work.
- **Later:** a creator profile page, after Instagram Login.

## 6. Research plan

### 6a. What our event log already says (no new work)

The event log has been recording the old 3-step form since early December. Run these in the Supabase SQL Editor; they return counts only, never names or numbers.

```sql
-- where people stop (old form = variant empty, new form = 'short')
select coalesce(props->>'variant', 'old') as form, name, props->>'step' as step,
       count(distinct session_id) as visitors
from public.events
where at > now() - interval '30 days' and name in ('form.view', 'form.step.view', 'form.submit.ok', 'form.abandon')
group by 1, 2, 3 order by 1, 2, 3;

-- fields people get wrong
select coalesce(e.props->>'variant', 'old') as form, f as field, count(*) as times
from public.events e, jsonb_array_elements_text(e.props->'fields') f
where e.at > now() - interval '30 days' and e.name = 'form.step.invalid'
group by 1, 2 order by 3 desc;

-- what Instagram answers (found / not_found / unavailable …)
select props->>'status' as status, count(*) from public.events
where at > now() - interval '30 days' and name = 'ig.lookup.result' group by 1 order by 2 desc;
```

The `not_found` share is the key number for the new order: it is roughly how many creators would be blocked at the end.

### 6b. Quick usability test: 5 creators, one week

Five sessions usually surface most of the serious problems in a flow this size.

- **Who:** 5 creators the team is about to DM anyway: at least 2 outside big cities, 1 on a low-end Android, 1 on an iPhone, and 1 whose account is personal (ask in the DM).
- **How:** a 15-minute WhatsApp video call with screen sharing. Send the real DM link and ask them to join for real while talking aloud. Don't help unless they are stuck for over a minute.
- **Record (notes, not recordings of personal data):** time to Join, every hesitation over 5 seconds, every error, every question they ask, whether they add extras.
- **Incentive:** priority review or a shout-out; no cash needed.

### 6c. Interview guide (15 minutes)

1. **Warm-up (2 min):** "Thanks. We're testing our form, not you; there are no wrong answers. Please say what you think as you go."
2. **Context (3 min):** "Have you joined agencies or creator platforms before? What made you trust or not trust them?" "What do you usually charge for a reel, if anything?"
3. **Task (7 min):** "You just got our DM. Tap the link and join, as you normally would." Probes, only after they pause: "What are you thinking right now?" "What do you expect to happen if you press that?" "Why did you hesitate there?"
4. **Reaction (2 min):** "Which question felt too personal? Would a reason next to it change that?" "Would you add the optional details? Why or why not?"
5. **Wrap-up (1 min):** "Anything confusing we didn't talk about?" Thank them.

### 6d. Synthesis

Put every observation on its own line in a shared sheet: participant, stage (from section 3), what happened, quote. Group the lines by theme (affinity mapping), count how many of the 5 hit each theme, then place each theme on the impact/effort grid in section 5 and re-rank.

## 7. How we'll know it worked

Read from **Form health** on `/admin` two weeks after the change, compared with the old form's numbers from 6a:

| Measure | Target |
|---|---|
| Visitors who press Join and succeed | ≥ 60 % of those who start |
| Typical time to Join | under 90 seconds |
| Blocked at the end (`not_found` share of lookups) | under 10 % |
| Top field error | not date of birth or WhatsApp |
| Thank-you extras saved | ≥ 30 % of new creators |
