from collections import defaultdict
from decimal import Decimal
from http import HTTPStatus

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.dependencies import get_current_user, require_admin
from app.db.session import get_db
from app.models import Order, OrderItem, Product, User, UserRole
from app.schemas.orders import OrderCreate, OrderResponse, OrderStatusUpdate

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    quantities: dict[int, int] = defaultdict(int)
    for item in payload.items:
        quantities[item.product_id] += item.quantity

    products = list(
        db.scalars(
            select(Product)
            .where(Product.id.in_(quantities))
            .order_by(Product.id)
            .with_for_update()
        ).all()
    )
    product_by_id = {product.id: product for product in products}

    for product_id, quantity in quantities.items():
        product = product_by_id.get(product_id)
        if product is None or not product.is_active:
            raise HTTPException(
                status_code=HTTPStatus.CONFLICT,
                detail=f"Product {product_id} is unavailable",
            )
        if product.stock_quantity < quantity:
            raise HTTPException(
                status_code=HTTPStatus.CONFLICT,
                detail=f"Not enough stock for {product.name}",
            )

    order_lines = [
        (product_by_id[product_id], quantity)
        for product_id, quantity in quantities.items()
    ]
    total = sum(
        (product.price * quantity for product, quantity in order_lines),
        Decimal("0.00"),
    )
    if total > Decimal("9999999999.99"):
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="Order total exceeds the supported amount",
        )

    order_items = []
    for product, quantity in order_lines:
        unit_price = product.price
        product.stock_quantity -= quantity
        order_items.append(
            OrderItem(
                product_id=product.id,
                product_name=product.name,
                quantity=quantity,
                unit_price=unit_price,
            )
        )

    order = Order(user=user, total_amount=total, items=order_items)
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


@router.get("", response_model=list[OrderResponse])
def list_orders(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Order]:
    statement = (
        select(Order)
        .options(selectinload(Order.items), joinedload(Order.user))
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    if user.role != UserRole.ADMIN:
        statement = statement.where(Order.user_id == user.id)
    return list(db.scalars(statement).all())


@router.get("/{order_id}", response_model=OrderResponse)
def get_order(
    order_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items), joinedload(Order.user))
        .where(Order.id == order_id)
    )
    if order is None or (user.role != UserRole.ADMIN and order.user_id != user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    return order


@router.patch("/{order_id}/status", response_model=OrderResponse)
def update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> Order:
    order = db.scalar(
        select(Order)
        .options(selectinload(Order.items), joinedload(Order.user))
        .where(Order.id == order_id)
    )
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    order.status = payload.status
    db.commit()
    return order
