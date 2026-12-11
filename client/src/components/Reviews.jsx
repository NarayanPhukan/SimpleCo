import React, { useState, useEffect, useMemo } from 'react';
import { api } from '../services/api';
import { IconStar, IconCheck, IconCamera, IconSparkles } from './Icons';

export const Reviews = ({
  productId = '',
  productName = '',
  products = [],
  user = null,
  onShowToast,
  onReviewSubmitted,
  compact = false
}) => {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [isWriteModalOpen, setIsWriteModalOpen] = useState(false);
  const [formRating, setFormRating] = useState(5);
  const [formHoverRating, setFormHoverRating] = useState(0);
  const [formName, setFormName] = useState(user?.name || '');
  const [formCity, setFormCity] = useState('');
  const [formEmail, setFormEmail] = useState(user?.email || '');
  const [formProduct, setFormProduct] = useState(productName || '');
  const [formQuote, setFormQuote] = useState('');
  const [formPhoto, setFormPhoto] = useState('');

  const productOptions = useMemo(() => {
    const names = (Array.isArray(products) ? products : [])
      .map((p) => p?.name)
      .filter(Boolean);
    if (productName && !names.includes(productName)) {
      names.unshift(productName);
    }
    if (!names.includes('Custom Bouquet / Commission')) {
      names.push('Custom Bouquet / Commission');
    }
    return Array.from(new Set(names));
  }, [products, productName]);

  useEffect(() => {
    if (user?.name && !formName) setFormName(user.name);
    if (user?.email && !formEmail) setFormEmail(user.email);
  }, [user?.name, user?.email]);

  useEffect(() => {
    if (productName) {
      setFormProduct(productName);
    } else if (!formProduct && productOptions.length > 0) {
      setFormProduct(productOptions[0]);
    }
  }, [productName, productOptions]);

  const loadReviews = async () => {
    setLoading(true);
    try {
      const res = await api.getReviews({
        ...(productId ? { productId } : {}),
        ...(productName ? { productName } : {}),
        limit: compact ? 12 : 24
      });
      const list = Array.isArray(res?.data) ? res.data : [];
      setReviews(list);
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, [productId, productName]);

  const handleOpenModal = () => {
    if (user?.name && !formName) setFormName(user.name);
    if (user?.email && !formEmail) setFormEmail(user.email);
    if (productName) setFormProduct(productName);
    setIsWriteModalOpen(true);
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!formName.trim() || !formQuote.trim()) {
      if (onShowToast) onShowToast('Please enter your name and share a short review.');
      return;
    }

    const matchedCatalog = (Array.isArray(products) ? products : []).find(
      (p) => String(p.name || '').trim().toLowerCase() === String(formProduct || '').trim().toLowerCase()
    );

    setSubmitting(true);
    try {
      const res = await api.createReview({
        productId: matchedCatalog?.id || productId || '',
        productName: formProduct || productName || 'Custom Bouquet / Commission',
        name: formName.trim(),
        city: formCity.trim() || 'India',
        email: (user?.email || formEmail || '').trim(),
        rating: formRating,
        quote: formQuote.trim(),
        photo: formPhoto || ''
      });

      const created = res?.data;
      if (created) {
        setReviews((prev) => [created, ...prev]);
      } else {
        await loadReviews();
      }
      if (onShowToast) {
        onShowToast('Thank you! Your review is now live for all collectors.');
      }
      if (onReviewSubmitted) onReviewSubmitted();

      setIsWriteModalOpen(false);
      setFormCity('');
      setFormQuote('');
      setFormPhoto('');
      setFormRating(5);
    } catch (err) {
      if (onShowToast) onShowToast(err?.message || 'Could not post review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const averageRating = reviews.length
    ? (reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) / reviews.length).toFixed(1)
    : '5.0';

  return (
    <section
      id={compact ? 'product-reviews' : 'reviews'}
      style={{
        padding: compact ? '48px 0 12px' : '72px min(6vw, 72px)',
        borderTop: compact ? '1px solid #e7dfd4' : 'none',
        marginTop: compact ? '44px' : '0',
        background: compact ? 'transparent' : '#faf7f2'
      }}
    >
      <div style={{ maxWidth: '1240px', margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: '20px',
            flexWrap: 'wrap',
            marginBottom: '28px'
          }}
        >
          <div>
            <span className="eyebrow" style={{ display: 'block', marginBottom: '6px' }}>
              {compact ? 'COLLECTOR NOTES' : 'VERIFIED COLLECTOR REVIEWS'}
            </span>
            <h2
              style={{
                fontFamily: 'var(--font-serif, Georgia, serif)',
                fontSize: compact ? 'clamp(1.45rem, 2.4vw, 1.9rem)' : 'clamp(1.75rem, 3vw, 2.35rem)',
                fontWeight: 500,
                color: '#202020',
                margin: 0
              }}
            >
              {compact ? `Loved in real homes (${reviews.length})` : 'Real notes from people who took us home.'}
            </h2>
            {!compact && (
              <p style={{ color: '#6b655d', margin: '8px 0 0', fontSize: '0.94rem', maxWidth: '520px' }}>
                Honest words from collectors cuddling our handmade pieces and carrying our crochet bags across India.
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            {reviews.length > 0 && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 14px',
                  background: '#ffffff',
                  border: '1px solid #e4ddd3',
                  borderRadius: '999px'
                }}
              >
                <strong style={{ fontSize: '1rem', color: '#202020' }}>{averageRating}</strong>
                <span style={{ color: '#d97706', fontSize: '0.92rem', letterSpacing: '1px' }}>★★★★★</span>
                <span style={{ fontSize: '0.78rem', color: '#756f67' }}>
                  {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                </span>
              </div>
            )}

            <button
              type="button"
              className="button button-dark"
              onClick={handleOpenModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '42px', padding: '0 20px' }}
            >
              <IconSparkles size={15} />
              <span>Write a review</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '18px' }}>
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                style={{
                  height: '160px',
                  borderRadius: '10px',
                  background: '#f2ece3',
                  border: '1px solid #e7dfd4'
                }}
              />
            ))}
          </div>
        ) : reviews.length > 0 ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(275px, 1fr))',
              gap: '18px'
            }}
          >
            {reviews.map((rev) => {
              const stars = Math.min(5, Math.max(1, Number(rev.rating) || 5));
              return (
                <article
                  key={rev.id || rev._id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e7dfd4',
                    borderRadius: '10px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '14px'
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        marginBottom: '10px'
                      }}
                    >
                      <span style={{ color: '#d97706', fontSize: '0.92rem', letterSpacing: '1px' }}>
                        {'★'.repeat(stars)}{'☆'.repeat(5 - stars)}
                      </span>
                      {rev.verified && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            color: '#166534',
                            background: '#ecfdf3',
                            border: '1px solid #bbf7d0',
                            padding: '3px 8px',
                            borderRadius: '999px'
                          }}
                        >
                          <IconCheck size={10} />
                          <span>Verified Buyer</span>
                        </span>
                      )}
                    </div>

                    <p
                      style={{
                        margin: 0,
                        color: '#2c2925',
                        fontSize: '0.92rem',
                        lineHeight: 1.6
                      }}
                    >
                      &ldquo;{rev.quote}&rdquo;
                    </p>

                    {rev.photo && (
                      <div style={{ marginTop: '12px' }}>
                        <img
                          src={rev.photo}
                          alt={`Photo from ${rev.name}`}
                          loading="lazy"
                          style={{
                            width: '100%',
                            maxHeight: '180px',
                            objectFit: 'cover',
                            borderRadius: '8px',
                            border: '1px solid #ede6da'
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      paddingTop: '12px',
                      borderTop: '1px solid #f2ece3'
                    }}
                  >
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        background: '#202020',
                        color: '#ffffff',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        flexShrink: 0
                      }}
                    >
                      {rev.initials || 'BG'}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#202020' }}>
                        {rev.name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.74rem',
                          color: '#756f67',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {rev.city || 'India'} · {rev.productName || rev.product}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              textAlign: 'center',
              padding: compact ? '28px 20px' : '44px 20px',
              background: '#ffffff',
              borderRadius: '10px',
              border: '1px dashed #d8cfc3'
            }}
          >
            <h4 style={{ fontFamily: 'var(--font-serif, Georgia, serif)', color: '#202020', fontSize: '1.15rem', margin: '0 0 6px' }}>
              Be the first to share a note
            </h4>
            <p style={{ color: '#6b655d', fontSize: '0.88rem', maxWidth: '420px', margin: '0 auto 16px', lineHeight: 1.5 }}>
              Received a handmade BabyyGurll piece? Tell future collectors what stood out to you.
            </p>
            <button
              type="button"
              className="button button-outline"
              onClick={handleOpenModal}
              style={{ minHeight: '38px', padding: '0 18px', fontSize: '0.82rem' }}
            >
              Write the first review
            </button>
          </div>
        )}
      </div>

      {isWriteModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 18, 16, 0.56)',
            zIndex: 9998,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsWriteModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Write a Review"
            style={{
              background: '#ffffff',
              borderRadius: '12px',
              maxWidth: '480px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
              position: 'relative',
              border: '1px solid #e4ddd3',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.22)'
            }}
          >
            <button
              type="button"
              onClick={() => setIsWriteModalOpen(false)}
              aria-label="Close modal"
              style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                border: '1px solid #e4ddd3',
                background: '#fbf9f5',
                cursor: 'pointer',
                fontSize: '18px',
                lineHeight: 1
              }}
            >
              &times;
            </button>

            <span className="eyebrow" style={{ display: 'block', marginBottom: '4px' }}>
              COLLECTOR FEEDBACK
            </span>
            <h3 style={{ fontFamily: 'var(--font-serif, Georgia, serif)', fontSize: '1.35rem', margin: '0 0 6px', color: '#202020' }}>
              Share Your Stitch Story
            </h3>
            <p style={{ fontSize: '0.82rem', color: '#6b655d', margin: '0 0 16px' }}>
              Your review will be published publicly for all BabyyGurll visitors.
            </p>

            <form onSubmit={handleSubmitReview} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ textAlign: 'center', padding: '6px 0' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#44403c', marginBottom: '6px' }}>
                  Your Rating
                </div>
                <div style={{ display: 'inline-flex', gap: '6px' }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setFormRating(star)}
                      onMouseEnter={() => setFormHoverRating(star)}
                      onMouseLeave={() => setFormHoverRating(0)}
                      style={{ background: 'none', border: 'none', padding: '2px', cursor: 'pointer' }}
                    >
                      <IconStar
                        size={26}
                        fill={(formHoverRating || formRating) >= star ? '#F59E0B' : 'none'}
                        stroke={(formHoverRating || formRating) >= star ? '#F59E0B' : '#CBD5E1'}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925' }}>
                  Your Name *
                  <input
                    type="text"
                    required
                    className="field"
                    placeholder="e.g. Diya Sharma"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    style={{ marginTop: '4px', width: '100%' }}
                  />
                </label>
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925' }}>
                  Your City
                  <input
                    type="text"
                    className="field"
                    placeholder="e.g. Guwahati"
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value)}
                    style={{ marginTop: '4px', width: '100%' }}
                  />
                </label>
              </div>

              {!user?.email && (
                <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925' }}>
                  Order Email (Optional — auto-verifies purchase)
                  <input
                    type="email"
                    className="field"
                    placeholder="Email used during checkout"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    style={{ marginTop: '4px', width: '100%' }}
                  />
                </label>
              )}

              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925' }}>
                Piece Adopted
                <select
                  className="field"
                  value={formProduct}
                  onChange={(e) => setFormProduct(e.target.value)}
                  style={{ marginTop: '4px', width: '100%' }}
                >
                  {productOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925' }}>
                Your Honest Thoughts *
                <textarea
                  required
                  rows={4}
                  className="field"
                  placeholder="Tell future shoppers about the yarn softness, craftsmanship, or packaging..."
                  value={formQuote}
                  onChange={(e) => setFormQuote(e.target.value)}
                  style={{ marginTop: '4px', width: '100%', padding: '10px' }}
                />
              </label>

              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#2c2925', marginBottom: '6px' }}>
                  Add Snapshot (Optional)
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      borderRadius: '999px',
                      border: '1px solid #d5cec5',
                      background: '#fbf9f5',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    <IconCamera size={13} />
                    <span>{formPhoto ? 'Change photo' : 'Upload photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(ev) => {
                        const file = ev.target.files?.[0];
                        if (!file || !file.type.startsWith('image/')) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const imgEl = new Image();
                          imgEl.onload = () => {
                            const maxSide = 720;
                            const scale = Math.min(1, maxSide / Math.max(imgEl.width, imgEl.height));
                            const canvas = document.createElement('canvas');
                            canvas.width = Math.max(1, Math.round(imgEl.width * scale));
                            canvas.height = Math.max(1, Math.round(imgEl.height * scale));
                            const ctx = canvas.getContext('2d');
                            if (ctx) {
                              ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height);
                              setFormPhoto(canvas.toDataURL('image/jpeg', 0.78));
                            }
                          };
                          imgEl.src = String(reader.result || '');
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  {formPhoto && (
                    <button
                      type="button"
                      onClick={() => setFormPhoto('')}
                      style={{
                        padding: '6px 10px',
                        borderRadius: '999px',
                        border: '1px solid #fecdd3',
                        background: '#fff1f2',
                        color: '#be123c',
                        fontSize: '0.75rem',
                        cursor: 'pointer'
                      }}
                    >
                      Remove photo
                    </button>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="button button-dark"
                style={{ width: '100%', marginTop: '6px', minHeight: '44px' }}
              >
                {submitting ? 'Publishing...' : 'Publish Review'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
