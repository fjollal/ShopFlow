from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.dependencies import require_admin
from app.db.session import get_db
from app.models import Order, Product, User
from app.schemas.catalog import ProductResponse

router = APIRouter(prefix="/admin", tags=["administration"])


def month_start(year: int, month: int) -> datetime:
    return datetime(year, month, 1, tzinfo=timezone.utc)


def next_month(year: int, month: int) -> tuple[int, int]:
    return (year + 1, 1) if month == 12 else (year, month + 1)


@router.get("/products", response_model=list[ProductResponse])
def list_admin_products(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> list[Product]:
    return list(db.scalars(select(Product).order_by(Product.id.desc())).all())


@router.get("/dashboard")
def get_dashboard(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> dict[str, object]:
    now = datetime.now(timezone.utc)
    current_year, current_month = next_month(now.year, now.month)
    current_end = month_start(current_year, current_month)
    product_count = db.scalar(select(func.count(Product.id))) or 0
    order_count = db.scalar(select(func.count(Order.id))) or 0

    six_month_year, six_month_month = now.year, now.month
    for _ in range(5):
        if six_month_month == 1:
            six_month_year -= 1
            six_month_month = 12
        else:
            six_month_month -= 1
    sales_start = month_start(six_month_year, six_month_month)
    sales_rows = db.execute(
        select(Order.created_at, Order.total_amount)
        .where(Order.created_at >= sales_start, Order.created_at < current_end)
    ).all()
    monthly_sales: dict[str, Decimal] = {}
    for offset in range(6):
        year, month = now.year, now.month
        for _ in range(5 - offset):
            if month == 1:
                year -= 1
                month = 12
            else:
                month -= 1
        monthly_sales[f"{year:04d}-{month:02d}"] = Decimal("0.00")
    for created_at, amount in sales_rows:
        key = f"{created_at.year:04d}-{created_at.month:02d}"
        if key in monthly_sales:
            monthly_sales[key] += amount

    this_month_sales = monthly_sales[f"{now.year:04d}-{now.month:02d}"]
    pending_count = db.scalar(
        select(func.count(Order.id)).where(Order.status == "pending")
    ) or 0
    return {
        "total_products": product_count,
        "total_orders": order_count,
        "pending_orders": pending_count,
        "monthly_sales": this_month_sales,
        "monthly_sales_history": [
            {"month": month, "sales": amount}
            for month, amount in monthly_sales.items()
        ],
    }
