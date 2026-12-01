import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  CreditCard,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';

export type FxRatesSnapshot = {
  base: 'INR';
  rates: Record<'USD' | 'EUR' | 'GBP' | 'AED' | 'JPY', number>;
  date: string;
  source: string;
  isLive: boolean;
};

const FALLBACK_RATES: FxRatesSnapshot = {
  base: 'INR',
  rates: {
    USD: 0.01183,
    EUR: 0.01112,
    GBP: 0.00942,
    AED: 0.04345,
    JPY: 1.815,
  },
  date: 'Reference baseline',
  source: 'Indicative reference rate',
  isLive: false,
};

const CURRENCY_META: Record<
  'USD' | 'EUR' | 'GBP' | 'AED' | 'JPY',
  { symbol: string; label: string; flag: string }
> = {
  USD: { symbol: '$', label: 'US Dollar', flag: '🇺🇸' },
  EUR: { symbol: '€', label: 'Euro', flag: '🇪🇺' },
  GBP: { symbol: '£', label: 'British Pound', flag: '🇬🇧' },
  AED: { symbol: 'د.إ', label: 'UAE Dirham', flag: '🇦🇪' },
  JPY: { symbol: '¥', label: 'Japanese Yen', flag: '🇯🇵' },
};

export function useLiveFxRates() {
  const [snapshot, setSnapshot] = useState<FxRatesSnapshot>(FALLBACK_RATES);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        'https://api.frankfurter.dev/v1/latest?base=INR&symbols=USD,EUR,GBP,AED,JPY',
        { signal: AbortSignal.timeout(6000) },
      );
      if (!response.ok) throw new Error('FX unavailable');
      const data = await response.json();
      if (data?.rates?.USD && data?.rates?.EUR && data?.rates?.GBP) {
        setSnapshot({
          base: 'INR',
          rates: {
            USD: Number(data.rates.USD) || FALLBACK_RATES.rates.USD,
            EUR: Number(data.rates.EUR) || FALLBACK_RATES.rates.EUR,
            GBP: Number(data.rates.GBP) || FALLBACK_RATES.rates.GBP,
            AED: Number(data.rates.AED) || FALLBACK_RATES.rates.AED,
            JPY: Number(data.rates.JPY) || FALLBACK_RATES.rates.JPY,
          },
          date: String(data.date || 'Today'),
          source: 'European Central Bank via Frankfurter',
          isLive: true,
        });
      }
    } catch {
      // Keep indicative fallback if offline or blocked
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  return { snapshot, loading, refresh };
}

type PresetScenario = {
  id: string;
  label: string;
  query: string;
  budget: number;
  items: { title: string; merchant: string; price: number; note: string; verified: boolean; thumb: string }[];
};

const SCENARIOS: PresetScenario[] = [
  {
    id: 'headphones',
    label: 'Headphones under ₹10,000',
    query: 'Wireless noise cancelling headphones under ₹10,000',
    budget: 10000,
    items: [
      { title: 'Sony WH-CH720N Wireless ANC', merchant: 'Amazon.in', price: 8990, note: 'Lowest verified price · Within budget', verified: true, thumb: '/images/feature-research.jpg' },
      { title: 'Sennheiser Accentum Wireless', merchant: 'Flipkart', price: 9990, note: '50h battery · Within budget', verified: true, thumb: '/images/step-compare.jpg' },
      { title: 'Replacement Ear Cushions Pack', merchant: 'Third-party', price: 799, note: 'Filtered out: accessory listing', verified: false, thumb: '/images/step-describe.jpg' },
    ],
  },
  {
    id: 'laptop',
    label: 'Coding laptop under ₹60,000',
    query: 'Laptop for coding under ₹60,000',
    budget: 60000,
    items: [
      { title: 'Lenovo IdeaPad Slim 5 (16GB / 512GB)', merchant: 'Lenovo India', price: 54990, note: 'Best value · ₹5,010 under limit', verified: true, thumb: '/images/step-describe.jpg' },
      { title: 'ASUS Vivobook 16 Ryzen 7', merchant: 'Amazon.in', price: 57990, note: '16" display · Within budget', verified: true, thumb: '/images/feature-budget.jpg' },
      { title: 'MacBook Air M2 (256GB)', merchant: 'Apple Store', price: 79900, note: 'Flagged: exceeds ₹60,000 rule', verified: true, thumb: '/images/feature-research.jpg' },
    ],
  },
  {
    id: 'keyboard',
    label: 'Mechanical keyboard under ₹9,000',
    query: 'Wireless ergonomic mechanical keyboard under ₹9,000',
    budget: 9000,
    items: [
      { title: 'Keychron K2 Pro QMK/VIA Wireless', merchant: 'Keychron.in', price: 8499, note: 'Hot-swappable · Within budget', verified: true, thumb: '/images/step-compare.jpg' },
      { title: 'Logitech MX Mechanical Mini', merchant: 'Amazon.in', price: 12495, note: 'Flagged: over ₹9,000 budget', verified: true, thumb: '/images/step-describe.jpg' },
      { title: 'Coiled USB-C Aviator Cable', merchant: 'Accessory', price: 1199, note: 'Filtered out: accessory only', verified: false, thumb: '/images/feature-approval.jpg' },
    ],
  },
];

const AUDIENCE_MODES = [
  {
    id: 'shoppers',
    label: 'Smart Shoppers',
    badge: 'RESEARCH & COMPARE',
    headline: 'Skip 20 open tabs. Compare verified INR offers in seconds.',
    cards: [
      {
        title: 'Accessory & spam filtering',
        desc: 'Automatically strips out cables, cases, and clickbait buying guides so you only review real products.',
        metric: 'Verified listings only',
      },
      {
        title: 'Side-by-side seller clarity',
        desc: 'Compare multiple merchants and color variants in one clean table with explicit budget checks.',
        metric: 'Zero guessed prices',
      },
      {
        title: 'Saved price snapshots',
        desc: 'Bookmark candidate items to your shortlist and refresh live seller pricing whenever you are ready.',
        metric: '1-click re-verify',
      },
    ],
  },
  {
    id: 'budget',
    label: 'Budget & Controls',
    badge: 'SPENDING GUARDRAILS',
    headline: 'Set hard spending rules before AI ever suggests a checkout.',
    cards: [
      {
        title: 'Category & amount limits',
        desc: 'Create granular INR caps for Electronics, Software, Travel, or All Purchases enforced server-side.',
        metric: 'Backend enforced',
      },
      {
        title: 'Human-in-the-loop gate',
        desc: 'Every purchase enters your Approvals queue with original goal, reason, and rejected alternatives.',
        metric: 'Zero auto-spend',
      },
      {
        title: 'Append-only audit trail',
        desc: 'Every request, approval, decline, and FX quote is logged with timestamps and downloadable receipts.',
        metric: 'Full transparency',
      },
    ],
  },
  {
    id: 'sandbox',
    label: 'PayPal Sandbox Flow',
    badge: 'CROSS-BORDER CHECKOUT',
    headline: 'Real INR → USD conversion quotes with PayPal Orders v2 capture.',
    cards: [
      {
        title: 'ECB reference FX quotes',
        desc: 'Generate a 5-minute conversion estimate from INR to USD backed by European Central Bank rates.',
        metric: 'Live ECB feed',
      },
      {
        title: 'Server-verified capture',
        desc: 'PayPal Checkout Orders v2 creates, authorizes, and verifies captured USD amounts before issuing receipts.',
        metric: 'Orders v2 API',
      },
      {
        title: 'Instant digital receipts',
        desc: 'Downloadable and printable payment receipts linked directly to your Activity ledger and PayPal capture ID.',
        metric: 'Audit-ready',
      },
    ],
  },
] as const;

type LandingInteractiveProps = {
  onTryShopping: (initialQuery?: string) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  fx: ReturnType<typeof useLiveFxRates>;
};

export function LandingInteractiveHub({ onTryShopping, onOpenAuth, fx }: LandingInteractiveProps) {
  const [activeTab, setActiveTab] = useState<'shop' | 'approve' | 'fx'>('shop');
  const [scenarioId, setScenarioId] = useState<string>(SCENARIOS[0].id);
  const [simBudget, setSimBudget] = useState<number>(10000);
  const [customQuery, setCustomQuery] = useState<string>('');

  // Approval simulator state
  const [ruleCapEnabled, setRuleCapEnabled] = useState(true);
  const [ruleHumanLock, setRuleHumanLock] = useState(true);
  const [simDecision, setSimDecision] = useState<'pending' | 'approved' | 'declined'>('pending');
  const [simItemIdx, setSimItemIdx] = useState<0 | 1>(0);

  // FX calculator state
  const [fxAmountInr, setFxAmountInr] = useState<string>('12500');
  const [fxCurrency, setFxCurrency] = useState<'USD' | 'EUR' | 'GBP' | 'AED' | 'JPY'>('USD');

  // Audience mode switcher
  const [audienceId, setAudienceId] = useState<(typeof AUDIENCE_MODES)[number]['id']>('shoppers');

  const scenario = SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0];
  const simItems = [
    { name: 'Keychron K2 Pro Mechanical Keyboard', merchant: 'Keychron India', amount: 8499, category: 'Electronics' },
    { name: 'Sony WH-1000XM5 ANC Headphones', merchant: 'Amazon.in', amount: 24990, category: 'Electronics' },
  ];
  const activeSimItem = simItems[simItemIdx];
  const exceedsSimCap = ruleCapEnabled && activeSimItem.amount > 15000;

  const numericInr = Math.max(0, Number(fxAmountInr) || 0);
  const activeRate = fx.snapshot.rates[fxCurrency];
  const convertedAmount = numericInr * activeRate;
  const inverseRate = activeRate > 0 ? 1 / activeRate : 0;
  const bankMarkupSavingsInr = numericInr * 0.035;

  const audience = AUDIENCE_MODES.find((a) => a.id === audienceId) || AUDIENCE_MODES[0];

  return (
    <>
      <section className="pp-product-band" id="pp-interactive-hub">
        <div className="pp-product-band-inner pp-interactive-band-inner">
          <div className="pp-product-band-copy">
            <div className="pp-kicker"><span /> INTERACTIVE COMMAND DECK</div>
            <h2>
              Experience the full flow.<br />
              <em>Before you even sign up.</em>
            </h2>
            <p>
              Test how PayPilot researches products, enforces your spending rules, and converts INR to USD for PayPal Sandbox checkout—live right here.
            </p>

            <div className="pp-hub-tabs" role="tablist" aria-label="PayPilot interactive capabilities">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'shop'}
                className={activeTab === 'shop' ? 'is-active' : ''}
                onClick={() => setActiveTab('shop')}
              >
                <Search size={15} />
                <span>AI Shopper</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'approve'}
                className={activeTab === 'approve' ? 'is-active' : ''}
                onClick={() => setActiveTab('approve')}
              >
                <ShieldCheck size={15} />
                <span>Approval Gate</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'fx'}
                className={activeTab === 'fx' ? 'is-active' : ''}
                onClick={() => setActiveTab('fx')}
              >
                <ArrowRightLeft size={15} />
                <span>PayPal FX Calc</span>
              </button>
            </div>

            <div className="pp-hub-cta-row">
              <button
                type="button"
                className="pp-blue-button"
                onClick={() => onTryShopping(customQuery.trim() || scenario.query)}
              >
                Launch live AI shopping <ArrowUpRight size={16} />
              </button>
              <button
                type="button"
                className="pp-text-button"
                onClick={() => onOpenAuth('register')}
              >
                Create free workspace <ArrowUpRight size={15} />
              </button>
            </div>
          </div>

          <div className="pp-app-preview pp-interactive-card">
            <div className="pp-app-top">
              <span>
                <i /> PayPilot Sandbox
              </span>
              <span>
                {activeTab === 'shop'
                  ? 'LIVE SHORTLIST SIMULATOR'
                  : activeTab === 'approve'
                    ? 'GUARDRAIL ENGINE'
                    : fx.snapshot.isLive
                      ? 'LIVE ECB RATES'
                      : 'FX ESTIMATOR'}
              </span>
            </div>

            {activeTab === 'shop' && (
              <div className="pp-sim-body">
                <div className="pp-sim-chips">
                  {SCENARIOS.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      className={scenarioId === item.id ? 'is-active' : ''}
                      onClick={() => {
                        setScenarioId(item.id);
                        setSimBudget(item.budget);
                        setCustomQuery(item.query);
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="pp-sim-search-box">
                  <Search size={15} />
                  <input
                    value={customQuery || scenario.query}
                    onChange={(e) => setCustomQuery(e.target.value)}
                    placeholder="Ask PayPilot what to research..."
                    aria-label="Try a shopping query"
                  />
                  <button
                    type="button"
                    className="pp-sim-go"
                    onClick={() => onTryShopping(customQuery.trim() || scenario.query)}
                  >
                    Search live
                  </button>
                </div>

                <div className="pp-sim-budget-row">
                  <div>
                    <small>BUDGET LIMIT</small>
                    <strong>₹{simBudget.toLocaleString('en-IN')}</strong>
                  </div>
                  <input
                    type="range"
                    min={5000}
                    max={90000}
                    step={1000}
                    value={simBudget}
                    onChange={(e) => setSimBudget(Number(e.target.value))}
                    aria-label="Adjust sample budget limit"
                  />
                </div>

                <div className="pp-sim-list">
                  {scenario.items.map((item) => {
                    const withinBudget = item.price <= simBudget;
                    return (
                      <div
                        className={`pp-sim-item ${!item.verified ? 'is-filtered' : withinBudget ? 'is-fit' : 'is-over'}`}
                        key={item.title}
                      >
                        <img className="pp-sim-thumb-img" src={item.thumb} alt={item.title} />
                        <div className="pp-sim-item-copy">
                          <b>{item.title}</b>
                          <small>
                            {item.merchant} ·{' '}
                            {!item.verified
                              ? 'Filtered out (accessory)'
                              : withinBudget
                                ? 'Fits budget guardrail'
                                : `Over budget by ₹${(item.price - simBudget).toLocaleString('en-IN')}`}
                          </small>
                        </div>
                        <div className="pp-sim-item-price">
                          <strong>₹{item.price.toLocaleString('en-IN')}</strong>
                          <span className={!item.verified ? 'tag-muted' : withinBudget ? 'tag-good' : 'tag-warn'}>
                            {!item.verified ? 'Filtered' : withinBudget ? 'Verified' : 'Over cap'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'approve' && (
              <div className="pp-sim-body">
                <div className="pp-sim-switch-row">
                  <button
                    type="button"
                    className={simItemIdx === 0 ? 'is-active' : ''}
                    onClick={() => {
                      setSimItemIdx(0);
                      setSimDecision('pending');
                    }}
                  >
                    ₹8,499 Keyboard
                  </button>
                  <button
                    type="button"
                    className={simItemIdx === 1 ? 'is-active' : ''}
                    onClick={() => {
                      setSimItemIdx(1);
                      setSimDecision('pending');
                    }}
                  >
                    ₹24,990 Headphones
                  </button>
                </div>

                <div className="pp-sim-approval-card">
                  <div className="pp-sim-approval-head">
                    <div>
                      <small>PURCHASE REQUEST · {activeSimItem.category.toUpperCase()}</small>
                      <h4>{activeSimItem.name}</h4>
                      <span>{activeSimItem.merchant} · Verified INR offer</span>
                    </div>
                    <strong>₹{activeSimItem.amount.toLocaleString('en-IN')}</strong>
                  </div>

                  <div className="pp-sim-rules">
                    <label>
                      <input
                        type="checkbox"
                        checked={ruleCapEnabled}
                        onChange={(e) => {
                          setRuleCapEnabled(e.target.checked);
                          setSimDecision('pending');
                        }}
                      />
                      <span>Spending rule: Cap single item at ₹15,000</span>
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={ruleHumanLock}
                        onChange={(e) => setRuleHumanLock(e.target.checked)}
                      />
                      <span>Require explicit human approval before PayPal</span>
                    </label>
                  </div>

                  <div className={`pp-sim-policy ${exceedsSimCap ? 'is-blocked' : 'is-pass'}`}>
                    {exceedsSimCap ? <X size={15} /> : <ShieldCheck size={15} />}
                    <span>
                      {exceedsSimCap
                        ? 'Blocked by ₹15,000 spending rule — increase rule cap or decline.'
                        : ruleHumanLock
                          ? 'Policy checks passed. Waiting for your explicit approval.'
                          : 'Policy checks passed. Ready for PayPal checkout review.'}
                    </span>
                  </div>

                  {simDecision === 'pending' ? (
                    <div className="pp-sim-actions">
                      <button
                        type="button"
                        className="pp-sim-btn-secondary"
                        onClick={() => setSimDecision('declined')}
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        className="pp-sim-btn-primary"
                        disabled={exceedsSimCap}
                        onClick={() => setSimDecision('approved')}
                      >
                        Approve & preview PayPal
                      </button>
                    </div>
                  ) : (
                    <div className={`pp-sim-decision ${simDecision}`}>
                      {simDecision === 'approved' ? <CheckCircle2 size={16} /> : <Clock3 size={16} />}
                      <div>
                        <strong>
                          {simDecision === 'approved'
                            ? 'Approved in audit log — ready for INR → USD quote'
                            : 'Declined — ₹0 charged, budget untouched'}
                        </strong>
                        <small>No funds move until PayPal Sandbox capture confirms.</small>
                      </div>
                      <button type="button" onClick={() => setSimDecision('pending')}>
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'fx' && (
              <div className="pp-sim-body">
                <div className="pp-fx-box">
                  <div className="pp-fx-input-group">
                    <label>
                      <span>PURCHASE AMOUNT (INR)</span>
                      <div className="pp-fx-input-wrap">
                        <b>₹</b>
                        <input
                          type="number"
                          min={1}
                          value={fxAmountInr}
                          onChange={(e) => setFxAmountInr(e.target.value)}
                          aria-label="Amount in Indian Rupees"
                        />
                      </div>
                    </label>

                    <label>
                      <span>CHECKOUT CURRENCY</span>
                      <select
                        value={fxCurrency}
                        onChange={(e) =>
                          setFxCurrency(e.target.value as 'USD' | 'EUR' | 'GBP' | 'AED' | 'JPY')
                        }
                        aria-label="Target currency"
                      >
                        {Object.entries(CURRENCY_META).map(([code, meta]) => (
                          <option key={code} value={code}>
                            {meta.flag} {code} — {meta.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="pp-fx-result">
                    <div>
                      <small>ESTIMATED {fxCurrency} PAYOUT</small>
                      <strong>
                        {CURRENCY_META[fxCurrency].symbol}
                        {convertedAmount.toLocaleString('en-US', {
                          minimumFractionDigits: fxCurrency === 'JPY' ? 0 : 2,
                          maximumFractionDigits: fxCurrency === 'JPY' ? 0 : 2,
                        })}{' '}
                        <span>{fxCurrency}</span>
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="pp-fx-refresh"
                      onClick={() => void fx.refresh()}
                      title="Refresh ECB rate"
                    >
                      <RefreshCw size={14} className={fx.loading ? 'spin' : ''} />
                    </button>
                  </div>

                  <div className="pp-fx-meta-grid">
                    <div>
                      <small>Reference rate</small>
                      <span>
                        1 {fxCurrency} = ₹{inverseRate.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <small>Rate date</small>
                      <span>{fx.snapshot.date}</span>
                    </div>
                    <div>
                      <small>Hidden fee warning</small>
                      <span>Saves ~₹{Math.round(bankMarkupSavingsInr).toLocaleString('en-IN')} vs 3.5% markup</span>
                    </div>
                  </div>

                  <div className="pp-fx-paypal-preview">
                    <CreditCard size={15} />
                    <span>
                      PayPilot issues a 5-minute ECB quote before opening PayPal Sandbox Orders v2.
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="pp-app-disclaimer">
              <Globe size={12} />
              <span>
                {activeTab === 'fx'
                  ? `${fx.snapshot.source} · Interactive preview`
                  : 'Interactive PayPilot preview · Click "Launch live AI shopping" to search real sellers'}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="pp-audience-section">
        <div className="pp-audience-inner">
          <div className="pp-audience-header">
            <div>
              <div className="pp-kicker"><span /> BUILT LIKE MODERN FINTECH</div>
              <h2>One platform. Every control you need to shop and pay safely.</h2>
            </div>
            <div className="pp-audience-pills" role="tablist" aria-label="Use cases">
              {AUDIENCE_MODES.map((mode) => (
                <button
                  type="button"
                  key={mode.id}
                  role="tab"
                  aria-selected={audienceId === mode.id}
                  className={audienceId === mode.id ? 'is-active' : ''}
                  onClick={() => setAudienceId(mode.id)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pp-audience-subhead">
            <span>{audience.badge}</span>
            <h3>{audience.headline}</h3>
          </div>

          <div className="pp-audience-grid">
            {audience.cards.map((card, i) => (
              <article className="pp-audience-card" key={card.title}>
                <div className="pp-audience-card-top">
                  <span className="pp-audience-num">0{i + 1}</span>
                  <span className="pp-audience-metric">{card.metric}</span>
                </div>
                <h4>{card.title}</h4>
                <p>{card.desc}</p>
                <button
                  type="button"
                  className="pp-inline-link"
                  onClick={() =>
                    audienceId === 'shoppers'
                      ? onTryShopping()
                      : onOpenAuth('register')
                  }
                >
                  {audienceId === 'shoppers' ? 'Try AI shopping' : 'Open workspace'}{' '}
                  <ArrowUpRight size={14} />
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
