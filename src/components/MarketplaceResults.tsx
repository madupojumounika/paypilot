import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  Check,
  ExternalLink,
  Filter,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';

export type MarketplaceVariant = {
  title: string;
  label: string;
  url: string;
  image: string | null;
  price: string | null;
  merchant: string;
  selectionToken?: string | null;
};

export type MarketplaceProduct = {
  title: string;
  url: string;
  image: string | null;
  description: string | null;
  price: string | null;
  merchant: string;
  selectionToken?: string;
  variants?: MarketplaceVariant[];
  priceSource?: string;
};

export const MARKETPLACE_DEPARTMENTS = [
  { label: 'Wireless Headphones', query: 'Wireless noise cancelling headphones under ₹10,000' },
  { label: 'Coding Laptops', query: 'Laptop for coding under ₹60,000' },
  { label: '5G Smartphones', query: '5G smartphone with good camera under ₹25,000' },
  { label: 'Smartwatches', query: 'AMOLED smartwatch under ₹8,000' },
  { label: 'Mechanical Keyboards', query: 'Wireless mechanical keyboard under ₹9,000' },
  { label: 'IPS Monitors', query: '27 inch IPS monitor under ₹25,000' },
];

function parseInrAmount(price: string | null | undefined): number | null {
  if (!price || !/(?:₹|\bINR\b|\bRs\.?)/i.test(price)) return null;
  const match = price.match(
    /(?:₹|\bINR\b|\bRs\.?\s*)([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(?:INR|Rs\.?)/i,
  );
  const value = Number((match?.[1] || match?.[2] || '').replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function getBestPrice(product: MarketplaceProduct): number | null {
  const amounts = [
    parseInrAmount(product.price),
    ...(product.variants || []).map((v) => parseInrAmount(v.price)),
  ].filter((v): v is number => v !== null);
  return amounts.length ? Math.min(...amounts) : null;
}

function CardThumbnail({ src, title }: { src: string | null | undefined; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="ai-product-image-placeholder">
        <ShoppingBag size={30} />
        <span>Seller image unavailable</span>
      </div>
    );
  }
  return <img src={src} alt={title} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function MarketplaceDepartments({
  onSelect,
  disabled,
}: {
  onSelect: (query: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="pp-dept-bar" aria-label="Popular shopping categories">
      <span className="pp-dept-label">
        <Tag size={13} /> Browse departments:
      </span>
      <div className="pp-dept-chips">
        {MARKETPLACE_DEPARTMENTS.map((dept) => (
          <button
            key={dept.label}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(dept.query)}
          >
            {dept.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MarketplaceProductBoard({
  products,
  budget,
  isGuest,
  savedUrls,
  shoppingBusy,
  shoppingStage,
  onSave,
  onProtect,
  onConfirmManualPrice,
  onGuestAuth,
  onCompareSelectionChange,
}: {
  products: MarketplaceProduct[];
  budget: number;
  isGuest?: boolean;
  savedUrls?: Set<string>;
  shoppingBusy?: boolean;
  shoppingStage?: 'idle' | 'protect' | 'approved' | 'checkout' | 'paid';
  onSave?: (item: MarketplaceProduct) => void;
  onProtect?: (item: MarketplaceProduct) => void;
  onConfirmManualPrice?: (item: MarketplaceProduct, amountINR: number) => void;
  onGuestAuth?: () => void;
  onCompareSelectionChange?: (selectedUrls: string[]) => void;
}) {
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'budget-fit'>('featured');
  const [sellerFilter, setSellerFilter] = useState<string>('ALL');
  const [pricedOnly, setPricedOnly] = useState(false);
  const [withinBudgetOnly, setWithinBudgetOnly] = useState(false);
  const [compareUrls, setCompareUrls] = useState<string[]>([]);
  const [manualPriceUrl, setManualPriceUrl] = useState<string | null>(null);
  const [manualPriceInput, setManualPriceInput] = useState<string>('');

  const sellers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.merchant, (counts.get(p.merchant) || 0) + 1);
    }
    return [...counts.entries()];
  }, [products]);

  const lowestVerifiedPrice = useMemo(() => {
    const prices = products.map(getBestPrice).filter((v): v is number => v !== null);
    return prices.length ? Math.min(...prices) : null;
  }, [products]);

  const displayed = useMemo(() => {
    let list = products.filter((item) => {
      if (sellerFilter !== 'ALL' && item.merchant !== sellerFilter) return false;
      const amount = getBestPrice(item);
      if (pricedOnly && amount === null) return false;
      if (withinBudgetOnly && (amount === null || (budget > 0 && amount > budget))) return false;
      return true;
    });

    if (sortBy === 'price-asc') {
      list = [...list].sort(
        (a, b) => (getBestPrice(a) ?? Number.POSITIVE_INFINITY) - (getBestPrice(b) ?? Number.POSITIVE_INFINITY),
      );
    } else if (sortBy === 'price-desc') {
      list = [...list].sort((a, b) => (getBestPrice(b) ?? -1) - (getBestPrice(a) ?? -1));
    } else if (sortBy === 'budget-fit') {
      list = [...list].sort((a, b) => {
        const pa = getBestPrice(a);
        const pb = getBestPrice(b);
        const fitA = pa !== null && budget > 0 && pa <= budget ? 0 : pa !== null ? 1 : 2;
        const fitB = pb !== null && budget > 0 && pb <= budget ? 0 : pb !== null ? 1 : 2;
        if (fitA !== fitB) return fitA - fitB;
        return (pa ?? Number.POSITIVE_INFINITY) - (pb ?? Number.POSITIVE_INFINITY);
      });
    }
    return list;
  }, [products, sellerFilter, pricedOnly, withinBudgetOnly, sortBy, budget]);

  const toggleCompare = (url: string) => {
    setCompareUrls((prev) => {
      const next = prev.includes(url) ? prev.filter((u) => u !== url) : [...prev.slice(-2), url];
      onCompareSelectionChange?.(next);
      return next;
    });
  };

  const resetFilters = () => {
    setSortBy('featured');
    setSellerFilter('ALL');
    setPricedOnly(false);
    setWithinBudgetOnly(false);
  };

  return (
    <div className="ai-visual-products">
      <div className="ai-products-heading">
        <div>
          <h3>Verified marketplace results</h3>
          <p>Filter by seller, sort by INR price, or select offers to compare side-by-side.</p>
        </div>
        <span>
          Showing {displayed.length} of {products.length}
        </span>
      </div>

      <div className="pp-mkt-toolbar">
        <div className="pp-mkt-sellers">
          <button
            type="button"
            className={sellerFilter === 'ALL' ? 'is-active' : ''}
            onClick={() => setSellerFilter('ALL')}
          >
            All sellers ({products.length})
          </button>
          {sellers.map(([merchant, count]) => (
            <button
              key={merchant}
              type="button"
              className={sellerFilter === merchant ? 'is-active' : ''}
              onClick={() => setSellerFilter(merchant)}
            >
              {merchant} ({count})
            </button>
          ))}
        </div>

        <div className="pp-mkt-controls">
          <label className="pp-mkt-toggle">
            <input
              type="checkbox"
              checked={pricedOnly}
              onChange={(e) => setPricedOnly(e.target.checked)}
            />
            <span>Verified INR only</span>
          </label>
          {budget > 0 && (
            <label className="pp-mkt-toggle">
              <input
                type="checkbox"
                checked={withinBudgetOnly}
                onChange={(e) => setWithinBudgetOnly(e.target.checked)}
              />
              <span>Under ₹{budget.toLocaleString('en-IN')}</span>
            </label>
          )}
          <div className="pp-mkt-sort">
            <ArrowUpDown size={13} />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort products"
            >
              <option value="featured">Sort: Relevance</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="budget-fit">Budget Fit First</option>
            </select>
          </div>
        </div>
      </div>

      {compareUrls.length > 0 && (
        <div className="pp-mkt-compare-bar">
          <span>
            <SlidersHorizontal size={14} /> {compareUrls.length} product{compareUrls.length === 1 ? '' : 's'} pinned in comparison table below
          </span>
          <button
            type="button"
            className="text-action"
            onClick={() => {
              setCompareUrls([]);
              onCompareSelectionChange?.([]);
            }}
          >
            Clear selection
          </button>
        </div>
      )}

      {displayed.length === 0 ? (
        <div className="pp-mkt-empty">
          <Filter size={20} />
          <strong>No listings match the current filters</strong>
          <span>Try clearing one of the seller or price filters to see all {products.length} results.</span>
          <button type="button" className="secondary-button" onClick={resetFilters}>
            Reset marketplace filters
          </button>
        </div>
      ) : (
        <div className="ai-product-grid">
          {displayed.map((item) => {
            const bestAmount = getBestPrice(item);
            const isLowest =
              bestAmount !== null && lowestVerifiedPrice !== null && bestAmount === lowestVerifiedPrice;
            const withinBudget = bestAmount !== null && budget > 0 && bestAmount <= budget;
            const overBudget = bestAmount !== null && budget > 0 && bestAmount > budget;
            const isSaved = Boolean(savedUrls?.has(item.url));
            const isCompared = compareUrls.includes(item.url);

            return (
              <article className={`ai-product-card pp-mkt-card${isCompared ? ' is-compared' : ''}`} key={item.url}>
                <div className="pp-mkt-media-wrap">
                  <a className="ai-product-image" href={item.url} target="_blank" rel="noreferrer">
                    <CardThumbnail src={item.image} title={item.title} />
                  </a>
                  <div className="pp-mkt-badges">
                    {isLowest && <span className="pp-badge best">Best price</span>}
                    {withinBudget && !isLowest && <span className="pp-badge fit">Within budget</span>}
                    {overBudget && <span className="pp-badge over">Over budget</span>}
                  </div>
                  <label className="pp-mkt-compare-check" title="Pin to comparison table">
                    <input
                      type="checkbox"
                      checked={isCompared}
                      onChange={() => toggleCompare(item.url)}
                    />
                    <span>Compare</span>
                  </label>
                </div>

                <div className="ai-product-card-body">
                  <div className="pp-mkt-merchant-row">
                    <span className="ai-product-merchant">{item.merchant}</span>
                    {bestAmount !== null && (
                      <span className="pp-verified-tag">
                        <ShieldCheck size={11} /> Verified INR
                      </span>
                    )}
                  </div>
                  <h4>{item.title}</h4>

                  {item.variants?.length ? (
                    <span className="ai-price-unavailable">Select a colour variant below</span>
                  ) : item.price ? (
                    <div className="pp-mkt-price-block">
                      <strong className="ai-product-price">{item.price}</strong>
                      {withinBudget && budget > 0 && bestAmount !== null && (
                        <small className="pp-fit-note">
                          Save ₹{(budget - bestAmount).toLocaleString('en-IN')} under budget
                        </small>
                      )}
                      {overBudget && budget > 0 && bestAmount !== null && (
                        <small className="pp-over-note">
                          ₹{(bestAmount - budget).toLocaleString('en-IN')} above budget
                        </small>
                      )}
                    </div>
                  ) : (
                    <span className="ai-price-unavailable">Check seller page for live price</span>
                  )}

                  {item.description && <p>{item.description}</p>}

                  {!isGuest && onSave && (
                    <button
                      type="button"
                      className="text-action save-product-action"
                      onClick={() => onSave(item)}
                      disabled={isSaved}
                    >
                      {isSaved ? (
                        <>
                          <Check size={13} /> Saved to shortlist
                        </>
                      ) : (
                        <>
                          <Bookmark size={13} /> Save to shortlist
                        </>
                      )}
                    </button>
                  )}

                  {!isGuest && onProtect ? (
                    item.variants?.length ? (
                      <div className="ai-variant-list">
                        <span className="ai-variant-heading">Available colours</span>
                        {item.variants.map((variant) => (
                          <div className="ai-variant-row" key={variant.url}>
                            <span>
                              {variant.label} · {variant.price || 'Price not verified'}
                            </span>
                            {variant.selectionToken ? (
                              <button
                                type="button"
                                className="text-action request-approval-action"
                                onClick={() =>
                                  onProtect({
                                    ...item,
                                    title: variant.title,
                                    url: variant.url,
                                    image: variant.image,
                                    price: variant.price,
                                    merchant: variant.merchant,
                                    selectionToken: variant.selectionToken || undefined,
                                  })
                                }
                                disabled={
                                  shoppingBusy ||
                                  shoppingStage === 'protect' ||
                                  shoppingStage === 'approved' ||
                                  shoppingStage === 'checkout'
                                }
                              >
                                {shoppingBusy
                                  ? 'Preparing…'
                                  : shoppingStage === 'protect'
                                    ? 'Review below'
                                    : shoppingStage === 'approved' || shoppingStage === 'checkout'
                                      ? 'In checkout'
                                      : `Choose & protect ${variant.label}`}
                              </button>
                            ) : (
                              <a className="ai-product-view-link" href={variant.url} target="_blank" rel="noreferrer">
                                Verify offer <ExternalLink size={13} />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : item.selectionToken ? (
                      <button
                        type="button"
                        className="text-action request-approval-action"
                        onClick={() => onProtect(item)}
                        disabled={
                          shoppingBusy ||
                          shoppingStage === 'protect' ||
                          shoppingStage === 'approved' ||
                          shoppingStage === 'checkout'
                        }
                      >
                        {shoppingBusy
                          ? 'Preparing…'
                          : shoppingStage === 'protect'
                            ? 'Request created · review below'
                            : shoppingStage === 'approved' || shoppingStage === 'checkout'
                              ? 'Continue in purchase flow below'
                              : 'Choose & protect purchase'}
                      </button>
                    ) : manualPriceUrl === item.url ? (
                      <form
                        className="pp-manual-price-box"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const amount = Number(manualPriceInput);
                          if (!Number.isFinite(amount) || amount <= 0 || !onConfirmManualPrice) return;
                          onConfirmManualPrice(item, amount);
                          setManualPriceUrl(null);
                          setManualPriceInput('');
                        }}
                      >
                        <small>
                          Check price on{' '}
                          <a href={item.url} target="_blank" rel="noreferrer">
                            {item.merchant}
                          </a>{' '}
                          and enter exact ₹ amount:
                        </small>
                        <div className="pp-manual-price-row">
                          <span>₹</span>
                          <input
                            type="number"
                            min={1}
                            step="1"
                            value={manualPriceInput}
                            onChange={(e) => setManualPriceInput(e.target.value)}
                            placeholder="e.g. 1999"
                            aria-label="Seller price in INR"
                            required
                          />
                          <button
                            type="submit"
                            className="pp-manual-go"
                            disabled={shoppingBusy || !manualPriceInput || Number(manualPriceInput) <= 0}
                          >
                            {shoppingBusy ? '…' : 'Choose'}
                          </button>
                          <button
                            type="button"
                            className="pp-manual-cancel"
                            onClick={() => {
                              setManualPriceUrl(null);
                              setManualPriceInput('');
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="text-action request-approval-action"
                        disabled={
                          shoppingBusy ||
                          shoppingStage === 'protect' ||
                          shoppingStage === 'approved' ||
                          shoppingStage === 'checkout'
                        }
                        onClick={() => {
                          setManualPriceUrl(item.url);
                          setManualPriceInput('');
                        }}
                      >
                        {shoppingStage === 'protect'
                          ? 'Request created · review below'
                          : shoppingStage === 'approved' || shoppingStage === 'checkout'
                            ? 'Continue in purchase flow below'
                            : 'Enter seller price & choose'}
                      </button>
                    )
                  ) : (
                    onGuestAuth && (
                      <button type="button" className="text-action request-approval-action" onClick={onGuestAuth}>
                        Sign in to save or protect purchase
                      </button>
                    )
                  )}

                  <a className="ai-product-view-link" href={item.url} target="_blank" rel="noreferrer">
                    View on {item.merchant} <ExternalLink size={13} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
