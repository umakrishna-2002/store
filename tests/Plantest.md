This file is for testing the UI and API using different scenarios. 

The application is hosted on  "http://localhost:3000/demo"

1. Rules to follow while selecting the locators always go through the UI and APIs folders for the respective UI test suites scenarios. 
2. Explore the respective branfor selecting the locators or creating the test suites. for the hidden buttons instead of guessing. 
 

 Test Scenarios Go t:
 -o  http://localhost:3000/demo and signup with respective creds with different scenarios, happy path and unhappy path (short password, missmatched password at confirm password, insuffidcent amount of integres for mobile number,  )  

 for happy path check which screen is showing after getting in,  for unhappy paths it should show the messages on top to enter valid things.   

 After entering into via happy path try to Add some items of different prices and weights, and check if whether it is showing the banner of items with "View Cart"   and try to place the order.

 - Check the search bar, by entering few alphabets and check it is sorting out,  check the language 

 - After placing orders, check it is showing the recent orders showing under order Agian category, by going to that dashboard.     




 ---------------
 API Scenarios

 TABLE-1:

| API Endpoint | Method(s) | Action / Purpose | File Located | Status Codes |
| :--- | :--- | :--- | :--- | :--- |
| `/api/products` | `GET` | List products & sorted variants (hides prices for guests; supports `category`, `q`) | `api/products.js` | `200`, `405`, `500` |
| `/api/areas` | `GET` | List active delivery areas (`is_active = true`) | `api/areas.js` | `200`, `405`, `500` |
| `/api/auth` | `POST` | `signup`, `login`, `owner_login`, `forgot_password`, `reset_password`, `refresh` | `api/auth.js` | `200`, `201`, `400`, `401`, `403`, `405`, `409`, `429` |
| `/api/account/me` | `GET` | Return current user profile, role & `route` | `api/account/[...slug].js` | `200`, `401` |
| `/api/account/retailer` | `GET` | Active retailer home guard | `api/account/[...slug].js` | `200`, `401`, `403` |
| `/api/account/seller` | `GET` | Approved shop owner home guard | `api/account/[...slug].js` | `200`, `401`, `403` |
| `/api/account/change-password` | `POST` | Change logged-in user's password | `api/account/[...slug].js` | `200`, `400`, `401` |
| `/api/account/owner/*` | `GET`, `POST`, `PATCH` | Main Owner dashboard: `summary`, `applications`, `users`, `reset-requests`, issue reset `code` | `api/account/[...slug].js` | `200`, `400`, `401`, `403`, `404` |
| `/api/profile` | `GET`, `PUT` | Read or update customer profile (`name`, `email`, `area_id`, `address`, `preferred_lang`) | `api/profile.js` | `200`, `400`, `401`, `404`, `405` |
| `/api/wishlist` | `GET`, `POST`, `DELETE` | List, add, or remove saved wishlist products | `api/wishlist.js` | `200`, `201`, `400`, `401`, `405` |
| `/api/orders` | `GET` | List logged-in customer's own orders + nested items | `api/orders/index.js` | `200`, `401`, `405`, `500` |
| `/api/orders/create` | `POST` | Validate cart/stock, compute server subtotal + delivery fee (`₹40` / free `>= ₹500`), create order & deduct stock | `api/orders/create.js` | `201`, `400`, `401`, `405`, `409`, `500` |
| `/api/orders/cancel` | `POST` | Cancel own `placed` order & restore variant stock | `api/orders/cancel.js` | `200`, `400`, `401`, `404`, `405`, `409` |
| `/api/payments/verify` | `POST` | Verify Razorpay UPI HMAC SHA-256 signature & mark `payment_status = 'paid'` | `api/payments/verify.js` | `200`, `400`, `401`, `404`, `405`, `409`, `500` |
| `/api/admin/orders` & `/[id]` | `GET`, `PATCH` | List all orders + KPIs; update status & assign delivery agent (Admin PIN) | `api/admin/[...slug].js` | `200`, `400`, `401`, `404`, `409` |
| `/api/admin/products` & `/[id]` | `POST`, `PATCH`, `DELETE` | Create, edit (price/stock/image), or delete products (Admin PIN) | `api/admin/[...slug].js` | `200`, `201`, `400`, `401`, `404` |
| `/api/admin/areas` & `/[id]` | `POST`, `DELETE` | Add or remove delivery areas (Admin PIN) | `api/admin/[...slug].js` | `200`, `201`, `400`, `401`, `404` |
| `/api/admin/revenue` | `GET` | Query `product_revenue_view` report (Admin PIN) | `api/admin/[...slug].js` | `200`, `401`, `500` |
| `/api/delivery/orders` | `GET` | List `out_for_delivery` & `delivered` orders with COD totals (Delivery PIN) | `api/delivery/[...slug].js` | `200`, `401`, `500` |
| `/api/delivery/orders/[id]/deliver` | `PATCH` | Mark order `delivered` & flip COD `payment_status` to `paid` (Delivery PIN) | `api/delivery/[...slug].js` | `200`, `400`, `401`, `404`, `409` |


use this table everytime for testing the API's scenario's for the file paths of APIs for further actions whenever required while designing API test suites. 

- Can you check the signup path happy and uhappy path API response and  Order creation api response for me

- ADD products of different gories and in different prices and weights to test the cart and order creation for the user, then checkout  API responses for Order creation 

- Check the API response of the whilist by adding products in whilist bycking the heart icon for the items and removing items from whilist.
-  also check the API response for Logout.   


