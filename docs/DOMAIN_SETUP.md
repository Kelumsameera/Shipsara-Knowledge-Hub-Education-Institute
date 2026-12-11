# sipsara.com domain එක සම්බන්ධ කිරීම (Vercel + LankaHost)

මෙම මාර්ගෝපදේශය `sipsara.com` domain එක Sipsara Knowledge Hub වෙබ් අඩවියට සම්බන්ධ කරන ආකාරය පියවරෙන් පියවර පැහැදිලි කරයි.
DNS, Vercel සහ backend (Render) සැකසුම් සියල්ල මෙහි ඇතුළත් වේ.

> **සටහන:** පහත IP ලිපින සහ CNAME අගයන් Vercel විසින් මෙම project එකට ලබා දුන් ඒවාය (2026-12-11).
> වෙනස් කිරීමට පෙර `vercel domains verify sipsara.com` මගින් නැවත තහවුරු කරගන්න.

---

## 1. පද්ධතිය ක්‍රියා කරන ආකාරය

| කොටස | සේවාව | දැනට ඇති ලිපිනය |
|---|---|---|
| Public site සහ portals (Next.js, `apps/web`) | Vercel, project `sipsara-knowledge-hub` | `https://sipsara-knowledge-hub.vercel.app` |
| API සහ worker (`apps/api`, `apps/worker`) | Render | Vercel හරහා `/api/v1/*` ලෙස proxy වේ (`apps/web/next.config.*` rewrites) |
| Domain ලියාපදිංචිය | LankaHost | `sipsara.com` |

පරිශීලකයින් භාවිත කරන්නේ web ලිපිනය පමණි. API ඉල්ලීම් Vercel හරහා Render වෙත යන නිසා **DNS සැකසිය යුත්තේ Vercel සඳහා පමණි**.

---

## 2. දැනට ඇති තත්ත්වය

- [x] `sipsara.com` සහ `www.sipsara.com` Vercel project එකට එක් කර ඇත.
- [x] Vercel අනුව domain අයිතිය තහවුරුයි (`verified: true`).
- [ ] DNS සකසා නැත. Vercel එය `misconfigured` ලෙස පෙන්වයි.
- [ ] SSL certificate සෑදී නැත. DNS සැකසූ පසු Vercel එය ස්වයංක්‍රීයව සාදයි.

2026-12-11 දින පරීක්ෂා කළ විට:
- Domain එක 2026-12-10 දින LankaHost හරහා ලියාපදිංචි කර ඇති අතර එය සක්‍රීයයි (කල් ඉකුත් වන්නේ 2027-12-10).
- Nameservers: `dns70.lankahost.net`, `dns71.lankahost.net`, `dns72.lankahost.net`.
- එම nameservers මෙම domain එක සඳහා පිළිතුරු නොදෙයි ("Server failed"). එනම් LankaHost හි DNS zone එකක් තවම සාදා නැත.

---

## 3. ක්‍රමය තෝරා ගැනීම

පහත ක්‍රම **දෙකෙන් එකක් පමණක්** කරන්න.

| | ක්‍රමය A: DNS records | ක්‍රමය B: Vercel nameservers |
|---|---|---|
| DNS කළමනාකරණය | LankaHost හි රැඳේ | Vercel වෙත යයි |
| `info@sipsara.com` වැනි email | දැනට තිබෙන ආකාරයෙන්ම පවතී | Email records (MX, SPF, DKIM) Vercel හි නැවත එක් කළ යුතුය |
| සුදුසු වන්නේ | Domain එකෙන් email භාවිත කරන්නේ නම් හෝ කරන්නට අදහස් කරන්නේ නම් | Email නැති නම්, හෝ LankaHost හි DNS zone එකක් සෑදිය නොහැකි නම් |

**නිර්දේශය:** Domain එකෙන් email භාවිත කරනවා නම් **ක්‍රමය A**. නැත්නම් **ක්‍රමය B** සරලයි.

---

## 4. ක්‍රමය A: LankaHost හි DNS records එක් කිරීම

1. LankaHost client area එකට ලොග් වන්න.
2. **Domains** යටතේ `sipsara.com` තෝරන්න.
3. Nameservers LankaHost DNS වෙත යොමු වී ඇති බව තහවුරු කරන්න (`dns70/71/72.lankahost.net`, හෝ LankaHost නිර්දේශ කරන nameservers).
4. **DNS Management** (හෝ **DNS Zone Editor**) විවෘත කරන්න. Zone එකක් නැත්නම් පළමුව එය සාදන්න.
5. `@` සඳහා දැනට ඇති **A** හෝ **AAAA** records සහ `www` සඳහා ඇති **A** හෝ **CNAME** records ඉවත් කරන්න. (LankaHost හි default parking records මෙහි ඇතුළත් විය හැක.)
6. පහත records එක් කරන්න:

   | Type | Name / Host | Value / Points to | TTL |
   |---|---|---|---|
   | A | `@` (හෝ හිස්ව / `sipsara.com`) | `216.198.79.1` | 3600 |
   | A | `@` | `64.29.17.1` | 3600 |
   | CNAME | `www` | `1ab0ecc1db318466.vercel-dns-017.com.` | 3600 |

7. Save කරන්න.

**MX, TXT (SPF/DKIM) වැනි email records වෙනස් නොකරන්න.**

> ඇතැම් පාලක පැනලවල CNAME අගය අවසානයේ ඇති `.` ලකුණ ස්වයංක්‍රීයව එක් කරයි. Save කිරීමට `.` ලකුණ ඉවත් කිරීමට සිදු වුවහොත් එය ගැටලුවක් නොවේ.

---

## 5. ක්‍රමය B: Nameservers Vercel වෙත වෙනස් කිරීම

1. LankaHost client area → **Domains** → `sipsara.com` → **Nameservers** වෙත යන්න.
2. **Use custom nameservers** තෝරා පහත ඒවා ඇතුළත් කරන්න:
   - `ns1.vercel-dns.com`
   - `ns2.vercel-dns.com`
3. පැරණි `lankahost.net` nameservers ඉවත් කර save කරන්න.

ඉන්පසු Vercel විසින් apex සහ `www` records ස්වයංක්‍රීයව සකසයි.
Domain එකෙන් email භාවිත කරන්නේ නම්, Vercel dashboard → **Domains** → `sipsara.com` → **DNS Records** වෙත ගොස් email සපයන්නාගේ MX සහ TXT records නැවත එක් කරන්න.

---

## 6. DNS ක්‍රියාත්මක දැයි පරීක්ෂා කිරීම

DNS යාවත්කාලීන වීමට සාමාන්‍යයෙන් මිනිත්තු කිහිපයක් ගත වේ. Nameservers වෙනස් කළහොත් පැය 24–48ක් පමණ ගත විය හැක.

PowerShell:

```powershell
nslookup sipsara.com 8.8.8.8
```

```powershell
nslookup www.sipsara.com 8.8.8.8
```

```powershell
nslookup -type=NS sipsara.com 8.8.8.8
```

අපේක්ෂිත ප්‍රතිඵල:
- `sipsara.com` → `216.198.79.1` සහ `64.29.17.1`
- `www.sipsara.com` → `...vercel-dns-017.com` (CNAME)
- ක්‍රමය B නම් NS → `ns1.vercel-dns.com`, `ns2.vercel-dns.com`

Vercel CLI (`apps/web` ෆෝල්ඩරයේ සිට, Vercel වෙත ලොග් වී):

```powershell
vercel domains verify sipsara.com
```

```powershell
vercel domains verify www.sipsara.com
```

`"misconfigured": false` ලෙස පෙන්වූ විට DNS නිවැරදියි. SSL certificate එක සෑදීමට තවත් මිනිත්තු කිහිපයක් ගත විය හැක.

අවසානයේ browser එකෙන් `https://sipsara.com` විවෘත කර, padlock සලකුණ සහ වෙබ් අඩවිය නිවැරදිව පෙනෙන බව තහවුරු කරන්න.

---

## 7. ප්‍රධාන ලිපිනය සහ www redirect

Vercel dashboard → project `sipsara-knowledge-hub` → **Settings → Domains**:

1. `sipsara.com` ප්‍රධාන (primary) domain ලෙස තබන්න.
2. `www.sipsara.com` සඳහා **Edit** → **Redirect to** `sipsara.com` (**308 Permanent**) තෝරන්න.

මෙසේ කළ විට සෑම පරිශීලකයෙක්ම එකම ලිපිනයට යොමු වේ. Login cookies සහ SEO ද නිවැරදිව ක්‍රියා කරයි.

---

## 8. DNS ක්‍රියාත්මක වූ පසු යෙදුම් සැකසුම් යාවත්කාලීන කිරීම

DNS ක්‍රියාත්මක වන තුරු මෙම පියවර **කල් තබන්න**. කලින් වෙනස් කළහොත් දැනට ක්‍රියා කරන `vercel.app` ලිපිනයෙන් login අසාර්ථක විය හැක.

### 8.1 Render (API සහ worker) environment variables

Render dashboard → API service සහ worker service දෙකෙහිම → **Environment**:

| Variable | නව අගය | භාවිතය |
|---|---|---|
| `WEB_ORIGIN` | `https://sipsara.com,https://www.sipsara.com,https://sipsara-knowledge-hub.vercel.app` | API CORS (`apps/api/src/main.ts`) සහ ගෙවීම් return links. කොමාවෙන් වෙන් කළ ලැයිස්තුවකි; **පළමු අගය** links සඳහා භාවිත වේ. |
| `PUBLIC_WEB_URL` | `https://sipsara.com` | Email, SMS සහ notification වල ඇති links (`apps/worker/src/handlers.ts`, `adapters.ts`) |
| `API_PUBLIC_URL` | `https://sipsara.com` | API හි public ලිපිනය (Vercel හරහා `/api/v1`) |

Save කළ පසු services දෙකම නැවත deploy කරන්න (**Manual Deploy → Deploy latest commit**).

`vercel.app` ලිපිනය `WEB_ORIGIN` හි තබා ගැනීමෙන්, නව domain එක ස්ථාවර වන තුරු පැරණි ලිපිනයද ක්‍රියාත්මකව පවතී.

### 8.2 Vercel environment variables

Vercel → **Settings → Environment Variables** හි site ලිපිනය දරන variable එකක් (උදා: `NEXT_PUBLIC_SITE_URL`) ඇත්නම් එය `https://sipsara.com` ලෙස යාවත්කාලීන කර **Redeploy** කරන්න.

### 8.3 බාහිර සේවා

| සේවාව | කළ යුත්ත |
|---|---|
| PayHere | Merchant portal හි `sipsara.com` domain එක අනුමත කරන්න. `PAYHERE_NOTIFY_URL` = `https://sipsara.com/api/v1/payments/payhere/notify` (`docs/DEPLOYMENT.md` බලන්න). |
| Zoom | App හි redirect/allow-list URL තිබේ නම් `https://sipsara.com` එක් කරන්න. |
| Email යැවීම (SMTP / relay) | `noreply@sipsara.com` වැනි ලිපිනයකින් යවන්නේ නම්, email සපයන්නා දෙන SPF, DKIM සහ DMARC records DNS වෙත එක් කරන්න. |
| Google Search Console / Analytics | නව domain එක එක් කර තහවුරු කරන්න (TXT record). |

### 8.4 අවසාන පරීක්ෂාව

- [ ] `https://sipsara.com` විවෘත වන අතර padlock සලකුණ පෙනේ.
- [ ] `https://www.sipsara.com` → `https://sipsara.com` වෙත redirect වේ.
- [ ] Login සහ logout ක්‍රියා කරයි (admin, teacher, parent, student).
- [ ] Browser console හි CORS දෝෂ නැත.
- [ ] Password reset email එකේ link එක `https://sipsara.com/...` වෙත යයි.
- [ ] PayHere පරීක්ෂණ ගෙවීමක් සාර්ථකව return වී notify ලැබේ.
- [ ] `https://sipsara.com/api/v1/health/live` OK ලෙස පිළිතුරු දෙයි.

---

## 9. ගැටලු විසඳීම

| ලක්ෂණය | හේතුව සහ විසඳුම |
|---|---|
| `nslookup` → "Server failed" | Nameservers zone එකක් නොමැතිව සකසා ඇත. LankaHost හි DNS zone එක සාදන්න (ක්‍රමය A), නැත්නම් ක්‍රමය B භාවිත කරන්න. |
| `nslookup` → පැරණි IP එකක් | පැරණි A record ඉවත් කර නැත, නැත්නම් cache එක තවම යාවත්කාලීන වී නැත. Record ඉවත් කර TTL කාලය ගත වන තුරු රැඳී සිටින්න. |
| Vercel → "Invalid Configuration" | Records මෙහි සඳහන් අගයන්ට හරියටම ගැළපේදැයි බලන්න. `vercel domains verify sipsara.com` මගින් නිවැරදි අගයන් ලබා ගන්න. |
| "Your connection is not private" | SSL තවම සෑදෙමින් පවතී. DNS නිවැරදි වූ පසු මිනිත්තු 5–30ක් රැඳී සිටින්න. |
| සයිට් එක විවෘත වන නමුත් login අසාර්ථකයි | 8.1 කොටසේ `WEB_ORIGIN` තුළ නව domain එක නැත, නැත්නම් API නැවත deploy කර නැත. |
| Email ලැබීම නැවතුණි | ක්‍රමය B භාවිත කර MX records Vercel වෙත එක් කර නැත. ඒවා Vercel DNS හි එක් කරන්න. |
| `vercel` command → 2FA ඉල්ලීම | Vercel ගිණුමේ two-factor authentication සක්‍රීය කරන්න: https://vercel.com/account/settings/authentication |

---

## 10. භාවිත කළ CLI commands

```powershell
vercel domains add sipsara.com sipsara-knowledge-hub
```

```powershell
vercel domains add www.sipsara.com sipsara-knowledge-hub
```

```powershell
vercel domains inspect sipsara.com
```

Domain එක ඉවත් කිරීමට අවශ්‍ය වුවහොත් (ප්‍රවේශමෙන්):

```powershell
vercel domains rm www.sipsara.com
```
