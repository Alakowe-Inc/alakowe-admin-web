import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAllVouchers, useSellerOptions } from "./admin.hooks";

const getAllVouchersApi = vi.fn(async (_params?: unknown) => []);
const getActiveVouchersApi = vi.fn(async (_params?: unknown) => []);
const getAdminCustomersByFilterApi = vi.fn(async (_params?: unknown) => ({ result: [] }));

vi.mock("./admin.api", async () => {
  const actual = await vi.importActual<typeof import("./admin.api")>("./admin.api");
  return {
    ...actual,
    getAllVouchersApi: (params?: unknown) => getAllVouchersApi(params),
    getActiveVouchersApi: (params?: unknown) => getActiveVouchersApi(params),
    getAdminCustomersByFilterApi: (params?: unknown) => getAdminCustomersByFilterApi(params),
  };
});

vi.mock("../use-mock", () => ({
  withMock: (_mock: unknown, real: () => unknown) => real(),
}));

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("voucher hooks", () => {
  it("includes seller filter in all-vouchers query key and request params", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const params = { sellerEmail: "seller@example.com", Search: "SELL" };
    const { result } = renderHook(() => useAllVouchers(params), { wrapper: wrapper(client) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getAllVouchersApi).toHaveBeenCalledWith(params);

    const query = client.getQueryCache().findAll({ queryKey: ["admin-vouchers", "all"] })[0];
    expect(query?.queryKey).toEqual([
      "admin-vouchers",
      "all",
      "seller@example.com",
      "SELL",
      null,
      null,
      null,
    ]);
  });

  it("builds seller options from admin customers and normalizes email", async () => {
    getAdminCustomersByFilterApi.mockResolvedValueOnce({
      result: [
        { id: 1, email: " Seller@Example.com ", name: "Seller One", storeName: "Store A" },
        { id: 2, email: "seller@example.com", name: "Duplicate" },
        { id: 3, email: "other@example.com", name: "Other Seller", storeName: null },
        { id: 4, email: "  ", name: "No Email" },
      ],
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useSellerOptions(), { wrapper: wrapper(client) });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.options).toEqual([
      { id: 3, email: "other@example.com", name: "Other Seller", storeName: null, storeSlug: null },
      { id: 1, email: "seller@example.com", name: "Seller One", storeName: "Store A", storeSlug: null },
    ]);
  });
});
