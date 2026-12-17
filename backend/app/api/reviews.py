from http import HTTPStatus

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.db.session import get_db
from app.models import Order, OrderItem, Product, Review, User
from app.schemas.reviews import ReviewCreate, ReviewResponse

router = APIRouter(prefix="/products/{product_id}/reviews", tags=["reviews"])


@router.get("", response_model=list[ReviewResponse])
def list_product_reviews(product_id: int, db: Session = Depends(get_db)) -> list[Review]:
    product = db.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    statement = (
        select(Review)
        .where(Review.product_id == product_id)
        .order_by(Review.created_at.desc(), Review.id.desc())
    )
    return list(db.scalars(statement).all())


@router.post("", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
def create_product_review(
    product_id: int,
    payload: ReviewCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Review:
    product = db.get(Product, product_id)
    if product is None or not product.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    purchase = db.scalar(
        select(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.user_id == user.id, OrderItem.product_id == product_id)
        .limit(1)
    )
    if purchase is None:
        raise HTTPException(
            status_code=HTTPStatus.FORBIDDEN,
            detail="You can review products you have purchased",
        )

    review = Review(product_id=product_id, user_id=user.id, **payload.model_dump())
    db.add(review)
    try:
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already reviewed this product",
        ) from error
    db.refresh(review)
    return review
