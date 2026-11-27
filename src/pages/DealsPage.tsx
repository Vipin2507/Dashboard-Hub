import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { can, getScope, visibleWithScope, formatINR } from "@/lib/rbac";
import {
  canDeleteDeal,
  canEditDeal,
  canMarkDealWon,
  dealStatusOptionsForRole,
  isDealSuperAdmin,
} from "@/lib/dealPermissions";
import { apiUrl } from "@/lib/api";
import { QK, LIVE_ENTITY_POLL_MS } from "@/lib/queryKeys";
import { useUpdateDealStage } from "@/hooks/useWorkflow";
import {
  DEAL_STATUSES,
  DEAL_SOURCES,
  DEAL_PRIORITIES,
  normalizeDealStatus,
  resolveDealPipelineStatus,
  type DealPipelineStatus,
} from "@/lib/dealStatus";
import {
  DEFAULT_SALES_STAGES,
  dealStageLabel,
  normalizeDealStage,
} from "@/lib/dealStage";
import { getDealDate, getDealDateForFilter } from "@/lib/dealDate";
import { dealAmountsFromProposal, dealAmountsFromInclusiveTotal, dealNeedsTaxSplitFix } from "@/lib/dealAmountsFromProposal";
import {
  checkDealFollowUpReminders,
  sendDealInvoiceN8n,
  triggerAutomation,
  type AutomationContext,
} from "@/lib/automationService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Trophy,
  Lock,
  Plus,
  Pencil,
  Trash2,
  Search,
  Eye,
  Calendar,
  Upload,
  FileDown,
  Mail,
  MessageCircle,
  Download,
  FileText,
  ReceiptText,
  CheckCircle2,
  Send,
  Receipt,
  AlertTriangle,
  IndianRupee,
  Loader2,
  LayoutGrid,
  List,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { Deal, Proposal } from "@/types";
import { BulkImportDealsDialog } from "@/components/BulkImportDealsDialog";
import { Topbar } from "@/components/Topbar";
import { DataTablePagination } from "@/components/DataTablePagination";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCreateDealPaymentPlan, useDealPaymentSummary, useRecordPayment, useRemainingBalances } from "@/hooks/usePayments";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/components/ui/use-toast";
import { Datepicker, dateToYmd, ymdToDate } from "@/components/ui/datepicker";
import { isoToLocalYmd, isTimeRangePreset, resolveTimeRangeYmd, TIME_RANGE_OPTIONS, ymdInInclusiveRange, type TimeRangePreset } from "@/lib/dateRange";
import { FilterPanel } from "@/components/FilterPanel";
import { StatusPill, type StatusTone } from "@/components/StatusPill";
import { CountUp } from "@/components/CountUp";
import { hoverLift, staggerContainer, staggerItem, tapPress } from "@/lib/motion";
import { motion } from "framer-motion";
import {
  FILTER_SESSION_KEYS,
  clearSessionFilters,
  hasAnySearchParam,
  loadSessionFilters,
  saveSessionFilters,
} from "@/lib/filterSessionPersistence";
import { sheetContentDetail } from "@/lib/dialogLayout";
import { cn } from "@/lib/utils";
import { useSmUp } from "@/hooks/useSmUp";
import { generateEstimatePdf, generateEstimatePdfFromData } from "@/lib/generateEstimatePdf";
import { generateInvoicePdfFromData, type InvoiceData } from "@/lib/generateInvoicePdf";
import type { EstimateData } from "@/types/estimate";
import { SendEstimateDialog } from "@/components/SendEstimateDialog";

type DealAuditRow = {
  id: string;
  dealId: string;
  action: string;
  detailJson?: string | null;
  userId: string;
  userName: string;
  at: string;
};

type DealInstallmentRow = {
  id: string;
  plan_id: string;
  deal_id: string;
  customer_id: string;
  installment_number: number;
  label: string;
  due_date: string;
  amount: number;
  percentage: number;
  estimate_number: string | null;
  estimate_generated: number;
  estimate_generated_at: string | null;
  payment_status: "pending" | "paid" | "overdue";
  paid_date: string | null;
  paid_amount: number;
  created_at: string;
  invoice_number: string | null;
  invoice_generated: number;
  invoice_generated_at: string | null;
};

type DealInvoiceDetail = {
  invoiceNumber: string;
  invoiceGeneratedAt: string | null;
  paidDate: string | null;
  paidAmount: number;
  invoiceData: InvoiceData;
};

type DealCreationPlanRow = {
  id: string;
  deal_id: string;
  customer_id: string;
  plan_type_id: string | null;
  plan_slug: string;
  plan_name: string;
  total_amount: number;
  installment_count: number;
  distribution_mode: "even" | "custom_percent" | "advance_then_equal";
  advance_percent: number;
  start_date: string;
  currency: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  installments: DealInstallmentRow[];
};

type DealEstimateDetail = {
  estimateNumber: string;
  customerId: string;
  grandTotal: number;
  createdAt: string;
  updatedAt: string;
  estimateData: EstimateData | null;
};

function formatShortDate(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

type PersistedDealFilters = {
  search: string;
  stageFilter: string;
  statusFilter: "all" | DealPipelineStatus;
  ownerFilter: string;
  teamFilter: string;
  regionFilter: string;
  timeRangeFilter: string;
  customFrom: string | null;
  customTo: string | null;
};

function loadPersistedDealFilters(): PersistedDealFilters | null {
  return loadSessionFilters<PersistedDealFilters>(FILTER_SESSION_KEYS.deals);
}

function persistDealFilters(filters: PersistedDealFilters) {
  saveSessionFilters(FILTER_SESSION_KEYS.deals, filters);
}

function clearPersistedDealFilters() {
  clearSessionFilters(FILTER_SESSION_KEYS.deals);
}

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

/** First three pipeline stages shown on the deals mini-dashboard cards. */
const DASHBOARD_STAGES = DEFAULT_SALES_STAGES.slice(0, 3);

type StageVisual = { key: string; label: string; pillColor: string; dotColor: string };

const DEAL_STAGE_VISUAL: StageVisual[] = [
  {
    key: "Prospecting",
    label: "Prospecting",
    pillColor: "border-border bg-muted/40 text-muted-foreground",
    dotColor: "bg-muted-foreground",
  },
  {
    key: "Won",
    label: "Won",
    pillColor: "border-primary/30 bg-primary/15 text-primary",
    dotColor: "bg-primary",
  },
  {
    key: "Proposal",
    label: "Proposal",
    pillColor: "border-info/30 bg-info/15 text-info",
    dotColor: "bg-info",
  },
  {
    key: "Negotiation",
    label: "Negotiation",
    pillColor: "border-warning/40 bg-warning/15 text-warning",
    dotColor: "bg-warning",
  },
  {
    key: "Closing",
    label: "Closing",
    pillColor: "border-success/30 bg-success/15 text-success",
    dotColor: "bg-success",
  },
];

function dealStatusLabel(s: string) {
  if (s === "Closed/Lost") return "Lost";
  if (s === "Closed/Won") return "Won";
  return s;
}

function stagePillClass(stage: string) {
  return (
    DEAL_STAGE_VISUAL.find((s) => s.key === normalizeDealStage(stage))?.pillColor ??
    "border-border bg-muted/40 text-muted-foreground"
  );
}

function stageDotClass(stage: string) {
  return (
    DEAL_STAGE_VISUAL.find((s) => s.key === normalizeDealStage(stage))?.dotColor ?? "bg-muted-foreground"
  );
}

function formatDealListDate(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

function formatDDMMYYYY(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    const d = new Date(iso.includes("T") ? iso : iso + "T00:00:00");
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = String(d.getFullYear());
    return `${dd}-${mm}-${yyyy}`;
  } catch {
    return "—";
  }
}

function formatINRAmount(n: number | null | undefined) {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return "—";
  return `₹${v.toLocaleString("en-IN")}`;
}

type DealStatusKey = "Active" | "Closed/Won" | "Closed/Lost" | "In Progress" | "Pending";
function normalizeDealStatusKey(dealStatus: unknown, invoiceStatus?: string | null): DealStatusKey {
  const resolved = resolveDealPipelineStatus(
    typeof dealStatus === "string" ? dealStatus : undefined,
    invoiceStatus,
  );
  if (resolved === "Closed/Won") return "Closed/Won";
  if (resolved === "Closed/Lost") return "Closed/Lost";
  if (resolved === "Pending") return "Pending";
  return "Active";
}

function dealStatusTone(s: DealStatusKey): StatusTone {
  if (s === "Closed/Won") return "success";
  if (s === "Active") return "info";
  if (s === "Closed/Lost") return "danger";
  if (s === "In Progress" || s === "Pending") return "warning";
  return "muted";
}

function dealDisplayId(deal: Deal): string {
  const id = String(deal.id ?? "");
  if (/^DEAL-\\d{4}-\\d{4}$/.test(id)) return id;
  const m = /^d(\\d+)$/.exec(id);
  if (m) {
    const seq = String(Number(m[1]) || 0).padStart(4, "0");
    const year = (() => {
      const base = deal.createdAt ?? deal.updatedAt ?? new Date().toISOString();
      try {
        return new Date(base).getFullYear();
      } catch {
        return new Date().getFullYear();
      }
    })();
    return `DEAL-${year}-${seq}`;
  }
  return id || "—";
}

function safeParseJson<T>(raw: unknown): T | null {
  try {
    const s = String(raw ?? "");
    if (!s.trim()) return null;
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

type EstimateJson = {
  billTo?: { placeOfSupply?: string };
  tax?: { subTotal?: number; cgstAmount?: number; sgstAmount?: number; igstAmount?: number; total?: number };
  items?: Array<{ name?: string }>;
};

function deriveDealFinanceFromEstimateOrProposal(deal: Deal, proposal: Proposal | undefined) {
  const est = safeParseJson<EstimateJson>((deal as any).estimateJson);
  const dealWithout =
    deal.amountWithoutTax != null && Number.isFinite(Number(deal.amountWithoutTax))
      ? Number(deal.amountWithoutTax)
      : undefined;
  const dealTax =
    deal.taxAmount != null && Number.isFinite(Number(deal.taxAmount)) ? Number(deal.taxAmount) : undefined;
  // Legacy deals from proposals often stored only total with tax/without = 0 — fall back to proposal split.
  const dealHasSplit =
    (dealWithout != null && dealWithout > 0) || (dealTax != null && dealTax > 0);
  const proposalSplit = proposal
    ? dealAmountsFromProposal(
      proposal,
      deal.totalAmount != null && Number(deal.totalAmount) > 0
        ? Number(deal.totalAmount)
        : deal.value != null && Number(deal.value) > 0
          ? Number(deal.value)
          : undefined,
    )
    : null;

  const estSub = est?.tax?.subTotal;
  const estTax = est?.tax
    ? Number(est.tax.cgstAmount ?? 0) + Number(est.tax.sgstAmount ?? 0) + Number(est.tax.igstAmount ?? 0)
    : undefined;

  const subTotal =
    (estSub != null && Number(estSub) > 0 ? Number(estSub) : undefined) ??
    (dealHasSplit ? dealWithout : undefined) ??
    (proposalSplit && (proposalSplit.amountWithoutTax > 0 || proposalSplit.taxAmount > 0)
      ? proposalSplit.amountWithoutTax
      : undefined) ??
    dealWithout;
  const taxAmount =
    (estTax != null && estTax > 0 ? estTax : undefined) ??
    (dealHasSplit ? dealTax : undefined) ??
    (proposalSplit && (proposalSplit.amountWithoutTax > 0 || proposalSplit.taxAmount > 0)
      ? proposalSplit.taxAmount
      : undefined) ??
    dealTax;
  const totalAmount =
    est?.tax?.total ??
    (deal.totalAmount != null && Number.isFinite(Number(deal.totalAmount)) && Number(deal.totalAmount) > 0
      ? Number(deal.totalAmount)
      : undefined) ??
    (proposal ? (proposal.finalQuoteValue ?? proposal.grandTotal) : undefined) ??
    (deal.value ?? undefined);
  const placeOfSupply = est?.billTo?.placeOfSupply ?? (deal.placeOfSupply ?? undefined) ?? undefined;
  const serviceName =
    (deal.serviceName ?? undefined) ??
    est?.items?.find((x) => x?.name)?.name ??
    (proposal?.title ?? undefined) ??
    undefined;
  const amountPaid = deal.amountPaid != null ? Number(deal.amountPaid) : undefined;
  const balanceAmount =
    deal.balanceAmount != null
      ? Number(deal.balanceAmount)
      : totalAmount != null && amountPaid != null
        ? Math.max(0, totalAmount - amountPaid)
        : undefined;
  return { subTotal, taxAmount, totalAmount, placeOfSupply, balanceAmount, amountPaid, serviceName };
}

function formatDueDate(iso: string) {
  try {
    return new Date(iso + "T00:00:00").toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    });
  } catch {
    return iso;
  }
}

function isFollowUpOverdue(iso: string | null | undefined) {
  if (!iso) return false;
  const d = new Date(iso);
  const t = new Date();
  d.setHours(0, 0, 0, 0);
  t.setHours(0, 0, 0, 0);
  return d < t;
}

function DealStageBadge({ stage }: { stage: string }) {
  const label = dealStageLabel(stage);
  return (
    <span
      className={cn(
        "inline-flex max-w-[140px] truncate rounded-full border px-2 py-0.5 text-xs font-medium",
        stagePillClass(stage),
      )}
      title={label}
    >
      {label}
    </span>
  );
}

function DealKpiCard({
  label,
  value,
  sub,
  icon: Icon,
  iconColor,
  iconBg,
  active,
  onClick,
}: {
  label: string;
  value: string;
  sub: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const isPlainInt = /^\d+$/.test(String(value).trim());
  const inner = (
    <>
      <div className={cn("hidden h-7 w-7 shrink-0 items-center justify-center rounded-md sm:flex", iconBg)}>
        <Icon className={cn("h-3.5 w-3.5", iconColor)} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="truncate text-lg font-semibold tabular-nums leading-tight sm:text-lg">
          {isPlainInt ? <CountUp value={Number(value)} /> : value}
        </p>
        <p className="truncate text-[10px] text-muted-foreground">{sub}</p>
      </div>
    </>
  );
  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        variants={staggerItem}
        whileHover={hoverLift}
        whileTap={tapPress}
        className={cn(
          "card-kpi min-h-[3.5rem] w-full text-left hover:border-primary/30 sm:min-h-0",
          active && "border-primary/40 bg-primary/5",
        )}
      >
        {inner}
      </motion.button>
    );
  }
  return (
    <motion.div variants={staggerItem} className="card-kpi min-h-[3.5rem] w-full sm:min-h-0">
      {inner}
    </motion.div>
  );
}

function DealStageSelector({
  deal,
  options,
  disabled,
  pending,
  onStageChange,
}: {
  deal: Deal;
  options: string[];
  disabled: boolean;
  pending: boolean;
  onStageChange: (deal: Deal, stage: string) => void;
}) {
  const normalizedOptions = Array.from(new Set(options.map((s) => normalizeDealStage(s))));
  const value = normalizeDealStage(deal.stage);
  return (
    <Select
      value={normalizedOptions.includes(value) ? value : value}
      disabled={disabled || pending}
      onValueChange={(v) => onStageChange(deal, v)}
    >
      <SelectTrigger className="h-7 w-[min(148px,100%)] max-w-[148px] px-2 text-[11px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {normalizedOptions.map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {dealStageLabel(s)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function DealsPage() {
  const queryClient = useQueryClient();
  const updateDealStage = useUpdateDealStage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const smUp = useSmUp();
  const me = useAppStore((s) => s.me);
  const deals = useAppStore((s) => s.deals);
  const setDeals = useAppStore((s) => s.setDeals);
  const customers = useAppStore((s) => s.customers);
  const proposals = useAppStore((s) => s.proposals);
  const users = useAppStore((s) => s.users);
  const teams = useAppStore((s) => s.teams);
  const regions = useAppStore((s) => s.regions);
  const scope = getScope(me.role, "deals", me);
  const visibleDeals = visibleWithScope(scope, me, deals);
  const scopedActiveDeals = useMemo(
    () => visibleDeals.filter((d) => !d.deletedAt),
    [visibleDeals],
  );
  const deletedDealsInScope = useMemo(() => {
    if (!isDealSuperAdmin(me.role)) return [];
    return visibleWithScope(scope, me, deals).filter((d) => !!d.deletedAt);
  }, [deals, me, scope]);
  const canCreate = can(me.role, "deals", "create");
  const canUpdateDeal = canEditDeal(me.role);
  const canMarkWon = canMarkDealWon(me.role);
  const canRemoveDeal = canDeleteDeal(me.role);

  const persistedFilters = useMemo(() => {
    if (hasAnySearchParam(searchParams, ["q", "stage", "status", "owner", "team", "region", "from", "to", "range"])) {
      return null;
    }
    return loadPersistedDealFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate from URL or session once on mount
  }, []);

  const [search, setSearch] = useState(() => persistedFilters?.search ?? "");
  const [stageFilter, setStageFilter] = useState(() =>
    !persistedFilters?.stageFilter || persistedFilters.stageFilter === "all"
      ? "all"
      : normalizeDealStage(persistedFilters.stageFilter),
  );
  const [statusFilter, setStatusFilter] = useState<"all" | DealPipelineStatus>(() => {
    const status = searchParams.get("status");
    if (status && (DEAL_STATUSES as readonly string[]).includes(status)) return status as DealPipelineStatus;
    return persistedFilters?.statusFilter ?? "all";
  });
  const [ownerFilter, setOwnerFilter] = useState(
    () => searchParams.get("owner") || persistedFilters?.ownerFilter || "all",
  );
  const [teamFilter, setTeamFilter] = useState(
    () => searchParams.get("team") || persistedFilters?.teamFilter || "all",
  );
  const [regionFilter, setRegionFilter] = useState(
    () => searchParams.get("region") || persistedFilters?.regionFilter || "all",
  );
  const [timeRangeFilter, setTimeRangeFilter] = useState(() => {
    if (searchParams.get("range") === "all") return "all";
    if (searchParams.get("from") || searchParams.get("to")) return "custom";
    return persistedFilters?.timeRangeFilter ?? "this_month";
  });
  const [customDateRange, setCustomDateRange] = useState<[Date | null, Date | null]>(() => {
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    if (from || to) return [from ? ymdToDate(from) : null, to ? ymdToDate(to) : null];
    return [
      persistedFilters?.customFrom ? ymdToDate(persistedFilters.customFrom) : null,
      persistedFilters?.customTo ? ymdToDate(persistedFilters.customTo) : null,
    ];
  });
  // Draft filters (edit, then Apply)
  const [draftSearch, setDraftSearch] = useState(() => persistedFilters?.search ?? "");
  const [draftStageFilter, setDraftStageFilter] = useState(() =>
    !persistedFilters?.stageFilter || persistedFilters.stageFilter === "all"
      ? "all"
      : normalizeDealStage(persistedFilters.stageFilter),
  );
  const [draftStatusFilter, setDraftStatusFilter] = useState<"all" | DealPipelineStatus>(() => {
    const status = searchParams.get("status");
    if (status && (DEAL_STATUSES as readonly string[]).includes(status)) return status as DealPipelineStatus;
    return persistedFilters?.statusFilter ?? "all";
  });
  const [draftOwnerFilter, setDraftOwnerFilter] = useState(
    () => searchParams.get("owner") || persistedFilters?.ownerFilter || "all",
  );
  const [draftTeamFilter, setDraftTeamFilter] = useState(
    () => searchParams.get("team") || persistedFilters?.teamFilter || "all",
  );
  const [draftRegionFilter, setDraftRegionFilter] = useState(
    () => searchParams.get("region") || persistedFilters?.regionFilter || "all",
  );
  const [draftTimeRangeFilter, setDraftTimeRangeFilter] = useState(() => {
    if (searchParams.get("range") === "all") return "all";
    if (searchParams.get("from") || searchParams.get("to")) return "custom";
    return persistedFilters?.timeRangeFilter ?? "this_month";
  });
  const [draftCustomDateRange, setDraftCustomDateRange] = useState<[Date | null, Date | null]>(() => {
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    if (from || to) return [from ? ymdToDate(from) : null, to ? ymdToDate(to) : null];
    return [
      persistedFilters?.customFrom ? ymdToDate(persistedFilters.customFrom) : null,
      persistedFilters?.customTo ? ymdToDate(persistedFilters.customTo) : null,
    ];
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<"create" | "edit" | "view">("create");
  const [sheetDeal, setSheetDeal] = useState<Deal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Deal | null>(null);
  const [hardDeleteTarget, setHardDeleteTarget] = useState<Deal | null>(null);
  const [lossTarget, setLossTarget] = useState<Deal | null>(null);
  const [lossReasonDraft, setLossReasonDraft] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bulkMarkWonOpen, setBulkMarkWonOpen] = useState(false);
  const [sendEstimateOpen, setSendEstimateOpen] = useState<null | { deal: Deal; channel: "email" | "whatsapp" }>(null);
  /** `${dealId}:deal` or `${dealId}:${installmentId}` while sending invoice webhook */
  const [invoiceSendBusyKey, setInvoiceSendBusyKey] = useState<string | null>(null);

  const [paymentPlanOpen, setPaymentPlanOpen] = useState(false);
  const [paymentPlanType, setPaymentPlanType] = useState<"one_time" | "monthly" | "quarterly" | "custom">("monthly");
  const [paymentPlanStartDate, setPaymentPlanStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [paymentPlanEndDate, setPaymentPlanEndDate] = useState<string>("");
  const [paymentPlanInstallmentsCount, setPaymentPlanInstallmentsCount] = useState<number>(3);
  const [paymentPlanTotal, setPaymentPlanTotal] = useState<string>("");
  const [gstApplicable, setGstApplicable] = useState(false);
  const [customRows, setCustomRows] = useState<Array<{ label: string; due_date: string; amount: string }>>([
    { label: "Installment 1", due_date: new Date().toISOString().slice(0, 10), amount: "" },
  ]);

  const [name, setName] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [stage, setStage] = useState("Prospecting");
  const [value, setValue] = useState("");
  const [amountWithoutTax, setAmountWithoutTax] = useState("");
  const [taxAmount, setTaxAmount] = useState("");
  const [fixGstRate, setFixGstRate] = useState("18");
  const [locked, setLocked] = useState(false);
  const [proposalId, setProposalId] = useState("");
  const [dealStatus, setDealStatus] = useState<DealPipelineStatus>("Active");
  const [dealSource, setDealSource] = useState<string>("Direct");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [priority, setPriority] = useState("Medium");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [remarks, setRemarks] = useState("");

  const dealPaymentsQ = useDealPaymentSummary(sheetOpen && sheetDeal?.id && sheetMode !== "create" ? sheetDeal.id : null);
  const remainingBalancesQ = useRemainingBalances();
  const createDealPlanM = useCreateDealPaymentPlan();
  const recordPaymentM = useRecordPayment();

  const dealCreationPlanQ = useQuery({
    queryKey: ["deal-creation-plan", sheetDeal?.id],
    queryFn: async () => {
      const res = await fetch(apiUrl(`/api/deals/${sheetDeal!.id}/payment-plan`));
      if (!res.ok) throw new Error("Failed to load deal payment plan");
      return (await res.json()) as DealCreationPlanRow | null;
    },
    enabled: sheetOpen && !!sheetDeal?.id && sheetMode !== "create",
    staleTime: 10_000,
  });

  const primaryInstallmentWithInvoice = useMemo(() => {
    const rows = dealCreationPlanQ.data?.installments ?? [];
    return rows.find((i) => !!i.invoice_number) ?? null;
  }, [dealCreationPlanQ.data]);

  const canSendInvoiceFromSheetView =
    sheetMode === "view" &&
    !!sheetDeal &&
    (!!sheetDeal.invoiceNumber || !!primaryInstallmentWithInvoice);

  const markInstallmentPaidM = useMutation({
    mutationFn: async (installmentId: string) => {
      const res = await fetch(apiUrl(`/api/deal-installments/${installmentId}/payment`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentStatus: "paid" }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Failed to mark paid");
      }
      return (await res.json()) as DealInstallmentRow;
    },
    onSuccess: async (row) => {
      void dealCreationPlanQ.refetch();
      if (row?.invoice_number) {
        toast({
          title: "Payment recorded",
          description: `Invoice ${row.invoice_number} generated and downloaded.`,
        });
        // Auto-download the freshly generated invoice PDF.
        try {
          const detailRes = await fetch(
            apiUrl(`/api/deal-installments/${row.id}/invoice`),
          );
          if (detailRes.ok) {
            const detail = (await detailRes.json()) as DealInvoiceDetail;
            if (detail.invoiceData) {
              await generateInvoicePdfFromData(detail.invoiceData);
            }
          }
        } catch {
          // Silent: user can re-download from the row's "Invoice" button.
        }
      } else {
        toast({ title: "Installment marked as paid" });
      }
    },
    onError: (err: unknown) => {
      toast({
        title: "Couldn't update installment",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    },
  });

  const fetchInstallmentEstimate = useCallback(async (estimateNumber: string) => {
    const res = await fetch(apiUrl(`/api/estimates/${encodeURIComponent(estimateNumber)}`));
    if (!res.ok) {
      throw new Error(res.status === 404 ? "Estimate not found" : "Failed to load estimate");
    }
    const detail = (await res.json()) as DealEstimateDetail;
    if (!detail.estimateData) {
      throw new Error("Saved estimate is missing its rendered data");
    }
    return detail;
  }, []);

  const downloadInstallmentEstimate = useCallback(async (estimateNumber: string | null) => {
    if (!estimateNumber) {
      toast({
        title: "Estimate not generated yet",
        description: "Generate the estimate first from the deal-creation flow.",
        variant: "destructive",
      });
      return;
    }
    try {
      const detail = await fetchInstallmentEstimate(estimateNumber);
      await generateEstimatePdfFromData(detail.estimateData!);
    } catch (err) {
      toast({
        title: "Couldn't download estimate",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    }
  }, [fetchInstallmentEstimate]);

  const downloadInstallmentInvoice = useCallback(async (installmentId: string) => {
    try {
      const res = await fetch(apiUrl(`/api/deal-installments/${installmentId}/invoice`));
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || "Failed to load invoice");
      }
      const detail = (await res.json()) as DealInvoiceDetail;
      if (!detail.invoiceData) {
        throw new Error("Invoice data unavailable");
      }
      await generateInvoicePdfFromData(detail.invoiceData);
    } catch (err) {
      toast({
        title: "Couldn't download invoice",
        description: err instanceof Error ? err.message : "Try again",
        variant: "destructive",
      });
    }
  }, []);

  const buildInvoiceAutomationContext = useCallback(
    (deal: Deal, installment?: DealInstallmentRow | null): AutomationContext => ({
      dealId: deal.id,
      dealTitle: deal.name,
      dealValue: Number(deal.value ?? deal.totalAmount ?? 0),
      customerId: deal.customerId,
      salesRepId: deal.ownerUserId,
      estimateNumber: installment?.estimate_number ?? deal.estimateNumber ?? undefined,
      invoiceNumber: installment?.invoice_number ?? deal.invoiceNumber ?? undefined,
      installmentId: installment?.id,
      installmentLabel: installment?.label,
      dueDate: installment?.due_date ?? undefined,
      amountDue: installment != null ? Number(installment.amount ?? 0) : undefined,
    }),
    [],
  );

  const sendInvoiceFromDealUi = useCallback(
    async (deal: Deal, installment?: DealInstallmentRow | null) => {
      const busyKey = `${deal.id}:${installment?.id ?? "deal"}`;
      const ctx = buildInvoiceAutomationContext(deal, installment ?? null);
      if (!ctx.invoiceNumber?.trim()) {
        toast({
          title: "No invoice yet",
          description: "Generate an invoice (e.g. mark installment paid) before sending.",
          variant: "destructive",
        });
        return;
      }
      setInvoiceSendBusyKey(busyKey);
      try {
        const { ok, error } = await sendDealInvoiceN8n(ctx);
        if (ok) {
          toast({ title: "Invoice sent", description: "buildesk-invoice webhook delivered." });
        } else {
          toast({
            title: "Send invoice failed",
            description: error ?? "Webhook error",
            variant: "destructive",
          });
        }
      } finally {
        setInvoiceSendBusyKey(null);
      }
    },
    [buildInvoiceAutomationContext],
  );

  const sendInstallmentEstimate = useCallback(
    async (estimateNumber: string | null, channel: "email" | "whatsapp") => {
      if (!sheetDeal) return;
      if (!estimateNumber) {
        toast({
          title: "Estimate not generated yet",
          description: "Generate the estimate first from the deal-creation flow.",
          variant: "destructive",
        });
        return;
      }
      try {
        const detail = await fetchInstallmentEstimate(estimateNumber);
        const dealProxy: Deal = {
          ...sheetDeal,
          estimateNumber,
          estimateJson: JSON.stringify(detail.estimateData),
          totalAmount: detail.grandTotal ?? sheetDeal.totalAmount ?? sheetDeal.value,
          value: detail.grandTotal ?? sheetDeal.value,
        };
        setSendEstimateOpen({ deal: dealProxy, channel });
      } catch (err) {
        toast({
          title: "Couldn't load estimate",
          description: err instanceof Error ? err.message : "Try again",
          variant: "destructive",
        });
      }
    },
    [fetchInstallmentEstimate, sheetDeal],
  );

  const statusOptions = useMemo(() => [...dealStatusOptionsForRole(me.role)], [me.role]);

  const eligibleForPaymentPlan = useMemo(() => {
    if (!sheetDeal || sheetMode === "create") return false;
    const s = normalizeDealStatus(sheetDeal.dealStatus);
    return s === "Active" || s === "Closed/Won";
  }, [sheetDeal, sheetMode]);

  const hasLinkedPaymentPlan = (dealPaymentsQ.data?.plans?.length ?? 0) > 0;

  const suggestedPlanTotal = useMemo(() => {
    const base = Number(sheetDeal?.totalAmount ?? sheetDeal?.value ?? 0);
    if (!Number.isFinite(base) || base <= 0) return 0;
    if (!gstApplicable) return base;
    if (sheetDeal?.totalAmount != null) return base;
    return Math.round(base * 1.18 * 100) / 100;
  }, [gstApplicable, sheetDeal?.totalAmount, sheetDeal?.value]);

  useEffect(() => {
    if (!sheetOpen) return;
    if (!sheetDeal) return;
    if (sheetMode === "create") return;
    setPaymentPlanTotal(String(suggestedPlanTotal || ""));
  }, [sheetOpen, sheetDeal?.id, sheetMode, suggestedPlanTotal]);

  const dealsQuery = useQuery({
    queryKey: [...QK.deals({ role: me.role })],
    queryFn: async () => {
      const qs = new URLSearchParams();
      qs.set("actorRole", me.role);
      qs.set("actorUserId", me.id);
      qs.set("actorTeamId", me.teamId);
      qs.set("actorRegionId", me.regionId);
      if (me.role === "super_admin") qs.set("includeDeleted", "1");
      const q = `?${qs.toString()}`;
      const res = await fetch(apiUrl(`/api/deals${q}`));
      if (!res.ok) throw new Error("Failed to load deals");
      return (await res.json()) as Deal[];
    },
    staleTime: 15_000,
    refetchInterval: LIVE_ENTITY_POLL_MS,
    refetchOnMount: "always",
  });

  const paymentByDealId = useMemo(() => {
    const map = new Map<string, { paid: number; remaining: number; total: number }>();
    for (const row of remainingBalancesQ.data ?? []) {
      const dealId = String((row as any).deal_id ?? "");
      if (!dealId) continue;
      const paid = Number((row as any).paid_amount ?? 0) || 0;
      const remaining = Number((row as any).remaining_amount ?? 0) || 0;
      const total = Number((row as any).total_amount ?? 0) || 0;
      const prev = map.get(dealId) ?? { paid: 0, remaining: 0, total: 0 };
      map.set(dealId, {
        paid: prev.paid + paid,
        remaining: prev.remaining + remaining,
        total: Math.max(prev.total, total),
      });
    }
    return map;
  }, [remainingBalancesQ.data]);

  const deriveDealPaymentNumbers = useCallback(
    (deal: Deal, totalAmountGuess?: number) => {
      const fromPlans = paymentByDealId.get(String(deal.id));
      if (fromPlans) {
        return {
          amountPaid: fromPlans.paid,
          balanceAmount: Math.max(0, fromPlans.remaining),
        };
      }
      const amountPaid = deal.amountPaid != null ? Number(deal.amountPaid) : undefined;
      const total = totalAmountGuess ?? (deal.totalAmount != null ? Number(deal.totalAmount) : undefined) ?? (deal.value ?? undefined);
      const balanceAmount =
        deal.balanceAmount != null
          ? Number(deal.balanceAmount)
          : total != null && amountPaid != null
            ? Math.max(0, total - amountPaid)
            : undefined;
      return { amountPaid, balanceAmount };
    },
    [paymentByDealId],
  );

  const auditQuery = useQuery({
    queryKey: ["deal-audit", sheetDeal?.id],
    queryFn: async () => {
      const res = await fetch(apiUrl(`/api/deals/${sheetDeal!.id}/audit`));
      if (!res.ok) throw new Error("Failed to load audit");
      return res.json() as Promise<DealAuditRow[]>;
    },
    enabled: sheetOpen && !!sheetDeal?.id && sheetMode !== "create",
  });

  useEffect(() => {
    if (!dealsQuery.data) return;
    setDeals(dealsQuery.data);
  }, [dealsQuery.data, setDeals]);

  useEffect(() => {
    checkDealFollowUpReminders(deals);
  }, [deals]);

  useEffect(() => {
    const q = searchParams.get("q");
    const stage = searchParams.get("stage");
    const status = searchParams.get("status") as DealPipelineStatus | null;
    const owner = searchParams.get("owner");
    const team = searchParams.get("team");
    const region = searchParams.get("region");
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const range = searchParams.get("range");
    if (q) setSearch(q);
    if (stage) setStageFilter(stage === "all" ? "all" : normalizeDealStage(stage));
    if (status && (DEAL_STATUSES as readonly string[]).includes(status)) setStatusFilter(status);
    if (owner) setOwnerFilter(owner);
    if (team) setTeamFilter(team);
    if (region) setRegionFilter(region);
    if (range === "all") {
      setTimeRangeFilter("all");
      setCustomDateRange([null, null]);
    } else if (from || to) {
      setTimeRangeFilter("custom");
      setCustomDateRange([from ? ymdToDate(from) : null, to ? ymdToDate(to) : null]);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!sheetOpen) return;
    if (sheetMode !== "create" && sheetDeal) {
      setName(sheetDeal.name);
      setCustomerId(sheetDeal.customerId);
      setOwnerUserId(sheetDeal.ownerUserId);
      setStage(sheetDeal.stage);
      setValue(String(sheetDeal.value));
      {
        const linked = sheetDeal.proposalId
          ? proposals.find((p) => p.id === sheetDeal.proposalId)
          : undefined;
        const finance = deriveDealFinanceFromEstimateOrProposal(sheetDeal, linked);
        setAmountWithoutTax(
          finance.subTotal != null && Number.isFinite(finance.subTotal) ? String(finance.subTotal) : "",
        );
        setTaxAmount(
          finance.taxAmount != null && Number.isFinite(finance.taxAmount) ? String(finance.taxAmount) : "",
        );
        if (finance.totalAmount != null && Number.isFinite(finance.totalAmount) && finance.totalAmount > 0) {
          setValue(String(finance.totalAmount));
        }
      }
      setFixGstRate("18");
      setLocked(sheetDeal.locked);
      setProposalId(sheetDeal.proposalId ?? "");
      setDealStatus(normalizeDealStatus(sheetDeal.dealStatus));
      setDealSource(sheetDeal.dealSource ?? "Direct");
      setExpectedCloseDate(sheetDeal.expectedCloseDate ?? "");
      setPriority(sheetDeal.priority ?? "Medium");
      setNextFollowUpDate(sheetDeal.nextFollowUpDate ?? "");
      setContactPhone(sheetDeal.contactPhone ?? "");
      setRemarks(sheetDeal.remarks ?? "");
      return;
    }
    if (sheetMode === "create") {
      setName("");
      setCustomerId(customers[0]?.id ?? "");
      setOwnerUserId(users[0]?.id ?? me.id);
      setStage("Prospecting");
      setValue("");
      setAmountWithoutTax("");
      setTaxAmount("");
      setFixGstRate("18");
      setLocked(false);
      setProposalId("");
      setDealStatus("Active");
      setDealSource("Direct");
      setExpectedCloseDate("");
      setPriority("Medium");
      setNextFollowUpDate("");
      setContactPhone("");
      setRemarks("");
    }
  }, [sheetOpen, sheetMode, sheetDeal?.id, customers, users, me.id, proposals]);

  const createMutation = useMutation({
    mutationFn: async (deal: Deal) => {
      const { id: _omitId, ...rest } = deal;
      const res = await fetch(apiUrl("/api/deals"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...rest,
          locked: deal.locked,
          changedByUserId: me.id,
          changedByName: me.name,
          createdByUserId: me.id,
          createdByName: me.name,
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
        }),
      });
      if (!res.ok) throw new Error("Failed to create deal");
      return (await res.json()) as Deal;
    },
    onSuccess: () => dealsQuery.refetch(),
  });

  const updateMutation = useMutation({
    mutationFn: async (deal: Deal) => {
      const res = await fetch(apiUrl(`/api/deals/${deal.id}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...deal,
          locked: deal.locked,
          changedByUserId: me.id,
          changedByName: me.name,
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to update deal");
      }
      return (await res.json()) as Deal;
    },
    onSuccess: () => {
      dealsQuery.refetch();
      queryClient.invalidateQueries({ queryKey: ["deal-audit"] });
    },
  });

  const patchDealApi = useCallback(
    async (current: Deal, patch: Partial<Deal>) => {
      const next: Deal = {
        ...current,
        ...patch,
        lossReason:
          patch.dealStatus === "Closed/Lost"
            ? patch.lossReason ?? current.lossReason
            : patch.dealStatus !== undefined && patch.dealStatus !== "Closed/Lost"
              ? null
              : current.lossReason,
      };
      const res = await fetch(apiUrl(`/api/deals/${current.id}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...next,
          locked: next.locked,
          changedByUserId: me.id,
          changedByName: me.name,
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Update failed");
      }
      return (await res.json()) as Deal;
    },
    [me.id, me.name],
  );

  const patchDealMutation = useMutation({
    mutationFn: async ({
      deal,
      patch,
      prevStatus,
    }: {
      deal: Deal;
      patch: Partial<Deal>;
      prevStatus: DealPipelineStatus;
    }) => {
      return patchDealApi(deal, patch);
    },
    onSuccess: async (data, vars) => {
      await dealsQuery.refetch();
      const nextS = normalizeDealStatus(data.dealStatus);
      const prevS = vars.prevStatus;
      const rep = users.find((u) => u.id === data.ownerUserId);
      if (nextS === "Closed/Won" && prevS !== "Closed/Won") {
        const customer = customers.find((c) => c.id === data.customerId);
        const primary = customer?.contacts.find((c) => c.isPrimary) ?? customer?.contacts?.[0];
        await triggerAutomation("deal_won", {
          dealId: data.id,
          dealTitle: data.name,
          dealValue: data.value,
          customerId: data.customerId,
          customerName: customer?.customerName,
          customerPhone: primary?.phone,
          customerEmail: primary?.email,
          salesRepId: rep?.id,
          salesRepName: rep?.name,
          companyName: "CRAVINGCODE TECHNOLOGIES PVT. LTD.",
        });
        toast({ title: "Deal won", description: "Team notification sent (if templates are active)." });
      }
      if (nextS === "Closed/Lost" && prevS !== "Closed/Lost") {
        const customer = customers.find((c) => c.id === data.customerId);
        await triggerAutomation("deal_lost", {
          dealId: data.id,
          dealTitle: data.name,
          dealValue: data.value,
          customerId: data.customerId,
          customerName: customer?.customerName,
          salesRepId: rep?.id,
          salesRepName: rep?.name,
          lossReason: data.lossReason ?? "",
          companyName: "CRAVINGCODE TECHNOLOGIES PVT. LTD.",
        });
      }
    },
    onError: (e: Error) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(apiUrl(`/api/deals/${id}`), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
          deletedByUserId: me.id,
          deletedByName: me.name,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to delete deal");
      }
    },
    onSuccess: () => dealsQuery.refetch(),
  });

  const hardDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(apiUrl(`/api/deals/${id}/hard`), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to permanently delete deal");
      }
    },
    onSuccess: () => dealsQuery.refetch(),
  });

  const activeStatusDeals = useMemo(
    () => scopedActiveDeals.filter((d) => String(d.dealStatus || "Active") === "Active"),
    [scopedActiveDeals],
  );

  const bulkMarkWonMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch(apiUrl("/api/deals/bulk-mark-won"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids,
          actorRole: me.role,
          actorUserId: me.id,
          actorTeamId: me.teamId,
          actorRegionId: me.regionId,
          changedByUserId: me.id,
          changedByName: me.name,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || "Failed to mark deals as won");
      }
      return (await res.json()) as { updated: number; ids: string[] };
    },
    onSuccess: (result) => {
      void dealsQuery.refetch();
      toast({
        title: "Deals marked as won",
        description: `${result.updated} active deal(s) updated to Closed/Won.`,
      });
      setBulkMarkWonOpen(false);
    },
    onError: (e: Error) =>
      toast({ title: "Bulk update failed", description: e.message, variant: "destructive" }),
  });

  const statusCounts = useMemo(() => {
    const c = {} as Record<DealPipelineStatus, number>;
    DEAL_STATUSES.forEach((s) => {
      c[s] = 0;
    });
    scopedActiveDeals.forEach((d) => {
      c[resolveDealPipelineStatus(d.dealStatus, d.invoiceStatus)]++;
    });
    return c;
  }, [scopedActiveDeals]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const preset: TimeRangePreset = isTimeRangePreset(timeRangeFilter) ? timeRangeFilter : "this_month";
    const { from, to } = resolveTimeRangeYmd(
      preset,
      customDateRange[0] ? dateToYmd(customDateRange[0]) : "",
      customDateRange[1] ? dateToYmd(customDateRange[1]) : "",
    );

    return scopedActiveDeals.filter((d) => {
      if (q) {
        const customerName = customers.find((c) => c.id === d.customerId)?.customerName ?? "";
        const inv = String(d.invoiceNumber ?? "").toLowerCase();
        const svc = String(d.serviceName ?? "").toLowerCase();
        if (
          !d.id.toLowerCase().includes(q) &&
          !d.name.toLowerCase().includes(q) &&
          !customerName.toLowerCase().includes(q) &&
          !inv.includes(q) &&
          !svc.includes(q)
        ) {
          return false;
        }
      }
      if (stageFilter !== "all" && normalizeDealStage(d.stage) !== normalizeDealStage(stageFilter)) return false;
      if (statusFilter !== "all" && resolveDealPipelineStatus(d.dealStatus, d.invoiceStatus) !== statusFilter) return false;
      if (ownerFilter !== "all" && d.ownerUserId !== ownerFilter) return false;
      if (teamFilter !== "all" && d.teamId !== teamFilter) return false;
      if (regionFilter !== "all" && d.regionId !== regionFilter) return false;

      if (preset !== "all") {
        const t = getDealDateForFilter(d);
        if (!t) return false;
        if (!ymdInInclusiveRange(isoToLocalYmd(t), from, to)) return false;
      }
      return true;
    });
  }, [scopedActiveDeals, search, stageFilter, statusFilter, ownerFilter, teamFilter, regionFilter, timeRangeFilter, customDateRange, customers]);

  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("ui:deals:pageSize");
      const n = raw ? Number(raw) : 20;
      return PAGE_SIZE_OPTIONS.includes(n as any) ? n : 20;
    } catch {
      return 20;
    }
  });
  useEffect(() => {
    setListPage(1);
  }, [search, stageFilter, statusFilter, ownerFilter, teamFilter, regionFilter, timeRangeFilter, customDateRange]);

  const listTotalPages = Math.max(1, Math.ceil(visible.length / listPageSize));
  const listCurrentPage = Math.min(listPage, listTotalPages);
  const listItems = useMemo(() => {
    const start = (listCurrentPage - 1) * listPageSize;
    return visible.slice(start, start + listPageSize);
  }, [visible, listCurrentPage, listPageSize]);

  useEffect(() => {
    try {
      localStorage.setItem("ui:deals:pageSize", String(listPageSize));
    } catch {
      // ignore
    }
  }, [listPageSize]);

  const topHScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomHScrollRef = useRef<HTMLDivElement | null>(null);
  const [listScrollWidth, setListScrollWidth] = useState(1320);
  const syncingHScrollRef = useRef<"top" | "bottom" | null>(null);

  useEffect(() => {
    const bottom = bottomHScrollRef.current;
    if (!bottom) return;
    const update = () => setListScrollWidth(bottom.scrollWidth || 1320);
    update();
    const ro = new ResizeObserver(() => update());
    ro.observe(bottom);
    return () => ro.disconnect();
  }, []);

  const syncListHScroll = (from: "top" | "bottom") => {
    const top = topHScrollRef.current;
    const bottom = bottomHScrollRef.current;
    if (!top || !bottom) return;
    if (syncingHScrollRef.current && syncingHScrollRef.current !== from) return;
    syncingHScrollRef.current = from;
    const left = from === "top" ? top.scrollLeft : bottom.scrollLeft;
    if (from === "top") bottom.scrollLeft = left;
    else top.scrollLeft = left;
    window.setTimeout(() => {
      if (syncingHScrollRef.current === from) syncingHScrollRef.current = null;
    }, 0);
  };



  const totalValue = visible.reduce((s, d) => s + d.value, 0);

  const allStages = useMemo(() => {
    const set = new Set(scopedActiveDeals.map((d) => normalizeDealStage(d.stage)));
    return Array.from(set);
  }, [scopedActiveDeals]);

  const stageSelectOptions = useMemo(() => {
    return Array.from(new Set([...DEFAULT_SALES_STAGES, ...allStages].map((s) => normalizeDealStage(s))));
  }, [allStages]);

  const activeDealsCount = useMemo(
    () =>
      visible.filter((d) => {
        const s = resolveDealPipelineStatus(d.dealStatus, d.invoiceStatus);
        return s !== "Closed/Won" && s !== "Closed/Lost";
      }).length,
    [visible],
  );

  const wonValueThisMonth = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const mo = now.getMonth();
    return visible.reduce((sum, d) => {
      if (resolveDealPipelineStatus(d.dealStatus, d.invoiceStatus) !== "Closed/Won") return sum;
      const t = getDealDateForFilter(d);
      if (!t) return sum;
      const dt = new Date(t.includes("T") ? t : `${t.slice(0, 10)}T00:00:00`);
      if (Number.isNaN(dt.getTime())) return sum;
      if (dt.getFullYear() !== y || dt.getMonth() !== mo) return sum;
      return sum + d.value;
    }, 0);
  }, [visible]);

  const wonPct = totalValue > 0 ? Math.min((wonValueThisMonth / totalValue) * 100, 100) : 0;

  const stageCounts = useMemo(() => {
    const o: Record<string, number> = {};
    visible.forEach((d) => {
      const key = normalizeDealStage(d.stage);
      o[key] = (o[key] ?? 0) + 1;
    });
    return o;
  }, [visible]);

  const stageValues = useMemo(() => {
    const o: Record<string, number> = {};
    visible.forEach((d) => {
      const key = normalizeDealStage(d.stage);
      o[key] = (o[key] ?? 0) + d.value;
    });
    return o;
  }, [visible]);

  const setStatusFilterAndUrl = (s: "all" | DealPipelineStatus) => {
    setStatusFilter(s);
    setDraftStatusFilter(s);
    const next = new URLSearchParams(searchParams);
    if (s === "all") next.delete("status");
    else next.set("status", s);
    setSearchParams(next, { replace: true });
    persistDealFilters({
      search,
      stageFilter,
      statusFilter: s,
      ownerFilter,
      teamFilter,
      regionFilter,
      timeRangeFilter,
      customFrom: customDateRange[0] ? dateToYmd(customDateRange[0]) : null,
      customTo: customDateRange[1] ? dateToYmd(customDateRange[1]) : null,
    });
  };

  useEffect(() => {
    setDraftSearch(search);
    setDraftStageFilter(stageFilter);
    setDraftStatusFilter(statusFilter);
    setDraftOwnerFilter(ownerFilter);
    setDraftTeamFilter(teamFilter);
    setDraftRegionFilter(regionFilter);
    setDraftTimeRangeFilter(timeRangeFilter);
    setDraftCustomDateRange(customDateRange);
  }, [search, stageFilter, statusFilter, ownerFilter, teamFilter, regionFilter, timeRangeFilter, customDateRange]);

  const hasActiveAppliedFilters =
    search !== "" ||
    stageFilter !== "all" ||
    statusFilter !== "all" ||
    ownerFilter !== "all" ||
    teamFilter !== "all" ||
    regionFilter !== "all" ||
    timeRangeFilter !== "all" ||
    customDateRange[0] != null ||
    customDateRange[1] != null;

  const hasPendingFilterChanges =
    draftSearch !== search ||
    draftStageFilter !== stageFilter ||
    draftStatusFilter !== statusFilter ||
    draftOwnerFilter !== ownerFilter ||
    draftTeamFilter !== teamFilter ||
    draftRegionFilter !== regionFilter ||
    draftTimeRangeFilter !== timeRangeFilter ||
    draftCustomDateRange[0] !== customDateRange[0] ||
    draftCustomDateRange[1] !== customDateRange[1];

  const applyFilters = () => {
    const nextStage =
      draftStageFilter === "all" ? "all" : normalizeDealStage(draftStageFilter);
    setSearch(draftSearch);
    setStageFilter(nextStage);
    setStatusFilterAndUrl(draftStatusFilter);
    setOwnerFilter(draftOwnerFilter);
    setTeamFilter(draftTeamFilter);
    setRegionFilter(draftRegionFilter);
    setTimeRangeFilter(draftTimeRangeFilter);
    setCustomDateRange(draftCustomDateRange);
    persistDealFilters({
      search: draftSearch,
      stageFilter: nextStage,
      statusFilter: draftStatusFilter,
      ownerFilter: draftOwnerFilter,
      teamFilter: draftTeamFilter,
      regionFilter: draftRegionFilter,
      timeRangeFilter: draftTimeRangeFilter,
      customFrom: draftCustomDateRange[0] ? dateToYmd(draftCustomDateRange[0]) : null,
      customTo: draftCustomDateRange[1] ? dateToYmd(draftCustomDateRange[1]) : null,
    });
  };

  const clearFilters = () => {
    setDraftSearch("");
    setDraftStageFilter("all");
    setDraftStatusFilter("all");
    setDraftOwnerFilter("all");
    setDraftTeamFilter("all");
    setDraftRegionFilter("all");
    setDraftTimeRangeFilter("all");
    setDraftCustomDateRange([null, null]);
    setSearch("");
    setStageFilter("all");
    setStatusFilterAndUrl("all");
    setOwnerFilter("all");
    setTeamFilter("all");
    setRegionFilter("all");
    setTimeRangeFilter("all");
    setCustomDateRange([null, null]);
    clearPersistedDealFilters();
  };

  const openPaymentPlanDialog = useCallback(() => {
    if (!sheetDeal?.id) return;
    setPaymentPlanStartDate(new Date().toISOString().slice(0, 10));
    setPaymentPlanEndDate("");
    setPaymentPlanInstallmentsCount(3);
    setPaymentPlanType("monthly");
    setCustomRows([{ label: "Installment 1", due_date: new Date().toISOString().slice(0, 10), amount: "" }]);
    setPaymentPlanOpen(true);
  }, [sheetDeal?.id]);

  const createPaymentPlan = useCallback(async () => {
    if (!sheetDeal?.id) return;
    const total = Number(paymentPlanTotal || suggestedPlanTotal || 0);
    if (!Number.isFinite(total) || total <= 0) {
      toast({ title: "Invalid total", description: "Total amount must be > 0", variant: "destructive" });
      return;
    }
    if (!paymentPlanStartDate) {
      toast({ title: "Start date required", variant: "destructive" });
      return;
    }
    const schedule =
      paymentPlanType === "custom"
        ? customRows
          .map((r, idx) => ({
            label: (r.label || `Installment ${idx + 1}`).trim(),
            due_date: r.due_date,
            amount: Number(r.amount || 0),
          }))
          .filter((r) => Number.isFinite(r.amount) && r.amount > 0)
        : undefined;

    try {
      await createDealPlanM.mutateAsync({
        dealId: sheetDeal.id,
        planType: paymentPlanType,
        totalAmount: total,
        startDate: paymentPlanStartDate,
        endDate: paymentPlanEndDate || null,
        installmentsCount: paymentPlanInstallmentsCount,
        schedule,
        gstApplicable,
        userId: me.id,
        userName: me.name,
      });
      toast({ title: "Payment plan created", description: "Installments generated for this deal." });
      setPaymentPlanOpen(false);
    } catch (e) {
      toast({ title: "Failed to create plan", description: (e as Error).message, variant: "destructive" });
    }
  }, [
    createDealPlanM,
    customRows,
    gstApplicable,
    me.id,
    me.name,
    paymentPlanEndDate,
    paymentPlanInstallmentsCount,
    paymentPlanStartDate,
    paymentPlanTotal,
    paymentPlanType,
    sheetDeal?.id,
    suggestedPlanTotal,
  ]);

  const markInstallmentPaid = useCallback(
    async (installmentId: string, amount: number) => {
      try {
        await recordPaymentM.mutateAsync({
          installmentId,
          paidAmount: amount,
          paidDate: new Date().toISOString().slice(0, 10),
          paymentMode: "other",
          transactionReference: null,
          notes: "Marked paid from Deals",
          userId: me.id,
          userName: me.name,
        });
        toast({ title: "Marked as paid" });
        queryClient.invalidateQueries({ queryKey: ["payments"] });
        if (sheetDeal?.id) queryClient.invalidateQueries({ queryKey: ["payments", "deal", sheetDeal.id] });
      } catch (e) {
        toast({ title: "Payment update failed", description: (e as Error).message, variant: "destructive" });
      }
    },
    [me.id, me.name, queryClient, recordPaymentM, sheetDeal?.id],
  );

  const handleSaveDeal = async () => {
    if (sheetMode === "view") return;
    const owner = users.find((u) => u.id === ownerUserId);
    const parsedValue = Number(value);
    if (!name.trim() || !customerId || !ownerUserId || !Number.isFinite(parsedValue) || parsedValue <= 0) {
      toast({ title: "Missing fields", description: "Fill required fields correctly.", variant: "destructive" });
      return;
    }
    if (!priority.trim()) {
      toast({ title: "Priority required", variant: "destructive" });
      return;
    }
    if (dealStatus === "Closed/Lost" && !lossReasonDraft.trim() && !sheetDeal?.lossReason) {
      toast({ title: "Loss reason required", description: "Enter a loss reason for Closed/Lost.", variant: "destructive" });
      return;
    }
    const base = {
      name: name.trim(),
      customerId,
      ownerUserId,
      teamId: owner?.teamId ?? me.teamId,
      regionId: owner?.regionId ?? me.regionId,
      stage,
      value: parsedValue,
      totalAmount: parsedValue,
      taxAmount: (() => {
        const n = Number(taxAmount);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      })(),
      amountWithoutTax: (() => {
        const n = Number(amountWithoutTax);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      })(),
      locked,
      proposalId: proposalId.trim() ? proposalId.trim() : null,
      dealStatus,
      dealSource: dealSource || null,
      expectedCloseDate: expectedCloseDate.trim() || null,
      priority,
      nextFollowUpDate: nextFollowUpDate.trim() || null,
      contactPhone: contactPhone.trim() || null,
      remarks: remarks.trim() || null,
      lossReason:
        dealStatus === "Closed/Lost"
          ? (lossReasonDraft.trim() || sheetDeal?.lossReason || "").trim() || null
          : null,
    };

    if (sheetMode === "edit" && sheetDeal) {
      try {
        const prev = normalizeDealStatus(sheetDeal.dealStatus);
        const payload: Deal = { ...sheetDeal, ...base };
        const saved = await updateMutation.mutateAsync(payload);
        const rep = users.find((u) => u.id === saved.ownerUserId);
        if (normalizeDealStatus(saved.dealStatus) === "Closed/Won" && prev !== "Closed/Won") {
          const customer = customers.find((c) => c.id === saved.customerId);
          const primary = customer?.contacts.find((c) => c.isPrimary) ?? customer?.contacts?.[0];
          await triggerAutomation("deal_won", {
            dealId: saved.id,
            dealTitle: saved.name,
            dealValue: saved.value,
            customerId: saved.customerId,
            customerName: customer?.customerName,
            customerPhone: primary?.phone,
            customerEmail: primary?.email,
            salesRepId: rep?.id,
            salesRepName: rep?.name,
            companyName: "CRAVINGCODE TECHNOLOGIES PVT. LTD.",
          });
          toast({ title: "Deal updated", description: "Won notification sent (if templates are active)." });
        } else if (normalizeDealStatus(saved.dealStatus) === "Closed/Lost" && prev !== "Closed/Lost") {
          await triggerAutomation("deal_lost", {
            dealId: saved.id,
            dealTitle: saved.name,
            dealValue: saved.value,
            customerId: saved.customerId,
            customerName: customer?.customerName,
            salesRepId: rep?.id,
            salesRepName: rep?.name,
            lossReason: saved.lossReason ?? "",
            companyName: "CRAVINGCODE TECHNOLOGIES PVT. LTD.",
          });
          toast({ title: "Deal updated", description: "Loss recorded and automation sent (if configured)." });
        } else {
          toast({ title: "Deal updated", description: `${base.name} updated successfully.` });
        }

        const savedStatus = normalizeDealStatus(saved.dealStatus);
        if (savedStatus === "Active" || savedStatus === "Closed/Won") {
          try {
            const res = await fetch(apiUrl(`/api/payments/deal/${saved.id}/summary-v2`));
            const js = res.ok ? await res.json() : null;
            if (js && Array.isArray(js.plans) && js.plans.length === 0) {
              setSheetDeal(saved);
              setSheetMode("view");
              setSheetOpen(true);
              setPaymentPlanOpen(true);
              return;
            }
          } catch {
            /* ignore */
          }
        }
      } catch (e) {
        toast({ title: "Update failed", description: (e as Error).message, variant: "destructive" });
      }
    } else if (sheetMode === "create") {
      try {
        const temp: Deal = {
          id: "pending",
          ...base,
        };
        const saved = await createMutation.mutateAsync(temp);
        const customer = customers.find((c) => c.id === saved.customerId);
        const rep = users.find((u) => u.id === saved.ownerUserId);
        await triggerAutomation("deal_created", {
          dealId: saved.id,
          dealTitle: saved.name,
          dealValue: saved.value,
          customerId: saved.customerId,
          customerName: customer?.customerName,
          salesRepId: rep?.id,
          salesRepName: rep?.name,
          companyName: "CRAVINGCODE TECHNOLOGIES PVT. LTD.",
        });
        toast({ title: "Deal created", description: `${saved.name} (${saved.id})` });

        const savedStatus = normalizeDealStatus(saved.dealStatus);
        if (savedStatus === "Active" || savedStatus === "Closed/Won") {
          setSheetDeal(saved);
          setSheetMode("view");
          setSheetOpen(true);
          setPaymentPlanOpen(true);
          return;
        }
      } catch (e) {
        toast({ title: "Create failed", description: (e as Error).message, variant: "destructive" });
      }
    }
    setSheetOpen(false);
    setSheetDeal(null);
    setLossReasonDraft("");
  };

  const handleDeleteDeal = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast({ title: "Deal archived", description: `${deleteTarget.name} was soft-deleted (Super Admin can view in Deleted records).` });
    } catch (e) {
      toast({ title: "Delete failed", description: (e as Error).message, variant: "destructive" });
    }
    setDeleteTarget(null);
  };

  const handleHardDeleteDeal = async () => {
    if (!hardDeleteTarget) return;
    try {
      await hardDeleteMutation.mutateAsync(hardDeleteTarget.id);
      toast({ title: "Deal deleted permanently", description: `${hardDeleteTarget.name} was removed from the database.` });
    } catch (e) {
      toast({ title: "Permanent delete failed", description: (e as Error).message, variant: "destructive" });
    }
    setHardDeleteTarget(null);
  };

  const onInlineStatusChange = (d: Deal, value: string) => {
    if (!canUpdateDeal || d.locked || d.deletedAt) return;
    const next = value as DealPipelineStatus;
    const prev = normalizeDealStatus(d.dealStatus);
    if (next === "Closed/Lost") {
      setLossTarget(d);
      setLossReasonDraft("");
      return;
    }
    patchDealMutation.mutate({ deal: d, patch: { dealStatus: next }, prevStatus: prev });
  };

  const submitLossReason = () => {
    if (!lossTarget) return;
    if (!lossReasonDraft.trim()) {
      toast({ title: "Required", description: "Enter a loss reason.", variant: "destructive" });
      return;
    }
    const prev = normalizeDealStatus(lossTarget.dealStatus);
    patchDealMutation.mutate(
      {
        deal: lossTarget,
        patch: { dealStatus: "Closed/Lost", lossReason: lossReasonDraft.trim() },
        prevStatus: prev,
      },
      {
        onSettled: () => {
          setLossTarget(null);
          setLossReasonDraft("");
        },
      },
    );
  };

  const openDeal = (d: Deal) => {
    setSheetDeal(d);
    setSheetMode("view");
    setSheetOpen(true);
  };

  const dateChip =
    timeRangeFilter === "custom" && customDateRange[0] && customDateRange[1]
      ? `${dateToYmd(customDateRange[0])} – ${dateToYmd(customDateRange[1])}`
      : timeRangeFilter !== "all"
        ? timeRangeFilter.replace(/_/g, " ")
        : null;

  const persistListFilters = (overrides: Partial<PersistedDealFilters> = {}) => {
    persistDealFilters({
      search,
      stageFilter,
      statusFilter,
      ownerFilter,
      teamFilter,
      regionFilter,
      timeRangeFilter,
      customFrom: customDateRange[0] ? dateToYmd(customDateRange[0]) : null,
      customTo: customDateRange[1] ? dateToYmd(customDateRange[1]) : null,
      ...overrides,
    });
  };

  const applyStageKpi = (stageKey: string) => {
    const next = stageFilter === stageKey ? "all" : stageKey;
    setStageFilter(next);
    setDraftStageFilter(next);
    persistListFilters({ stageFilter: next });
  };

  const applyStatusKpi = (s: "all" | "Active" | "Closed/Won") => {
    if (s === "Closed/Won") {
      const nextStatus = statusFilter === "Closed/Won" && timeRangeFilter === "this_month" ? "all" : "Closed/Won";
      const nextRange = nextStatus === "Closed/Won" ? "this_month" : "all";
      setTimeRangeFilter(nextRange);
      setDraftTimeRangeFilter(nextRange);
      setStatusFilterAndUrl(nextStatus);
      persistListFilters({ statusFilter: nextStatus, timeRangeFilter: nextRange });
      return;
    }
    if (s === "Active") {
      setStatusFilterAndUrl(statusFilter === "Active" ? "all" : "Active");
      return;
    }
    setStageFilter("all");
    setDraftStageFilter("all");
    setTimeRangeFilter("all");
    setDraftTimeRangeFilter("all");
    setStatusFilterAndUrl("all");
    persistListFilters({ stageFilter: "all", statusFilter: "all", timeRangeFilter: "all" });
  };

  const viewToggle = (
    <div className="flex items-center rounded-md border border-border bg-muted/40 p-0.5">
      <button
        type="button"
        title="Board"
        onClick={() => setViewMode("kanban")}
        className={cn(
          "flex h-8 items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors sm:h-7 sm:px-2",
          viewMode === "kanban" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        <span>Board</span>
      </button>
      <button
        type="button"
        title="List"
        onClick={() => setViewMode("list")}
        className={cn(
          "flex h-8 items-center gap-1 rounded-[5px] px-2 text-[11px] font-medium transition-colors sm:h-7 sm:px-2",
          viewMode === "list" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <List className="h-3.5 w-3.5" />
        <span>List</span>
      </button>
    </div>
  );

  return (
    <>
      <div className="hidden sm:block">
        <Topbar
          title="Deals"
          subtitle={`${visible.length} in scope`}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {viewToggle}
              {canMarkWon && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  disabled={activeStatusDeals.length === 0 || bulkMarkWonMutation.isPending}
                  onClick={() => setBulkMarkWonOpen(true)}
                >
                  <Trophy className="mr-1 h-3.5 w-3.5" />
                  Mark won
                  {activeStatusDeals.length > 0 ? ` (${activeStatusDeals.length})` : ""}
                </Button>
              )}
              {canCreate && (
                <>
                  <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => setBulkImportOpen(true)}>
                    <Upload className="mr-1 h-3.5 w-3.5" />
                    Import
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => {
                      setSheetDeal(null);
                      setSheetMode("create");
                      setSheetOpen(true);
                    }}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    New
                  </Button>
                </>
              )}
            </div>
          }
        />
      </div>

      {/* Phone: shell title covers “Deals” — keep view toggle + primary actions only */}
      <div className="mb-2 flex items-center gap-1.5 sm:hidden">
        {viewToggle}
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{visible.length} in scope</span>
        {(canMarkWon || canCreate) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="h-8 w-8 shrink-0 p-0" aria-label="More actions">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {canMarkWon && (
                <DropdownMenuItem
                  disabled={activeStatusDeals.length === 0 || bulkMarkWonMutation.isPending}
                  onSelect={() => setBulkMarkWonOpen(true)}
                >
                  <Trophy className="mr-2 h-4 w-4" />
                  Mark won{activeStatusDeals.length > 0 ? ` (${activeStatusDeals.length})` : ""}
                </DropdownMenuItem>
              )}
              {canCreate && (
                <DropdownMenuItem onSelect={() => setBulkImportOpen(true)}>
                  <Upload className="mr-2 h-4 w-4" />
                  Import
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {canCreate && (
          <Button
            type="button"
            size="sm"
            className="h-8 shrink-0 px-2.5 text-xs"
            onClick={() => {
              setSheetDeal(null);
              setSheetMode("create");
              setSheetOpen(true);
            }}
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            New
          </Button>
        )}
      </div>

      <div className="space-y-2 sm:space-y-2.5">
        {dealsQuery.isLoading && (
          <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Syncing deals
          </p>
        )}

        <FilterPanel
          title="Filters"
          storageKey="ui:deals:filtersOpen"
          defaultOpen={smUp}
          className="max-sm:rounded-xl"
          headerActions={
            hasActiveAppliedFilters ? (
              <div className="scrollbar-none flex min-w-0 flex-wrap items-center justify-end gap-1 overflow-x-auto">
                {dateChip ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                    {dateChip}
                  </span>
                ) : null}
                {stageFilter !== "all" ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {dealStageLabel(stageFilter)}
                  </span>
                ) : null}
                {statusFilter !== "all" ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {dealStatusLabel(statusFilter)}
                  </span>
                ) : null}
                {ownerFilter !== "all" ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {users.find((u) => u.id === ownerFilter)?.name ?? "Owner"}
                  </span>
                ) : null}
                {teamFilter !== "all" ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {teams.find((t) => t.id === teamFilter)?.name ?? "Team"}
                  </span>
                ) : null}
                {regionFilter !== "all" ? (
                  <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {regions.find((r) => r.id === regionFilter)?.name ?? "Region"}
                  </span>
                ) : null}
              </div>
            ) : null
          }
        >
          <div className="flex min-w-0 flex-col gap-2.5">
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="h-9 pl-8 text-sm"
                  placeholder="Search deal, customer…"
                  value={draftSearch}
                  onChange={(e) => setDraftSearch(e.target.value)}
                />
              </div>
              <div className="scrollbar-none -mx-1 flex items-center gap-1 overflow-x-auto px-1">
                <button
                  type="button"
                  onClick={() => setStatusFilterAndUrl("all")}
                  className={cn(
                    "h-7 shrink-0 whitespace-nowrap rounded-md px-2 text-[11px] font-medium transition-colors",
                    statusFilter === "all"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  All
                </button>
                {DEAL_STATUSES.map((st) => {
                  const active = statusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilterAndUrl(active ? "all" : st)}
                      className={cn(
                        "h-7 shrink-0 whitespace-nowrap rounded-md px-2 text-[11px] font-medium transition-colors",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {dealStatusLabel(st)} ({statusCounts[st] ?? 0})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <Select value={draftStageFilter} onValueChange={setDraftStageFilter}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="All stages" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All stages</SelectItem>
                  {stageSelectOptions.map((s) => (
                    <SelectItem key={s} value={s}>
                      {dealStageLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={draftOwnerFilter} onValueChange={setDraftOwnerFilter}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="All owners" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All owners</SelectItem>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={draftTeamFilter} onValueChange={setDraftTeamFilter}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="All teams" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All teams</SelectItem>
                  {teams.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={draftRegionFilter} onValueChange={setDraftRegionFilter}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="All regions" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All regions</SelectItem>
                  {regions.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={draftTimeRangeFilter} onValueChange={setDraftTimeRangeFilter}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue placeholder="All time" />
                </SelectTrigger>
                <SelectContent>
                  {TIME_RANGE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {draftTimeRangeFilter === "custom" && (
                <Datepicker
                  controls={["calendar"]}
                  select="range"
                  touchUi={true}
                  inputComponent="input"
                  inputProps={{
                    placeholder: "Deal date…",
                    className: "h-9 w-full text-sm",
                  }}
                  value={draftCustomDateRange}
                  onChange={(ev) => setDraftCustomDateRange(ev.value)}
                />
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 flex-1 px-2.5 text-xs sm:flex-none"
                onClick={clearFilters}
                disabled={!hasPendingFilterChanges && !hasActiveAppliedFilters}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 flex-1 px-2.5 text-xs sm:flex-none"
                onClick={applyFilters}
                disabled={!hasPendingFilterChanges}
              >
                Apply
              </Button>
            </div>
          </div>
        </FilterPanel>

        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2 xl:grid-cols-6"
        >
          <DealKpiCard
            label="Total Deal Value"
            value={formatINR(totalValue)}
            sub={`${visible.length} shown`}
            icon={IndianRupee}
            iconColor="text-primary"
            iconBg="bg-primary/10"
            active={statusFilter === "all" && stageFilter === "all"}
            onClick={() => applyStatusKpi("all")}
          />
          <DealKpiCard
            label="Active"
            value={String(activeDealsCount)}
            sub="Open deals"
            icon={LayoutGrid}
            iconColor="text-info"
            iconBg="bg-info/10"
            active={statusFilter === "Active"}
            onClick={() => applyStatusKpi("Active")}
          />
          <DealKpiCard
            label="Won this month"
            value={formatINR(wonValueThisMonth)}
            sub={`${Math.round(wonPct)}% of shown value`}
            icon={Trophy}
            iconColor="text-success"
            iconBg="bg-success/10"
            active={statusFilter === "Closed/Won" && timeRangeFilter === "this_month"}
            onClick={() => applyStatusKpi("Closed/Won")}
          />
          {/* Desktop/tablet: stage KPIs stay in the same grid from sm up */}
          {DASHBOARD_STAGES.map((stageKey) => {
            const sv = DEAL_STAGE_VISUAL.find((s) => s.key === stageKey);
            return (
              <div key={stageKey} className="hidden sm:contents">
                <DealKpiCard
                  label={sv?.label ?? stageKey}
                  value={String(stageCounts[stageKey] ?? 0)}
                  sub={formatINR(stageValues[stageKey] ?? 0)}
                  icon={CheckCircle2}
                  iconColor="text-muted-foreground"
                  iconBg="bg-muted"
                  active={stageFilter === stageKey}
                  onClick={() => applyStageKpi(stageKey)}
                />
              </div>
            );
          })}
        </motion.div>
        {/* Phone: stage KPIs as horizontal snap strip */}
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 scrollbar-none sm:hidden"
        >
          {DASHBOARD_STAGES.map((stageKey) => {
            const sv = DEAL_STAGE_VISUAL.find((s) => s.key === stageKey);
            return (
              <div key={stageKey} className="min-w-[42%] shrink-0">
                <DealKpiCard
                  label={sv?.label ?? stageKey}
                  value={String(stageCounts[stageKey] ?? 0)}
                  sub={formatINR(stageValues[stageKey] ?? 0)}
                  icon={CheckCircle2}
                  iconColor="text-muted-foreground"
                  iconBg="bg-muted"
                  active={stageFilter === stageKey}
                  onClick={() => applyStageKpi(stageKey)}
                />
              </div>
            );
          })}
        </motion.div>

        {viewMode === "kanban" && (
          <div className="scrollbar-soft -mx-3 overflow-x-auto px-3 pb-1 snap-x snap-mandatory sm:mx-0 sm:px-0">
            <div className="flex min-w-max gap-3">
              {stageSelectOptions.map((stage) => (
                <div key={stage} className="w-[min(18rem,calc(100vw-2.5rem))] flex-shrink-0 snap-start sm:w-72">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className={cn("h-2 w-2 shrink-0 rounded-full", stageDotClass(stage))} />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {dealStageLabel(stage)}
                      </span>
                      <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                        {visible.filter((d) => normalizeDealStage(d.stage) === stage).length}
                      </span>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium tabular-nums text-muted-foreground">
                      {formatINR(stageValues[stage] ?? 0)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {visible.filter((d) => normalizeDealStage(d.stage) === stage).length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-[11px] text-muted-foreground">
                        No deals in this stage
                      </p>
                    ) : null}
                    {visible
                      .filter((d) => normalizeDealStage(d.stage) === stage)
                      .map((deal) => {
                        const custObj = customers.find((c) => c.id === deal.customerId);
                        const comp = custObj?.companyName || custObj?.customerName || "—";
                        const cust = custObj?.customerName || custObj?.companyName || "—";
                        const ownerName = users.find((u) => u.id === deal.ownerUserId)?.name ?? "";
                        return (
                          <motion.div
                            key={deal.id}
                            role="button"
                            tabIndex={0}
                            whileHover={hoverLift}
                            whileTap={tapPress}
                            onClick={() => openDeal(deal)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                openDeal(deal);
                              }
                            }}
                            className="card-soft w-full cursor-pointer p-3 text-left hover:border-primary/30"
                          >
                            <div className="mb-1.5 flex items-start justify-between gap-2">
                              <p className="line-clamp-2 flex-1 text-sm font-semibold leading-snug text-foreground">
                                {deal.name}
                              </p>
                              <span className="shrink-0 whitespace-nowrap text-xs font-semibold tabular-nums text-primary">
                                {formatINR(deal.value ?? 0)}
                              </span>
                            </div>
                            <p className="mb-0.5 line-clamp-1 text-xs font-medium text-foreground">{comp}</p>
                            <p className="mb-2 line-clamp-1 text-[11px] text-muted-foreground">{cust}</p>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted">
                                  <span className="text-[10px] font-medium text-muted-foreground">
                                    {ownerName?.[0] ?? "?"}
                                  </span>
                                </div>
                                <span className="truncate text-[11px] text-muted-foreground">{ownerName?.split(" ")[0] ?? "—"}</span>
                              </div>
                              {deal.nextFollowUpDate && (
                                <span
                                  className={cn(
                                    "flex shrink-0 items-center gap-1 text-[11px]",
                                    isFollowUpOverdue(deal.nextFollowUpDate) ? "font-medium text-destructive" : "text-muted-foreground",
                                  )}
                                >
                                  <Calendar className="h-3 w-3" />
                                  {formatDealListDate(deal.nextFollowUpDate)}
                                </span>
                              )}
                            </div>
                          </motion.div>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {viewMode === "list" && (
          <div className="card-soft overflow-hidden">
            {!smUp ? (
              listItems.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
                  <p className="text-sm text-muted-foreground">No deals match your filters</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {hasActiveAppliedFilters && (
                      <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={clearFilters}>
                        Clear filters
                      </Button>
                    )}
                    {canCreate && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setSheetDeal(null);
                          setSheetMode("create");
                          setSheetOpen(true);
                        }}
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        New deal
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {listItems.map((deal) => {
                    const custObj = customers.find((c) => c.id === deal.customerId);
                    const comp = custObj?.companyName || custObj?.customerName || "—";
                    const st = normalizeDealStatusKey(deal.dealStatus, deal.invoiceStatus);
                    const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                    const fin = deriveDealFinanceFromEstimateOrProposal(deal, p);
                    const ownerName = users.find((u) => u.id === deal.ownerUserId)?.name ?? "—";
                    const dealDate = getDealDateForFilter(deal) || getDealDate(deal);
                    return (
                      <div key={deal.id} className="flex items-start gap-2 px-3 py-3">
                        <button type="button" className="min-w-0 flex-1 text-left active:opacity-80" onClick={() => openDeal(deal)}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-primary">
                              {deal.invoiceNumber ?? dealDisplayId(deal)}
                            </p>
                            <StatusPill tone={dealStatusTone(st)} className="shrink-0 whitespace-nowrap">
                              {dealStatusLabel(st)}
                            </StatusPill>
                          </div>
                          <p className="mt-0.5 truncate text-sm font-medium text-foreground">{comp}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{deal.name}</p>
                          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
                            <div className="min-w-0">
                              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Value</p>
                              <p className="truncate text-xs font-semibold tabular-nums">
                                {formatINRAmount(fin.totalAmount ?? deal.value)}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Stage</p>
                              <DealStageBadge stage={deal.stage} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Owner</p>
                              <p className="truncate text-xs">{ownerName}</p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                {deal.nextFollowUpDate ? "Follow-up" : "Deal date"}
                              </p>
                              <p
                                className={cn(
                                  "truncate text-xs",
                                  deal.nextFollowUpDate && isFollowUpOverdue(deal.nextFollowUpDate) && "font-medium text-destructive",
                                )}
                              >
                                {deal.nextFollowUpDate
                                  ? formatDealListDate(deal.nextFollowUpDate)
                                  : dealDate
                                    ? formatDealListDate(dealDate)
                                    : "—"}
                              </p>
                            </div>
                          </div>
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-9 w-9 shrink-0 p-0 text-muted-foreground"
                              aria-label="Deal actions"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" sideOffset={6} className="max-h-[min(70vh,24rem)] min-w-[220px] overflow-y-auto">
                            <DropdownMenuItem className="cursor-pointer" onClick={() => openDeal(deal)}>
                              <Eye className="mr-2 h-4 w-4" />
                              View
                            </DropdownMenuItem>
                            {deal.estimateNumber && deal.estimateJson && (
                              <DropdownMenuItem className="cursor-pointer" onClick={() => void generateEstimatePdf(deal)}>
                                <FileDown className="mr-2 h-4 w-4" />
                                Download Estimate PDF
                              </DropdownMenuItem>
                            )}
                            {deal.estimateNumber && deal.estimateJson && (
                              <>
                                <DropdownMenuItem className="cursor-pointer" onClick={() => setSendEstimateOpen({ deal, channel: "email" })}>
                                  <Mail className="mr-2 h-4 w-4" />
                                  Send via Email
                                </DropdownMenuItem>
                                <DropdownMenuItem className="cursor-pointer" onClick={() => setSendEstimateOpen({ deal, channel: "whatsapp" })}>
                                  <MessageCircle className="mr-2 h-4 w-4" />
                                  Send via WhatsApp
                                </DropdownMenuItem>
                              </>
                            )}
                            {deal.invoiceNumber && (
                              <DropdownMenuItem
                                className="cursor-pointer"
                                disabled={invoiceSendBusyKey === `${deal.id}:deal`}
                                onClick={() => void sendInvoiceFromDealUi(deal, null)}
                              >
                                <Receipt className="mr-2 h-4 w-4" />
                                Send invoice
                              </DropdownMenuItem>
                            )}
                            {(canMarkWon || canUpdateDeal || canRemoveDeal) && <DropdownMenuSeparator />}
                            {canMarkWon &&
                              !deal.locked &&
                              String(deal.dealStatus || "Active") === "Active" && (
                                <DropdownMenuItem
                                  className="cursor-pointer"
                                  disabled={bulkMarkWonMutation.isPending}
                                  onClick={() => bulkMarkWonMutation.mutate([deal.id])}
                                >
                                  <Trophy className="mr-2 h-4 w-4" />
                                  Mark as won
                                </DropdownMenuItem>
                              )}
                            {canUpdateDeal && !deal.locked && (
                              <DropdownMenuItem
                                className="cursor-pointer"
                                onClick={() => {
                                  setSheetDeal(deal);
                                  setSheetMode("edit");
                                  setSheetOpen(true);
                                }}
                              >
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit
                              </DropdownMenuItem>
                            )}
                            {canRemoveDeal && !deal.locked && (
                              <DropdownMenuItem className="cursor-pointer text-destructive focus:text-destructive" onClick={() => setDeleteTarget(deal)}>
                                <Trash2 className="mr-2 h-4 w-4" />
                                Archive
                              </DropdownMenuItem>
                            )}
                            {me.role === "super_admin" && (
                              <DropdownMenuItem
                                className="cursor-pointer text-destructive focus:text-destructive"
                                onClick={() => setHardDeleteTarget(deal)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete permanently
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <>
            <div
              ref={topHScrollRef}
              className="scrollbar-soft overflow-x-scroll"
              style={{ scrollbarGutter: "stable" }}
              onScroll={() => syncListHScroll("top")}
            >
              <div style={{ width: listScrollWidth, height: 1 }} />
            </div>

            <div
              ref={bottomHScrollRef}
              className="scrollbar-soft overflow-x-scroll pb-1"
              style={{ scrollbarGutter: "stable" }}
              onScroll={() => syncListHScroll("bottom")}
            >
              <table className="w-full min-w-[1480px]">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-border bg-muted/40">
                    {[
                      "Status",
                      "Deal Date",
                      "Deal #",
                      "Customer Name",
                      "Owner",
                      "Total",
                      "Tax Amount",
                      "Amount Without Tax",
                      "Place of Supply",
                      "Balance",
                      "Amount Paid",
                      "Service",
                      "Actions",
                    ].map((h) => (
                      <th
                        key={h}
                        className={cn(
                          "px-3 py-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground",
                          (h === "Customer Name" ||
                            h === "Deal #" ||
                            h === "Owner" ||
                            h === "Place of Supply" ||
                            h === "Service") &&
                          "text-left",
                          (h === "Total" ||
                            h === "Tax Amount" ||
                            h === "Amount Without Tax" ||
                            h === "Balance" ||
                            h === "Amount Paid") &&
                          "text-right",
                          // Keep columns visible; use horizontal scroll instead of hiding.
                          (h === "Deal Date" ||
                            h === "Deal #" ||
                            h === "Owner" ||
                            h === "Total" ||
                            h === "Tax Amount" ||
                            h === "Amount Without Tax" ||
                            h === "Balance" ||
                            h === "Amount Paid") &&
                          "whitespace-nowrap",
                          h === "Service" && "min-w-[180px]",
                          h === "Actions" && "text-center pr-5 min-w-[170px] whitespace-nowrap",
                        )}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {listItems.map((deal) => {
                    const custObj = customers.find((c) => c.id === deal.customerId);
                    const comp = custObj?.companyName || custObj?.customerName || "—";
                    const cust = custObj?.customerName || custObj?.companyName || "—";
                    return (
                      <tr
                        key={deal.id}
                        className="transition-colors duration-100 hover:bg-muted/30"
                      >
                        <td className="px-3 py-2.5 pl-4 text-sm font-medium">
                          {(() => {
                            const st = normalizeDealStatusKey(deal.dealStatus, deal.invoiceStatus);
                            return (
                              <StatusPill tone={dealStatusTone(st)} className="whitespace-nowrap">
                                {dealStatusLabel(st)}
                              </StatusPill>
                            );
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-sm tabular-nums text-muted-foreground">
                          {(() => {
                            const d = getDealDate(deal);
                            return formatDDMMYYYY(d);
                          })()}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => openDeal(deal)}
                            className="text-left text-sm font-semibold text-primary hover:underline"
                            title={deal.id}
                          >
                            {deal.invoiceNumber ?? dealDisplayId(deal)}
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          {customers.find((c) => c.id === deal.customerId) ? (
                            <button
                              type="button"
                              className="text-left text-sm font-medium text-foreground hover:text-primary"
                              onClick={() => navigate(`/customers/${deal.customerId}`)}
                            >
                              <div className="leading-tight">
                                <div className="text-sm font-medium">{comp}</div>
                                <div className="text-[11px] text-muted-foreground">{cust}</div>
                              </div>
                            </button>
                          ) : (
                            <div className="leading-tight">
                              <div className="text-sm font-medium text-foreground">{comp}</div>
                              <div className="text-[11px] text-muted-foreground">{cust}</div>
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-sm text-muted-foreground">
                          {users.find((u) => u.id === deal.ownerUserId)?.name ?? "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm font-semibold tabular-nums text-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            return formatINRAmount(d.totalAmount ?? deal.value);
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm tabular-nums text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            return formatINRAmount(d.taxAmount);
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm tabular-nums text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            return formatINRAmount(d.subTotal);
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-sm text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            return d.placeOfSupply ?? "—";
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm tabular-nums text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            const pay = deriveDealPaymentNumbers(deal, d.totalAmount ?? deal.value);
                            return formatINRAmount(pay.balanceAmount ?? d.balanceAmount);
                          })()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-sm tabular-nums text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            const pay = deriveDealPaymentNumbers(deal, d.totalAmount ?? deal.value);
                            return formatINRAmount(pay.amountPaid ?? d.amountPaid);
                          })()}
                        </td>
                        <td className="min-w-[180px] px-3 py-2.5 text-sm text-muted-foreground">
                          {(() => {
                            const p = deal.proposalId ? proposals.find((x) => x.id === deal.proposalId) : undefined;
                            const d = deriveDealFinanceFromEstimateOrProposal(deal, p);
                            return d.serviceName ?? "—";
                          })()}
                        </td>
                        <td className="min-w-[170px] px-3 py-2.5 pr-4">
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            {deal.locked && (
                              <span title="Locked" className="text-success">
                                <Lock className="h-3.5 w-3.5" />
                              </span>
                            )}

                            <DealStageSelector
                              deal={deal}
                              options={stageSelectOptions}
                              disabled={!canUpdateDeal || !!deal.locked}
                              pending={updateDealStage.isPending}
                              onStageChange={(d, st) =>
                                updateDealStage.mutate({
                                  dealId: d.id,
                                  stage: st,
                                  prevDealStatus: normalizeDealStatus(d.dealStatus),
                                })
                              }
                            />

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]">
                                  Actions
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" sideOffset={6} className="min-w-[220px]">
                                <DropdownMenuItem className="cursor-pointer" onClick={() => openDeal(deal)}>
                                  <Eye className="mr-2 h-4 w-4" />
                                  View
                                </DropdownMenuItem>

                                {deal.estimateNumber && deal.estimateJson && (
                                  <DropdownMenuItem className="cursor-pointer" onClick={() => void generateEstimatePdf(deal)}>
                                    <FileDown className="mr-2 h-4 w-4" />
                                    Download Estimate PDF
                                  </DropdownMenuItem>
                                )}

                                {deal.estimateNumber && deal.estimateJson && (
                                  <>
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onClick={() => setSendEstimateOpen({ deal, channel: "email" })}
                                    >
                                      <Mail className="mr-2 h-4 w-4" />
                                      Send via Email
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onClick={() => setSendEstimateOpen({ deal, channel: "whatsapp" })}
                                    >
                                      <MessageCircle className="mr-2 h-4 w-4" />
                                      Send via WhatsApp
                                    </DropdownMenuItem>
                                  </>
                                )}

                                {deal.invoiceNumber && (
                                  <DropdownMenuItem
                                    className="cursor-pointer"
                                    disabled={invoiceSendBusyKey === `${deal.id}:deal`}
                                    onClick={() => void sendInvoiceFromDealUi(deal, null)}
                                  >
                                    <Receipt className="mr-2 h-4 w-4" />
                                    Send invoice
                                  </DropdownMenuItem>
                                )}

                                {(canMarkWon || canUpdateDeal || canRemoveDeal) && <DropdownMenuSeparator />}

                                {canMarkWon &&
                                  !deal.locked &&
                                  String(deal.dealStatus || "Active") === "Active" && (
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      disabled={bulkMarkWonMutation.isPending}
                                      onClick={() => bulkMarkWonMutation.mutate([deal.id])}
                                    >
                                      <Trophy className="mr-2 h-4 w-4" />
                                      Mark as won
                                    </DropdownMenuItem>
                                  )}

                                {canUpdateDeal && !deal.locked && (
                                  <DropdownMenuItem
                                    className="cursor-pointer"
                                    onClick={() => {
                                      setSheetDeal(deal);
                                      setSheetMode("edit");
                                      setSheetOpen(true);
                                    }}
                                  >
                                    <Pencil className="mr-2 h-4 w-4" />
                                    Edit
                                  </DropdownMenuItem>
                                )}

                                {canRemoveDeal && !deal.locked && (
                                  <DropdownMenuItem className="cursor-pointer text-destructive focus:text-destructive" onClick={() => setDeleteTarget(deal)}>
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    Archive
                                  </DropdownMenuItem>
                                )}

                                {me.role === "super_admin" && (
                                  <DropdownMenuItem
                                    className="cursor-pointer text-destructive focus:text-destructive"
                                    onClick={() => setHardDeleteTarget(deal)}
                                  >
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    Delete permanently
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={13} className="py-12 text-center text-sm text-muted-foreground">
                        No deals match your filters
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
              </>
            )}

            <div className="border-t border-border">
              <div className="flex items-center justify-end gap-2 px-2.5 py-2 sm:px-4">
                <span className="text-[11px] text-muted-foreground">Rows</span>
                <Select
                  value={String(listPageSize)}
                  onValueChange={(v) => {
                    const n = Number(v);
                    setListPageSize(n);
                    setListPage(1);
                  }}
                >
                  <SelectTrigger className="h-8 w-[96px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAGE_SIZE_OPTIONS.map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <DataTablePagination
                className="border-t-0 px-2.5 py-0 sm:px-4"
                page={listCurrentPage}
                totalPages={listTotalPages}
                total={visible.length}
                perPage={listPageSize}
                onPageChange={setListPage}
              />
            </div>
          </div>
        )}

        <div className="card-soft hidden space-y-1 px-3 py-2.5 text-[11px] text-muted-foreground sm:block">
            <p>
              <strong className="text-foreground">Deal status</strong> controls reminders and win/loss messages.
              Changing to <strong>Closed/Won</strong> notifies the team (deal_won templates).{" "}
              <strong>Closed/Lost</strong> requires a loss reason and fires deal_lost templates.
            </p>
            <p>
              <strong className="text-foreground">Follow-up:</strong> Set “Next follow-up” to trigger{" "}
              <strong>deal_follow_up</strong> automation 1 day before and on that date. New deals fire{" "}
              <strong>deal_created</strong> for the assignee.               <strong>Send invoice</strong> posts once to n8n{" "}
              <code className="text-[10px]">buildesk-invoice</code> (deal + PDF + recipient/subject/body from your active{" "}
              <strong>deal_invoice_sent</strong> email template). In-app / WhatsApp / rules still run; no second webhook.
            </p>
            <p>
              <strong className="text-foreground">Roles:</strong> Super Admin can edit, archive (soft delete), and set{" "}
              <strong>Closed/Lost</strong>. Other roles can create and view.
            </p>
        </div>

        {deletedDealsInScope.length > 0 && (
          <div className="card-soft overflow-hidden border-destructive/30">
              <div className="border-b border-border px-3 py-2.5">
                <h3 className="text-sm font-semibold text-foreground">Deleted records</h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Visible to Super Admin only. Rows stay in the database for audit.</p>
              </div>
              <div className="divide-y divide-border sm:hidden">
                {deletedDealsInScope.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className="flex w-full items-start justify-between gap-3 px-3 py-3 text-left active:bg-muted/40"
                    onClick={() => {
                      setSheetDeal(d);
                      setSheetMode("view");
                      setSheetOpen(true);
                    }}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs text-primary">{d.id}</p>
                      <p className="truncate text-sm font-medium">{d.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatShortDate(d.deletedAt)} · {d.deletedByName ?? "—"}
                      </p>
                    </div>
                    <Eye className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
              <div className="hidden overflow-x-auto p-3 sm:block sm:p-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Deal ID</TableHead>
                      <TableHead className="text-xs">Name</TableHead>
                      <TableHead className="text-xs">Deleted at</TableHead>
                      <TableHead className="text-xs">By</TableHead>
                      <TableHead className="text-xs">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deletedDealsInScope.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-mono text-xs">{d.id}</TableCell>
                        <TableCell className="text-sm">{d.name}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{formatShortDate(d.deletedAt)}</TableCell>
                        <TableCell className="text-xs">{d.deletedByName ?? "—"}</TableCell>
                        <TableCell>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8"
                            onClick={() => {
                              setSheetDeal(d);
                              setSheetMode("view");
                              setSheetOpen(true);
                            }}
                          >
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
          </div>
        )}
      </div>

      <Sheet
        open={sheetOpen}
        onOpenChange={(o) => {
          if (!o) setSheetDeal(null);
          setSheetOpen(o);
        }}
      >
        <SheetContent
          side="right"
          className={cn(
            sheetContentDetail,
            "max-h-[100dvh] sm:w-[640px] sm:max-w-[640px] md:w-[860px] md:max-w-[860px] lg:w-[1080px] lg:max-w-[1080px] xl:w-[1200px] xl:max-w-[1200px]",
          )}
        >
          <SheetHeader>
            <SheetTitle>
              {sheetMode === "view" ? "Deal details" : sheetMode === "edit" ? "Edit deal" : "New deal"}
            </SheetTitle>
          </SheetHeader>
          <ScrollArea className="flex-1 max-h-[calc(100vh-8rem)] pr-3">
            <div className="space-y-4 pb-4">
              {sheetDeal && (sheetMode === "view" || sheetMode === "edit") && (
                <div className="rounded-md border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <p>
                    <span className="text-muted-foreground">Deal ID:</span>{" "}
                    <span className="font-mono font-medium">{sheetDeal.id}</span>
                  </p>
                  {sheetDeal.createdAt && (
                    <p>
                      <span className="text-muted-foreground">Created:</span> {formatShortDate(sheetDeal.createdAt)} by{" "}
                      {sheetDeal.createdByName ?? sheetDeal.createdByUserId ?? "—"}
                    </p>
                  )}
                  {sheetDeal.updatedAt && (
                    <p>
                      <span className="text-muted-foreground">Last updated:</span> {formatShortDate(sheetDeal.updatedAt)}
                    </p>
                  )}
                  {sheetDeal.deletedAt && (
                    <p className="text-destructive">
                      Archived {formatShortDate(sheetDeal.deletedAt)}
                      {sheetDeal.deletedByName ? ` by ${sheetDeal.deletedByName}` : ""}
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-2">
                <Label>Deal title *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Deal title"
                  disabled={sheetMode === "view"}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Customer *</Label>
                  <Select value={customerId} onValueChange={setCustomerId} disabled={sheetMode === "view"}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select customer" />
                    </SelectTrigger>
                    <SelectContent>
                      {customers.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.companyName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Assigned to *</Label>
                  <Select value={ownerUserId} onValueChange={setOwnerUserId} disabled={sheetMode === "view"}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select owner" />
                    </SelectTrigger>
                    <SelectContent>
                      {users.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Sales stage *</Label>
                  <Input
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                    placeholder="Won"
                    disabled={sheetMode === "view"}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Deal status *</Label>
                  <Select
                    value={dealStatus}
                    onValueChange={(v) => setDealStatus(v as DealPipelineStatus)}
                    disabled={sheetMode === "view"}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statusOptions.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Deal source</Label>
                  <Select value={dealSource} onValueChange={setDealSource} disabled={sheetMode === "view"}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEAL_SOURCES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Priority *</Label>
                  <Select value={priority} onValueChange={setPriority} disabled={sheetMode === "view"}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEAL_PRIORITIES.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Expected close date</Label>
                  <Datepicker
                    select="single"
                    touchUi={!smUp}
                    inputComponent="input"
                    inputProps={{
                      placeholder: "Select…",
                      className: "h-9 rounded-lg text-sm",
                      disabled: sheetMode === "view",
                    }}
                    value={ymdToDate(expectedCloseDate)}
                    onChange={(ev) => setExpectedCloseDate(ev.value ? dateToYmd(ev.value) : "")}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Next follow-up date</Label>
                  <Datepicker
                    select="single"
                    touchUi={!smUp}
                    inputComponent="input"
                    inputProps={{
                      placeholder: "Select…",
                      className: "h-9 rounded-lg text-sm",
                      disabled: sheetMode === "view",
                    }}
                    value={ymdToDate(nextFollowUpDate)}
                    onChange={(ev) => setNextFollowUpDate(ev.value ? dateToYmd(ev.value) : "")}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Deal value (₹) *</Label>
                  <Input
                    type="number"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="0"
                    disabled={sheetMode === "view"}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Contact number</Label>
                  <Input
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91…"
                    disabled={sheetMode === "view"}
                  />
                </div>
                <div className="col-span-2 space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">Tax split</p>
                      <p className="text-xs text-muted-foreground">
                        Amount without tax + tax should equal deal value (incl. GST).
                      </p>
                    </div>
                    {sheetMode !== "view" &&
                      dealNeedsTaxSplitFix({
                        value: Number(value) || 0,
                        totalAmount: Number(value) || 0,
                        taxAmount: Number(taxAmount) || 0,
                        amountWithoutTax: Number(amountWithoutTax) || 0,
                      }) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          Needs split
                        </span>
                      )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label>Amount without tax (₹)</Label>
                      <Input
                        type="number"
                        value={amountWithoutTax}
                        onChange={(e) => setAmountWithoutTax(e.target.value)}
                        placeholder="0"
                        disabled={sheetMode === "view"}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Tax amount (₹)</Label>
                      <Input
                        type="number"
                        value={taxAmount}
                        onChange={(e) => setTaxAmount(e.target.value)}
                        placeholder="0"
                        disabled={sheetMode === "view"}
                      />
                    </div>
                  </div>
                  {sheetMode !== "view" && (
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                      <div className="space-y-1.5 w-full sm:w-28">
                        <Label className="text-xs">GST %</Label>
                        <Input
                          type="number"
                          value={fixGstRate}
                          onChange={(e) => setFixGstRate(e.target.value)}
                          placeholder="18"
                          className="h-9"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9"
                        onClick={() => {
                          const total = Number(value);
                          if (!Number.isFinite(total) || total <= 0) {
                            toast({
                              title: "Deal value required",
                              description: "Enter the total (incl. GST) first.",
                              variant: "destructive",
                            });
                            return;
                          }
                          const rate = Number(fixGstRate);
                          const split = dealAmountsFromInclusiveTotal(total, Number.isFinite(rate) ? rate : 18);
                          setAmountWithoutTax(String(split.amountWithoutTax));
                          setTaxAmount(String(split.taxAmount));
                          setValue(String(split.totalAmount));
                          toast({
                            title: "Tax split applied",
                            description: `Split using ${Number.isFinite(rate) ? rate : 18}% GST (inclusive). Save to persist.`,
                          });
                        }}
                      >
                        Split with GST %
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9"
                        disabled={!proposalId.trim()}
                        onClick={() => {
                          const pid = proposalId.trim();
                          const linked = pid ? proposals.find((p) => p.id === pid) : undefined;
                          if (!linked) {
                            toast({
                              title: "Proposal not found",
                              description: "Link a valid proposal ID first, or use Split with GST %.",
                              variant: "destructive",
                            });
                            return;
                          }
                          const total = Number(value);
                          const split = dealAmountsFromProposal(
                            linked,
                            Number.isFinite(total) && total > 0 ? total : undefined,
                          );
                          if (split.totalAmount <= 0) {
                            toast({
                              title: "No amounts on proposal",
                              description: "Proposal has no tax/total data to copy.",
                              variant: "destructive",
                            });
                            return;
                          }
                          setAmountWithoutTax(String(split.amountWithoutTax));
                          setTaxAmount(String(split.taxAmount));
                          setValue(String(split.totalAmount));
                          toast({
                            title: "Tax split applied",
                            description: "Copied from linked proposal. Save to persist.",
                          });
                        }}
                      >
                        Fix from proposal
                      </Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2 col-span-2">
                  <Label>Remarks / notes</Label>
                  {sheetMode === "view" && !isDealSuperAdmin(me.role) ? (
                    <p className="text-xs text-muted-foreground border rounded-md p-3 bg-muted/20">
                      Internal remarks are visible to Super Admin only.
                    </p>
                  ) : (
                    <Textarea
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Internal notes…"
                      className="min-h-[72px]"
                      disabled={sheetMode === "view"}
                    />
                  )}
                </div>
                <div className="space-y-2 col-span-2">
                  <Label>Proposal ID (optional)</Label>
                  <Input
                    value={proposalId}
                    onChange={(e) => setProposalId(e.target.value)}
                    placeholder="p1234"
                    disabled={sheetMode === "view"}
                  />
                </div>
                <div className="space-y-2 col-span-2">
                  <Label>Lock deal</Label>
                  <Select
                    value={locked ? "locked" : "open"}
                    onValueChange={(v) => setLocked(v === "locked")}
                    disabled={sheetMode === "view"}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="locked">Locked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {dealStatus === "Closed/Lost" && sheetMode !== "view" && (
                  <div className="space-y-2 col-span-2">
                    <Label>Loss reason *</Label>
                    <Textarea
                      value={lossReasonDraft || sheetDeal?.lossReason || ""}
                      onChange={(e) => setLossReasonDraft(e.target.value)}
                      placeholder="Why was this deal lost?"
                      className="min-h-[72px]"
                    />
                  </div>
                )}
                {dealStatus === "Closed/Lost" && sheetMode === "view" && sheetDeal?.lossReason && (
                  <div className="space-y-2 col-span-2">
                    <Label>Loss reason</Label>
                    <p className="text-sm border rounded-md p-3 bg-muted/20">{sheetDeal.lossReason}</p>
                  </div>
                )}
              </div>

              {eligibleForPaymentPlan && sheetDeal?.id && sheetMode !== "create" && (
                <div className="rounded-md border border-border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">Payment plan</p>
                      <p className="text-xs text-muted-foreground">Auto-generate installments and track payments.</p>
                    </div>
                    <Button size="sm" className="h-8" onClick={openPaymentPlanDialog} disabled={sheetMode === "edit"}>
                      + Create Payment Plan
                    </Button>
                  </div>

                  {dealPaymentsQ.isLoading && <p className="text-xs text-muted-foreground">Loading payment plan…</p>}
                  {!dealPaymentsQ.isLoading && !hasLinkedPaymentPlan && (
                    <p className="text-xs text-muted-foreground">No payment plan linked to this deal yet.</p>
                  )}

                  {(dealPaymentsQ.data?.plans ?? []).slice(0, 1).map((p) => (
                    <div key={p.id} className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">{p.status}</Badge>
                        <span className="text-muted-foreground">Total:</span>{" "}
                        <span className="font-medium">{formatINRAmount(p.total_amount)}</span>
                        <span className="text-muted-foreground">Paid:</span>{" "}
                        <span className="font-medium">{formatINRAmount(p.paid_amount)}</span>
                        <span className="text-muted-foreground">Remaining:</span>{" "}
                        <span className="font-medium">{formatINRAmount(p.remaining_amount)}</span>
                      </div>

                      <div className="rounded-md border border-border overflow-hidden">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-xs w-[56px]">#</TableHead>
                              <TableHead className="text-xs">Due date</TableHead>
                              <TableHead className="text-xs text-right">Amount</TableHead>
                              <TableHead className="text-xs">Status</TableHead>
                              <TableHead className="text-xs text-right">Action</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {(p.installments ?? []).map((i, idx) => (
                              <TableRow key={i.id}>
                                <TableCell className="text-xs tabular-nums">{idx + 1}</TableCell>
                                <TableCell className="text-xs whitespace-nowrap">{formatDueDate(i.due_date)}</TableCell>
                                <TableCell className="text-xs text-right tabular-nums">{formatINRAmount(i.amount)}</TableCell>
                                <TableCell className="text-xs">
                                  <Badge variant="outline">{i.status}</Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  {i.status === "pending" || i.status === "partial" ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs"
                                      onClick={() => markInstallmentPaid(i.id, Number(i.amount ?? 0))}
                                      disabled={recordPaymentM.isPending}
                                    >
                                      Mark as paid
                                    </Button>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {sheetDeal?.id && sheetMode !== "create" && (
                <div className="rounded-md border border-border p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold flex items-center gap-1.5">
                        <ReceiptText className="h-4 w-4 text-muted-foreground" /> Deal payment plan &amp; estimates
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Installments and per-installment estimate PDFs created at deal-creation time.
                      </p>
                    </div>
                  </div>

                  {dealCreationPlanQ.isLoading && (
                    <p className="text-xs text-muted-foreground">Loading deal payment plan…</p>
                  )}

                  {!dealCreationPlanQ.isLoading && !dealCreationPlanQ.data && (
                    <p className="text-xs text-muted-foreground">
                      No deal-creation payment plan yet. Use the Convert-to-Deal flow on a proposal to set one up.
                    </p>
                  )}

                  {dealCreationPlanQ.data && (() => {
                    const plan = dealCreationPlanQ.data;
                    const totalPaid = (plan.installments ?? []).reduce(
                      (acc, i) => acc + (i.payment_status === "paid" ? Number(i.paid_amount || 0) : 0),
                      0,
                    );
                    const totalGenerated = (plan.installments ?? []).filter(
                      (i) => i.estimate_generated === 1 && i.estimate_number,
                    ).length;
                    const remaining = Math.max(0, Number(plan.total_amount || 0) - totalPaid);

                    // "Payments due soon" = pending/overdue installments whose due date is
                    // within the next 15 days (or already overdue).
                    const todayMs = new Date().setHours(0, 0, 0, 0);
                    const dueSoon = (plan.installments ?? [])
                      .filter((i) => i.payment_status !== "paid")
                      .map((i) => {
                        const due = new Date(
                          i.due_date.includes("T") ? i.due_date : `${i.due_date}T00:00:00`,
                        ).setHours(0, 0, 0, 0);
                        const days = Math.round((due - todayMs) / 86_400_000);
                        return { i, days };
                      })
                      .filter(({ days }) => days <= 15)
                      .sort((a, b) => a.days - b.days);

                    return (
                      <div className="space-y-3">
                        {dueSoon.length > 0 && (
                          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-950/40">
                            <div className="mb-2 flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Payments due soon ({dueSoon.length})
                            </div>
                            <ul className="space-y-1.5">
                              {dueSoon.map(({ i, days }) => {
                                const overdueDays = days < 0 ? -days : 0;
                                return (
                                  <li
                                    key={i.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 bg-white px-2 py-1.5 dark:border-amber-800 dark:bg-amber-950/20"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Badge variant="outline" className="text-[10px]">
                                        #{i.installment_number}
                                      </Badge>
                                      <span className="font-medium">{i.label}</span>
                                      <span className="text-muted-foreground">
                                        {formatDDMMYYYY(i.due_date)}
                                      </span>
                                      <span className="font-medium tabular-nums">
                                        {formatINRAmount(i.amount)}
                                      </span>
                                      {days < 0 ? (
                                        <Badge
                                          variant="outline"
                                          className="border-red-300 bg-red-50 text-[10px] text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                                        >
                                          Overdue {overdueDays}d
                                        </Badge>
                                      ) : days === 0 ? (
                                        <Badge
                                          variant="outline"
                                          className="border-orange-300 bg-orange-50 text-[10px] text-orange-700 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300"
                                        >
                                          Due today
                                        </Badge>
                                      ) : (
                                        <Badge variant="outline" className="text-[10px]">
                                          {days}d left
                                        </Badge>
                                      )}
                                    </div>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 px-2 text-[11px]"
                                      disabled={markInstallmentPaidM.isPending}
                                      onClick={() => markInstallmentPaidM.mutate(i.id)}
                                    >
                                      <CheckCircle2 className="mr-1 h-3 w-3" />
                                      Mark paid
                                    </Button>
                                  </li>
                                );
                              })}
                            </ul>
                            <p className="mt-2 text-[10px] text-muted-foreground">
                              On marking paid, the invoice is auto-generated and downloaded.
                            </p>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                          <div className="rounded border border-border p-2">
                            <div className="text-muted-foreground">Plan</div>
                            <div className="font-medium">{plan.plan_name}</div>
                          </div>
                          <div className="rounded border border-border p-2">
                            <div className="text-muted-foreground">Total</div>
                            <div className="font-medium tabular-nums">{formatINRAmount(plan.total_amount)}</div>
                          </div>
                          <div className="rounded border border-border p-2">
                            <div className="text-muted-foreground">Paid</div>
                            <div className="font-medium tabular-nums">{formatINRAmount(totalPaid)}</div>
                          </div>
                          <div className="rounded border border-border p-2">
                            <div className="text-muted-foreground">Remaining</div>
                            <div className="font-medium tabular-nums">{formatINRAmount(remaining)}</div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                          <Badge variant="outline" className="text-[10px]">
                            {plan.installment_count} installments
                          </Badge>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {plan.distribution_mode.replace(/_/g, " ")}
                          </Badge>
                          {plan.distribution_mode === "advance_then_equal" && (
                            <Badge variant="outline" className="text-[10px]">
                              Advance {Number(plan.advance_percent || 0)}%
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">
                            Start {formatDDMMYYYY(plan.start_date)}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            <FileText className="mr-1 h-3 w-3" />
                            {totalGenerated}/{plan.installments?.length ?? 0} estimates
                          </Badge>
                          {plan.notes && (
                            <span className="ml-1 italic">{plan.notes}</span>
                          )}
                        </div>

                        <div className="rounded-md border border-border overflow-x-auto">
                          <Table className="min-w-[860px]">
                            <TableHeader>
                              <TableRow>
                                <TableHead className="text-xs w-[40px]">#</TableHead>
                                <TableHead className="text-xs">Installment</TableHead>
                                <TableHead className="text-xs whitespace-nowrap">Due</TableHead>
                                <TableHead className="text-xs text-right">Amount</TableHead>
                                <TableHead className="text-xs text-right">%</TableHead>
                                <TableHead className="text-xs">Estimate</TableHead>
                                <TableHead className="text-xs">Payment</TableHead>
                                <TableHead className="text-xs text-right whitespace-nowrap">Actions</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {(plan.installments ?? []).map((i) => {
                                const isPaid = i.payment_status === "paid";
                                const isOverdue = i.payment_status === "overdue";
                                const hasEstimate = !!i.estimate_number && i.estimate_generated === 1;
                                return (
                                  <TableRow key={i.id}>
                                    <TableCell className="text-xs tabular-nums">
                                      {i.installment_number}
                                    </TableCell>
                                    <TableCell className="text-xs">{i.label}</TableCell>
                                    <TableCell className="text-xs whitespace-nowrap">
                                      {formatDDMMYYYY(i.due_date)}
                                    </TableCell>
                                    <TableCell className="text-xs text-right tabular-nums">
                                      {formatINRAmount(i.amount)}
                                    </TableCell>
                                    <TableCell className="text-xs text-right tabular-nums">
                                      {Number(i.percentage || 0).toFixed(2)}
                                    </TableCell>
                                    <TableCell className="text-xs">
                                      {hasEstimate ? (
                                        <span className="font-mono text-[11px]">{i.estimate_number}</span>
                                      ) : (
                                        <Badge variant="outline" className="text-[10px]">
                                          Not generated
                                        </Badge>
                                      )}
                                      {!!i.invoice_number && (
                                        <div className="mt-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                                          {i.invoice_number}
                                        </div>
                                      )}
                                      {hasEstimate && i.estimate_generated_at && (
                                        <div className="text-[10px] text-muted-foreground">
                                          {formatShortDate(i.estimate_generated_at)}
                                        </div>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-xs">
                                      <Badge
                                        variant="outline"
                                        className={cn(
                                          "text-[10px] capitalize",
                                          isPaid &&
                                          "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
                                          isOverdue &&
                                          "border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
                                        )}
                                      >
                                        {i.payment_status}
                                      </Badge>
                                      {isPaid && i.paid_date && (
                                        <div className="text-[10px] text-muted-foreground">
                                          {formatDDMMYYYY(i.paid_date)}
                                        </div>
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 px-2 text-[11px]"
                                          disabled={!hasEstimate}
                                          onClick={() => downloadInstallmentEstimate(i.estimate_number)}
                                          title={
                                            hasEstimate
                                              ? "Download estimate PDF"
                                              : "Estimate not generated yet"
                                          }
                                        >
                                          <Download className="mr-1 h-3 w-3" />
                                          PDF
                                        </Button>
                                        {!!i.invoice_number && (
                                          <>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-7 px-2 text-[11px] border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                              onClick={() => downloadInstallmentInvoice(i.id)}
                                              title={`Download invoice ${i.invoice_number}`}
                                            >
                                              <Receipt className="mr-1 h-3 w-3" />
                                              Invoice
                                            </Button>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-7 px-2 text-[11px]"
                                              disabled={
                                                !sheetDeal ||
                                                invoiceSendBusyKey === `${sheetDeal.id}:${i.id}`
                                              }
                                              title="Send invoice to n8n (buildesk-invoice)"
                                              onClick={() => sheetDeal && void sendInvoiceFromDealUi(sheetDeal, i)}
                                            >
                                              <Send className="mr-1 h-3 w-3" />
                                              Send inv.
                                            </Button>
                                          </>
                                        )}
                                        <DropdownMenu>
                                          <DropdownMenuTrigger asChild>
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-7 px-2 text-[11px]"
                                              disabled={!hasEstimate}
                                              title={
                                                hasEstimate
                                                  ? "Send estimate to customer"
                                                  : "Estimate not generated yet"
                                              }
                                            >
                                              <Send className="mr-1 h-3 w-3" />
                                              Send
                                            </Button>
                                          </DropdownMenuTrigger>
                                          <DropdownMenuContent align="end" className="min-w-[180px]">
                                            <DropdownMenuItem
                                              className="cursor-pointer"
                                              onClick={() =>
                                                sendInstallmentEstimate(i.estimate_number, "email")
                                              }
                                            >
                                              <Mail className="mr-2 h-3.5 w-3.5" />
                                              Send via Email
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                              className="cursor-pointer"
                                              onClick={() =>
                                                sendInstallmentEstimate(
                                                  i.estimate_number,
                                                  "whatsapp",
                                                )
                                              }
                                            >
                                              <MessageCircle className="mr-2 h-3.5 w-3.5" />
                                              Send via WhatsApp
                                            </DropdownMenuItem>
                                          </DropdownMenuContent>
                                        </DropdownMenu>
                                        {!isPaid ? (
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-7 px-2 text-[11px]"
                                            disabled={markInstallmentPaidM.isPending}
                                            onClick={() => markInstallmentPaidM.mutate(i.id)}
                                          >
                                            <CheckCircle2 className="mr-1 h-3 w-3" />
                                            Paid
                                          </Button>
                                        ) : (
                                          <span className="text-[10px] text-muted-foreground">—</span>
                                        )}
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                              {(plan.installments?.length ?? 0) === 0 && (
                                <TableRow>
                                  <TableCell colSpan={8} className="text-xs text-muted-foreground">
                                    No installments configured.
                                  </TableCell>
                                </TableRow>
                              )}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {sheetDeal?.id && sheetMode !== "create" && (
                <div className="border rounded-md p-3 space-y-2">
                  <p className="text-xs font-semibold">Activity log</p>
                  {auditQuery.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
                  <ul className="space-y-2 max-h-52 overflow-y-auto text-xs">
                    {(auditQuery.data ?? []).map((a) => (
                      <li key={a.id} className="border-b border-border/60 pb-2">
                        <span className="text-muted-foreground">{formatShortDate(a.at)}</span> —{" "}
                        <span className="font-medium">{a.userName}</span>{" "}
                        <Badge variant="outline" className="ml-1 text-[10px]">
                          {a.action.replace(/^deal_/, "").replace(/_/g, " ")}
                        </Badge>
                        <pre className="mt-1 text-[10px] whitespace-pre-wrap break-all opacity-80">
                          {a.detailJson}
                        </pre>
                      </li>
                    ))}
                    {(auditQuery.data?.length ?? 0) === 0 && !auditQuery.isLoading && (
                      <li className="text-muted-foreground">No activity yet.</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          </ScrollArea>
          <SheetFooter className="mt-4 gap-2 sm:gap-0">
            {sheetMode === "view" ? (
              <>
                <Button variant="outline" onClick={() => setSheetOpen(false)}>
                  Close
                </Button>
                {canSendInvoiceFromSheetView && sheetDeal && !sheetDeal.deletedAt && (
                  <Button
                    variant="secondary"
                    disabled={
                      !!invoiceSendBusyKey &&
                      invoiceSendBusyKey.startsWith(`${sheetDeal.id}:`)
                    }
                    onClick={() => {
                      const inst =
                        !sheetDeal.invoiceNumber && primaryInstallmentWithInvoice
                          ? primaryInstallmentWithInvoice
                          : null;
                      void sendInvoiceFromDealUi(sheetDeal, inst);
                    }}
                  >
                    <Receipt className="mr-2 h-4 w-4" />
                    Send invoice
                  </Button>
                )}
                {canMarkWon &&
                  sheetDeal &&
                  !sheetDeal.locked &&
                  !sheetDeal.deletedAt &&
                  String(sheetDeal.dealStatus || "Active") === "Active" && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={bulkMarkWonMutation.isPending}
                      onClick={() => bulkMarkWonMutation.mutate([sheetDeal.id])}
                    >
                      <Trophy className="mr-2 h-4 w-4" />
                      Mark as won
                    </Button>
                  )}
                {canUpdateDeal && sheetDeal && !sheetDeal.locked && !sheetDeal.deletedAt && (
                  <Button
                    onClick={() => {
                      setSheetMode("edit");
                    }}
                  >
                    Edit
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setSheetOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveDeal} disabled={!!sheetDeal?.deletedAt}>
                  {sheetMode === "edit" ? "Save changes" : "Create deal"}
                </Button>
              </>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={paymentPlanOpen} onOpenChange={setPaymentPlanOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create payment plan</DialogTitle>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Deal</Label>
              <Input value={sheetDeal?.name ?? ""} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Customer</Label>
              <Input value={customers.find((c) => c.id === sheetDeal?.customerId)?.companyName ?? ""} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Total deal value</Label>
              <Input
                value={paymentPlanTotal}
                onChange={(e) => setPaymentPlanTotal(e.target.value)}
                placeholder={String(suggestedPlanTotal || "")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Plan type</Label>
              <Select value={paymentPlanType} onValueChange={(v) => setPaymentPlanType(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="one_time">One time payment</SelectItem>
                  <SelectItem value="monthly">Monthly installments</SelectItem>
                  <SelectItem value="quarterly">Quarterly installments</SelectItem>
                  <SelectItem value="custom">Custom schedule</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Start date</Label>
              <Datepicker
                select="single"
                touchUi={false}
                inputComponent="input"
                inputProps={{ placeholder: "Select…", className: "h-9" }}
                value={ymdToDate(paymentPlanStartDate)}
                onChange={(ev) => setPaymentPlanStartDate(ev.value ? dateToYmd(ev.value) : "")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>End date (optional)</Label>
              <Datepicker
                select="single"
                touchUi={false}
                inputComponent="input"
                inputProps={{ placeholder: "Optional…", className: "h-9" }}
                value={ymdToDate(paymentPlanEndDate)}
                onChange={(ev) => setPaymentPlanEndDate(ev.value ? dateToYmd(ev.value) : "")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Number of installments</Label>
              <Input
                type="number"
                value={paymentPlanInstallmentsCount}
                onChange={(e) => setPaymentPlanInstallmentsCount(Math.max(1, Number(e.target.value || 1)))}
                disabled={paymentPlanType === "one_time" || paymentPlanType === "custom"}
              />
            </div>
            <div className="flex items-center gap-2 pt-6">
              <Checkbox checked={gstApplicable} onCheckedChange={(v) => setGstApplicable(Boolean(v))} />
              <span className="text-sm">GST applicable</span>
            </div>
          </div>

          {paymentPlanType === "custom" && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Installment schedule</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={() =>
                    setCustomRows((r) => [
                      ...r,
                      { label: `Installment ${r.length + 1}`, due_date: paymentPlanStartDate, amount: "" },
                    ])
                  }
                >
                  Add row
                </Button>
              </div>
              <div className="rounded-md border border-border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs w-[56px]">#</TableHead>
                      <TableHead className="text-xs">Due date</TableHead>
                      <TableHead className="text-xs">Label</TableHead>
                      <TableHead className="text-xs text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customRows.map((r, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="text-xs tabular-nums">{idx + 1}</TableCell>
                        <TableCell>
                          <Datepicker
                            select="single"
                            touchUi={false}
                            inputComponent="input"
                            inputProps={{ placeholder: "Due", className: "h-8 min-w-[140px] text-xs" }}
                            value={ymdToDate(r.due_date)}
                            onChange={(ev) =>
                              setCustomRows((rows) =>
                                rows.map((x, i) => (i === idx ? { ...x, due_date: ev.value ? dateToYmd(ev.value) : "" } : x)),
                              )
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={r.label}
                            onChange={(e) =>
                              setCustomRows((rows) => rows.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            inputMode="decimal"
                            className="text-right"
                            value={r.amount}
                            onChange={(e) =>
                              setCustomRows((rows) => rows.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))
                            }
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <p className="text-xs text-muted-foreground">Custom schedule total must exactly match the plan total.</p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setPaymentPlanOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createPaymentPlan} disabled={createDealPlanM.isPending || !sheetDeal?.id}>
              Create plan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!lossTarget} onOpenChange={(open) => !open && setLossTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Loss reason required</AlertDialogTitle>
            <AlertDialogDescription>
              Marking <strong>{lossTarget?.name}</strong> as Closed/Lost requires a reason for the audit trail and
              automation.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={lossReasonDraft}
            onChange={(e) => setLossReasonDraft(e.target.value)}
            placeholder="e.g. Budget frozen, chose competitor, timing…"
            className="min-h-[100px]"
          />
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setLossTarget(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={submitLossReason}>Save as Closed/Lost</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive this deal?</AlertDialogTitle>
            <AlertDialogDescription>
              This will soft-delete <strong>{deleteTarget?.name}</strong> (record kept for audit). Only Super Admin can
              see it under Deleted records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={handleDeleteDeal}>
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!hardDeleteTarget} onOpenChange={(open) => !open && setHardDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{hardDeleteTarget?.name}</strong> from the database, including related
              payment installments, delivery logs, and audit history. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground" onClick={handleHardDeleteDeal}>
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkMarkWonOpen} onOpenChange={setBulkMarkWonOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark all Active deals as Won?</AlertDialogTitle>
            <AlertDialogDescription>
              This will set deal status to <strong>Closed/Won</strong> and stage to <strong>Won</strong> for{" "}
              <strong>{activeStatusDeals.length}</strong> active deal(s) in your scope. This cannot be undone in
              bulk — you can still edit individual deals afterward.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkMarkWonMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkMarkWonMutation.isPending || activeStatusDeals.length === 0}
              onClick={(e) => {
                e.preventDefault();
                bulkMarkWonMutation.mutate(activeStatusDeals.map((d) => d.id));
              }}
            >
              {bulkMarkWonMutation.isPending ? "Updating…" : `Mark ${activeStatusDeals.length} as Won`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BulkImportDealsDialog
        open={bulkImportOpen}
        onOpenChange={setBulkImportOpen}
        existingDeals={scopedActiveDeals}
        onImported={async () => {
          await queryClient.invalidateQueries({ queryKey: [...QK.deals({ role: me.role })] });
          await dealsQuery.refetch();
        }}
      />

      {sendEstimateOpen && (
        <SendEstimateDialog
          open={!!sendEstimateOpen}
          onClose={() => setSendEstimateOpen(null)}
          deal={sendEstimateOpen.deal}
          channel={sendEstimateOpen.channel}
          defaultCustomerName={customers.find((c) => c.id === sendEstimateOpen.deal.customerId)?.companyName}
          defaultEmail={
            customers
              .find((c) => c.id === sendEstimateOpen.deal.customerId)
              ?.contacts?.find((ct) => ct.isPrimary)?.email ??
            customers.find((c) => c.id === sendEstimateOpen.deal.customerId)?.contacts?.[0]?.email
          }
          defaultPhone={
            customers
              .find((c) => c.id === sendEstimateOpen.deal.customerId)
              ?.contacts?.find((ct) => ct.isPrimary)?.phone ??
            customers.find((c) => c.id === sendEstimateOpen.deal.customerId)?.contacts?.[0]?.phone
          }
        />
      )}
    </>
  );
}
