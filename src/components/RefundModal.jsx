import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import { inr, formatHotelDateTime } from '../utils/format';
import { StatusBadge } from './Badge';

export default function RefundModal({
  bookingReference,
  isOpen,
  onClose,
  onRefundSuccess,
  notify,
  readOnly = false,
}) {
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [refundMode, setRefundMode] = useState('FULL'); // 'FULL' | 'PARTIAL'
  const [selectedPaymentId, setSelectedPaymentId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [waiveFee, setWaiveFee] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const genKey = () =>
    `rf_${(bookingReference || 'bk').replace(/[^a-zA-Z0-9]/g, '')}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const loadSummary = useCallback(async () => {
    if (!bookingReference || !isOpen) return;
    setLoading(true);
    setError('');
    try {
      const data = await api(`/api/bookings/${encodeURIComponent(bookingReference)}/refund-summary`);
      setSummary(data);
      const refundablePayments = (data.payments || []).filter((p) => p.is_refundable);
      const prefPay =
        refundablePayments.find((p) => p.is_razorpay_refundable) ||
        refundablePayments[0] ||
        (data.payments || [])[0];
      if (prefPay) {
        setSelectedPaymentId(String(prefPay.id));
        const maxInit = Math.min(
          Number(prefPay.remaining_refundable || 0),
          Number(data.remaining_refundable || 0)
        );
        setRefundAmount(maxInit > 0 ? String(maxInit.toFixed(2)) : '');
      } else {
        setSelectedPaymentId('');
        setRefundAmount('');
      }
      setRefundMode('FULL');
      setWaiveFee(false);
      setConfirmStep(false);
      setRefundReason(data.cancellation_reason || 'Guest room booking cancellation refund');
      setIdempotencyKey(genKey());
    } catch (err) {
      setError(err.message || 'Unable to load cancellation refund details.');
    } finally {
      setLoading(false);
    }
  }, [bookingReference, isOpen]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const selectedPayment = useMemo(() => {
    if (!summary?.payments?.length) return null;
    return (
      summary.payments.find((p) => String(p.id) === String(selectedPaymentId)) ||
      summary.payments[0]
    );
  }, [summary, selectedPaymentId]);

  const maxAllowedForPayment = useMemo(() => {
    if (!summary || !selectedPayment) return 0;
    const payRem = Number(selectedPayment.remaining_refundable || 0);
    if (waiveFee) return payRem;
    return Math.min(payRem, Number(summary.remaining_refundable || 0));
  }, [summary, selectedPayment, waiveFee]);

  useEffect(() => {
    if (refundMode === 'FULL' && maxAllowedForPayment > 0) {
      setRefundAmount(String(maxAllowedForPayment.toFixed(2)));
    }
  }, [refundMode, maxAllowedForPayment]);

  if (!isOpen) return null;

  const canProcess =
    !readOnly &&
    summary &&
    ['Cancelled', 'No-show'].includes(summary.booking_status) &&
    Number(selectedPayment?.remaining_refundable || 0) > 0 &&
    (waiveFee || Number(summary.remaining_refundable || 0) > 0);

  const handleReview = (e) => {
    e.preventDefault();
    setError('');
    const amt = Number(refundAmount);
    if (!amt || Number.isNaN(amt) || amt <= 0) {
      setError('Please enter a valid refund amount greater than ₹0.');
      return;
    }
    if (amt > maxAllowedForPayment + 0.001) {
      setError(`Refund amount cannot exceed ₹${maxAllowedForPayment.toFixed(2)}.`);
      return;
    }
    if (!refundReason.trim() || refundReason.trim().length < 2) {
      setError('Please enter a clear refund reason for the audit log.');
      return;
    }
    setConfirmStep(true);
  };

  const handleSyncRow = async (rf) => {
    if (!rf?.refund_id || syncingId) return;
    setSyncingId(rf.refund_id);
    setError('');
    try {
      const res = await api(`/api/refunds/${encodeURIComponent(rf.refund_id)}/sync`, { method: 'POST' });
      notify?.(`Refund ${rf.refund_id} status: ${res.current_status}`);
      await loadSummary();
      await onRefundSuccess?.(res);
    } catch (err) {
      setError(err.message || 'Unable to sync refund status with Razorpay.');
    } finally {
      setSyncingId('');
    }
  };

  const handleConfirmRefund = async () => {
    if (submitting || !canProcess) return;
    const amt = Number(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('No refund is available because the eligible refundable amount is ₹0.00.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await api(`/api/bookings/${encodeURIComponent(bookingReference)}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          payment_id: selectedPayment ? Number(selectedPayment.id) : null,
          amount: amt,
          refund_type: refundMode,
          reason: refundReason.trim(),
          waive_cancellation_fee: waiveFee,
          idempotency_key: idempotencyKey || genKey(),
        }),
      });
      if (res?.status === 'success' && res?.refund?.refund_id) {
        notify?.(res.message || `Refund of ₹${amt.toFixed(2)} processed successfully`);
      }
      if (res.summary) setSummary(res.summary);
      setConfirmStep(false);
      await onRefundSuccess?.(res);
    } catch (err) {
      setError(err.message || 'Refund processing failed.');
      setConfirmStep(false);
      await loadSummary();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 10000,
        padding: 16,
        overflowY: 'auto',
      }}
    >
      <div
        className="panel"
        style={{
          width: '100%',
          maxWidth: 740,
          background: 'var(--panel)',
          borderRadius: 12,
          border: '1px solid var(--line)',
          boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
          maxHeight: 'calc(100dvh - 32px)',
          overflowY: 'auto',
          padding: 22,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--line)',
            paddingBottom: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 18, color: 'var(--ink)' }}>
              Cancellation &amp; Razorpay Refund — {bookingReference}
            </h2>
            {summary && (
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
                {summary.hotel_name} • {summary.guest_name} • {summary.room_type} (Rm {summary.room_number})
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn sm ghost"
            onClick={onClose}
            aria-label="Close refund modal"
          >
            ✕
          </button>
        </div>

        {loading && !summary ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--muted)' }}>
            Loading booking &amp; Razorpay payment details...
          </div>
        ) : error && !summary ? (
          <div style={{ padding: 16, color: 'var(--red)' }}>{error}</div>
        ) : summary ? (
          <>
            {/* Status & Financial Summary Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
                marginBottom: 16,
              }}
            >
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--panel-alt)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Booking / Refund Status</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <StatusBadge status={summary.booking_status} />
                  <StatusBadge status={summary.refund_status} />
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--panel-alt)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Original Paid Amount</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--ink)', marginTop: 4 }}>
                  {inr(summary.original_paid_amount)}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{summary.payment_method}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--panel-alt)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Cancellation Charges</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: summary.cancellation_charges > 0 ? '#D97706' : 'var(--ink)', marginTop: 4 }}>
                  {inr(summary.cancellation_charges)}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Eligible: {inr(summary.eligible_amount)}</div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: 'var(--panel-alt)', border: '1px solid var(--line)' }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>Refunded / Remaining</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--teal)', marginTop: 4 }}>
                  {inr(summary.refunded_amount)}
                </div>
                {Number(summary.pending_refund_amount || 0) > 0 && (
                  <div style={{ fontSize: 11, color: '#D97706', fontWeight: 600 }}>
                    Pending: {inr(summary.pending_refund_amount)}
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  Remaining: <strong>{inr(summary.remaining_refundable)}</strong>
                </div>
              </div>
            </div>

            {/* Booking & Razorpay Metadata */}
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'var(--panel-alt)',
                border: '1px solid var(--line)',
                fontSize: 12.5,
                marginBottom: 16,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 8,
              }}
            >
              <div>
                <span style={{ color: 'var(--muted)' }}>Stay Dates: </span>
                <strong>{summary.check_in} → {summary.check_out}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Cancellation Date: </span>
                <strong>{summary.cancellation_date ? formatHotelDateTime(summary.cancellation_date) : '—'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Cancellation Reason: </span>
                <strong>{summary.cancellation_reason || '—'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--muted)' }}>Policy Evaluation: </span>
                <strong>{summary.policy_basis}</strong>
              </div>
              {summary.razorpay_order_id && (
                <div>
                  <span style={{ color: 'var(--muted)' }}>Razorpay Order ID: </span>
                  <span className="tag">{summary.razorpay_order_id}</span>
                </div>
              )}
              {summary.razorpay_payment_id && (
                <div>
                  <span style={{ color: 'var(--muted)' }}>Razorpay Payment ID: </span>
                  <span className="tag">{summary.razorpay_payment_id}</span>
                </div>
              )}
            </div>

            {error && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'rgba(220, 38, 38, 0.1)',
                  border: '1px solid rgba(220, 38, 38, 0.35)',
                  color: '#EF4444',
                  fontSize: 13,
                  marginBottom: 14,
                }}
              >
                {error}
              </div>
            )}

            {/* Refund Form */}
            {canProcess ? (
              !confirmStep ? (
                <form onSubmit={handleReview} style={{ marginBottom: 18 }}>
                  <div className="form-grid">
                    {(summary.payments || []).length > 1 && (
                      <div className="field" style={{ gridColumn: '1 / -1' }}>
                        <label>Target Captured Payment Transaction</label>
                        <select
                          value={selectedPaymentId}
                          onChange={(e) => setSelectedPaymentId(e.target.value)}
                        >
                          {summary.payments.map((p) => (
                            <option key={p.id} value={p.id} disabled={!p.is_refundable}>
                              #{p.id} · {p.method} · Paid {inr(p.amount)} · Refundable {inr(p.remaining_refundable)}
                              {p.razorpay_payment_id ? ` (${p.razorpay_payment_id})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="field">
                      <label>Refund Type</label>
                      <select
                        value={refundMode}
                        onChange={(e) => {
                          const mode = e.target.value;
                          setRefundMode(mode);
                          if (mode === 'FULL') {
                            setRefundAmount(maxAllowedForPayment > 0 ? maxAllowedForPayment.toFixed(2) : '');
                          }
                        }}
                      >
                        <option value="FULL">Full Eligible Refund</option>
                        <option value="PARTIAL">Partial Refund</option>
                      </select>
                    </div>

                    <div className="field">
                      <label>
                        Refund Amount (₹) · Max {inr(maxAllowedForPayment)}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        max={maxAllowedForPayment || undefined}
                        required
                        readOnly={refundMode === 'FULL'}
                        value={refundAmount}
                        onChange={(e) => {
                          setRefundMode('PARTIAL');
                          setRefundAmount(e.target.value);
                        }}
                      />
                    </div>

                    <div className="field" style={{ gridColumn: '1 / -1' }}>
                      <label>Refund Reason (Required for Audit Log &amp; Gateway Notes)</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={500}
                        placeholder="e.g. Guest cancelled within 24h policy window"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                      />
                    </div>

                    {summary.cancellation_charges > 0 && Number(selectedPayment?.remaining_refundable || 0) > Number(summary.remaining_refundable || 0) && (
                      <div className="field" style={{ gridColumn: '1 / -1' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={waiveFee}
                            onChange={(e) => setWaiveFee(e.target.checked)}
                            style={{ width: 'auto' }}
                          />
                          <span>
                            Manager Override: Waive cancellation charge ({inr(summary.cancellation_charges)}) up to captured payment balance ({inr(selectedPayment?.remaining_refundable)})
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
                    <button type="button" className="btn ghost" onClick={onClose}>
                      Close
                    </button>
                    <button type="submit" className="btn">
                      Review Refund →
                    </button>
                  </div>
                </form>
              ) : (
                <div
                  style={{
                    padding: 16,
                    borderRadius: 10,
                    background: 'rgba(37, 99, 235, 0.08)',
                    border: '1px solid rgba(37, 99, 235, 0.3)',
                    marginBottom: 18,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)', marginBottom: 8 }}>
                    Confirm {selectedPayment?.method === 'Razorpay' ? 'Razorpay Test Mode ' : ''}Refund Execution
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--ink)' }}>
                    <div>Booking Reference: <strong>{summary.booking_reference}</strong></div>
                    <div>Guest: <strong>{summary.guest_name}</strong></div>
                    <div>Payment Method: <strong>{selectedPayment?.method}</strong> {selectedPayment?.razorpay_payment_id ? `(${selectedPayment.razorpay_payment_id})` : ''}</div>
                    <div>Refund Type: <strong>{refundMode}</strong></div>
                    <div>Refund Amount: <strong style={{ fontSize: 16, color: 'var(--teal)' }}>{inr(Number(refundAmount))}</strong></div>
                    <div>Reason: <strong>{refundReason}</strong></div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={submitting}
                      onClick={() => setConfirmStep(false)}
                    >
                      ← Back
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={submitting}
                      onClick={handleConfirmRefund}
                    >
                      {submitting ? 'Processing Refund…' : '✓ Confirm & Process Refund'}
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  background: 'var(--panel-alt)',
                  border: '1px solid var(--line)',
                  fontSize: 12.5,
                  color: 'var(--muted)',
                  marginBottom: 16,
                }}
              >
                {summary.refund_status === 'REFUNDED' ? (
                  '✓ This booking has been fully refunded.'
                ) : !['Cancelled', 'No-show'].includes(summary.booking_status) ? (
                  'Cancel or mark the booking as No-show before initiating a refund.'
                ) : Number(summary.original_paid_amount || 0) > 0 &&
                  Number(summary.eligible_amount || 0) <= 0 &&
                  Number(summary.cancellation_charges || 0) >= Number(summary.original_paid_amount || 0) ? (
                  <div>
                    <div style={{ fontWeight: 600, color: 'var(--ink)' }}>
                      No refund is available because the cancellation charges equal the original payment amount.
                    </div>
                    {summary.policy_basis && (
                      <div style={{ fontSize: 11.5, marginTop: 4 }}>{summary.policy_basis}</div>
                    )}
                  </div>
                ) : (
                  summary.policy_basis || 'No remaining refundable balance on this booking.'
                )}
              </div>
            )}

            {/* Refund Transaction History */}
            <div>
              <h3 style={{ fontSize: 14, margin: '0 0 8px 0', color: 'var(--ink)' }}>
                Refund History ({(summary.refunds || []).length})
              </h3>
              {(summary.refunds || []).length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--muted)', padding: '8px 0' }}>
                  No refund transactions recorded yet for this booking.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="data-table" style={{ width: '100%', fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>Refund ID</th>
                        <th>Razorpay Refund ID</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Reason</th>
                        <th>Timestamp</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.refunds.map((rf) => (
                        <tr key={rf.id}>
                          <td><span className="tag">{rf.refund_id}</span></td>
                          <td>{rf.razorpay_refund_id ? <span className="tag">{rf.razorpay_refund_id}</span> : 'Manual'}</td>
                          <td>{rf.refund_type}</td>
                          <td><strong>{inr(rf.refund_amount)}</strong></td>
                          <td><StatusBadge status={rf.refund_status} /></td>
                          <td>{rf.failure_reason ? `${rf.refund_reason} (${rf.failure_reason})` : rf.refund_reason}</td>
                          <td>{rf.created_at ? formatHotelDateTime(rf.created_at) : '—'}</td>
                          <td>
                            {rf.razorpay_refund_id && ['PENDING', 'PROCESSING'].includes(rf.refund_status) ? (
                              <button
                                type="button"
                                className="btn sm ghost"
                                disabled={syncingId === rf.refund_id}
                                onClick={() => handleSyncRow(rf)}
                              >
                                {syncingId === rf.refund_id ? 'Syncing…' : '↻ Sync'}
                              </button>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
