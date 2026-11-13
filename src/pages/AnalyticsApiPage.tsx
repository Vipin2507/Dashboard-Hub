import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Check, Copy, KeyRound, Loader2, Plus, ShieldOff } from "lucide-react";
import { Topbar } from "@/components/Topbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/use-toast";
import { API_BASE_URL, api } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import { cn } from "@/lib/utils";

type AnalyticsKeyRow = {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  createdByUserId?: string | null;
  createdByName?: string | null;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
};

type KeysResponse = {
  keys: AnalyticsKeyRow[];
  envFallbackConfigured: boolean;
};

function actorBody(me: { id: string; name: string; role: string }) {
  return { actorRole: me.role, userId: me.id, userName: me.name };
}

function actorQuery(me: { id: string; name: string; role: string }) {
  return new URLSearchParams({
    actorRole: me.role,
    userId: me.id,
    userName: me.name,
  }).toString();
}

const ENDPOINTS = [
  { path: "/meta", note: "API version + resource list" },
  { path: "/customers", note: "Customers" },
  { path: "/proposals", note: "Proposals (no PDF binaries)" },
  { path: "/deals", note: "Deals" },
  { path: "/payments", note: "Installments + overdue summary" },
  { path: "/inventory", note: "Inventory SKUs" },
  { path: "/users", note: "Users (no passwords)" },
  { path: "/teams", note: "Teams" },
  { path: "/regions", note: "Regions" },
  { path: "/subscriptions", note: "Renewal tracker" },
  { path: "/dashboard", note: "Aggregate metrics" },
];

export default function AnalyticsApiPage() {
  const me = useAppStore((s) => s.me);
  const queryClient = useQueryClient();
  const [keyName, setKeyName] = useState("Data analyst");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const baseUrl = useMemo(() => {
    if (API_BASE_URL) return `${API_BASE_URL.replace(/\/$/, "")}/api/analytics/v1`;
    if (typeof window !== "undefined") {
      return `${window.location.origin}/api/analytics/v1`;
    }
    return "/api/analytics/v1";
  }, []);

  const keysQuery = useQuery({
    queryKey: ["analytics-api-keys", me.id],
    enabled: me.role === "super_admin",
    queryFn: () => api.get<KeysResponse>(`/admin/analytics-keys?${actorQuery(me)}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post<{ id: string; name: string; apiKey: string; keyPrefix: string; createdAt: string }>(
        "/admin/analytics-keys",
        { ...actorBody(me), name: keyName.trim() || "Data analyst" },
      ),
    onSuccess: (data) => {
      setCreatedKey(data.apiKey);
      setCopied(false);
      void queryClient.invalidateQueries({ queryKey: ["analytics-api-keys"] });
      toast({ title: "API key created", description: "Copy it now — it won’t be shown again." });
    },
    onError: (err: Error) => {
      toast({ title: "Could not create key", description: err.message, variant: "destructive" });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) =>
      api.post(`/admin/analytics-keys/${encodeURIComponent(id)}/revoke`, actorBody(me)),
    onSuccess: () => {
      setRevokeId(null);
      void queryClient.invalidateQueries({ queryKey: ["analytics-api-keys"] });
      toast({ title: "Key revoked" });
    },
    onError: (err: Error) => {
      toast({ title: "Could not revoke key", description: err.message, variant: "destructive" });
    },
  });

  if (me.role !== "super_admin") {
    return <Navigate to="/" replace />;
  }

  const curlSample = createdKey
    ? `curl -H "X-Api-Key: ${createdKey}" "${baseUrl}/dashboard"`
    : `curl -H "X-Api-Key: YOUR_KEY" "${baseUrl}/dashboard"`;

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: `${label} copied` });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Copy failed", description: "Select and copy manually.", variant: "destructive" });
    }
  }

  const keys = keysQuery.data?.keys ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Topbar title="Analytics API" subtitle="Share a read-only key with your data analyst" />
      <div className="flex-1 space-y-4 overflow-auto p-3 sm:p-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <KeyRound className="h-4 w-4" />
              Create API key
            </CardTitle>
            <CardDescription>
              Keys are read-only. Passwords and integration secrets are never returned. Show the token once,
              then store it securely.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="analytics-key-name">Key name</Label>
                <Input
                  id="analytics-key-name"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Data analyst"
                  className="h-10"
                />
              </div>
              <Button
                type="button"
                className="h-10"
                disabled={createMutation.isPending}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="mr-2 h-4 w-4" />
                )}
                Create key
              </Button>
            </div>

            {createdKey ? (
              <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-foreground">Copy this key now</p>
                <code className="block break-all rounded bg-background px-2 py-2 text-xs">{createdKey}</code>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void copyText(createdKey, "API key")}>
                    {copied ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                    Copy key
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void copyText(curlSample, "curl sample")}>
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy curl
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded bg-background p-2 text-[11px] text-muted-foreground">{curlSample}</pre>
              </div>
            ) : null}

            {keysQuery.data?.envFallbackConfigured ? (
              <p className="text-xs text-muted-foreground">
                Server also accepts the <code className="text-[11px]">ANALYTICS_API_KEY</code> environment
                variable as a bootstrap key.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">For your analyst</CardTitle>
            <CardDescription>
              Base URL: <code className="text-[11px]">{baseUrl}</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => void copyText(baseUrl, "Base URL")}>
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy base URL
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Auth header: <code className="text-[11px]">X-Api-Key: &lt;token&gt;</code>. Optional query:{" "}
              <code className="text-[11px]">limit</code>, <code className="text-[11px]">offset</code>,{" "}
              <code className="text-[11px]">updatedSince</code> (ISO date).
            </p>
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Endpoint</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ENDPOINTS.map((ep) => (
                    <TableRow key={ep.path}>
                      <TableCell className="font-mono text-xs">GET {ep.path}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{ep.note}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Issued keys</CardTitle>
            <CardDescription>Only the prefix is stored after creation. Revoke to rotate access.</CardDescription>
          </CardHeader>
          <CardContent>
            {keysQuery.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading…
              </div>
            ) : keys.length === 0 ? (
              <p className="text-sm text-muted-foreground">No keys yet. Create one above to share with your analyst.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Prefix</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Last used</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {keys.map((k) => {
                      const revoked = Boolean(k.revokedAt);
                      return (
                        <TableRow key={k.id} className={cn(revoked && "opacity-60")}>
                          <TableCell className="text-sm">{k.name}</TableCell>
                          <TableCell className="font-mono text-xs">{k.keyPrefix}…</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {k.createdAt
                              ? formatDistanceToNow(new Date(k.createdAt), { addSuffix: true })
                              : "—"}
                            {k.createdByName ? ` · ${k.createdByName}` : ""}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {k.lastUsedAt
                              ? formatDistanceToNow(new Date(k.lastUsedAt), { addSuffix: true })
                              : "Never"}
                          </TableCell>
                          <TableCell className="text-xs">{revoked ? "Revoked" : "Active"}</TableCell>
                          <TableCell className="text-right">
                            {!revoked ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="text-destructive"
                                onClick={() => setRevokeId(k.id)}
                              >
                                <ShieldOff className="mr-1.5 h-3.5 w-3.5" />
                                Revoke
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AlertDialog open={Boolean(revokeId)} onOpenChange={(open) => !open && setRevokeId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this API key?</AlertDialogTitle>
            <AlertDialogDescription>
              The analyst will lose access immediately. Create a new key if you need to rotate credentials.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokeMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (revokeId) revokeMutation.mutate(revokeId);
              }}
            >
              {revokeMutation.isPending ? "Revoking…" : "Revoke"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
