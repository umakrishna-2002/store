File to write all the test cases ran:
Phase 1: To ensure all the buttons and UI is well on the User or Home page and go to the 
                 1. Cart page
                 2. Seller Page
                 3. Delivery page

1. Language Toggle (EN | తెలుగు): Clicks #lang-toggle → verifies brand title & product names switch to Telugu (ప్రకృతి ఆర్గానిక్స్, కొర్రలు), then clicks again to switch back to English.  

2. Shop Grid, Weight Rate & Add to Cart: Verifies 6 product cards load → clicks 1kg weight pill on Foxtail Millet (rate updates to ₹120) → clicks + Add (button turns into 1 stepper and sticky bottom cart bar shows 1 item & ₹160).
3. Product Detail Modal: Clicks a product name → verifies the slide-up detail modal opens with the product title and full description → clicks ✕ to close it.

4. Sidebar Menu & Page Navigation: Clicks ☰ to open/close sidebar → navigates to My Orders / Track (guests are asked to log in + clicks 🏠 Home back to Shop) → navigates to Seller / Admin (enters the admin PIN, clicks Products & Areas tabs) → navigates to Delivery View.

(Since Phase 3/4 these run against the test server: tests/support/store-seed.js adds the sample catalogue through the real admin API before each test.)



Marketplace Phase 1 (Sri Sai Lakshmi Organic Store) — tests/marketplace-phase1.spec.js
Runs against tests/support/test-server.js (real /api handlers + in-memory fake Supabase, started automatically by playwright.config.js).

01. Welcome shows Sri Sai Lakshmi Organic Store + this month's slogan; auth sheet title in English and Telugu.
02. Slogan is correct for all 12 months (fixed browser clock), each 5 words or fewer.
03. Sign up rejects missing name, bad phone, weak password, missing role (server; owner role refused). Retailer is preselected in the browser.
04. Email optional; invalid email rejected; valid email stored lower-cased.
05. Password confirmation must match; no password or hash in API responses or the users table.
06. Duplicate phone (also typed as +91 98480 44444) rejected.
07. Retailer sign up → active account → Retailer home.
08. Shop Owner sign up → pending account + application → "Application submitted".
09. Pending Shop Owner: seller and shopping APIs return 403; forcing the seller screen returns to the pending page.
10. Main Owner bootstrap sign-in; temporary-password banner; change password; old password stops working.
11. Owner sees pending applications (name, phone, email, date), approves one, rejects one with a reason; reviewer + time + audit log recorded.
12. Approved Shop Owner → Shop Owner home; seller API 200.
13. Rejected Shop Owner → rejected status with reason + next step; seller API 403.
14. Phone + password sign in routes retailer → Retailer home, pending shop owner → status page.
15. Unknown phone and wrong password give the identical error; repeated failures → 429.
16. Forgot password → owner sees request + contact details (never a password) → issues one-time code → wrong code fails → right code resets → code cannot be reused → old password fails.
17. Owner APIs: 401 without/forged token, 403 for retailer and shop owner; retailer cannot open the owner screen.
18. Welcome, sign up and sign in on mobile (390px) and desktop (1440px) — no horizontal scroll.
+  Reduced motion turns off welcome animations; background is inert; keyboard can open Sign In.
+  "Explore about the company" opens about.html (shop name, farmers-with-cow image, slogan, Telugu, Back).
+  Header shows the full shop name, centered, after sign in.
+  Setup problems (no .env keys, database unreachable, tables missing) give plain-language errors (503) instead of "Something went wrong".
+  Direct links /#shop, /#admin, /#delivery open those screens; unknown links show the welcome screen.
+  `npm run dev` without Supabase keys starts demo mode: /demo links sign in as every account type and land on the right screen; sign-up works.

Connected store (Phase 3/4) — tests/store-connected.spec.js
Every screen talks to /api; each test checks what was saved in the database afterwards.

1. Store shows the database catalogue; a product added by the seller appears after reload; a failed load shows the reason + Try again; an empty store says so (no made-up products).
2. Retailer places a COD order: name/phone prefilled, server prices (2 × ₹120 + ₹40 = ₹280), order + items saved, stock 20 → 18, order listed in My Orders.
3. Stock ran out while shopping: checkout shows "Only 1 pack(s) left…", trims the cart, no order saved.
4. GPay/PhonePe without Razorpay keys: plain message, nothing ordered, cart kept.
5. Customer cancels a placed order: status cancelled, stock restored; out-for-delivery orders have no Cancel; Track by order code; Reorder refills the cart.
6. Saved products (heart) and profile (name, area, address) are stored on the account and come back after reload; checkout is prefilled from the profile.
7. Seller / Admin: wrong PIN refused; KPIs; Mark Packed → Out for Delivery saved; price/stock edit, In Stock switch, add product, delete product, add/remove area saved; shop shows the changes; Lock forgets the PIN.
8. Delivery partner: wrong PIN refused; cash to collect ₹595; Mark Delivered → delivered + COD paid.
9. Shop, checkout, orders, profile, admin and delivery fit a 360px phone (no sideways scroll).
10. Cart bar only on customer screens; cart survives reload; logging out empties it.
