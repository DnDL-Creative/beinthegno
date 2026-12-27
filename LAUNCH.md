# intheGno — Launch Checklist

Everything you need to do to take beinthegno.com live. The code is done and
wired; these are the external accounts/keys and the one-time SQL paste.

> ⚠️ **START HERE:** The whole shop is database-driven. **Until you run the SQL
> in step 1, every collection and product page will 404** (apparel, copper,
> anti-emf, orgone, meditations) and the meditations menu won't appear — because
> the tables don't exist yet and there's no data to render. This is the #1 thing
> to do. The home, blog, and legal pages work without it; the shop does not.

---

## 1. Paste this SQL (one time, ~30 seconds)

Supabase dashboard → SQL Editor → New query → paste the **entire** contents of
[`sql/itg_commerce.sql`](sql/itg_commerce.sql) → Run.

It creates every commerce table (collections, products, product files,
orders, order items, admins, newsletter subscribers), all RLS security
policies, and seeds the five product lines (apparel, copper, anti-emf,
orgone, **meditations**) plus the starter products — using your existing
page copy, so the site looks the same, just database-driven.

**Verify it worked** — run these in the SQL Editor afterward:
```sql
select slug, published from itg_collections order by sort_order;   -- 5 rows
select handle, product_type, status from itg_products;             -- 5 rows
select email from itg_admins;                                      -- your email
```

If `itg_admins` is **empty**: it means your auth user didn't exist yet.
Go to `/login`, sign in once with **admin@dndlcreative.com** (set a password
in Supabase → Authentication → Users first if you haven't), then re-run just
this block from the bottom of the SQL file:
```sql
insert into public.itg_admins (user_id, email)
select id, email from auth.users where email = 'admin@dndlcreative.com'
on conflict (user_id) do nothing;
```

> The blog table (`itg_posts`) already exists from before — the migration
> only tightens its write policy, it won't touch your posts.

---

## 2. Keys to get — paste into `.env.local` AND Vercel

Already filled in for you (don't touch): Supabase, Cloudflare R2, site URL.

Copy this block; fill the right side as you get each one. Anything left
blank simply stays dormant — the site runs fine, those features just show
"coming soon" until the key exists.

```env
# ── STRIPE (ALL checkout — digital + physical; free account, no monthly) ──
# dashboard.stripe.com → Developers → API keys (use the secret key)
STRIPE_SECRET_KEY=
# Developers → Webhooks → add endpoint
#   https://www.beinthegno.com/api/webhooks/stripe
#   Tick these five events:
#     checkout.session.completed                 (someone paid)
#     checkout.session.async_payment_succeeded   (a bank payment cleared later)
#     charge.refunded                            (closes the order's page and downloads)
#     charge.dispute.created                     (closes them too)
#     charge.dispute.closed                      (reopens them if we win)
#   Keep the www: without it the address redirects, and Stripe counts that
#   as a failed delivery. Payload format: Snapshot (the code can't read Thin).
STRIPE_WEBHOOK_SECRET=

# ── BREVO (newsletter + order emails) ──
# the API key, then the number of the list new signups should join
BREVO_API_KEY=
BREVO_LIST_ID=
# The sender, on a domain authenticated in Brevo: intheGno <dm@beinthegno.com>
# WITHOUT THIS AND THE API KEY NO ORDER EMAIL GOES OUT: buyers get no download
# link by email, and nobody is told about a shirt to print. /admin shows
# "order emails" as live once both are set.
EMAIL_FROM=

# ── PRINTIFY (apparel print-on-demand — OPTIONAL) ──
# Physical orders work without this: Stripe collects payment + shipping
# address, and every paid order is emailed to dm@beinthegno.com with the
# size, color, address and a link to the payment, so you can place the
# print order yourself. Leave these blank until Printify's item numbers are
# saved on the products (§3).
# printify.com → Settings → Connections → API → generate token + shop id.
PRINTIFY_API_TOKEN=
PRINTIFY_SHOP_ID=
```

No Shopify anywhere — Stripe is the only checkout, for both digital
downloads and physical goods.

After editing `.env.local`, restart `npm run dev`. For production, add the
same vars in **Vercel → project `gnothyself` → Settings → Environment
Variables**, then redeploy.

---

## 3. Per-service setup (the non-key parts)

### Stripe (EVERYTHING — digital + physical)
1. Create a free Stripe account, grab the secret key (§2). No monthly fee.
2. Add the webhook endpoint (§2). (Dev works without it — the success page
   self-confirms the payment — but production should have the webhook.)
   Refunds and disputes reach the shop ONLY through the webhook.
3. Stripe → Settings → Customer emails → turn on "Successful payments", so
   the buyer also gets Stripe's own receipt.
4. Stripe → Settings → Personal details → Communication preferences → turn on
   the email for successful payments, so Stripe tells YOU about every sale
   too. This is the backup: the shop's own order email is sent once, and if
   Brevo turns it down it is not sent again. The order is still in Stripe.
5. **Books: keep the badge on "coming soon" until every file is up.** One
   uploaded file is enough to put a book on sale, so a buyer could pay for an
   ebook, an audiobook and three sessions and get one PDF.
   `sql/2026-12-26_books_coming_soon.sql` sets the badge on all four at once.
   When a book is complete, type its old badge back in:
   The Sovereign Trilogy "best value", GLP-Run "start here", The Sovereign
   Architect "the capstone", Controlled Chaos (none).
6. Once `STRIPE_SECRET_KEY` is set, every active product becomes buyable,
   except anything whose badge says "coming soon". Checkout refuses those, so
   clear the badge in `/admin/products` to put one on sale:
   - **Digital** (courses/scripts): in `/admin/products` → **Files** →
     upload the audio (mp3/m4a) as a "paid deliverable" + the companion text;
     optionally a 30-sec "free preview". A digital product needs ≥1 file to
     be buyable. Delivery is automatic via the tokenized download page.
   - **Physical** (apparel, copper, orgone): they check out through the same
     Stripe cart; shipping address is collected at checkout.

### Printify (apparel fulfillment — optional)
1. **Manual to start (no key):** when a physical order is paid, dm@beinthegno.com
   gets an email with the items, size, color, address and a link to the payment
   in Stripe, and you create the print order in the Printify dashboard yourself.
   Fine at low volume.
2. **Automating it is not finished.** The two Printify keys alone change
   nothing: an order only goes over by itself when every size and color in it
   has its own Printify item number saved on the product, and there is no
   screen for typing those in yet. Until then the email says to place it by
   hand. The call itself also needs a test order against a real Printify shop
   (`src/lib/printify.ts`).

### Cloudflare R2 (pictures: done. Paid files: one step left)
The omni R2 key shared across your DnDL repos is already in `.env.local`,
public bucket `inthegno` exists, and files serve from `media.beinthegno.com`
(house convention: `R2_PUBLIC_BUCKET` + `R2_PUBLIC_DOMAIN`, matching
cinesonic/danielnotdaylewis). Image and file uploads work the moment you log
into `/admin`.

**Do this before the first paid file goes up.** Until then a paid file lands
in the public `inthegno` bucket, and every buyer's download link shows a path
that works forever on media.beinthegno.com, with no order needed. The admin
dashboard shows "private storage (paid files)" as live once this is done.

1. Cloudflare dashboard → R2 object storage → **Create bucket**. Name it
   `inthegno-private`. Buckets start out private, so don't add a custom domain
   or turn on public access.
2. Open that bucket → **Settings** → **CORS Policy** → **Add CORS policy** →
   **JSON** tab → paste this → **Save**. Without it every paid upload fails,
   because the admin page sends files straight to storage:
   ```json
   [
     {
       "AllowedOrigins": ["https://www.beinthegno.com"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["Content-Type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
3. R2 object storage → **Overview** → **Manage** next to **API Tokens**. The
   token this site uses is limited to certain buckets, so add
   `inthegno-private` to its list with Object Read & Write. Don't roll the
   token: that changes its secret for every site that shares it.
4. Vercel → project `gnothyself` → Settings → Environment Variables → add
   `R2_PRIVATE_BUCKET` = `inthegno-private` for Production, then redeploy.
5. Upload one paid file in the admin and download it once from a test order.

Nothing breaks on either side of the switch. New paid files go to the private
bucket, and anything uploaded earlier keeps downloading from the public one.
Those early files stay public until you delete and re-upload them in the admin.

### Brevo (newsletter)
1. Add the API key and the list number (§2).
2. Signups already save to Supabase (`itg_subscribers`) even before the key
   exists. The key just adds them to the Brevo list too.
3. Order emails (one to you and one to the buyer, per order) go through
   Brevo as well and also need `EMAIL_FROM`. The free plan stops at 300 emails
   a day across everything.

---

## 4. Daily use — adding any product (the whole point)

1. `/admin/products` → **new product**.
2. Pick a **product type** (physical / digital / …) and a **collection**
   (= which nav menu it lives under). Upload an **image**. Save.
3. It instantly routes to `beinthegno.com/{collection}/{handle}` and appears
   in that collection's page + nav. Once `STRIPE_SECRET_KEY` is set it's
   buyable — physical ships via Stripe checkout + Printify; digital needs its
   files uploaded first.

Need a brand-new product line / nav menu? `/admin/collections` → **new
collection**. Publishing it adds the nav link and its landing page — zero code.

---

## 5. What's already done (no action needed)

- Custom headless CMS at `/admin` (login-gated to intheGno admins).
- Dynamic storefront: collection pages + product pages, fully DB-driven.
- One Stripe cart + checkout for everything — digital + physical (dormant until keys).
- Digital delivery → tokenized 30-day download links; physical → Printify (manual until its key).
- R2 file storage/delivery (live now — uploads work the moment you log in).
- Newsletter signup (saves to DB now; joins the Brevo list once its key is added).
- Cookie consent, privacy/terms/shipping (incl. wellness disclaimer for
  meditations), robots.txt, sitemap.xml, branded 404.
