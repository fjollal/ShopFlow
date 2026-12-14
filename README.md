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
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   py -m pip install -r backend\requirements.txt
   uvicorn app.main:app --app-dir backend --reload
   ```

   The API is available at `http://localhost:8000`; interactive API docs are at
   `http://localhost:8000/docs`. On startup, SQLAlchemy creates the schema and
   tables if they do not already exist. The `/health` endpoint checks the
   database connection.

3. In a separate terminal, run the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open the Vite URL printed in the terminal (normally
   `http://localhost:5173`).

## Database model

- `users`: unique email, password hash, and `customer`/`admin` role
- `categories`: unique name and slug; categories can contain products
- `products`: category, price, inventory quantity, and active state
- `orders`: owning user, status, total, and order items
- `order_items`: quantity and purchase-time name/price snapshots

Amounts use fixed-precision decimals. Foreign keys and basic quantity checks
protect referential integrity. Authentication, API endpoints for catalog and
orders, and schema migrations are subsequent implementation work.

## Project layout

```text
backend/
  app/
    core/       Configuration
    db/         SQLAlchemy base and session
    models/     Users, products, categories, orders, order items
    main.py     FastAPI application
  requirements.txt
frontend/
  src/          React entry point and starter page
.env.example
```
