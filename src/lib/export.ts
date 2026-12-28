import * as XLSX from 'xlsx';
import type { FinancialSummary, Product, ProductVariant, Sale, Expense } from '@/types';

export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  triggerDownload(blob, filename);
}

export function exportToCsv(rows: Record<string, unknown>[], filename: string): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };
  // UTF-8 BOM ensures Arabic text opens cleanly in Microsoft Excel
  const csv = '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
}

export function exportToExcel(
  sheets: Array<{ name: string; rows: Record<string, unknown>[] }>,
  filename: string
): void {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(sheet.rows.length > 0 ? sheet.rows : [{ note: 'No records' }]);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

export function exportInventoryExcel(products: Product[], variants: ProductVariant[]): void {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const rows = variants
    .filter((v) => v.active && !v.deleted)
    .map((v) => {
      const p = productMap.get(v.productId);
      return {
        SKU: v.sku,
        Barcode: v.barcode,
        Product: v.productName,
        Code: p?.code ?? '',
        Category: p?.categoryName ?? '',
        Color: v.color,
        Size: v.size,
        Stock: v.quantity,
        LowStockThreshold: v.lowStockThreshold,
        PurchasePrice_DZD: p?.purchasePrice ?? 0,
        SellingPrice_DZD: p?.sellingPrice ?? 0,
      };
    });
  exportToExcel([{ name: 'Inventory', rows }], `dalli-luxe-inventory-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportSalesExcel(sales: Sale[], expenses: Expense[], summary?: FinancialSummary): void {
  const salesRows = sales.map((s) => ({
    Invoice: s.invoiceNumber,
    Date: s.createdAt.slice(0, 10),
    Time: s.createdAt.slice(11, 16),
    Customer: s.customerName,
    Employee: s.employeeName,
    Subtotal_DZD: s.subtotal,
    Discount_DZD: s.discountAmount,
    Returned_DZD: s.returnedAmount,
    Total_DZD: s.total,
    COGS_DZD: s.costOfGoodsSold,
    GrossProfit_DZD: s.grossProfit,
    Paid_DZD: s.paidAmount,
    Remaining_DZD: s.remainingAmount,
    Status: s.status,
    PaymentMethod: s.primaryPaymentMethod,
    Offline: s.madeOffline ? 'YES' : 'NO',
  }));

  const expenseRows = expenses.map((e) => ({
    Date: e.date,
    Category: e.category,
    Description: e.description,
    Amount_DZD: e.amount,
    Method: e.paymentMethod,
    Employee: e.employeeName,
    Reversal: e.isReversal ? 'YES' : 'NO',
  }));

  const sheets: Array<{ name: string; rows: Record<string, unknown>[] }> = [
    { name: 'Sales', rows: salesRows },
    { name: 'Expenses', rows: expenseRows },
  ];

  if (summary) {
    sheets.unshift({
      name: 'Summary',
      rows: [
        { Metric: 'Total Revenue (DZD)', Value: summary.totalRevenue },
        { Metric: 'COGS (DZD)', Value: summary.costOfGoodsSold },
        { Metric: 'Gross Profit (DZD)', Value: summary.grossProfit },
        { Metric: 'Gross Margin (%)', Value: summary.grossMarginPct },
        { Metric: 'Operating Expenses (DZD)', Value: summary.operatingExpenses },
        { Metric: 'Net Operating Result (DZD)', Value: summary.netOperatingResult },
        { Metric: 'Cash Received (DZD)', Value: summary.cashReceived },
        { Metric: 'Customer Receivables (DZD)', Value: summary.customerReceivables },
        { Metric: 'Supplier Payables (DZD)', Value: summary.supplierPayables },
      ],
    });
  }

  exportToExcel(sheets, `dalli-luxe-financial-report-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
