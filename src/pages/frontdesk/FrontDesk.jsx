import { useState, useEffect, useMemo } from 'react';
import QRCode from 'qrcode';
import { useStore } from '../../context/StoreContext';
import { useRbac } from '../../context/RbacContext';
import { inr } from '../../utils/format';
import { api } from '../../services/api';
import PageHead from '../../components/PageHead';
import DataTable from '../../components/DataTable';
import { StatusBadge } from '../../components/Badge';
import SubNav from '../../components/SubNav';
import {
  resolveGuestPortalDestination,
  getStoredPublicDomain,
  setStoredPublicDomain,
  fetchHostNetworkInfo,
} from '../../utils/qrPortalUrl';

const JOURNEY = [
  ['Booking confirmed', 'Reservation and payment details saved'],
  ['Check-in', 'Verify ID, assign room, record deposit'],
  ['During the stay', 'Extra charges, room service, room changes'],
  ['Check-out', 'Final bill, settle payment, release room'],
  ['Housekeeping', 'Room cleaned and marked ready'],
];

export default function FrontDesk() {
  const { bookings, setBookingStatus, notify, activeTenant, tenant, user } = useStore();
  const { canEdit, canApprove } = useRbac();
  const today = new Date().toISOString().slice(0, 10);

  // URL Mode: 'production' (default for real hotel operations) | 'local_dev' (LAN testing only)
  const [urlMode, setUrlMode] = useState(() => {
    try {
      return localStorage.getItem('stayflow_qr_mode') || 'production';
    } catch {
      return 'production';
    }
  });

  const [publicDomain, setPublicDomain] = useState(() => getStoredPublicDomain() || '');
  const [publicDomainInput, setPublicDomainInput] = useState(() => getStoredPublicDomain() || '');
  const [lanIp, setLanIp] = useState(() => {
    try { return sessionStorage.getItem('stayflow_lan_ip') || ''; } catch { return ''; }
  });

  const [qrDataUri, setQrDataUri] = useState('');
  const [showQr, setShowQr] = useState(true);
  const [showUrlSettings, setShowUrlSettings] = useState(false);

  const hotelCode = activeTenant?.code || tenant?.code || user?.tenant?.code || 'HOTEL-001';

  // Compute canonical Guest Portal destination with strict environment separation
  const destination = useMemo(() => {
    return resolveGuestPortalDestination({
      mode: urlMode,
      hotelCode,
      customPublicDomain: publicDomain,
      lanIp,
    });
  }, [urlMode, hotelCode, publicDomain, lanIp]);

  const qrUrl = destination.url;

  // Generate QR code data URI strictly when a valid URL is resolved
  // Conforms to ISO/IEC 18004 standards for rapid, error-tolerant mobile phone camera detection
  useEffect(() => {
    if (destination.success && destination.url) {
      QRCode.toDataURL(destination.url, {
        width: 380,
        margin: 4,
        errorCorrectionLevel: 'H',
        color: { dark: '#000000', light: '#ffffff' }
      })
        .then(setQrDataUri)
        .catch(() => setQrDataUri(''));
    } else {
      setQrDataUri('');
    }
  }, [destination.success, destination.url]);

  // If in local_dev mode and on non-public host, fetch LAN IP from backend
  useEffect(() => {
    if (urlMode !== 'local_dev') return;
    fetchHostNetworkInfo(api, hotelCode).then((info) => {
      if (info?.lan_ip && info.lan_ip !== lanIp && info.lan_ip !== '127.0.0.1' && info.lan_ip !== '0.0.0.0') {
        setLanIp(info.lan_ip);
      }
    });
  }, [hotelCode, urlMode]);

  const handleModeChange = (newMode) => {
    setUrlMode(newMode);
    try { localStorage.setItem('stayflow_qr_mode', newMode); } catch {}
  };

  const handleSavePublicDomain = (domainToSave) => {
    const clean = (domainToSave || publicDomainInput || '').trim();
    setStoredPublicDomain(clean);
    setPublicDomain(clean);
    setPublicDomainInput(clean);
    notify(clean ? 'Public HTTPS domain saved and applied to QR code!' : 'Public domain reset.');
  };

  const handleCopyLink = () => {
    if (qrUrl) {
      navigator.clipboard.writeText(qrUrl);
      notify('Guest Portal URL copied to clipboard!');
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUri) return;
    const a = document.createElement('a');
    a.href = qrDataUri;
    a.download = 'stayflow-guest-checkin-checkout-qr.png';
    a.click();
    notify('QR Code image downloaded');
  };

  const arrivals = bookings.filter(
    (b) => ['Confirmed', 'Pending', 'Modified'].includes(b.st) && b.check_in === today
  );
  const departures = bookings.filter(
    (b) => b.st === 'Checked-in' || (b.check_out === today && b.st === 'Confirmed')
  );

  return (
    <>
      <PageHead title="Front desk" subtitle="Check guests in and out, assign rooms, and settle bills" />
      <SubNav parentPath="/front-desk" />

      {/* Guest Self-Service Check-In & Check-Out QR Code Panel */}
      <div className="panel" style={{ borderLeft: '4px solid var(--teal)', background: 'linear-gradient(to right, #FAFDFD, #FFFFFF)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: showQr ? '16px' : '0' }}>
          <div>
            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', color: '#0F172A', fontSize: '18px', fontWeight: 700, fontFamily: 'var(--head)' }}>
              <span>📱</span> Guest Express Check-In & Check-Out QR Portal
              <span className="badge" style={{ background: '#d7eeed', color: '#064E3B', fontSize: '11px', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Single QR Code
              </span>
            </h2>
            <div className="sub" style={{ margin: '4px 0 0', color: '#334155', fontSize: '13px', fontWeight: 500, lineHeight: '1.4' }}>
              One unified QR code for guest verification, ID registration, digital room keys, express check-out, and billing
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="btn sm"
              onClick={() => setShowQr(!showQr)}
              style={{ minWidth: '90px' }}
            >
              {showQr ? 'Hide QR' : 'Show QR'}
            </button>
          </div>
        </div>

        {showQr && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'center', marginTop: '14px' }}>
            {/* QR Code Graphic or Configuration Warning Card */}
            {destination.success && qrDataUri ? (
              <div style={{ background: '#FFFFFF', padding: '12px', borderRadius: '14px', border: '1px solid var(--line)', boxShadow: '0 4px 14px rgba(0,0,0,0.08)', textAlign: 'center', width: '214px' }}>
                <div style={{ width: '190px', height: '94px', borderRadius: '8px', overflow: 'hidden', marginBottom: '10px', position: 'relative', border: '1px solid #E2E8F0' }}>
                  <img
                    src="/noire_hero.jpg"
                    alt="StayFlow Coastal Retreat"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <div style={{ position: 'absolute', bottom: 0, insetInline: 0, padding: '3px 8px', background: 'linear-gradient(to top, rgba(0,0,0,0.75) 0%, transparent 100%)', color: '#FFFFFF', fontSize: '10px', fontWeight: 700, textAlign: 'left' }}>
                    StayFlow Luxury Retreat
                  </div>
                </div>
                <img
                  src={qrDataUri}
                  alt="Guest Check-In / Check-Out QR Code"
                  style={{ width: '190px', height: '190px', display: 'block', borderRadius: '6px', imageRendering: 'pixelated' }}
                />
                <div style={{ fontSize: '12px', color: '#475569', marginTop: '8px', fontWeight: 600 }}>
                  Scan with any smartphone camera
                </div>
              </div>
            ) : !destination.success && urlMode === 'production' ? (
              <div style={{ width: '260px', padding: '20px 16px', background: '#FEF2F2', border: '2px dashed #EF4444', borderRadius: '14px', textAlign: 'center' }}>
                <div style={{ fontSize: '30px', marginBottom: '6px' }}>🌐</div>
                <div style={{ fontWeight: 700, color: '#991B1B', fontSize: '14px', marginBottom: '6px' }}>
                  Public Domain Required
                </div>
                <div style={{ fontSize: '12px', color: '#7F1D1D', lineHeight: 1.4, marginBottom: '12px' }}>
                  To allow guests to scan from <strong>4G/5G mobile data, home Wi-Fi, and external networks</strong>, configure your public HTTPS domain.
                </div>
                <button
                  type="button"
                  className="btn sm"
                  style={{ background: '#DC2626', color: '#FFFFFF', width: '100%', marginBottom: '8px' }}
                  onClick={() => setShowUrlSettings(true)}
                >
                  ⚙️ Enter Public Domain
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  style={{ fontSize: '11px', width: '100%' }}
                  onClick={() => handleModeChange('local_dev')}
                >
                  Switch to Local LAN Mode
                </button>
              </div>
            ) : (
              <div style={{ width: '214px', height: '214px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F1F5F9', borderRadius: '12px', color: '#475569', fontWeight: 600, textAlign: 'center', padding: '16px' }}>
                <span>Generating QR…</span>
              </div>
            )}

            <div style={{ flex: '1 1 320px' }}>
              <div style={{ fontSize: '14px', lineHeight: '1.6', color: '#1E293B', marginBottom: '14px', fontWeight: 500 }}>
                Place this QR Code at the reception counter or in guest confirmation emails. Guests can scan it on any smartphone to:
              </div>
              <ul style={{ margin: '0 0 16px 20px', padding: 0, fontSize: '13px', lineHeight: '1.7', color: '#334155' }}>
                <li style={{ marginBottom: '6px' }}><strong style={{ color: '#0F172A', fontWeight: 700 }}>Verify Booking:</strong> Securely matches Booking Ref ID, Full Name, and Phone Number.</li>
                <li style={{ marginBottom: '6px' }}><strong style={{ color: '#0F172A', fontWeight: 700 }}>Self Check-In:</strong> Records actual check-in time, ID proof details, and allocates digital room key.</li>
                <li style={{ marginBottom: '6px' }}><strong style={{ color: '#0F172A', fontWeight: 700 }}>Re-scan to Check-Out:</strong> Real-time stay charges calculation (nights, tax, payments) and instant payment settlement.</li>
                <li style={{ marginBottom: '6px' }}><strong style={{ color: '#0F172A', fontWeight: 700 }}>Official Tax Invoice:</strong> Download or print the finalized GST tax invoice with zero duplicate charges.</li>
              </ul>

              {/* Destination URL Display & Network Classification */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '9px 12px', borderRadius: '8px', marginBottom: '10px', fontSize: '13px', fontFamily: 'monospace', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1, flexWrap: 'wrap' }}>
                  <span style={{ color: '#475569', fontWeight: 700, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', whiteSpace: 'nowrap' }}>Portal URL:</span>
                  <strong style={{ color: destination.success ? '#0E7C7B' : '#DC2626', fontWeight: 700, wordBreak: 'break-all', fontSize: '13px' }}>
                    {destination.url || 'Not Configured (Public Domain Required)'}
                  </strong>
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      background: destination.level === 'success' ? '#DEF7EC' : destination.level === 'warning' ? '#FEF08A' : '#FEE2E2',
                      color: destination.level === 'success' ? '#03543F' : destination.level === 'warning' ? '#854D0E' : '#991B1B',
                    }}
                  >
                    {destination.statusText}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn sm ghost"
                  style={{ fontSize: 11, padding: '2px 8px', height: '26px' }}
                  onClick={() => setShowUrlSettings(!showUrlSettings)}
                  title="Configure QR Target URL / Network IP"
                >
                  ⚙️ {showUrlSettings ? 'Close Settings' : 'URL Settings'}
                </button>
              </div>

              {/* Status Notice Banner */}
              {destination.isPublic && destination.success && (
                <div style={{ background: '#DEF7EC', border: '1px solid #31C48D', borderRadius: '6px', padding: '8px 12px', marginBottom: '14px', fontSize: '12px', color: '#03543F', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🌐</span>
                  <span><strong>Guest Portal is publicly accessible:</strong> Guests can scan this QR code using any internet connection, including Wi-Fi or mobile data (4G/5G).</span>
                </div>
              )}

              {!destination.isPublic && urlMode === 'local_dev' && (
                <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '6px', padding: '8px 12px', marginBottom: '14px', fontSize: '12px', color: '#92400E', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>⚠️</span>
                  <span><strong>Local Network Testing Only:</strong> Smartphone must be connected to the SAME local Wi-Fi. This QR code will NOT work over mobile data (4G/5G) or outside this local network. Switch to Public HTTPS mode for global guest access.</span>
                </div>
              )}

              {!destination.success && urlMode === 'production' && (
                <div style={{ background: '#FEF2F2', border: '1px solid #F87171', borderRadius: '6px', padding: '8px 12px', marginBottom: '14px', fontSize: '12px', color: '#991B1B', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🚫</span>
                  <span><strong>Universal Access Requires Public HTTPS:</strong> No private IPs are permitted in production QR codes. Click <em>URL Settings</em> to enter your public StayFlow domain.</span>
                </div>
              )}

              {/* URL Settings Drawer */}
              {showUrlSettings && (
                <div style={{ background: '#F1F5F9', border: '1px solid #CBD5E1', borderRadius: '8px', padding: '14px', marginBottom: '16px', fontSize: '12px' }}>
                  <div style={{ fontWeight: 700, color: '#0F172A', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: 6, fontSize: '13px' }}>
                    <span>⚙️</span> QR Destination URL Architecture & Configuration
                  </div>
                  <div style={{ display: 'flex', gap: 16, marginBottom: 12, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="radio"
                        name="urlMode"
                        value="production"
                        checked={urlMode === 'production'}
                        onChange={() => handleModeChange('production')}
                      />
                      <span>🌐 Public HTTPS Domain (Global 4G/5G & Any Wi-Fi)</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="radio"
                        name="urlMode"
                        value="local_dev"
                        checked={urlMode === 'local_dev'}
                        onChange={() => handleModeChange('local_dev')}
                      />
                      <span>💻 Local LAN Testing (Same Wi-Fi Only - Development Only)</span>
                    </label>
                  </div>

                  {urlMode === 'production' && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ marginBottom: 6, fontWeight: 600, color: '#334155' }}>
                        Public Deployed Domain (e.g. Vercel URL or Custom Hotel Domain):
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          placeholder="https://stayflow-hotel.vercel.app or https://portal.yourhotel.com"
                          value={publicDomainInput}
                          onChange={(e) => setPublicDomainInput(e.target.value)}
                          style={{ flex: 1, minWidth: 280, padding: '7px 10px', borderRadius: 6, border: '1px solid #94A3B8', fontSize: 12, fontFamily: 'monospace' }}
                        />
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => handleSavePublicDomain(publicDomainInput)}
                        >
                          Save & Apply Public Domain
                        </button>
                      </div>
                      <div style={{ color: '#64748B', marginTop: 8, fontSize: 11, lineHeight: 1.4 }}>
                        🔒 Production rules enforced: Private IPs (192.168.x, 10.x, 172.16-31.x), localhost, and port 5173 are blocked in production to guarantee global smartphone reachability.
                      </div>
                    </div>
                  )}

                  {urlMode === 'local_dev' && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ color: '#92400E', fontSize: 12, lineHeight: 1.5, background: '#FFFBEB', padding: '8px 10px', borderRadius: 6, border: '1px solid #FDE68A' }}>
                        📶 <strong>Development Note:</strong> Generates <code>http://{lanIp || 'localhost'}:5173/guest-portal?hotel={hotelCode}</code>. This only works when the testing phone is connected to the exact same Wi-Fi router.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Action Buttons: Open Portal, Download PNG, Copy Link */}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                <a
                  href={qrUrl || "#"}
                  target={qrUrl ? "_blank" : undefined}
                  rel="noreferrer"
                  onClick={(e) => {
                    if (!qrUrl) {
                      e.preventDefault();
                      setShowUrlSettings(true);
                      notify('Please configure a public HTTPS domain first.');
                    }
                  }}
                  className="btn sm"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', opacity: qrUrl ? 1 : 0.6 }}
                  title="Open Hotel Guest Portal"
                >
                  <span>🔗</span> Open Guest Portal
                </a>
                <button
                  type="button"
                  className="btn sm brass"
                  onClick={handleDownloadQr}
                  disabled={!qrDataUri}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <span>⬇️</span> Download QR (PNG)
                </button>
                <button
                  type="button"
                  className="btn sm"
                  onClick={handleCopyLink}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <span>📋</span> Copy Link
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="row r-2">
        <div className="panel">
          <h2>Today's arrivals</h2>
          <div className="sub">{arrivals.length} guests expected</div>
          <DataTable
            columns={['Guest', 'Room type', 'Payment', 'Action']}
            rows={arrivals.map((b) => [
              b.guest, b.room, <StatusBadge status={b.pay} />,
              (canEdit('/front-desk') || canApprove('/front-desk')) ? (
                <div style={{ display: 'flex', gap: 6 }} key={`arr-${b.id}`}>
                  <button
                    type="button"
                    className="btn sm"
                    style={{ fontSize: 11, padding: '4px 8px' }}
                    onClick={() => { setBookingStatus(b.id, 'Checked-in'); notify(`${b.guest} checked in`); }}
                  >
                    Check in
                  </button>
                </div>
              ) : null,
            ])}
          />
        </div>
        <div className="panel">
          <h2>Today's departures</h2>
          <div className="sub">{departures.length} guests leaving</div>
          <DataTable
            columns={['Guest', 'Room type', 'Bill', 'Action']}
            rows={departures.map((b) => [
              b.guest, b.room, inr(b.amt),
              (canEdit('/front-desk') || canApprove('/front-desk')) ? (
                <div style={{ display: 'flex', gap: 6 }} key={`dep-${b.id}`}>
                  <a
                    href={`/front-desk/final-bill?ref=${encodeURIComponent(b.id)}`}
                    className="btn sm ghost"
                    style={{ fontSize: 11, padding: '4px 8px', textDecoration: 'none' }}
                    title="View itemized final bill"
                  >
                    📄 Final Bill
                  </a>
                  <button
                    type="button"
                    className="btn sm brass"
                    style={{ fontSize: 11, padding: '4px 8px' }}
                    onClick={() => { setBookingStatus(b.id, 'Checked-out'); notify(`${b.guest} checked out`); }}
                  >
                    Check out
                  </button>
                </div>
              ) : null,
            ])}
          />
        </div>
      </div>
      <div className="panel">
        <h2>Guest journey</h2>
        <div className="sub">The standard front desk workflow</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
          {JOURNEY.map(([title, text], i) => (
            <div key={title} style={{ borderLeft: `3px solid ${i === 1 ? 'var(--brass)' : 'var(--teal)'}`, padding: '2px 12px' }}>
              <b>{title}</b>
              <div className="muted">{text}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
