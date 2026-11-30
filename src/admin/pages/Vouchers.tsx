import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Plus, Trash2, Edit, Save, TicketPercent } from "lucide-react";
import { PageCard } from "@/admin/components/PageCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/admin/components/StatusBadge";
import { Paginator, usePaginated } from "@/admin/components/Paginator";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  useAllVouchers,
  useCreateVoucher,
  useDeleteVoucher,
  useSellerOptions,
  useUpdateVoucher,
} from "@/lib/api/admin/admin.hooks";
import type {
  CreateVoucherRequestDto,
  UpdateVoucherRequestDto,
  VoucherResponse,
} from "@/lib/api/types";
import { toast } from "react-toastify";

const toKobo = (naira: string): number | null => {
  if (naira === "") return null;
  const n = Number(naira);
  if (Number.isNaN(n) || n < 0) return null;
  return Math.round(n * 100);
};

const fromKobo = (kobo?: number | null): string =>
  kobo == null ? "" : String(kobo / 100);

export const normalizeSellerEmail = (value: string): string | null => {
  const trimmed = value.trim().toLowerCase();
  return trimmed ? trimmed : null;
};

const MANUAL_SELLER_VALUE = "__manual__";

export type VoucherFormState = {
  code: string;
  description: string;
  discountPercent: string;
  amountCap: string;
  minOrderAmount: string;
  maxUses: string;
  perUserLimit: string;
  validFrom: string;
  validTo: string;
  isActive: boolean;
  sellerEmail: string;
};

export const emptyVoucherForm: VoucherFormState = {
  code: "",
  description: "",
  discountPercent: "10",
  amountCap: "",
  minOrderAmount: "",
  maxUses: "",
  perUserLimit: "1",
  validFrom: new Date().toISOString().slice(0, 16),
  validTo: "",
  isActive: true,
  sellerEmail: "",
};

export function toCreateVoucherPayload(form: VoucherFormState): CreateVoucherRequestDto {
  return {
    code: form.code.trim().toUpperCase(),
    description: form.description.trim() || null,
    discountPercent: Number(form.discountPercent) || 0,
    amountCap: toKobo(form.amountCap),
    minOrderAmount: toKobo(form.minOrderAmount),
    maxUses: form.maxUses === "" ? null : Number(form.maxUses),
    perUserLimit: form.perUserLimit === "" ? null : Number(form.perUserLimit),
    validFrom: form.validFrom ? new Date(form.validFrom).toISOString() : new Date().toISOString(),
    validTo: form.validTo ? new Date(form.validTo).toISOString() : null,
    isActive: form.isActive,
    sellerEmail: normalizeSellerEmail(form.sellerEmail),
  };
}

export function toUpdateVoucherPayload(id: number, form: VoucherFormState): UpdateVoucherRequestDto {
  return { id, ...toCreateVoucherPayload(form) };
}

function hydrateVoucherForm(v: VoucherResponse): VoucherFormState {
  return {
    code: v.code ?? "",
    description: v.description ?? "",
    discountPercent: String(v.discountPercent ?? 0),
    amountCap: fromKobo(v.amountCap),
    minOrderAmount: fromKobo(v.minOrderAmount),
    maxUses: v.maxUses == null ? "" : String(v.maxUses),
    perUserLimit: v.perUserLimit == null ? "" : String(v.perUserLimit),
    validFrom: v.validFrom ? new Date(v.validFrom).toISOString().slice(0, 16) : new Date().toISOString().slice(0, 16),
    validTo: v.validTo ? new Date(v.validTo).toISOString().slice(0, 16) : "",
    isActive: !!v.isActive,
    sellerEmail: v.sellerEmail ?? "",
  };
}

const DEFAULT_PAGE_SIZE = 20;
const SELLER_FILTER_ALL = "__all__";
const SELLER_FILTER_GLOBAL = "__global__";

export default function Vouchers() {
  const [sellerFilter, setSellerFilter] = useState<string>(SELLER_FILTER_ALL);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounceTimer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(debounceTimer.current);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, sellerFilter]);

  const sellerEmailParam =
    sellerFilter === SELLER_FILTER_ALL || sellerFilter === SELLER_FILTER_GLOBAL ? undefined : sellerFilter;
  const { data: all, isLoading, refetch } = useAllVouchers({
    sellerEmail: sellerEmailParam,
    Search: debouncedSearch || undefined,
  });
  const { options: sellerOptions, isLoading: sellerOptionsLoading } = useSellerOptions();

  const createMutation = useCreateVoucher();
  const updateMutation = useUpdateVoucher();
  const deleteMutation = useDeleteVoucher();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<VoucherResponse | null>(null);
  const [form, setForm] = useState<VoucherFormState>(emptyVoucherForm);
  const [scope, setScope] = useState<"global" | "seller">("global");
  const [sellerSelectValue, setSellerSelectValue] = useState<string>("");
  const [sellerPickerOpen, setSellerPickerOpen] = useState(false);
  const [sellerPickerSearch, setSellerPickerSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<VoucherResponse | null>(null);

  const filteredSellerOptions = useMemo(() => {
    const q = sellerPickerSearch.trim().toLowerCase();
    if (!q) return sellerOptions;
    return sellerOptions.filter((option) =>
      [option.storeName, option.name, option.email].some((value) =>
        value?.toLowerCase().includes(q),
      ),
    );
  }, [sellerOptions, sellerPickerSearch]);
  const selectedSellerOption = useMemo(
    () => sellerOptions.find((option) => option.email === sellerSelectValue),
    [sellerOptions, sellerSelectValue],
  );

  const filtered = useMemo(() => {
    let rows = all ?? [];
    if (sellerFilter === SELLER_FILTER_GLOBAL) rows = rows.filter((v) => !v.sellerEmail);
    const q = debouncedSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter((v) =>
        [v.code, v.description, v.sellerEmail, v.sellerName]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(q)),
      );
    }
    return rows;
  }, [all, debouncedSearch, sellerFilter]);

  const paged = usePaginated(filtered, page, DEFAULT_PAGE_SIZE);

  const startCreate = () => {
    setEditing(null);
    setForm({ ...emptyVoucherForm, validFrom: new Date().toISOString().slice(0, 16) });
    setScope("global");
    setSellerSelectValue("");
    setSellerPickerSearch("");
    setSellerPickerOpen(false);
    setOpen(true);
  };

  const startEdit = (v: VoucherResponse) => {
    setEditing(v);
    const next = hydrateVoucherForm(v);
    setForm(next);
    const normalized = normalizeSellerEmail(next.sellerEmail);
    setScope(normalized ? "seller" : "global");
    if (!normalized) {
      setSellerSelectValue("");
    } else if (sellerOptions.some((o) => o.email === normalized)) {
      setSellerSelectValue(normalized);
    } else {
      setSellerSelectValue(MANUAL_SELLER_VALUE);
    }
    setSellerPickerSearch("");
    setSellerPickerOpen(false);
    setOpen(true);
  };

  const closeDialog = () => {
    setOpen(false);
    setEditing(null);
    setForm({ ...emptyVoucherForm, validFrom: new Date().toISOString().slice(0, 16) });
    setScope("global");
    setSellerSelectValue("");
    setSellerPickerSearch("");
    setSellerPickerOpen(false);
  };

  const isSellerScopeMissing = scope === "seller" && !normalizeSellerEmail(form.sellerEmail);
  const canSave = useMemo(() => {
    const pct = Number(form.discountPercent);
    if (!form.code.trim()) return false;
    if (!Number.isFinite(pct) || pct < 1 || pct > 100) return false;
    if (isSellerScopeMissing) return false;
    return true;
  }, [form.code, form.discountPercent, isSellerScopeMissing]);

  const submit = async () => {
    const pct = Number(form.discountPercent);
    if (!form.code.trim() || !Number.isFinite(pct) || pct < 1 || pct > 100) {
      toast("Enter a code and a discount between 1 and 100.");
      return;
    }
    if (scope === "seller" && !normalizeSellerEmail(form.sellerEmail)) {
      toast("Select or enter a seller email for a seller-scoped voucher.");
      return;
    }
    if (form.validFrom && form.validTo && new Date(form.validTo) <= new Date(form.validFrom)) {
      toast("Valid To must be after Valid From.");
      return;
    }
    const numericFields: Array<[string, string]> = [
      ["Amount cap", form.amountCap],
      ["Min order", form.minOrderAmount],
      ["Max uses", form.maxUses],
      ["Uses per user", form.perUserLimit],
    ];
    for (const [label, value] of numericFields) {
      if (value === "") continue;
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) {
        toast(`${label} must be a positive number.`);
        return;
      }
    }

    try {
      const payloadForm = scope === "global" ? { ...form, sellerEmail: "" } : form;
      if (editing?.id) {
        await updateMutation.mutateAsync(toUpdateVoucherPayload(editing.id, payloadForm));
        toast("Voucher updated");
      } else {
        await createMutation.mutateAsync(toCreateVoucherPayload(payloadForm));
        toast("Voucher created — share the code with users");
      }
      closeDialog();
      refetch();
    } catch {
      toast("Failed to save voucher");
    }
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="font-display text-2xl font-bold text-foreground">Vouchers</h1>
        <p className="text-sm text-muted-foreground">
          Global vouchers are platform-funded. Seller-scoped vouchers only discount that seller&apos;s items and reduce their payout; the discount cannot exceed the seller&apos;s payout.
        </p>
      </div>

      <PageCard
        title="All Vouchers"
        description="Share a voucher code with users. They enter it at checkout."
        action={
          <Button size="sm" onClick={startCreate} className="gap-1.5">
            <Plus className="h-4 w-4" /> New Voucher
          </Button>
        }
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, description, or seller..."
            className="max-w-sm"
          />
          <Select value={sellerFilter} onValueChange={setSellerFilter}>
            <SelectTrigger className="w-full sm:w-[260px]">
              <SelectValue placeholder="Filter by seller" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELLER_FILTER_ALL}>All vouchers</SelectItem>
              <SelectItem value={SELLER_FILTER_GLOBAL}>Global only</SelectItem>
              {sellerOptions.map((option) => (
                <SelectItem key={option.email} value={option.email}>
                  {option.storeName || option.name} ({option.email})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            No vouchers found.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Applies to</th>
                    <th className="px-5 py-3">Discount</th>
                    <th className="px-5 py-3">Validity</th>
                    <th className="px-5 py-3">Usage</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((v) => (
                    <tr key={v.id} className="border-b border-border/40 hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-semibold">
                          <TicketPercent className="h-4 w-4 text-muted-foreground" />
                          {v.code}
                        </div>
                        {v.description && (
                          <div className="mt-1 text-xs text-muted-foreground">{v.description}</div>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        {v.sellerEmail ? (
                          <div>
                            <div className="text-xs font-semibold text-foreground">{v.sellerName || v.sellerEmail}</div>
                            <div className="text-[11px] text-muted-foreground">{v.sellerEmail}</div>
                          </div>
                        ) : (
                          <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Global</span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{v.discountPercent ?? 0}%</span>
                          {" "}off · Cap:{" "}
                          <span className="font-semibold text-foreground">
                            {v.amountCap != null ? `₦${(v.amountCap / 100).toLocaleString()}` : "—"}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Min order:{" "}
                          <span className="font-semibold text-foreground">
                            {v.minOrderAmount != null ? `₦${(v.minOrderAmount / 100).toLocaleString()}` : "—"}
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-medium text-muted-foreground">
                          From: {v.validFrom ? new Date(v.validFrom).toLocaleDateString() : "—"}
                        </div>
                        <div className="mt-1 text-xs font-medium text-muted-foreground">
                          To: {v.validTo ? new Date(v.validTo).toLocaleDateString() : "No expiry"}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-semibold">
                          {v.usageCount ?? 0}{v.maxUses != null ? ` / ${v.maxUses}` : ""} used
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          Per user: {v.perUserLimit ?? "—"}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={v.isActive ? "Active" : "Suspended"} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1"
                            onClick={() => startEdit(v)}
                            disabled={!v.id}
                          >
                            <Edit className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 text-destructive hover:bg-destructive/10"
                            onClick={() => setConfirmDelete(v)}
                            disabled={deleteMutation.isPending}
                            title="Delete voucher"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border/60 px-2">
              <Paginator page={page} pageSize={DEFAULT_PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
            </div>
          </>
        )}
      </PageCard>

      <Dialog open={open} onOpenChange={(o) => (o ? null : closeDialog())}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit Voucher" : "New Voucher"}</DialogTitle>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>Voucher Code</Label>
              <Input
                value={form.code}
                placeholder="e.g. WELCOME10"
                onChange={(e) => setForm((s) => ({ ...s, code: e.target.value.toUpperCase() }))}
              />
            </div>
            <div>
              <Label>Discount Percent (1–100)</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={form.discountPercent}
                onChange={(e) => setForm((s) => ({ ...s, discountPercent: e.target.value }))}
              />
            </div>

            <div className="sm:col-span-2">
              <Label>Description (optional, admin only)</Label>
              <Input
                value={form.description}
                placeholder="e.g. Welcome discount for new users"
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
              />
            </div>

            <div className="sm:col-span-2">
              <Label>Applies to</Label>
              <Select
                value={scope}
                onValueChange={(value) => {
                  const nextScope = value as "global" | "seller";
                  setScope(nextScope);
                  if (nextScope === "global") {
                    setForm((s) => ({ ...s, sellerEmail: "" }));
                    setSellerSelectValue("");
                    setSellerPickerSearch("");
                    setSellerPickerOpen(false);
                  } else if (sellerSelectValue && sellerSelectValue !== MANUAL_SELLER_VALUE) {
                    setForm((s) => ({ ...s, sellerEmail: sellerSelectValue }));
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select scope" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="global">All sellers — platform-funded (default)</SelectItem>
                  <SelectItem value="seller">Specific seller — seller-funded</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {scope === "seller" && (
              <>
                <div className="sm:col-span-2">
                  <Label>Seller</Label>
                  <Popover open={sellerPickerOpen} onOpenChange={setSellerPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={sellerPickerOpen}
                        className="w-full justify-between font-normal"
                        disabled={sellerOptionsLoading}
                      >
                        <span className="truncate text-left">
                          {sellerSelectValue === MANUAL_SELLER_VALUE
                            ? "Enter seller email manually"
                            : selectedSellerOption
                              ? `${selectedSellerOption.storeName || selectedSellerOption.name} (${selectedSellerOption.email})`
                              : sellerOptionsLoading
                                ? "Loading sellers..."
                                : "Search and select seller"}
                        </span>
                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                      <div className="p-2 border-b border-border">
                        <Input
                          autoFocus
                          value={sellerPickerSearch}
                          onChange={(e) => setSellerPickerSearch(e.target.value)}
                          placeholder="Search by name, store, or email..."
                          className="h-9"
                        />
                      </div>
                      <div className="max-h-64 overflow-y-auto p-1">
                        {filteredSellerOptions.map((option) => (
                          <button
                            key={option.email}
                            type="button"
                            className={cn(
                              "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground",
                              sellerSelectValue === option.email && "bg-accent/60",
                            )}
                            onClick={() => {
                              setSellerSelectValue(option.email);
                              setForm((s) => ({ ...s, sellerEmail: option.email }));
                              setSellerPickerOpen(false);
                              setSellerPickerSearch("");
                            }}
                          >
                            <Check className={cn("h-4 w-4 shrink-0", sellerSelectValue === option.email ? "opacity-100" : "opacity-0")} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{option.storeName || option.name}</span>
                              <span className="block truncate text-xs text-muted-foreground">{option.email}</span>
                            </span>
                          </button>
                        ))}
                        {filteredSellerOptions.length === 0 && (
                          <p className="px-2 py-3 text-sm text-muted-foreground">No sellers match your search.</p>
                        )}
                        <div className="my-1 border-t border-border" />
                        <button
                          type="button"
                          className={cn(
                            "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground",
                            sellerSelectValue === MANUAL_SELLER_VALUE && "bg-accent/60",
                          )}
                          onClick={() => {
                            setSellerSelectValue(MANUAL_SELLER_VALUE);
                            setForm((s) => ({ ...s, sellerEmail: s.sellerEmail || "" }));
                            setSellerPickerOpen(false);
                            setSellerPickerSearch("");
                          }}
                        >
                          <Check className={cn("h-4 w-4 shrink-0", sellerSelectValue === MANUAL_SELLER_VALUE ? "opacity-100" : "opacity-0")} />
                          Enter seller email manually
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
                {(sellerSelectValue === MANUAL_SELLER_VALUE || (!sellerOptionsLoading && sellerOptions.length === 0)) && (
                  <div className="sm:col-span-2">
                    <Label>Seller Email</Label>
                    <Input
                      value={form.sellerEmail}
                      placeholder="seller@example.com"
                      onChange={(e) => setForm((s) => ({ ...s, sellerEmail: e.target.value }))}
                    />
                  </div>
                )}
                {isSellerScopeMissing && (
                  <p className="sm:col-span-2 text-xs text-destructive">Select or enter a seller email for a seller-scoped voucher.</p>
                )}
              </>
            )}

            <div>
              <Label>Amount Cap ₦ (max discount, optional)</Label>
              <Input
                type="number"
                min={0}
                placeholder="e.g. 2000"
                value={form.amountCap}
                onChange={(e) => setForm((s) => ({ ...s, amountCap: e.target.value }))}
              />
            </div>
            <div>
              <Label>Min Order ₦ (optional)</Label>
              <Input
                type="number"
                min={0}
                placeholder="e.g. 5000"
                value={form.minOrderAmount}
                onChange={(e) => setForm((s) => ({ ...s, minOrderAmount: e.target.value }))}
              />
            </div>

            <div>
              <Label>Max Uses (optional, blank = unlimited)</Label>
              <Input
                type="number"
                min={1}
                value={form.maxUses}
                onChange={(e) => setForm((s) => ({ ...s, maxUses: e.target.value }))}
              />
            </div>
            <div>
              <Label>Uses Per User (optional)</Label>
              <Input
                type="number"
                min={1}
                value={form.perUserLimit}
                onChange={(e) => setForm((s) => ({ ...s, perUserLimit: e.target.value }))}
              />
            </div>

            <div>
              <Label>Valid From</Label>
              <Input
                type="datetime-local"
                value={form.validFrom}
                onChange={(e) => setForm((s) => ({ ...s, validFrom: e.target.value }))}
              />
            </div>
            <div>
              <Label>Valid To (optional)</Label>
              <Input
                type="datetime-local"
                value={form.validTo}
                onChange={(e) => setForm((s) => ({ ...s, validTo: e.target.value }))}
              />
            </div>

            <div className="sm:col-span-2 rounded-xl border border-border/60 bg-muted/30 p-4">
              <Label className="text-sm font-semibold">Is Active</Label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!form.isActive}
                  onChange={(e) => setForm((s) => ({ ...s, isActive: e.target.checked }))}
                />
                <span className="text-sm text-muted-foreground">
                  Only active vouchers within their validity window can be used at checkout.
                </span>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={createMutation.isPending || updateMutation.isPending}>
              Cancel
            </Button>
            <Button
              className="gap-1.5"
              onClick={submit}
              disabled={!canSave || createMutation.isPending || updateMutation.isPending}
            >
              <Save className="h-4 w-4" /> Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete voucher?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove voucher {confirmDelete?.code}. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!confirmDelete?.id) return;
                try {
                  await deleteMutation.mutateAsync(confirmDelete.id);
                  toast("Voucher deleted");
                  setConfirmDelete(null);
                  refetch();
                } catch {
                  toast("Failed to delete");
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}