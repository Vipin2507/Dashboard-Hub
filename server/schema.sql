PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  leadId TEXT NOT NULL,
  -- Legacy display name (kept for backward compatibility). New UI should use customerName/companyName.
  name TEXT NOT NULL,
  -- Person's full name (required in UI)
  customerName TEXT,
  -- Business/organization name (optional)
  companyName TEXT,
  state TEXT,
  gstin TEXT,
  regionId TEXT NOT NULL,
  city TEXT,
  email TEXT,
  primaryPhone TEXT,
  -- Comma-separated CC emails for automations
  secondaryEmails TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  createdAt TEXT NOT NULL,
  salesExecutive TEXT,
  accountManager TEXT,
  deliveryExecutive TEXT,
  remarks TEXT,
  -- JSON string: ["VIP","Renewal"]
  tags TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS customer_notes (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_attachments (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT,
  file_size TEXT,
  file_data TEXT,
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customer_notes_customer ON customer_notes(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_attachments_customer ON customer_attachments(customer_id);

CREATE TABLE IF NOT EXISTS customer_product_lines (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  inventory_item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  sku TEXT NOT NULL DEFAULT '',
  item_type TEXT NOT NULL DEFAULT 'product',
  qty REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  tax_rate REAL NOT NULL DEFAULT 0,
  purchased_at TEXT NOT NULL,
  renewal_date TEXT,
  expiry_date TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  deal_id TEXT,
  usage_details TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_product_lines_customer ON customer_product_lines(customer_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_product_lines_dedupe
  ON customer_product_lines(customer_id, IFNULL(deal_id, ''), inventory_item_id);

CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  regionId TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  teamId TEXT NOT NULL,
  adminUserId TEXT NOT NULL,
  memberUserIds TEXT NOT NULL DEFAULT '[]',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL,
  teamId TEXT NOT NULL,
  regionId TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  phone TEXT,
  joinDate TEXT,
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  "to" TEXT NOT NULL,
  subject TEXT NOT NULL,
  entityId TEXT NOT NULL,
  at TEXT NOT NULL,
  userId TEXT
);

CREATE TABLE IF NOT EXISTS notification_reads (
  userId TEXT NOT NULL,
  notificationId TEXT NOT NULL,
  readAt TEXT NOT NULL,
  PRIMARY KEY (userId, notificationId)
);
CREATE INDEX IF NOT EXISTS idx_notification_reads_user ON notification_reads(userId);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  itemType TEXT NOT NULL DEFAULT 'product',
  sku TEXT NOT NULL UNIQUE,
  hsnSacCode TEXT,
  category TEXT NOT NULL,
  unitOfMeasure TEXT NOT NULL,
  costPrice REAL NOT NULL DEFAULT 0,
  sellingPrice REAL NOT NULL DEFAULT 0,
  taxRate REAL NOT NULL DEFAULT 18,
  isActive INTEGER NOT NULL DEFAULT 1,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdBy TEXT NOT NULL,
  notes TEXT,
  stockQty REAL NOT NULL DEFAULT 0,
  supplier TEXT,
  location TEXT
);

CREATE TABLE IF NOT EXISTS masters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS executive_sales_targets (
  id TEXT PRIMARY KEY,
  yearMonth TEXT NOT NULL,
  userId TEXT NOT NULL DEFAULT '',
  proposalsSentTarget REAL NOT NULL DEFAULT 0,
  proposalsWonTarget REAL NOT NULL DEFAULT 0,
  revenueExclGstTarget REAL NOT NULL DEFAULT 0,
  updatedAt TEXT NOT NULL,
  updatedBy TEXT,
  UNIQUE(yearMonth, userId)
);

CREATE TABLE IF NOT EXISTS proposals (
  id TEXT PRIMARY KEY,
  proposalNumber TEXT NOT NULL,
  title TEXT NOT NULL,
  customerId TEXT NOT NULL,
  assignedTo TEXT NOT NULL,
  status TEXT NOT NULL,
  grandTotal REAL NOT NULL DEFAULT 0,
  finalQuoteValue REAL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS deal_sequence (
  year INTEGER PRIMARY KEY,
  lastSeq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  customerId TEXT NOT NULL,
  ownerUserId TEXT NOT NULL,
  teamId TEXT NOT NULL,
  regionId TEXT NOT NULL,
  stage TEXT NOT NULL,
  value REAL NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0,
  proposalId TEXT,
  dealStatus TEXT NOT NULL DEFAULT 'Active',
  deliveryStatus TEXT,
  deliveryUpdatedAt TEXT,
  deliveryFinalApprovedBy TEXT,
  deliveryFinalApprovedAt TEXT,
  deliveryAssigneeUserId TEXT,
  deliveryAssigneeName TEXT,
  invoiceStatus TEXT,
  invoiceDate TEXT,
  invoiceNumber TEXT,
  totalAmount REAL NOT NULL DEFAULT 0,
  taxAmount REAL NOT NULL DEFAULT 0,
  amountWithoutTax REAL NOT NULL DEFAULT 0,
  placeOfSupply TEXT,
  balanceAmount REAL NOT NULL DEFAULT 0,
  amountPaid REAL NOT NULL DEFAULT 0,
  serviceName TEXT,
  dealSource TEXT,
  expectedCloseDate TEXT,
  priority TEXT NOT NULL DEFAULT 'Medium',
  lastActivityAt TEXT,
  nextFollowUpDate TEXT,
  lossReason TEXT,
  contactPhone TEXT,
  remarks TEXT,
  createdByUserId TEXT,
  createdByName TEXT,
  createdAt TEXT,
  updatedAt TEXT,
  deletedAt TEXT,
  deletedByUserId TEXT,
  deletedByName TEXT
);

-- Delivery management (post-sales) — logs state transitions on a deal.
CREATE TABLE IF NOT EXISTS delivery_logs (
  id TEXT PRIMARY KEY,
  dealId TEXT NOT NULL,
  customerId TEXT NOT NULL,
  fromStatus TEXT,
  toStatus TEXT NOT NULL,
  notes TEXT,
  performedBy TEXT,
  performedByName TEXT,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_delivery_logs_dealId ON delivery_logs (dealId);
CREATE INDEX IF NOT EXISTS idx_delivery_logs_customerId ON delivery_logs (customerId);
CREATE INDEX IF NOT EXISTS idx_delivery_logs_at ON delivery_logs (at);

-- Central interaction history (AI memory layer) — immutable event log for continuity.
CREATE TABLE IF NOT EXISTS central_history_db (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL,
  entityType TEXT NOT NULL,
  entityId TEXT NOT NULL,
  channel TEXT NOT NULL,
  direction TEXT NOT NULL,
  summary TEXT,
  payloadJson TEXT,
  performedBy TEXT,
  performedByName TEXT,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_central_history_customer_at ON central_history_db (customerId, at);
CREATE INDEX IF NOT EXISTS idx_central_history_entity ON central_history_db (entityType, entityId, at);

CREATE TABLE IF NOT EXISTS deal_audit (
  id TEXT PRIMARY KEY,
  dealId TEXT NOT NULL,
  action TEXT NOT NULL,
  detailJson TEXT,
  userId TEXT NOT NULL,
  userName TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deal_audit_dealId ON deal_audit (dealId);
CREATE INDEX IF NOT EXISTS idx_deal_audit_at ON deal_audit (at);

CREATE TABLE IF NOT EXISTS automation_templates (
  id TEXT PRIMARY KEY,
  trigger TEXT NOT NULL,
  channel TEXT NOT NULL,
  isActive INTEGER NOT NULL DEFAULT 1,
  updatedAt TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automation_logs (
  id TEXT PRIMARY KEY,
  sentAt TEXT NOT NULL,
  status TEXT NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automation_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outbound_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  gapMs INTEGER NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  createdByName TEXT,
  nextRunAt TEXT,
  error TEXT
);

CREATE TABLE IF NOT EXISTS outbound_job_items (
  id TEXT PRIMARY KEY,
  jobId TEXT NOT NULL,
  position INTEGER NOT NULL,
  proposalId TEXT,
  proposalNumber TEXT,
  customerName TEXT,
  companyName TEXT,
  email TEXT,
  phone TEXT,
  emailSubject TEXT,
  emailBody TEXT,
  whatsappMessage TEXT,
  pdfPath TEXT,
  status TEXT NOT NULL,
  emailStatus TEXT,
  whatsappStatus TEXT,
  emailError TEXT,
  whatsappError TEXT,
  sentAt TEXT,
  FOREIGN KEY (jobId) REFERENCES outbound_jobs(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_outbound_job_items_jobId ON outbound_job_items(jobId, position);

CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals(status);
CREATE INDEX IF NOT EXISTS idx_proposals_customerId ON proposals(customerId);
CREATE INDEX IF NOT EXISTS idx_proposals_createdAt ON proposals(createdAt);
CREATE INDEX IF NOT EXISTS idx_deals_customerId ON deals(customerId);
CREATE INDEX IF NOT EXISTS idx_deals_ownerUserId ON deals(ownerUserId);
-- idx_deals_dealStatus: created in db.js after migrateDealSchema() so older DBs get dealStatus column first
CREATE INDEX IF NOT EXISTS idx_automation_templates_trigger ON automation_templates(trigger);
CREATE INDEX IF NOT EXISTS idx_automation_logs_sentAt ON automation_logs(sentAt);
CREATE INDEX IF NOT EXISTS idx_users_teamId ON users(teamId);
CREATE INDEX IF NOT EXISTS idx_users_regionId ON users(regionId);
CREATE INDEX IF NOT EXISTS idx_teams_regionId ON teams(regionId);
CREATE INDEX IF NOT EXISTS idx_notifications_at ON notifications(at);

CREATE INDEX IF NOT EXISTS idx_masters_type ON masters(type);

-- Legacy catalog table (pre MoM 19/04/2026). Kept for existing UI/components until fully migrated.
CREATE TABLE IF NOT EXISTS payment_plan_catalog_legacy (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  defaultBillingCycle TEXT NOT NULL DEFAULT 'yearly',
  defaultGraceDays INTEGER NOT NULL DEFAULT 5,
  suggestedInstallments INTEGER,
  createdAt TEXT NOT NULL
);

-- Payments (MoM 19/04/2026) — installment-based plans
CREATE TABLE IF NOT EXISTS payment_plan_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  installments INTEGER NOT NULL DEFAULT 1,
  -- JSON: [{ label, percentage, due_days_after_start }]
  schedule TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customer_payment_plans (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  proposal_id TEXT REFERENCES proposals(id),
  plan_catalog_id TEXT REFERENCES payment_plan_catalog(id),
  plan_name TEXT NOT NULL,
  total_amount REAL NOT NULL,
  paid_amount REAL DEFAULT 0,
  remaining_amount REAL NOT NULL,
  status TEXT DEFAULT 'active',
  -- 'active' | 'completed' | 'overdue' | 'cancelled'
  start_date TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payment_installments (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL
    REFERENCES customer_payment_plans(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  deal_id TEXT NOT NULL REFERENCES deals(id),
  label TEXT NOT NULL,
  amount REAL NOT NULL,
  percentage REAL,
  due_date TEXT NOT NULL,
  paid_date TEXT,
  paid_amount REAL DEFAULT 0,
  status TEXT DEFAULT 'pending',
  -- 'pending' | 'paid' | 'overdue' | 'partial'
  payment_mode TEXT,
  transaction_reference TEXT,
  receipt_number TEXT,
  receipt_sent INTEGER DEFAULT 0,
  notes TEXT,
  confirmed_by TEXT REFERENCES users(id),
  confirmed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Payments audit log (MoM 19/04/2026)
CREATE TABLE IF NOT EXISTS payment_audit (
  id TEXT PRIMARY KEY,
  installment_id TEXT REFERENCES payment_installments(id),
  plan_id TEXT REFERENCES customer_payment_plans(id),
  customer_id TEXT REFERENCES customers(id),
  action TEXT NOT NULL,
  performed_by TEXT REFERENCES users(id),
  performed_by_name TEXT,
  old_value TEXT,
  new_value TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_installments_customer
  ON payment_installments(customer_id);
CREATE INDEX IF NOT EXISTS idx_installments_status
  ON payment_installments(status);
CREATE INDEX IF NOT EXISTS idx_installments_due_date
  ON payment_installments(due_date);
CREATE INDEX IF NOT EXISTS idx_plans_deal
  ON customer_payment_plans(deal_id);

-- =============================================================
-- Deal-creation payment plans (Feature: Payment Plan on Deal Creation)
-- Distinct from customer_payment_plans/payment_installments: this
-- flow is initiated at deal creation/conversion time and pairs each
-- installment with a generated estimate PDF.
-- =============================================================

-- Payment plan types master
CREATE TABLE IF NOT EXISTS payment_plan_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  -- 'quarterly'|'monthly'|'half_yearly'|'annual'|'custom'
  slug TEXT UNIQUE NOT NULL,
  installments INTEGER NOT NULL,
  -- interval in months between payments
  interval_months INTEGER NOT NULL,
  is_active INTEGER DEFAULT 1
);

-- Insert default plan types
INSERT OR IGNORE INTO payment_plan_types
  (id, name, slug, installments, interval_months)
VALUES
  ('pt-1', 'Annual (1 payment)',     'annual',      1,  12),
  ('pt-2', 'Half-Yearly (2 payments)','half_yearly', 2,  6),
  ('pt-3', 'Quarterly (4 payments)', 'quarterly',   4,  3),
  ('pt-4', 'Monthly (12 payments)',  'monthly',     12, 1),
  ('pt-5', 'Custom',                 'custom',      0,  0);

-- Deal payment plans
CREATE TABLE IF NOT EXISTS deal_payment_plans (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  plan_type_id TEXT REFERENCES payment_plan_types(id),
  plan_slug TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  total_amount REAL NOT NULL,
  installment_count INTEGER NOT NULL,
  distribution_mode TEXT NOT NULL,
  -- 'even' | 'custom_percent' | 'advance_then_equal'
  advance_percent REAL DEFAULT 0,
  -- used only for 'advance_then_equal' mode
  start_date TEXT NOT NULL,
  currency TEXT DEFAULT 'INR',
  notes TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Individual installments
CREATE TABLE IF NOT EXISTS deal_installments (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL
    REFERENCES deal_payment_plans(id) ON DELETE CASCADE,
  deal_id TEXT NOT NULL REFERENCES deals(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  installment_number INTEGER NOT NULL, -- 1, 2, 3...
  label TEXT NOT NULL,
  -- "Q1 Payment", "Advance", "Installment 1"
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  percentage REAL NOT NULL,
  estimate_number TEXT,
  -- set after estimate is generated
  estimate_generated INTEGER DEFAULT 0,
  estimate_generated_at TEXT,
  payment_status TEXT DEFAULT 'pending',
  -- 'pending'|'paid'|'overdue'
  paid_date TEXT,
  paid_amount REAL DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_deal_payment_plans_deal
  ON deal_payment_plans(deal_id);
CREATE INDEX IF NOT EXISTS idx_deal_payment_plans_customer
  ON deal_payment_plans(customer_id);
CREATE INDEX IF NOT EXISTS idx_deal_installments_plan
  ON deal_installments(plan_id);
CREATE INDEX IF NOT EXISTS idx_deal_installments_deal
  ON deal_installments(deal_id);
CREATE INDEX IF NOT EXISTS idx_deal_installments_due_date
  ON deal_installments(due_date);
CREATE INDEX IF NOT EXISTS idx_deal_installments_status
  ON deal_installments(payment_status);

CREATE TABLE IF NOT EXISTS receipt_sequence (
  year INTEGER PRIMARY KEY,
  lastSeq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customer_proposal_decision (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL,
  proposalId TEXT NOT NULL,
  status TEXT NOT NULL,
  rejectionReason TEXT,
  decisionDate TEXT NOT NULL,
  approvedByUserId TEXT,
  approvedByName TEXT,
  remarks TEXT,
  updatedAt TEXT NOT NULL,
  UNIQUE(customerId, proposalId)
);

CREATE INDEX IF NOT EXISTS idx_proposal_decision_customer ON customer_proposal_decision (customerId);

CREATE TABLE IF NOT EXISTS customer_payment_plan (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL UNIQUE,
  catalogPlanId TEXT NOT NULL,
  planName TEXT NOT NULL,
  billingCycle TEXT NOT NULL,
  totalPlanAmount REAL NOT NULL,
  planStartDate TEXT NOT NULL,
  planEndDate TEXT NOT NULL,
  numInstallments INTEGER NOT NULL,
  perInstallmentAmount REAL NOT NULL,
  nextDueDate TEXT NOT NULL,
  gracePeriodDays INTEGER NOT NULL DEFAULT 5,
  creditBalance REAL NOT NULL DEFAULT 0,
  amountPaidTotal REAL NOT NULL DEFAULT 0,
  partialAllowed INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpp_customer ON customer_payment_plan (customerId);

CREATE TABLE IF NOT EXISTS customer_payment_record (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL,
  planId TEXT NOT NULL,
  receiptNumber TEXT UNIQUE,
  paymentMode TEXT NOT NULL,
  transactionRef TEXT,
  bankName TEXT,
  chequeNumber TEXT,
  receiptFileRef TEXT,
  paymentDate TEXT NOT NULL,
  amountPaid REAL NOT NULL,
  paymentStatus TEXT NOT NULL,
  adminConfirmed INTEGER NOT NULL DEFAULT 0,
  adminConfirmedBy TEXT,
  adminConfirmedByName TEXT,
  adminConfirmedAt TEXT,
  internalNotes TEXT,
  isPartial INTEGER NOT NULL DEFAULT 0,
  balanceCarriedForward REAL NOT NULL DEFAULT 0,
  receiptSent INTEGER NOT NULL DEFAULT 0,
  billingCycleSnapshot TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpr_customer ON customer_payment_record (customerId);
CREATE INDEX IF NOT EXISTS idx_cpr_plan ON customer_payment_record (planId);
CREATE INDEX IF NOT EXISTS idx_cpr_date ON customer_payment_record (paymentDate);

-- Legacy payment audit table (pre MoM 19/04/2026).
CREATE TABLE IF NOT EXISTS payment_audit_legacy (
  id TEXT PRIMARY KEY,
  entityType TEXT NOT NULL,
  entityId TEXT NOT NULL,
  customerId TEXT,
  action TEXT NOT NULL,
  detailJson TEXT,
  userId TEXT NOT NULL,
  userName TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payment_audit_customer ON payment_audit_legacy (customerId);
CREATE INDEX IF NOT EXISTS idx_payment_audit_at ON payment_audit_legacy (at);

CREATE TABLE IF NOT EXISTS data_control_audit (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  entityType TEXT NOT NULL,
  entityId TEXT NOT NULL,
  fieldKey TEXT,
  oldValue TEXT,
  newValue TEXT,
  detailJson TEXT,
  userId TEXT NOT NULL,
  userName TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dca_module_at ON data_control_audit (module, at);
CREATE INDEX IF NOT EXISTS idx_dca_entity ON data_control_audit (entityType, entityId, fieldKey, at);

-- Renewal & subscription tracker (synced from payment plans + manual rows)
CREATE TABLE IF NOT EXISTS customer_subscriptions (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL,
  planName TEXT NOT NULL,
  expiryDate TEXT NOT NULL,
  renewalAmount REAL,
  billingCycle TEXT,
  source TEXT NOT NULL DEFAULT 'payment_plan',
  sourceRef TEXT,
  lastRenewedAt TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL,
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE INDEX IF NOT EXISTS idx_cust_sub_customer ON customer_subscriptions (customerId);
CREATE INDEX IF NOT EXISTS idx_cust_sub_expiry ON customer_subscriptions (expiryDate);

CREATE TABLE IF NOT EXISTS subscription_reminder_state (
  subscriptionId TEXT PRIMARY KEY,
  reminder30Count INTEGER NOT NULL DEFAULT 0,
  reminderExpiryDayCount INTEGER NOT NULL DEFAULT 0,
  overdueReminderCount INTEGER NOT NULL DEFAULT 0,
  lastOverdueReminderAt TEXT,
  pendingAutomations INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (subscriptionId) REFERENCES customer_subscriptions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS renewal_reminder_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

-- Shareable read-only API keys for external analytics (/api/analytics/v1)
CREATE TABLE IF NOT EXISTS analytics_api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  keyPrefix TEXT NOT NULL,
  keyHash TEXT NOT NULL UNIQUE,
  createdAt TEXT NOT NULL,
  createdByUserId TEXT,
  createdByName TEXT,
  lastUsedAt TEXT,
  revokedAt TEXT
);
