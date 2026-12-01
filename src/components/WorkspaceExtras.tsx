import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCircle2,
  CircleHelp,
  CreditCard,
  LockKeyhole,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { useLiveFxRates } from './LandingInteractive';

export type WorkspaceTx = {
  id: string;
  approvalId?: string;
  name: string;
  detail: string;
  amount: number;
  date: string;
  status: 'Completed' | 'Pending' | 'Approved' | 'Declined' | 'Failed';
  initials: string;
  tone: string;
  category: string;
};

export type WorkspaceApproval = {
  id: string;
  name: string;
  detail: string;
  amount: number;
  kind: string;
  merchant: string;
  status: string;
  createdAt: string;
};

export type PayPalReceiptLike = {
  receiptNumber: string;
  transactionId: string;
  merchant: string;
  item: string;
  amountINR: number;
  amountUSD: number;
  currency: string;
  paypalOrderId: string;
  paypalCaptureId: string;
  capturedAt: string;
  status: string;
  note: string;
};

export type SystemHealth = {
  status: string;
  databaseConfigured?: boolean;
  paymentsEnabled?: boolean;
  paymentEnvironment?: string;
} | null;

export function exportTransactionsCsv(rows: WorkspaceTx[]) {
  const escapeCell = (value: string | number) => {
    const str = String(value ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = ['Merchant', 'Item', 'Category', 'Date', 'Amount (INR)', 'Status'];
  const lines = [
    header.join(','),
    ...rows.map((row) =>
      [
        escapeCell(row.name),
        escapeCell(row.detail),
        escapeCell(row.category),
        escapeCell(new Date(row.date).toISOString()),
        escapeCell(row.amount.toFixed(2)),
        escapeCell(row.status),
      ].join(','),
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `paypilot-activity-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadReceiptText(receipt: PayPalReceiptLike) {
  const lines = [
    'PAYPILOT AI — PAYPAL SANDBOX PAYMENT RECEIPT',
    '===========================================',
    `Receipt Number   : ${receipt.receiptNumber}`,
    `Status           : ${receipt.status}`,
    `Item             : ${receipt.item}`,
    `Merchant         : ${receipt.merchant}`,
    `Approved INR     : INR ${receipt.amountINR.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `Captured USD     : USD ${receipt.amountUSD.toFixed(2)}`,
    `PayPal Order ID  : ${receipt.paypalOrderId}`,
    `PayPal Capture ID: ${receipt.paypalCaptureId}`,
    `Captured At      : ${new Date(receipt.capturedAt).toLocaleString()}`,
    '',
    `Note: ${receipt.note}`,
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${receipt.receiptNumber || 'paypilot-receipt'}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function NotificationPopover({
  open,
  onClose,
  pendingApprovals,
  transactions,
  budgetUsedPct,
  budgetThreshold,
  onOpenApprovals,
  onOpenActivity,
  onOpenSettings,
  onOpenReceipt,
}: {
  open: boolean;
  onClose: () => void;
  pendingApprovals: WorkspaceApproval[];
  transactions: WorkspaceTx[];
  budgetUsedPct: number;
  budgetThreshold: number;
  onOpenApprovals: () => void;
  onOpenActivity: () => void;
  onOpenSettings: () => void;
  onOpenReceipt: (txId: string) => void;
}) {
  if (!open) return null;

  const recentCompleted = transactions.filter((t) => t.status === 'Completed').slice(0, 2);
  const hasBudgetWarning = budgetUsedPct >= budgetThreshold;

  return (
    <div className="pp-notif-popover panel" role="dialog" aria-label="Workspace notifications">
      <div className="pp-notif-head">
        <div>
          <strong>Notifications</strong>
          <span>Live workspace alerts</span>
        </div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Close notifications">
          <X size={15} />
        </button>
      </div>

      <div className="pp-notif-list">
        {pendingApprovals.map((item) => (
          <div className="pp-notif-item is-alert" key={item.id}>
            <span className="pp-notif-icon warn">
              <ShieldCheck size={15} />
            </span>
            <div className="pp-notif-copy">
              <strong>Approval needed · ₹{item.amount.toLocaleString('en-IN')}</strong>
              <span>{item.name} ({item.merchant})</span>
            </div>
            <button
              type="button"
              className="text-action"
              onClick={() => {
                onClose();
                onOpenApprovals();
              }}
            >
              Review
            </button>
          </div>
        ))}

        {hasBudgetWarning && (
          <div className="pp-notif-item is-alert">
            <span className="pp-notif-icon warn">
              <Bell size={15} />
            </span>
            <div className="pp-notif-copy">
              <strong>Budget threshold reached ({budgetUsedPct.toFixed(0)}%)</strong>
              <span>Exceeded your {budgetThreshold}% monthly alert threshold.</span>
            </div>
            <button
              type="button"
              className="text-action"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
            >
              Adjust
            </button>
          </div>
        )}

        {recentCompleted.map((item) => (
          <div className="pp-notif-item" key={item.id}>
            <span className="pp-notif-icon ok">
              <CheckCircle2 size={15} />
            </span>
            <div className="pp-notif-copy">
              <strong>PayPal Sandbox capture verified</strong>
              <span>{item.detail} · ₹{item.amount.toLocaleString('en-IN')}</span>
            </div>
            <button
              type="button"
              className="text-action"
              onClick={() => {
                onClose();
                onOpenReceipt(item.id);
              }}
            >
              Receipt
            </button>
          </div>
        ))}

        {pendingApprovals.length === 0 && !hasBudgetWarning && recentCompleted.length === 0 && (
          <div className="pp-notif-empty">
            <Check size={18} />
            <strong>You are all caught up</strong>
            <span>Pending approvals, budget warnings, and verified PayPal receipts will appear here.</span>
          </div>
        )}
      </div>

      <div className="pp-notif-foot">
        <button
          type="button"
          className="text-action"
          onClick={() => {
            onClose();
            onOpenActivity();
          }}
        >
          View full audit trail <ArrowUpRight size={13} />
        </button>
      </div>
    </div>
  );
}

const HELP_TOPICS = [
  {
    q: 'How does PayPilot protect me from unwanted charges?',
    a: 'PayPilot enforces a strict 5-step gate: Research -> Compare -> Protect (backend spending rules) -> Explicit Human Approval -> PayPal Sandbox Checkout. The AI model never holds payment credentials and cannot authorize or capture funds.',
    tag: 'Safety',
  },
  {
    q: 'How does the INR to USD conversion estimate work?',
    a: 'After you approve a purchase request, PayPilot fetches the latest European Central Bank reference rate via Frankfurter API and creates a 5-minute quote. You must explicitly accept the estimate before PayPal Checkout Orders v2 creates an order.',
    tag: 'FX & Rates',
  },
  {
    q: 'Why are some products missing a "Choose & protect" button?',
    a: 'PayPilot only enables purchase requests when it can verify an explicit INR price directly from the seller page and issue a signed selection token. Open the seller link to inspect unverified offers.',
    tag: 'Shopping',
  },
  {
    q: 'Does PayPal Sandbox place a real order on Amazon or Flipkart?',
    a: 'No. PayPal Sandbox simulates checkout against your configured PayPilot Sandbox merchant account so you can test order creation, capture verification, and receipt generation safely with zero real money spent.',
    tag: 'PayPal Sandbox',
  },
  {
    q: 'Keyboard shortcuts in the workspace',
    a: 'Press "/" anywhere in the workspace to jump straight to transaction search. Press "Escape" to dismiss any open modal, receipt, or notification popover.',
    tag: 'Shortcuts',
  },
];

export function HelpCenterModal({
  open,
  onClose,
  onGoToPage,
}: {
  open: boolean;
  onClose: () => void;
  onGoToPage: (page: 'AI Shopping' | 'Spending rules' | 'Approvals' | 'Integrations') => void;
}) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return HELP_TOPICS;
    return HELP_TOPICS.filter(
      (item) =>
        item.q.toLowerCase().includes(q) ||
        item.a.toLowerCase().includes(q) ||
        item.tag.toLowerCase().includes(q),
    );
  }, [search]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="approval-modal pp-help-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close icon-button" onClick={onClose} aria-label="Close help center">
          <X size={18} />
        </button>
        <div className="modal-icon">
          <CircleHelp size={22} />
        </div>
        <div className="eyebrow">PAYPILOT HELP CENTER</div>
        <h2>Guides, PayPal Sandbox & shortcuts</h2>
        <p className="modal-subtitle">Everything you need to research safely, configure guardrails, and test sandbox checkout.</p>

        <div className="pp-help-search">
          <Search size={15} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search help topics (e.g. PayPal, FX, rules)..."
            aria-label="Search help center"
          />
        </div>

        <div className="pp-help-list">
          {filtered.map((item) => (
            <article className="pp-help-item" key={item.q}>
              <div className="pp-help-item-head">
                <span className="pp-help-tag">{item.tag}</span>
                <strong>{item.q}</strong>
              </div>
              <p>{item.a}</p>
            </article>
          ))}
          {filtered.length === 0 && (
            <div className="empty-search">No help topics matched "{search}".</div>
          )}
        </div>

        <div className="pp-help-quick-links">
          <button type="button" className="secondary-button" onClick={() => { onClose(); onGoToPage('AI Shopping'); }}>
            AI Shopping
          </button>
          <button type="button" className="secondary-button" onClick={() => { onClose(); onGoToPage('Spending rules'); }}>
            Spending rules
          </button>
          <button type="button" className="secondary-button" onClick={() => { onClose(); onGoToPage('Integrations'); }}>
            System status
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export function OverviewFxPulse({
  fx,
  availableBudget,
  onGoShopping,
  onGoRules,
}: {
  fx: ReturnType<typeof useLiveFxRates>;
  availableBudget: number;
  onGoShopping: () => void;
  onGoRules: () => void;
}) {
  const [inrSample, setInrSample] = useState('5000');
  const usdRate = fx.snapshot.rates.USD;
  const inrPerUsd = usdRate > 0 ? 1 / usdRate : 84.5;
  const convertedUsd = Math.max(0, Number(inrSample) || 0) * usdRate;
  const daysLeft = Math.max(
    1,
    new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate() + 1,
  );
  const dailySafeBudget = availableBudget / daysLeft;

  return (
    <section className="panel pp-fx-pulse">
      <div className="pp-fx-pulse-left">
        <div className="eyebrow">PAYPAL CHECKOUT PULSE & FX CONVERTER</div>
        <div className="pp-fx-pulse-stats">
          <div>
            <span>1 USD reference rate</span>
            <strong>₹{inrPerUsd.toFixed(2)}</strong>
          </div>
          <div>
            <span>Daily safe pace ({daysLeft}d left)</span>
            <strong>₹{Math.round(dailySafeBudget).toLocaleString('en-IN')}/day</strong>
          </div>
          <div>
            <span>Rate source</span>
            <strong>{fx.snapshot.isLive ? `ECB (${fx.snapshot.date})` : 'Indicative'}</strong>
          </div>
        </div>
      </div>

      <div className="pp-fx-pulse-right">
        <div className="pp-fx-mini-calc">
          <span>INR</span>
          <input
            type="number"
            min={1}
            value={inrSample}
            onChange={(e) => setInrSample(e.target.value)}
            aria-label="Quick INR to USD estimate"
          />
          <ArrowRightLeft size={14} />
          <strong>${convertedUsd.toFixed(2)} USD</strong>
          <button
            type="button"
            className="icon-button"
            onClick={() => void fx.refresh()}
            title="Refresh live ECB rate"
            aria-label="Refresh live exchange rate"
          >
            <RefreshCw size={14} className={fx.loading ? 'spin' : ''} />
          </button>
        </div>
        <div className="pp-fx-pulse-actions">
          <button type="button" className="secondary-button" onClick={onGoRules}>
            <SlidersHorizontal size={13} /> Rules
          </button>
          <button type="button" className="primary-button" onClick={onGoShopping}>
            Shop with AI <ArrowUpRight size={13} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function IntegrationsHub({
  health,
  googleConfigured,
  paypalClientConfigured,
  fx,
  onGoToPage,
}: {
  health: SystemHealth;
  googleConfigured: boolean;
  paypalClientConfigured: boolean;
  fx: ReturnType<typeof useLiveFxRates>;
  onGoToPage: (page: 'AI Shopping' | 'Approvals' | 'Settings') => void;
}) {
  const paypalReady = Boolean(health?.paymentsEnabled && paypalClientConfigured);
  const cards = [
    {
      name: 'PayPal Checkout Sandbox',
      desc: 'Orders v2 creation, server-side capture verification, and instant digital receipts.',
      letter: 'P',
      tone: 'paypal',
      status: paypalReady ? 'Connected · Sandbox Live' : health?.paymentsEnabled ? 'Server Ready · Add Frontend Key' : 'Sandbox Standby',
      active: paypalReady || Boolean(health?.paymentsEnabled),
      actionLabel: 'Open Approvals',
      onAction: () => onGoToPage('Approvals'),
    },
    {
      name: 'ECB FX Reference Feed',
      desc: `Frankfurter ECB INR → USD conversion quotes (${fx.snapshot.date}).`,
      letter: '€',
      tone: 'shopify',
      status: fx.snapshot.isLive ? 'Connected · Live Feed' : 'Fallback Rate Active',
      active: true,
      actionLabel: 'Refresh Rate',
      onAction: () => void fx.refresh(),
    },
    {
      name: 'Google Identity OAuth',
      desc: 'One-tap Google account sign-in verified via Google tokeninfo claims.',
      letter: 'G',
      tone: 'google',
      status: googleConfigured ? 'Connected · OAuth Ready' : 'Configure Client ID',
      active: googleConfigured,
      actionLabel: 'Security Settings',
      onAction: () => onGoToPage('Settings'),
    },
    {
      name: 'AI Web Discovery (Tavily + LLM)',
      desc: 'Live seller page extraction, accessory filtering, and signed INR selection tokens.',
      letter: 'A',
      tone: 'amazon',
      status: 'Active in Workspace',
      active: true,
      actionLabel: 'Open AI Shopping',
      onAction: () => onGoToPage('AI Shopping'),
    },
  ];

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">CONNECTED SERVICES & HEALTH</div>
          <h1>Integrations</h1>
          <p>Real-time status of PayPal Sandbox, ECB FX quotes, Google OAuth, and web discovery.</p>
        </div>
        <span className="live-pill">
          <i /> {cards.filter((c) => c.active).length} ACTIVE
        </span>
      </div>

      <section className="integration-banner panel">
        <div className="integration-banner-icon">
          <CreditCard size={21} />
        </div>
        <div>
          <strong>Least-privilege architecture by design</strong>
          <span>
            Database: {health?.databaseConfigured ? 'MongoDB connected' : 'Check server health'} · Payment mode: {health?.paymentEnvironment || 'sandbox'}. PayPilot never stores card numbers or executes unapproved charges.
          </span>
        </div>
      </section>

      <div className="integration-grid">
        {cards.map((card) => (
          <article className="integration-card panel" key={card.name}>
            <div className={'integration-logo ' + card.tone}>{card.letter}</div>
            <div className="integration-copy">
              <strong>{card.name}</strong>
              <span>{card.desc}</span>
              <small className={card.active ? 'pp-int-status ok' : 'pp-int-status'}>
                <i /> {card.status}
              </small>
            </div>
            <button type="button" className="secondary-button" onClick={card.onAction}>
              {card.actionLabel}
            </button>
          </article>
        ))}
      </div>

      <div className="safety-banner">
        <LockKeyhole size={18} />
        <div>
          <strong>Human approval always stays on</strong>
          <span>Even when PayPal Sandbox is active, every payment requires an approved request and an accepted FX quote.</span>
        </div>
      </div>
    </>
  );
}
