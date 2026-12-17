import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

os.environ["JWT_SECRET_KEY"] = "test-only-secret-key-with-at-least-32-characters"

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models import Product, Review, User, UserRole


@pytest.fixture
def test_engine():
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def client(test_engine) -> Iterator[TestClient]:
    def override_get_db() -> Iterator[Session]:
        with Session(test_engine, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    test_client = TestClient(app)
    try:
        yield test_client
    finally:
        test_client.close()
        app.dependency_overrides.clear()


def create_admin(
    client: TestClient,
    test_engine,
    email: str = "admin@example.com",
) -> str:
    with Session(test_engine) as db:
        db.add(
            User(
                email=email,
                password_hash=hash_password("Admin-password-123"),
                role=UserRole.ADMIN,
            )
        )
        db.commit()
    response = client.post(
        "/auth/login",
        data={"username": email, "password": "Admin-password-123"},
    )
    assert response.status_code == 200
    return response.json()["access_token"]


def create_customer_token(client: TestClient, email: str) -> str:
    registration = client.post(
        "/auth/register",
        json={"email": email, "password": "Customer-password-123"},
    )
    assert registration.status_code == 201
    login = client.post(
        "/auth/login",
        data={"username": email, "password": "Customer-password-123"},
    )
    assert login.status_code == 200
    return login.json()["access_token"]


def test_registration_login_and_customer_authorization(
    client: TestClient,
    test_engine,
) -> None:
    response = client.post(
        "/auth/register",
        json={"email": "Customer@Example.com", "password": "Customer-password-123"},
    )
    assert response.status_code == 201
    user = response.json()
    assert user["email"] == "customer@example.com"
    assert user["role"] == "customer"
    assert "password_hash" not in user

    with Session(test_engine) as db:
        registered = db.get(User, user["id"])
        assert registered is not None
        assert registered.password_hash != "Customer-password-123"

    assert client.post(
        "/auth/register",
        json={"email": "customer@example.com", "password": "Customer-password-123"},
    ).status_code == 409
    assert client.post(
        "/auth/register",
        json={
            "email": "attacker@example.com",
            "password": "Customer-password-123",
            "role": "admin",
        },
    ).status_code == 422
    assert client.post(
        "/auth/login",
        data={"username": "customer@example.com", "password": "incorrect-password"},
    ).status_code == 401
    assert client.post(
        "/auth/login",
        data={"username": "customer@example.com", "password": "a" * 73},
    ).status_code == 401

    login = client.post(
        "/auth/login",
        data={"username": "CUSTOMER@example.com", "password": "Customer-password-123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    assert login.json()["token_type"] == "bearer"
    assert client.get(
        "/categories",
        headers={"Authorization": f"Bearer {token}"},
    ).status_code == 200
    assert client.post(
        "/categories",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Forbidden", "slug": "forbidden"},
    ).status_code == 403
    assert client.post("/categories", json={"name": "No auth", "slug": "no-auth"}).status_code == 401


def test_cors_allows_local_vite_fallback_but_not_unconfigured_origins(
    client: TestClient,
) -> None:
    allowed = client.options(
        "/products",
        headers={
            "Origin": "http://127.0.0.1:5174",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "http://127.0.0.1:5174"

    rejected = client.options(
        "/products",
        headers={
            "Origin": "https://untrusted.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in rejected.headers


def test_admin_catalog_crud_and_product_filters(client: TestClient, test_engine) -> None:
    admin_token = create_admin(client, test_engine)
    headers = {"Authorization": f"Bearer {admin_token}"}

    category_response = client.post(
        "/categories",
        headers=headers,
        json={"name": "Accessories", "slug": "accessories"},
    )
    assert category_response.status_code == 201
    category_id = category_response.json()["id"]
    assert client.get(f"/categories/{category_id}").status_code == 200

    duplicate_category = client.post(
        "/categories",
        headers=headers,
        json={"name": "Accessories", "slug": "other-accessories"},
    )
    assert duplicate_category.status_code == 409

    product_response = client.post(
        "/products",
        headers=headers,
        json={
            "name": "Canvas Tote",
            "slug": "canvas-tote",
            "description": "Reusable everyday bag",
            "price": "24.50",
            "stock_quantity": 8,
            "category_id": category_id,
        },
    )
    assert product_response.status_code == 201
    product_id = product_response.json()["id"]

    second_product = client.post(
        "/products",
        headers=headers,
        json={"name": "Wool Scarf", "slug": "wool-scarf", "price": "60.00"},
    )
    assert second_product.status_code == 201
    hidden_product = client.post(
        "/products",
        headers=headers,
        json={
            "name": "Hidden Tote",
            "slug": "hidden-tote",
            "price": "10.00",
            "is_active": False,
        },
    )
    assert hidden_product.status_code == 201

    assert client.get("/products?name=canvas").json()[0]["id"] == product_id
    assert len(client.get(f"/products?category_id={category_id}").json()) == 1
    assert len(client.get("/products?min_price=20&max_price=30").json()) == 1
    assert client.get("/products?min_price=30&max_price=20").status_code == 422
    assert client.get(f"/products/{hidden_product.json()['id']}").status_code == 404
    assert client.post(
        "/products",
        headers=headers,
        json={
            "name": "Missing Category",
            "slug": "missing-category",
            "price": "12.00",
            "category_id": 9999,
        },
    ).status_code == 422

    updated = client.patch(
        f"/products/{product_id}",
        headers=headers,
        json={"price": "29.99", "stock_quantity": 4},
    )
    assert updated.status_code == 200
    assert updated.json()["price"] == "29.99"
    assert updated.json()["stock_quantity"] == 4
    assert client.patch(
        f"/products/{product_id}",
        headers=headers,
        json={"name": None},
    ).status_code == 422
    assert client.patch(
        f"/categories/{category_id}",
        headers=headers,
        json={},
    ).status_code == 422
    assert client.patch(
        f"/categories/{category_id}",
        headers=headers,
        json={"name": "Bags"},
    ).json()["name"] == "Bags"

    assert client.delete(f"/products/{product_id}", headers=headers).status_code == 204
    assert client.get(f"/products/{product_id}").status_code == 404

    product_to_retain = client.post(
        "/products",
        headers=headers,
        json={
            "name": "Uncategorized Tote",
            "slug": "uncategorized-tote",
            "price": "15.00",
            "category_id": category_id,
        },
    )
    assert product_to_retain.status_code == 201
    assert client.delete(f"/categories/{category_id}", headers=headers).status_code == 204
    retained_product = client.get(f"/products/{product_to_retain.json()['id']}")
    assert retained_product.status_code == 200
    assert retained_product.json()["category_id"] is None
    assert client.delete(
        f"/products/{product_to_retain.json()['id']}",
        headers=headers,
    ).status_code == 204
    assert client.delete("/categories/9999", headers=headers).status_code == 404


def test_admin_role_is_loaded_from_database_for_each_request(
    client: TestClient,
    test_engine,
) -> None:
    with Session(test_engine) as db:
        user = User(
            email="role-change@example.com",
            password_hash=hash_password("Customer-password-123"),
            role=UserRole.ADMIN,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id

    login = client.post(
        "/auth/login",
        data={"username": "role-change@example.com", "password": "Customer-password-123"},
    )
    token = login.json()["access_token"]
    with Session(test_engine) as db:
        user = db.get(User, user_id)
        assert user is not None
        user.role = UserRole.CUSTOMER
        db.commit()

    response = client.post(
        "/categories",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Not Allowed", "slug": "not-allowed"},
    )
    assert response.status_code == 403


def test_checkout_saves_purchase_price_and_admin_manages_order_status(
    client: TestClient,
    test_engine,
) -> None:
    admin_token = create_admin(client, test_engine)
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    product = client.post(
        "/products",
        headers=admin_headers,
        json={
            "name": "Linen Throw",
            "slug": "linen-throw",
            "price": "32.50",
            "stock_quantity": 5,
        },
    ).json()
    customer_token = create_customer_token(client, "buyer@example.com")
    customer_headers = {"Authorization": f"Bearer {customer_token}"}

    placed = client.post(
        "/orders",
        headers=customer_headers,
        json={"items": [{"product_id": product["id"], "quantity": 2}]},
    )
    assert placed.status_code == 201
    order = placed.json()
    assert order["total_amount"] == "65.00"
    assert order["items"][0]["product_name"] == "Linen Throw"
    assert order["items"][0]["unit_price"] == "32.50"
    assert order["items"][0]["line_total"] == "65.00"
    assert order["status"] == "pending"
    assert client.get("/orders", headers=customer_headers).json()[0]["id"] == order["id"]
    assert client.get(f"/orders/{order['id']}", headers={}).status_code == 401
    other_customer_headers = {
        "Authorization": f"Bearer {create_customer_token(client, 'other-buyer@example.com')}",
    }
    assert client.get("/orders", headers=other_customer_headers).json() == []
    assert client.get(
        f"/orders/{order['id']}",
        headers=other_customer_headers,
    ).status_code == 404

    client.patch(
        f"/products/{product['id']}",
        headers=admin_headers,
        json={"price": "40.00"},
    )
    history = client.get("/orders", headers=customer_headers).json()[0]
    assert history["items"][0]["unit_price"] == "32.50"
    assert history["total_amount"] == "65.00"

    assert client.patch(
        f"/orders/{order['id']}/status",
        headers=customer_headers,
        json={"status": "shipped"},
    ).status_code == 403
    changed = client.patch(
        f"/orders/{order['id']}/status",
        headers=admin_headers,
        json={"status": "shipped"},
    )
    assert changed.status_code == 200
    assert changed.json()["status"] == "shipped"
    with Session(test_engine) as db:
        saved_product = db.get(Product, product["id"])
        assert saved_product is not None
        assert saved_product.stock_quantity == 3


def test_checkout_rejects_insufficient_or_unavailable_stock_atomically(
    client: TestClient,
    test_engine,
) -> None:
    admin_token = create_admin(client, test_engine)
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    first = client.post(
        "/products",
        headers=admin_headers,
        json={
            "name": "Small Candle",
            "slug": "small-candle",
            "price": "8.00",
            "stock_quantity": 1,
        },
    ).json()
    second = client.post(
        "/products",
        headers=admin_headers,
        json={
            "name": "Out of Stock Candle",
            "slug": "out-of-stock-candle",
            "price": "9.00",
            "stock_quantity": 0,
        },
    ).json()
    customer_headers = {
        "Authorization": f"Bearer {create_customer_token(client, 'stock@example.com')}",
    }

    response = client.post(
        "/orders",
        headers=customer_headers,
        json={
            "items": [
                {"product_id": first["id"], "quantity": 1},
                {"product_id": second["id"], "quantity": 1},
            ],
        },
    )
    assert response.status_code == 409
    assert client.get("/orders", headers=customer_headers).json() == []
    with Session(test_engine) as db:
        saved_first = db.get(Product, first["id"])
        assert saved_first is not None
        assert saved_first.stock_quantity == 1

    duplicate_lines = client.post(
        "/orders",
        headers=customer_headers,
        json={
            "items": [
                {"product_id": first["id"], "quantity": 1},
                {"product_id": first["id"], "quantity": 1},
            ],
        },
    )
    assert duplicate_lines.status_code == 409
    assert client.post(
        "/orders",
        headers=customer_headers,
        json={"items": [{"product_id": 9999, "quantity": 1}]},
    ).status_code == 409


def test_verified_product_reviews_require_a_purchase_and_are_persisted(
    client: TestClient,
    test_engine,
) -> None:
    admin_headers = {"Authorization": f"Bearer {create_admin(client, test_engine)}"}
    product = client.post(
        "/products",
        headers=admin_headers,
        json={
            "name": "Stoneware Mug",
            "slug": "stoneware-mug",
            "price": "18.00",
            "stock_quantity": 3,
        },
    ).json()
    product_id = product["id"]
    reviewer_headers = {
        "Authorization": f"Bearer {create_customer_token(client, 'reviewer@example.com')}",
    }
    other_headers = {
        "Authorization": f"Bearer {create_customer_token(client, 'not-a-buyer@example.com')}",
    }
    review_payload = {"rating": 5, "title": "Lovely quality", "body": "Feels sturdy and looks great."}

    assert client.post(
        f"/products/{product_id}/reviews",
        headers=reviewer_headers,
        json=review_payload,
    ).status_code == 403
    assert client.post(
        f"/products/{product_id}/reviews",
        headers={},
        json=review_payload,
    ).status_code == 401
    assert client.post(
        "/orders",
        headers=reviewer_headers,
        json={"items": [{"product_id": product_id, "quantity": 1}]},
    ).status_code == 201

    submitted = client.post(
        f"/products/{product_id}/reviews",
        headers=reviewer_headers,
        json=review_payload,
    )
    assert submitted.status_code == 201
    assert submitted.json()["rating"] == 5
    assert client.post(
        f"/products/{product_id}/reviews",
        headers=reviewer_headers,
        json=review_payload,
    ).status_code == 409
    assert client.post(
        f"/products/{product_id}/reviews",
        headers=other_headers,
        json={**review_payload, "rating": 6},
    ).status_code == 422
    assert client.get(f"/products/{product_id}/reviews").json()[0]["title"] == "Lovely quality"

    with Session(test_engine) as db:
        saved = db.query(Review).filter_by(product_id=product_id).one()
        assert saved.user_id > 0


def test_admin_dashboard_includes_sales_and_inactive_products(
    client: TestClient,
    test_engine,
) -> None:
    admin_headers = {"Authorization": f"Bearer {create_admin(client, test_engine)}"}
    customer_headers = {
        "Authorization": f"Bearer {create_customer_token(client, 'dashboard-customer@example.com')}",
    }
    product = client.post(
        "/products",
        headers=admin_headers,
        json={
            "name": "Hidden Bowl",
            "slug": "hidden-bowl",
            "price": "25.00",
            "stock_quantity": 4,
            "is_active": False,
        },
    ).json()
    assert client.get("/admin/dashboard").status_code == 401
    assert client.get("/admin/dashboard", headers=customer_headers).status_code == 403
    assert client.post(
        "/orders",
        headers=customer_headers,
        json={"items": [{"product_id": product["id"], "quantity": 1}]},
    ).status_code == 409

    product_update = client.patch(
        f"/products/{product['id']}",
        headers=admin_headers,
        json={"is_active": True},
    )
    assert product_update.status_code == 200
    order = client.post(
        "/orders",
        headers=customer_headers,
        json={"items": [{"product_id": product["id"], "quantity": 1}]},
    )
    assert order.status_code == 201
    client.patch(
        f"/products/{product['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )

    stats = client.get("/admin/dashboard", headers=admin_headers)
    assert stats.status_code == 200
    assert stats.json()["total_products"] == 1
    assert stats.json()["total_orders"] == 1
    assert stats.json()["monthly_sales"] == "25.00"
    assert stats.json()["pending_orders"] == 1
    assert len(stats.json()["monthly_sales_history"]) == 6
    admin_products = client.get("/admin/products", headers=admin_headers)
    assert admin_products.status_code == 200
    assert admin_products.json()[0]["is_active"] is False
