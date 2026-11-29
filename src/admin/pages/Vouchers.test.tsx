import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Vouchers, {
  emptyVoucherForm,
  normalizeSellerEmail,
  toCreateVoucherPayload,
  toUpdateVoucherPayload,
} from "./Vouchers";

vi.mock("@/lib/api/admin/admin.hooks", () => {
  const useAllVouchers = vi.fn(() => ({ data: [], isLoading: false, refetch: vi.fn() }));
  const useSellerOptions = vi.fn(() => ({
    options: [{ id: 1, email: "seller@example.com", name: "Seller One", storeName: "Seller Store" }],
    isLoading: false,
  }));
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useAllVouchers,
    useCreateVoucher: mutation,
    useUpdateVoucher: mutation,
    useDeleteVoucher: mutation,
    useSellerOptions,
  };
});

vi.mock("react-toastify", () => ({ toast: vi.fn() }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <Vouchers />
    </QueryClientProvider>,
  );
}

describe("voucher payload builders", () => {
  it("normalizes sellerEmail and core fields for create", () => {
    const payload = toCreateVoucherPayload({
      ...emptyVoucherForm,
      code: " seller20 ",
      description: "  test  ",
      discountPercent: "20",
      amountCap: "5000",
      minOrderAmount: "",
      maxUses: "100",
      perUserLimit: "1",
      validFrom: "2026-12-01T09:00",
      validTo: "",
      isActive: true,
      sellerEmail: " Seller@Example.com ",
    });

    expect(payload.code).toBe("SELLER20");
    expect(payload.description).toBe("test");
    expect(payload.discountPercent).toBe(20);
    expect(payload.amountCap).toBe(500000);
    expect(payload.minOrderAmount).toBeNull();
    expect(payload.maxUses).toBe(100);
    expect(payload.sellerEmail).toBe("seller@example.com");
  });

  it("maps empty sellerEmail to null for global voucher", () => {
    const payload = toCreateVoucherPayload({ ...emptyVoucherForm, sellerEmail: "   " });
    expect(payload.sellerEmail).toBeNull();
    expect(normalizeSellerEmail("  ")).toBeNull();
  });

  it("includes id and normalized sellerEmail for update", () => {
    const payload = toUpdateVoucherPayload(7, { ...emptyVoucherForm, sellerEmail: "A@B.COM" });
    expect(payload.id).toBe(7);
    expect(payload.sellerEmail).toBe("a@b.com");
  });
});

describe("Vouchers scope picker", () => {
  it("disables save when specific seller scope has no seller selected", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /new voucher/i }));

    const scopeTrigger = screen.getAllByRole("combobox").find((el) => el.textContent?.includes("All sellers"));
    expect(scopeTrigger).toBeTruthy();
    fireEvent.click(scopeTrigger!);
    const specificOption = await screen.findByText("Specific seller — seller-funded");
    fireEvent.click(specificOption);

    const save = screen.getByRole("button", { name: /save/i });
    expect(save).toBeDisabled();
    expect(screen.getByText(/select or enter a seller email/i)).toBeInTheDocument();
  });
});
