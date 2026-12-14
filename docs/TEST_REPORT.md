# Test report · 15 December 2026

> **සිංහල සාරාංශය:** සියලු පරීක්ෂණ මේ පරිගණකයේ, වෙනම test දත්ත ගබඩාවක කළා. සියල්ල සමත්. සැබෑ SMS, ඊමේල්, Zoom, PayHere සහ දුරකථන කැමරා තවම පරීක්ෂා කර නැහැ.

Everything ran on one Windows computer against a new PostgreSQL database that the runner creates and drops. No production data was used and no message left the computer.

| Check | Result |
|---|---|
| Type check, all packages | Pass |
| Lint, all packages | Pass |
| Unit tests | 147 passed (API 90, validation 28, worker 27, translations 2) |
| API suites, 28 files | 879 passed, 0 failed |
| Browser: manual attendance | 35 passed |
| Browser: institute visits | 14 passed |
| Browser: portals, 320 to 1920 px | 36 passed |
| Browser: public site, Sinhala and English | 673 passed |
| Website production build | Pass |

![Manual attendance with fictional students](screenshots/admin/manual-attendance.png)

## Failures found and fixed during the run

| Failure | Cause | Change |
|---|---|---|
| Saved message disappeared | Refreshing the session list reset the page | The page resets only when the class or session changes |
| Student missing from the manual register | Students added after the class ended were hidden, although the scanner accepted them | They are listed and can be marked; they are never marked absent automatically |
| `visits` and `website` suites could not sign in | On Windows all suites shared one address and one login limit | The runner signs a separate address for each suite; the limit is unchanged |
| Dashboard width at 320 and 768 px | Measured while the chart was still resizing | The test waits 400 ms |

## Live speed before this work (Lighthouse)

| Page | Device | Performance | Accessibility | LCP |
|---|---|---|---|---|
| /classes | Desktop | 98 | 97 | 1.0 s |
| /classes | Phone | 72 | not recorded | 4.1 s |
| /courses | Desktop | 56 | 96 | 6.9 s |
| /courses | Phone | 67 | not recorded | 26.7 s |

The home page could not be measured. There are no "after" figures: they must be measured on the live site after deployment.

## Not tested

- Delivery of a real SMS, email or push message.
- A real Zoom meeting or PayHere payment.
- Cameras and printed cards on real phones; the mobile app on a device.
- Anything in production or in a Vercel preview.

## Run it again

```
TEST_DATABASE_URL=postgresql://<user>:<password>@localhost:5433/skh_test
node scripts/test-e2e.mjs
node scripts/test-e2e.mjs --web manual visits portals site
```
