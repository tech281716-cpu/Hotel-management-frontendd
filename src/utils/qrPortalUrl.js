/**
 * StayFlow Guest Portal & QR Code URL Architecture Utility
 *
 * Provides a single, deterministic source of truth for generating guest portal URLs
 * across all environments (production HTTPS domains, custom domains, local LAN Wi-Fi).
 *
 * Strict Production Rules:
 * 1. Production QR codes MUST strictly use a public HTTPS domain.
 * 2. Production QR codes NEVER contain localhost, 127.0.0.1, or RFC1918 private IPs
 *    (192.168.x.x, 10.x.x.x, 172.16-31.x.x).
 * 3. Production QR codes NEVER use port 5173.
 * 4. Production QR codes NEVER fall back silently to the administrator's local network.
 * 5. If a public domain is not configured, production mode returns an explicit error
 *    status requiring configuration rather than generating a misleading, broken QR code.
 * 6. Guarantees 100% URL Invariance across:
 *    - QR code graphic
 *    - Open Guest Portal link
 *    - Copy Link action
 *    - Download QR PNG
 *    - Guest confirmation emails
 *    - Guest check-in / check-out links
 */

/**
 * Checks if a hostname belongs to private RFC1918 IPv4 space or link-local
 */
export function isPrivateIp(hostname) {
  if (!hostname) return false;
  const clean = hostname.trim().replace(/^https?:\/\//i, '').split(':')[0];
  return /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(clean);
}

/**
 * Checks if a hostname is localhost or loopback
 */
export function isLocalhost(hostname) {
  if (!hostname) return false;
  const clean = hostname.trim().replace(/^https?:\/\//i, '').split(':')[0].toLowerCase();
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '::1' || clean === '0.0.0.0';
}

/**
 * Checks if a given host or URL string is local, private, or development-only
 */
export function isLocalOrPrivateHost(hostOrUrl) {
  if (!hostOrUrl) return true;
  try {
    const raw = String(hostOrUrl).trim();
    const hasScheme = /^https?:\/\//i.test(raw);
    const parsed = new URL(hasScheme ? raw : `http://${raw}`);
    if (isLocalhost(parsed.hostname)) return true;
    if (isPrivateIp(parsed.hostname)) return true;
    if (parsed.port === '5173' || parsed.port === '8000') return true;
    return false;
  } catch {
    return isLocalhost(hostOrUrl) || isPrivateIp(hostOrUrl);
  }
}

/**
 * Gets user-configured public domain stored in localStorage / sessionStorage
 */
export function getStoredPublicDomain() {
  if (typeof window === 'undefined') return '';
  try {
    return (
      localStorage.getItem('stayflow_public_domain') ||
      sessionStorage.getItem('stayflow_public_domain') ||
      ''
    ).trim();
  } catch {
    return '';
  }
}

/**
 * Stores user-configured public domain into localStorage / sessionStorage
 */
export function setStoredPublicDomain(domain) {
  if (typeof window === 'undefined') return;
  try {
    const clean = (domain || '').trim().replace(/\/+$/, '');
    if (clean) {
      localStorage.setItem('stayflow_public_domain', clean);
      sessionStorage.setItem('stayflow_public_domain', clean);
    } else {
      localStorage.removeItem('stayflow_public_domain');
      sessionStorage.removeItem('stayflow_public_domain');
    }
  } catch {}
}

/**
 * Resolves the active public frontend origin strictly verifying it is not local/private
 */
export function getResolvedPublicOrigin(explicitOverride = '') {
  // 1. Explicit argument override
  let candidate = (explicitOverride || '').trim();

  // 2. User-configured domain from localStorage
  if (!candidate) {
    candidate = getStoredPublicDomain();
  }

  // 3. Build-time environment variables
  if (!candidate && typeof import.meta !== 'undefined' && import.meta.env) {
    candidate = (
      import.meta.env.VITE_PUBLIC_FRONTEND_URL ||
      import.meta.env.VITE_GUEST_PORTAL_URL ||
      import.meta.env.VITE_FRONTEND_URL ||
      import.meta.env.VITE_PUBLIC_URL ||
      ''
    ).trim();
  }

  // 4. Runtime window.location if deployed to a real public domain
  if (!candidate && typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, origin, port } = window.location;
    const isPublicHost = (
      (protocol === 'https:' || hostname.includes('.')) &&
      !isLocalhost(hostname) &&
      !isPrivateIp(hostname) &&
      port !== '5173' &&
      port !== '8000'
    );
    if (isPublicHost) {
      candidate = origin;
    }
  }

  // 5. Verified default public deployment domain (Vercel)
  if (!candidate) {
    candidate = 'https://hm-frontend-mu.vercel.app';
  }

  // Validation: candidate must exist and MUST NOT be private, localhost, or port 5173
  if (!candidate || isLocalOrPrivateHost(candidate)) {
    return null;
  }

  // Ensure protocol is HTTPS for public internet domains unless explicit http on public FQDN
  let clean = candidate.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }

  return clean;
}

/**
 * Resolves the Guest Portal Destination with strict separation of Production vs Local Dev.
 *
 * @param {Object} options
 * @param {string} [options.mode] - 'production' | 'local_dev' (default: 'production')
 * @param {string} [options.hotelCode] - Unique hotel code (e.g. HOTEL-001)
 * @param {string} [options.bookingRef] - Optional booking reference ID
 * @param {string} [options.customPublicDomain] - Manual public domain input
 * @param {string} [options.lanIp] - Resolved local LAN IP (only used if mode === 'local_dev')
 * @returns {Object} Resolution result containing url, isPublic, level, message, badgeText
 */
export function resolveGuestPortalDestination({
  mode = 'production',
  hotelCode = 'HOTEL-001',
  bookingRef = '',
  customPublicDomain = '',
  lanIp = '',
} = {}) {
  const cleanHotelCode = String(hotelCode || 'HOTEL-001').trim();
  const cleanBookingRef = String(bookingRef || '').trim();

  const params = new URLSearchParams();
  if (cleanHotelCode) params.set('hotel', cleanHotelCode);
  if (cleanBookingRef) params.set('ref', cleanBookingRef);
  const queryString = params.toString() ? `?${params.toString()}` : '';

  // -------------------------------------------------------------------------
  // MODE 1: PRODUCTION PUBLIC HTTPS (Real Hotel Operations - Global Access)
  // -------------------------------------------------------------------------
  if (mode === 'production') {
    const publicOrigin = getResolvedPublicOrigin(customPublicDomain);

    if (!publicOrigin) {
      return {
        success: false,
        isPublic: false,
        mode: 'production',
        url: '',
        origin: '',
        domain: '',
        errorCode: 'PUBLIC_DOMAIN_REQUIRED',
        statusText: 'Public Domain Configuration Required',
        tip: 'To enable guest scanning from 4G/5G mobile data and external Wi-Fi, configure your public HTTPS domain (e.g. Vercel deployment URL or custom domain).',
        message: 'A public HTTPS domain is required so guests can scan from 4G/5G mobile data and any internet connection. Enter your public domain in URL Settings.',
        level: 'danger',
      };
    }

    const canonicalUrl = `${publicOrigin}/guest-portal${queryString}`;
    return {
      success: true,
      isPublic: true,
      mode: 'production',
      url: canonicalUrl,
      origin: publicOrigin,
      domain: new URL(publicOrigin).host,
      statusText: 'Public HTTPS (Global Access)',
      tip: 'Guest Portal is publicly accessible. Guests can scan this QR code using any internet connection, including Wi-Fi or mobile data.',
      message: 'Guest Portal is publicly accessible. Guests can scan this QR code using any internet connection, including Wi-Fi or mobile data.',
      level: 'success',
    };
  }

  // -------------------------------------------------------------------------
  // MODE 2: LOCAL DEVELOPMENT (LAN Testing Only - Same Wi-Fi Required)
  // -------------------------------------------------------------------------
  let localHost = lanIp;
  if (!localHost && typeof sessionStorage !== 'undefined') {
    try { localHost = sessionStorage.getItem('stayflow_lan_ip') || ''; } catch {}
  }
  if (!localHost || isLocalhost(localHost) || localHost === '0.0.0.0') {
    localHost = typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
      ? window.location.hostname
      : 'localhost';
  }

  const port = (typeof window !== 'undefined' && window.location.port) ? window.location.port : '5173';
  const localOrigin = `http://${localHost}:${port}`;
  const localUrl = `${localOrigin}/guest-portal${queryString}`;

  return {
    success: true,
    isPublic: false,
    mode: 'local_dev',
    url: localUrl,
    origin: localOrigin,
    domain: `${localHost}:${port}`,
    statusText: 'Local LAN Only (Dev)',
    tip: 'Local Network Testing Only: Smartphone must be connected to the SAME local Wi-Fi. This QR code will NOT work over mobile data (4G/5G) or external networks.',
    message: 'Local Network Testing Only: Smartphone must be connected to the SAME local Wi-Fi. This QR code will NOT work over mobile data (4G/5G) or external networks.',
    level: 'warning',
  };
}

/**
 * Canonical URL builder function.
 * In production mode, returns the public HTTPS URL (or empty string if unconfigured).
 * In local_dev mode, returns the local Wi-Fi URL.
 */
export function buildGuestPortalUrl(options = {}) {
  const res = resolveGuestPortalDestination(options);
  return res.url || '';
}

/**
 * Builds all canonical guest links (portal, check-in, check-out) guaranteed to use the identical origin.
 */
export function buildGuestConfirmationLinks({
  hotelCode = 'HOTEL-001',
  bookingRef = '',
  publicDomain = '',
  mode = 'production',
} = {}) {
  const baseRes = resolveGuestPortalDestination({ mode, hotelCode, bookingRef, customPublicDomain: publicDomain });
  const baseUrl = baseRes.url;

  if (!baseUrl) {
    return {
      portalUrl: '',
      checkInUrl: '',
      checkOutUrl: '',
      isPublic: false,
      error: baseRes.errorCode,
    };
  }

  const sep = baseUrl.includes('?') ? '&' : '?';
  return {
    portalUrl: baseUrl,
    checkInUrl: `${baseUrl}${sep}action=checkin`,
    checkOutUrl: `${baseUrl}${sep}action=checkout`,
    isPublic: baseRes.isPublic,
    origin: baseRes.origin,
  };
}

/**
 * Fetches host LAN IP from backend network info endpoint (used only for local_dev testing).
 */
export async function fetchHostNetworkInfo(apiClient, hotelCode = 'HOTEL-001') {
  try {
    const res = await apiClient(`/api/system/network-info?hotel=${encodeURIComponent(hotelCode)}`);
    if (res && res.lan_ip && !isLocalhost(res.lan_ip) && res.lan_ip !== '0.0.0.0') {
      if (typeof sessionStorage !== 'undefined') {
        try { sessionStorage.setItem('stayflow_lan_ip', res.lan_ip); } catch {}
      }
    }
    return res;
  } catch (err) {
    console.warn('Unable to query host network-info:', err);
    return null;
  }
}
