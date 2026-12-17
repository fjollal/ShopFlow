import React, { useEffect, useState } from "react";
import { apiRequest } from "./api.js";

function ProductReviews({ productId, user, onSignIn }) {
  const [reviews, setReviews] = useState([]);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    apiRequest(`/products/${productId}/reviews`)
      .then((items) => { if (active) setReviews(items); })
      .catch((loadError) => { if (active) setError(loadError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [productId]);

  async function submitReview(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = await apiRequest(`/products/${productId}/reviews`, {
        method: "POST",
        body: { rating, title, body },
      });
      setReviews((current) => [created, ...current]);
      setTitle("");
      setBody("");
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setBusy(false);
    }
  }

  const average = reviews.length
    ? (reviews.reduce((total, review) => total + review.rating, 0) / reviews.length).toFixed(1)
    : null;

  return (
    <section className="reviews-section">
      <div className="reviews-heading"><div><p className="eyebrow">KIND WORDS</p><h2>Reviews <span>({reviews.length})</span></h2></div>{average && <strong className="review-average">★ {average} <small>out of 5</small></strong>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="review-empty">Loading reviews...</p> : reviews.length ? (
        <div className="review-list">{reviews.map((review) => (
          <article className="review-card" key={review.id}>
            <div className="review-card-top"><span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span><time>{new Date(review.created_at).toLocaleDateString()}</time></div>
            <h3>{review.title}</h3><p>{review.body}</p><small>Verified purchase</small>
          </article>
        ))}</div>
      ) : <p className="review-empty">No reviews yet. Be the first to share what you think.</p>}
      <div className="review-form-wrap">
        <h3>Leave a review</h3>
        {user ? (
          <form className="review-form" onSubmit={submitReview}>
            <label>Your rating <span className="rating-picker">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" aria-label={`${value} star${value === 1 ? "" : "s"}`} aria-pressed={rating === value} onClick={() => setRating(value)}>{value <= rating ? "★" : "☆"}</button>)}</span></label>
            <label>Review title<input required maxLength="120" value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>Your review<textarea required minLength="1" maxLength="2000" rows="4" value={body} onChange={(event) => setBody(event.target.value)} /></label>
            <button className="dark-button" disabled={busy}>{busy ? "Submitting..." : "Submit review"} <span>↗</span></button>
            <small>Reviews are available to customers who have purchased this product.</small>
          </form>
        ) : <p className="review-login-prompt">Sign in with the account you used to purchase this item to leave a review. <button onClick={onSignIn}>Sign in</button></p>}
      </div>
    </section>
  );
}

export default ProductReviews;
