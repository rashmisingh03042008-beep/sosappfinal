# Kavach — 3-Minute Live Demo Walkthrough

Use this script to demonstrate all core and differentiating features cleanly in 3 minutes.

## Pre-Demo Setup (30 seconds before)
1. Terminal 1: `cd api && npm run seed && npm run dev`
2. Terminal 2: `cd web && npm run dev`
3. Open `http://localhost:5173` in a mobile-sized browser window (or DevTools device mode), and keep a second browser window/tab ready to act as the Trusted Contact's phone.
4. Click **"Continue as Demo User (Ananya Sharma)"**.

---

## Minute 1: Calm UX, Discretion & Basic SOS (0:00 – 1:00)
1. **Show Home Screen**: Point out the lower-half thumb-reachable SOS button, always-visible `112 / 1091 / 181` quick-dial buttons, and calm typography without clutter.
2. **Show Trusted Contacts (`/contacts`)**: Show the 3 seeded `+91` contacts with priority ordering and India phone validation.
3. **Trigger SOS**: On Home, **press and hold the SOS button for 1.5 seconds** until the progress ring fills.
   - Show the **5-second cancel window** (`Cancel SOS` / `Send Now`). Let it fire (or tap `Send Now`).
   - Show the **Active Session** screen: SMS dispatch records (`Meera Sharma`, `Priya Nair`, `Rohan Verma`), client-side SMS/WhatsApp fallback buttons, and the optional **Record** encrypted audio evidence button.
4. Tap **"I am safe — End Session"** to return to Ready state.

---

## Minute 2: Headline Differentiator — Safe Walk Auto-Trigger & Second-Device Tracking (1:00 – 2:15)
1. Go to **Walk** (`/safewalk`) and select **15 sec (Demo)** (represents "I'll be home in 25 minutes" compressed for live judging). Enter destination `"Indiranagar Metro to Hostel"` and tap **Start Safe Walk**.
2. On the Active Session screen, click **Open Viewer** (or copy `/track/:token`) and open it in the **second browser window** (no login required!).
3. Leave the user screen untouched so the 15-second timer expires:
   - The 60-second pre-expiry warning triggers immediately on the user device (visual alert + vibration).
   - At 0s, the backend's EventBridge Scheduler simulator fires **even if the user didn't act**, flipping status to `Safe Walk Overdue — Contacts Alerted` and dispatching emergency SMS (`http://localhost:4000/mock-sms-outbox`).
   - Watch the **second device** (`/track/:token`) auto-refresh within 5 seconds showing the overdue alert, live map pin, battery %, and last GPS timestamp.
4. On the user device, tap **"I am safe — End Session"** -> watch the **second device** automatically switch to the green **"Marked Safe"** confirmation state.

---

## Minute 3: Nearby Help, Community Safety Layer & Discreet Mode (2:15 – 3:00)
1. Open **Map** (`/map`):
   - **Nearby Help**: Show nearest police stations & hospitals with distances and one-tap Google Maps navigation.
   - **Community Layer**: Click **Demo Area (Bengaluru)** to view the seeded time-aware heat circles (30-day decay, minimum 2-report moderation threshold). Tap **Report Spot** to demonstrate submitting a report.
2. Tap **Fake Call** in the top header -> set Caller `"Dad"`, Delay `"Now"`, tap **Ring Now** to show the realistic full-screen incoming call with synthesized ringtone. End the call.
3. Open **More** (`/settings`) -> set Disguise Mode to **Calculator** (PIN `2580`), save, and tap **Test Disguise Screen Now**. Type `2580=` on the working calculator to unlock Kavach.
