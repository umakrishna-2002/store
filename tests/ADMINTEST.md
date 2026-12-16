This is for testing the Admin UI and Different API's response.
UI Scenarios'
The application is hosted on  "http://localhost:3000/demo"

1. Rules to follow while selecting the locators always go through the UI and APIs folders for the respective UI test suites scenarios. 
2. Explore the respective branfor selecting the locators or creating the test suites. for the hidden buttons instead of guessing. 

Test Scenarios:

Go to: "http://loca:3000/admin" and enter the admin credentials. 
Username: owner_owner
Password: Owner2026 

Check the  and unhappypath and Happy path for loging in, and check for UI response.
- Check for Langague after loginng in via happy path. 
- Check all the buttons avaliable. Check if they are clickble? 
- Now click on "Main Owner" button and check where it is heading to, and once went there checkall the click buttons are working by checking with    @C:\Users\DELL\Desktop\app\public\js folder for what actions and naviagtions those buttons leads to.  

- Also check the products tab in bottom is clickble, and AREAs tab aswell, able to remove by clciking and change in UI.     


-- 
Action UI scenarios:
- Adding orders add a sample order in the orders category, and click on action buttons "Packed", "Out for Delivery", "Delivered" , and check if they are moving into that categorey,  
- Admin able to ADD products, photo is exemption.    (Name in both language, Categorey, Price, Weight, Quantity ) and dispalying productafter the page is reloaded. use folder  "C:\Users\DELL\Desktop\app\public\js" for rerference of the locators and functions. 

- CHeck if logout button is working out and showing the main page.  



-------
API Scenarios:


---
API Reference — TABLE-1:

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


- go through the API responses for differequests like  Admin PIN and Customer PIN authentication and check if they are working as expected. 

- API response when new product is been added or delted.
- API response for Add region and deleting the region.
- API response when order is been moving through different stages.
- API response when Order is cancelled, 
- API responses and status code when change password and also when logogo thutu
ro gh the fostructure C:\Users\DELL\Desktop\app\api\admin and explore all the files and check the responses.