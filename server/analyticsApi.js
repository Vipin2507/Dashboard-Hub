/**
 * Read-only Analytics API for external data analysts.
 * - Data: GET /api/analytics/v1/*  (X-Api-Key)
 * - Keys:  /api/admin/analytics-keys  (super_admin via actorRole)
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const API_VERSION = "1";
const RESOURCES = [
  "meta",
  "customers",
  "proposals",
  "deals",
  "payments",
  "inventory",
  "users",
  "teams",
  "regions",
  "subscriptions",
  "dashboard",
];

const HEAVY_PROPOSAL_KEYS = new Set([
  "pdfBase64",
  "pdfData",
  "pdfBytes",
  "coverImage",
  "coverImageDataUrl",
  "logoDataUrl",
  "headerImage",
  "signatureImage",
  "attachmentData",
]);

function hashKey(raw) {
  return createHash("sha256").update(String(raw), "utf8").digest("hex");
}

function safeEqualHex(a, b) {
  try {
    const ba = Buffer.from(String(a), "utf8");
    const bb = Buffer.from(String(b), "utf8");
    if (ba.length !== bb.length) return false;
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

function makeToken() {
  // bdk_ + 32 bytes hex → easy to spot in logs / support tickets
  return `bdk_${randomBytes(32).toString("hex")}`;
}

function parseLimitOffset(query) {
  let limit = Number.parseInt(String(query.limit ?? "500"), 10);
  let offset = Number.parseInt(String(query.offset ?? "0"), 10);
  if (!Number.isFinite(limit) || limit < 1) limit = 500;
  if (limit > 2000) limit = 2000;
  if (!Number.isFinite(offset) || offset < 0) offset = 0;
  return { limit, offset };
}

function updatedSinceMs(query) {
  const raw = query.updatedSince ? String(query.updatedSince).trim() : "";
  if (!raw) return null;
  const t = Date.parse(raw);
  return Number.isFinite(t) ? t : null;
}

function afterSince(iso, sinceMs) {
  if (sinceMs == null) return true;
  if (!iso) return true;
  const t = Date.parse(String(iso));
  if (!Number.isFinite(t)) return true;
  return t >= sinceMs;
}

function paginate(items, limit, offset) {
  const total = items.length;
  return {
    data: items.slice(offset, offset + limit),
    total,
    limit,
    offset,
  };
}

function stripHeavyFields(value, depth = 0) {
  if (depth > 12 || value == null) return value;
  if (Array.isArray(value)) return value.map((v) => stripHeavyFields(v, depth + 1));
  if (typeof value !== "object") {
    if (typeof value === "string") {
      if (value.startsWith("data:") && value.length > 200) return "[omitted:data-url]";
      if (value.length > 50_000) return "[omitted:large-string]";
    }
    return value;
  }
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (HEAVY_PROPOSAL_KEYS.has(k)) {
      out[k] = "[omitted]";
      continue;
    }
    out[k] = stripHeavyFields(v, depth + 1);
  }
  return out;
}

function parseCustomerTags(tags) {
  if (Array.isArray(tags)) return tags;
  if (typeof tags !== "string" || !tags.trim()) return [];
  try {
    const parsed = JSON.parse(tags);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getActor(req) {
  const b = req.body || {};
  const q = req.query || {};
  return {
    actorRole: String(b.actorRole ?? q.actorRole ?? ""),
    userId: String(b.userId ?? q.userId ?? "unknown"),
    userName: String(b.userName ?? q.userName ?? "Unknown"),
  };
}

function requireSuperAdmin(req, res) {
  const { actorRole } = getActor(req);
  if (actorRole !== "super_admin") {
    res.status(403).json({ error: "Only Super Admin can manage analytics API keys" });
    return false;
  }
  return true;
}

export function registerAnalyticsApi(app, db) {
  db.exec(`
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
  `);

  function extractPresentedKey(req) {
    const header =
      req.get("x-api-key") ||
      req.get("X-Api-Key") ||
      (req.headers["x-api-key"] ? String(req.headers["x-api-key"]) : "");
    if (header && String(header).trim()) return String(header).trim();
    const auth = req.get("authorization") || "";
    const m = /^Bearer\s+(.+)$/i.exec(auth);
    if (m) return m[1].trim();
    if (req.query?.apiKey) return String(req.query.apiKey).trim();
    return "";
  }

  function authenticateAnalyticsKey(req, res, next) {
    const presented = extractPresentedKey(req);
    if (!presented) {
      return res.status(401).json({ error: "Missing API key. Send X-Api-Key header." });
    }

    const envKey = String(process.env.ANALYTICS_API_KEY || "").trim();
    if (envKey && safeEqualHex(hashKey(presented), hashKey(envKey))) {
      req.analyticsAuth = { source: "env", keyId: "env" };
      return next();
    }

    const digest = hashKey(presented);
    const row = db
      .prepare(
        `SELECT id, name, revokedAt FROM analytics_api_keys WHERE keyHash = ? LIMIT 1`,
      )
      .get(digest);

    if (!row || row.revokedAt) {
      return res.status(401).json({ error: "Invalid or revoked API key" });
    }

    const now = new Date().toISOString();
    try {
      db.prepare("UPDATE analytics_api_keys SET lastUsedAt = ? WHERE id = ?").run(now, row.id);
    } catch {
      /* ignore */
    }
    req.analyticsAuth = { source: "db", keyId: row.id, name: row.name };
    return next();
  }

  // -------- Admin: key lifecycle (SPA / Super Admin) --------

  app.get("/api/admin/analytics-keys", (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const rows = db
      .prepare(
        `SELECT id, name, keyPrefix, createdAt, createdByUserId, createdByName, lastUsedAt, revokedAt
         FROM analytics_api_keys
         ORDER BY createdAt DESC`,
      )
      .all();
    res.json({
      keys: rows,
      envFallbackConfigured: Boolean(String(process.env.ANALYTICS_API_KEY || "").trim()),
    });
  });

  app.post("/api/admin/analytics-keys", (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const actor = getActor(req);
    const name = String(req.body?.name || "").trim() || "Analyst key";
    const token = makeToken();
    const id = `aak_${randomBytes(8).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const keyPrefix = token.slice(0, 12);
    const keyHash = hashKey(token);

    db.prepare(
      `INSERT INTO analytics_api_keys
        (id, name, keyPrefix, keyHash, createdAt, createdByUserId, createdByName, lastUsedAt, revokedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)`,
    ).run(id, name, keyPrefix, keyHash, createdAt, actor.userId, actor.userName);

    res.status(201).json({
      id,
      name,
      keyPrefix,
      createdAt,
      /** Plaintext shown once — store securely; cannot be retrieved again. */
      apiKey: token,
    });
  });

  app.post("/api/admin/analytics-keys/:id/revoke", (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const existing = db.prepare("SELECT id, revokedAt FROM analytics_api_keys WHERE id = ?").get(req.params.id);
    if (!existing) return res.status(404).json({ error: "Key not found" });
    if (existing.revokedAt) return res.json({ ok: true, alreadyRevoked: true });
    const revokedAt = new Date().toISOString();
    db.prepare("UPDATE analytics_api_keys SET revokedAt = ? WHERE id = ?").run(revokedAt, req.params.id);
    res.json({ ok: true, revokedAt });
  });

  // -------- Read-only analytics data --------

  const v1 = expressRouter(app, authenticateAnalyticsKey);

  v1.get("/meta", (_req, res) => {
    res.json({
      version: API_VERSION,
      name: "Buildesk Analytics API",
      readOnly: true,
      resources: RESOURCES.map((r) => `/api/analytics/v1/${r}`),
      auth: "X-Api-Key header (or Authorization: Bearer <key>)",
      pagination: { limitDefault: 500, limitMax: 2000, offset: true, updatedSince: true },
    });
  });

  v1.get("/customers", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const since = updatedSinceMs(req.query);
    const rows = db.prepare("SELECT * FROM customers ORDER BY createdAt DESC").all();
    const items = rows
      .filter((r) => afterSince(r.createdAt, since))
      .map((r) => ({
        ...r,
        tags: parseCustomerTags(r.tags),
      }));
    res.json(paginate(items, limit, offset));
  });

  v1.get("/proposals", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const since = updatedSinceMs(req.query);
    const rows = db.prepare("SELECT data FROM proposals ORDER BY createdAt DESC").all();
    const items = [];
    for (const row of rows) {
      try {
        const p = stripHeavyFields(JSON.parse(row.data));
        if (!afterSince(p.updatedAt || p.createdAt, since)) continue;
        items.push(p);
      } catch {
        /* skip bad row */
      }
    }
    res.json(paginate(items, limit, offset));
  });

  v1.get("/deals", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const since = updatedSinceMs(req.query);
    const includeDeleted = String(req.query.includeDeleted || "") === "1";
    const rows = includeDeleted
      ? db.prepare("SELECT * FROM deals ORDER BY id DESC").all()
      : db
          .prepare("SELECT * FROM deals WHERE (deletedAt IS NULL OR deletedAt = '') ORDER BY id DESC")
          .all();
    const items = rows.filter((d) => afterSince(d.updatedAt || d.createdAt, since));
    res.json(paginate(items, limit, offset));
  });

  v1.get("/payments", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    let plans = [];
    let installments = [];
    let dealPlans = [];
    let dealInstallments = [];
    try {
      plans = db.prepare("SELECT * FROM customer_payment_plans ORDER BY created_at DESC").all();
    } catch {
      plans = [];
    }
    try {
      installments = db.prepare("SELECT * FROM payment_installments ORDER BY due_date ASC").all();
    } catch {
      installments = [];
    }
    try {
      dealPlans = db.prepare("SELECT * FROM deal_payment_plans ORDER BY id DESC").all();
    } catch {
      dealPlans = [];
    }
    try {
      dealInstallments = db.prepare("SELECT * FROM deal_installments ORDER BY due_date ASC").all();
    } catch {
      dealInstallments = [];
    }

    const overdueInstallments = installments.filter((i) => {
      const st = String(i.status || "").toLowerCase();
      return st === "overdue" || (st !== "paid" && i.due_date && String(i.due_date) < new Date().toISOString().slice(0, 10));
    });
    const overdueDealInstallments = dealInstallments.filter((i) => {
      const st = String(i.payment_status || i.status || "").toLowerCase();
      return st === "overdue" || (st !== "paid" && i.due_date && String(i.due_date) < new Date().toISOString().slice(0, 10));
    });

    const summary = {
      plansCount: plans.length,
      installmentsCount: installments.length,
      dealPlansCount: dealPlans.length,
      dealInstallmentsCount: dealInstallments.length,
      overdueCount: overdueInstallments.length + overdueDealInstallments.length,
      overdueAmount:
        overdueInstallments.reduce((s, i) => s + (Number(i.amount) || 0), 0) +
        overdueDealInstallments.reduce((s, i) => s + (Number(i.amount) || 0), 0),
    };

    // Flatten for analysts: prefer installment-level rows with plan context
    const flat = [
      ...installments.map((i) => ({ source: "customer_installment", ...i })),
      ...dealInstallments.map((i) => ({ source: "deal_installment", ...i })),
    ];
    const page = paginate(flat, limit, offset);
    res.json({
      ...page,
      summary,
      plans: plans.slice(0, 500),
      dealPlans: dealPlans.slice(0, 500),
    });
  });

  v1.get("/inventory", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const since = updatedSinceMs(req.query);
    const rows = db.prepare("SELECT * FROM inventory ORDER BY createdAt DESC").all();
    const items = rows
      .filter((r) => afterSince(r.updatedAt || r.createdAt, since))
      .map((r) => ({
        ...r,
        isActive: r.isActive === 1 || r.isActive === true || r.isActive === "1",
      }));
    res.json(paginate(items, limit, offset));
  });

  v1.get("/users", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const rows = db
      .prepare(
        `SELECT id, name, email, phone, role, teamId, regionId, status, joinDate, remarks
         FROM users ORDER BY name`,
      )
      .all();
    // Explicitly never return password even if column select drifts
    const items = rows.map(({ password: _pw, ...rest }) => rest);
    res.json(paginate(items, limit, offset));
  });

  v1.get("/teams", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const rows = db.prepare("SELECT * FROM teams ORDER BY name").all();
    res.json(paginate(rows, limit, offset));
  });

  v1.get("/regions", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const rows = db.prepare("SELECT * FROM regions ORDER BY name").all();
    res.json(paginate(rows, limit, offset));
  });

  v1.get("/subscriptions", (req, res) => {
    const { limit, offset } = parseLimitOffset(req.query);
    const since = updatedSinceMs(req.query);
    let rows = [];
    try {
      rows = db
        .prepare(
          `SELECT s.*, c.name AS customerName, c.email AS customerEmail, c.primaryPhone AS customerPhone
           FROM customer_subscriptions s
           LEFT JOIN customers c ON c.id = s.customerId
           ORDER BY s.expiryDate ASC`,
        )
        .all();
    } catch {
      rows = [];
    }
    const today = new Date().toISOString().slice(0, 10);
    const items = rows
      .filter((r) => afterSince(r.updatedAt || r.createdAt, since))
      .map((s) => {
        let daysLeft = null;
        try {
          const a = new Date(today + "T12:00:00");
          const b = new Date(String(s.expiryDate) + "T12:00:00");
          daysLeft = Math.ceil((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
        } catch {
          daysLeft = null;
        }
        return { ...s, daysLeft };
      });
    res.json(paginate(items, limit, offset));
  });

  v1.get("/dashboard", (_req, res) => {
    const customers = db.prepare("SELECT COUNT(*) AS c FROM customers").get()?.c ?? 0;
    const proposals = db.prepare("SELECT COUNT(*) AS c FROM proposals").get()?.c ?? 0;
    const dealsActive =
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM deals WHERE (deletedAt IS NULL OR deletedAt = '')`,
        )
        .get()?.c ?? 0;
    const dealsDeleted =
      db
        .prepare(
          `SELECT COUNT(*) AS c FROM deals WHERE deletedAt IS NOT NULL AND deletedAt != ''`,
        )
        .get()?.c ?? 0;
    const inventory = db.prepare("SELECT COUNT(*) AS c FROM inventory").get()?.c ?? 0;
    const users = db.prepare("SELECT COUNT(*) AS c FROM users").get()?.c ?? 0;

    const proposalRows = db.prepare("SELECT data FROM proposals").all();
    const statusCounts = {};
    let pipelineValue = 0;
    let wonValue = 0;
    for (const row of proposalRows) {
      try {
        const p = JSON.parse(row.data);
        const st = String(p.status || "unknown");
        statusCounts[st] = (statusCounts[st] || 0) + 1;
        const val =
          (typeof p.finalQuoteValue === "number" && Number.isFinite(p.finalQuoteValue)
            ? p.finalQuoteValue
            : null) ??
          (typeof p.grandTotal === "number" && Number.isFinite(p.grandTotal) ? p.grandTotal : 0);
        if (st === "won" || st === "deal_created") wonValue += val;
        else if (!["rejected", "cold", "draft"].includes(st)) pipelineValue += val;
      } catch {
        /* skip */
      }
    }

    const dealValueRow = db
      .prepare(
        `SELECT COALESCE(SUM(value), 0) AS v FROM deals WHERE (deletedAt IS NULL OR deletedAt = '')`,
      )
      .get();
    const dealValue = Number(dealValueRow?.v) || 0;

    let overdueInstallments = 0;
    let overdueAmount = 0;
    try {
      const od = db
        .prepare(
          `SELECT COUNT(*) AS c, COALESCE(SUM(amount), 0) AS a
           FROM payment_installments
           WHERE lower(status) IN ('overdue','pending','partial')
             AND due_date < date('now')`,
        )
        .get();
      overdueInstallments = Number(od?.c) || 0;
      overdueAmount = Number(od?.a) || 0;
    } catch {
      /* table may differ */
    }

    let subscriptionsExpiring30 = 0;
    let subscriptionsOverdue = 0;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const subs = db.prepare("SELECT expiryDate FROM customer_subscriptions").all();
      for (const s of subs) {
        const a = new Date(today + "T12:00:00");
        const b = new Date(String(s.expiryDate) + "T12:00:00");
        const days = Math.ceil((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
        if (days < 0) subscriptionsOverdue += 1;
        else if (days <= 30) subscriptionsExpiring30 += 1;
      }
    } catch {
      /* optional */
    }

    res.json({
      generatedAt: new Date().toISOString(),
      counts: {
        customers,
        proposals,
        dealsActive,
        dealsDeleted,
        inventory,
        users,
      },
      proposalsByStatus: statusCounts,
      values: {
        proposalPipeline: pipelineValue,
        proposalWon: wonValue,
        dealsTotal: dealValue,
      },
      payments: {
        overdueInstallments,
        overdueAmount,
      },
      subscriptions: {
        expiringWithin30Days: subscriptionsExpiring30,
        overdue: subscriptionsOverdue,
      },
    });
  });
}

/**
 * Mount authenticated GET handlers under /api/analytics/v1 without a separate Router import dance.
 */
function expressRouter(app, authMiddleware) {
  const base = "/api/analytics/v1";
  return {
    get(path, handler) {
      app.get(`${base}${path}`, authMiddleware, handler);
    },
  };
}
