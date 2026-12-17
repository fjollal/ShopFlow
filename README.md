# ShopFlow

ShopFlow is a full-stack e-commerce platform. This initial scaffold includes a
React/Vite frontend, a FastAPI backend, and SQLAlchemy database models.

## Requirements

- Node.js 20.19+ or 22.12+
- Python 3.10+
- PostgreSQL 16

## Run locally

1. Install and start PostgreSQL, then create the application role and database
   (run these commands in PowerShell where `psql` is available):

   ```powershell
   psql -U postgres -c "CREATE USER shopflow WITH PASSWORD 'shopflow_dev';"
   psql -U postgres -c "CREATE DATABASE shopflow OWNER shopflow;"
   ```

2. Configure and run the backend. The example database URL assumes PostgreSQL
   is listening on `localhost:5432`:

   ```powershell
   Copy-Item .env.example .env
   py -c "import secrets; print(secrets.token_urlsafe(32))"
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r backend\requirements-dev.txt
   uvicorn app.main:app --app-dir backend --reload
   ```

   Paste the generated value into `JWT_SECRET_KEY` in `.env` before starting
   the API. Account registration always creates a customer; to provision an
   administrator, register its account first, then promote that account using
   PostgreSQL:

   ```powershell
   psql -U postgres -d shopflow -c "UPDATE users SET role = 'admin' WHERE email = 'admin@example.com';"
   ```

   The API is available at `http://localhost:8000`; interactive API docs are at
   `http://localhost:8000/docs`. On startup, SQLAlchemy creates the schema and
   tables if they do not already exist. The `/health` endpoint checks the
   database connection. Local CORS allows Vite on ports 5173 and 5174 by
   default; set `CORS_ORIGINS` to a comma-separated list of trusted frontend
   origins if your development server uses another port.

3. In a separate terminal, run the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open the Vite URL printed in the terminal (normally
   `http://localhost:5173`).

   The storefront uses `http://localhost:8000` as its API by default. To use
   another backend URL, set `VITE_API_BASE_URL` in the frontend environment
   before starting Vite.

## Day 2 API

- `POST /auth/register`: create a customer account (email and password of at
  least 12 characters and no more than 72 UTF-8 bytes). Registration does not
  accept a role.
- `POST /auth/login`: submit `username` (email) and `password` as form data to
  receive a short-lived JWT access token.
- `GET /auth/me`: return the signed-in user's account and role.
- `GET /products`: list active products; optional `name`, `category_id`,
  `min_price`, and `max_price` query parameters can be combined.
- `GET /products/{product_id}`: read an active product.
- `POST`, `PATCH`, and `DELETE /products[/{product_id}]`: administrator only.
- `GET /categories` and `GET /categories/{category_id}`: list/read categories.
- `POST`, `PATCH`, and `DELETE /categories[/{category_id}]`: administrator
  only.
- `POST /orders`: place an order with `{"items":[{"product_id":1,"quantity":2}]}`
  (authenticated customers). The API checks availability and stock, locks
  selected products during placement, decrements inventory atomically, and
  saves each item's name and price at purchase time. Insufficient stock or an
  unavailable product returns `409` without creating an order or changing
  inventory.
- `GET /orders` and `GET /orders/{order_id}`: view the signed-in customer's
  order history; administrators can view every order.
- `PATCH /orders/{order_id}/status`: administrator only; accepts `pending`,
  `processing`, `shipped`, or `delivered`.
- `GET /admin/dashboard`: administrator-only store totals and monthly sales for
  the last six calendar months.
- `GET /admin/products`: administrator-only product catalog, including hidden
  products.
- `GET /products/{product_id}/reviews`: list public product reviews.
- `POST /products/{product_id}/reviews`: signed-in customers who purchased the
  product can submit one 1–5 star review with a title and text.

Send the token in `Authorization: Bearer <token>` for protected operations.
The API reloads the user and role from the database for each request. Passwords
are stored as bcrypt hashes. Set a unique `JWT_SECRET_KEY` of at least 32
characters; the API refuses to issue or validate tokens with a missing or weak
key.

The customer storefront supports account registration and login, product
browsing and search, category and price filters, product details, verified
purchase reviews, and a shopping bag with quantity controls and totals. Admins
have a role-gated dashboard for store statistics, monthly sales, product and
category management, inventory updates, and order status management. Since the API does not provide
cart endpoints or product image fields, the bag is saved in the customer's
browser and the storefront uses representative product imagery. Signed-in
customers can review and place orders, then view order history and purchase-time
prices. Administrators can view all orders and update their status.

Import [ShopFlow.postman_collection.json](./postman/ShopFlow.postman_collection.json)
into Postman. Register the collection's `adminEmail` account with
`POST /auth/register`, promote it with the SQL command above, then run the
collection with its variables configured. It exercises registration/login,
role restrictions, category/product CRUD and search, checkout and stock
decrement, customer order history, verified reviews, dashboard statistics,
and administrator order status updates. The backend regression tests can be run with
`$env:PYTHONPATH = "backend"; py -m pytest backend\tests` in PowerShell.

## Database model

- `users`: unique email, password hash, and `customer`/`admin` role
- `categories`: unique name and slug; categories can contain products
- `products`: category, price, inventory quantity, and active state
- `orders`: owning user, status (`pending`, `processing`, `shipped`, or
  `delivered`), total, and order items
- `order_items`: quantity and purchase-time name/price snapshots
- `reviews`: one verified-purchase rating and review per customer/product

Amounts use fixed-precision decimals. Foreign keys and basic quantity checks
protect referential integrity. Order item names and unit prices are immutable
purchase-time snapshots so later catalog changes do not affect order history.

## Project layout

```text
backend/
  app/
    api/        Authentication, category, and product endpoints
    core/       Configuration
    db/         SQLAlchemy base and session
    models/     Users, products, categories, orders, order items
    schemas/    API request and response validation
    main.py     FastAPI application
  requirements.txt
  requirements-dev.txt
frontend/
  src/          React entry point and starter page
postman/
  ShopFlow.postman_collection.json
.env.example
```
