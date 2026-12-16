import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { NAV } from '../data/mock';
import { useRbac } from '../context/RbacContext';

/**
 * SubNav renders a sleek, accessible, horizontally scrollable tabs/pills bar
 * for the current section and all of its sub-pages.
 * Automatically scrolls active tab into view and provides smooth navigation.
 *
 * @param {string} parentPath – e.g. '/security', '/bookings', '/front-desk'
 */
export default function SubNav({ parentPath }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { canView } = useRbac();
  const navContainerRef = useRef(null);
  const activeTabRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  /* Find the nav item matching this parent */
  let item = null;
  for (const g of NAV) {
    const found = g.items.find((it) => it.to === parentPath);
    if (found) { item = found; break; }
  }

  // Check scroll position to display subtle scroll hints
  const updateScrollState = () => {
    const el = navContainerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 6);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 6);
  };

  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [item]);

  // Automatically scroll active tab into view smoothly
  useEffect(() => {
    if (activeTabRef.current && navContainerRef.current) {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
      setTimeout(updateScrollState, 300);
    }
  }, [pathname]);

  if (!item || !item.children || item.children.length === 0) return null;

  const isOverview = pathname === parentPath;
  const showOverview = canView(parentPath);
  const visibleChildren = item.children.filter((child) => canView(child.to));

  if (!showOverview && visibleChildren.length === 0) return null;

  const scrollBy = (offset) => {
    if (navContainerRef.current) {
      navContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
      setTimeout(updateScrollState, 250);
    }
  };

  return (
    <div className="subnav-wrapper" style={{ position: 'relative', marginBottom: 20 }}>
      {/* Scroll indicator - Left */}
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollBy(-180)}
          className="subnav-scroll-btn left"
          aria-label="Scroll tabs left"
          style={{
            position: 'absolute',
            left: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 3,
            width: 28,
            height: 28,
            borderRadius: '50%',
            background: 'var(--panel, #1e293b)',
            border: '1px solid var(--line, #334155)',
            color: 'var(--ink, #fff)',
            boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          ‹
        </button>
      )}

      {/* Nav Pills Bar */}
      <div
        ref={navContainerRef}
        onScroll={updateScrollState}
        className="subnav-pills-bar"
        role="tablist"
        aria-label={`${item.label} sub-navigation`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          overflowX: 'auto',
          padding: '4px 2px 8px 2px',
          margin: 0,
          scrollbarWidth: 'thin',
          scrollBehavior: 'smooth',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {showOverview && (
          <button
            ref={isOverview ? activeTabRef : null}
            role="tab"
            aria-selected={isOverview}
            className={`subnav-pill ${isOverview ? 'active' : ''}`}
            onClick={() => navigate(parentPath)}
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
          >
            Overview
          </button>
        )}
        {visibleChildren.map((child) => {
          const isActive = pathname === child.to;
          return (
            <button
              key={child.to}
              ref={isActive ? activeTabRef : null}
              role="tab"
              aria-selected={isActive}
              className={`subnav-pill ${isActive ? 'active' : ''}`}
              onClick={() => navigate(child.to)}
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              {child.label}
            </button>
          );
        })}
      </div>

      {/* Scroll indicator - Right */}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollBy(180)}
          className="subnav-scroll-btn right"
          aria-label="Scroll tabs right"
          style={{
            position: 'absolute',
            right: 0,
            top: '50%',
            transform: 'translateY(-50%)',
            zIndex: 3,
            width: 28,
            height: 28,
            borderRadius: '50%',
            background: 'var(--panel, #1e293b)',
            border: '1px solid var(--line, #334155)',
            color: 'var(--ink, #fff)',
            boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          ›
        </button>
      )}
    </div>
  );
}
