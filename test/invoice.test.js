const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');

test('invoice uses the same HSN GST slabs as billing', () => {
  const items = [
    { id: 1, name: 'Rice', hsn: '1006', price: 200, qty: 1 },
    { id: 2, name: 'Ghee', hsn: '0405', price: 100, qty: 1 }
  ];
  const billed = pricing.computeTotals(items, '');
  const figures = invoice.computeInvoiceFigures({ items });

  assert.deepEqual([billed.subtotal, billed.tax, billed.cgst, billed.sgst, billed.total],
    [300, 22, 11, 11, 322]);
  assert.deepEqual([figures.subtotal, figures.tax, figures.cgst, figures.sgst, figures.total],
    [300, 22, 11, 11, 322]);
  assert.deepEqual(figures.rows.map(row => [row.gstPercent, row.lineTax]), [[5, 10], [12, 12]]);
});

test('invoice uses the capped coupon and post-discount GST from billing', () => {
  const items = [{ id: 1, name: 'Rice', hsn: '1006', price: 2000, qty: 1 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const figures = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.deepEqual([billed.discount, billed.tax, billed.total], [150, 92.5, 1942.5]);
  assert.deepEqual([figures.discount, figures.tax, figures.cgst, figures.sgst, figures.total],
    [150, 92.5, 46.25, 46.25, 1942.5]);
  assert.deepEqual([figures.rows[0].gstPercent, figures.rows[0].lineTax], [5, 92.5]);
});

test('invoice excludes expired and below-minimum coupons like billing', () => {
  const items = [{ name: 'Item', price: 100, qty: 1, gstRate: 5 }];
  const expired = invoice.computeInvoiceFigures({ items, coupon: 'DIWALI20' });
  const belowMinimum = invoice.computeInvoiceFigures({ items, coupon: 'FLAT50' });
  assert.deepEqual([expired.discount, expired.total], [0, 105]);
  assert.deepEqual([belowMinimum.discount, belowMinimum.total], [0, 105]);
  assert.equal(pricing.computeTotals(items, 'DIWALI20').discount, 0);
  assert.equal(pricing.computeTotals(items, 'FLAT50').discount, 0);
});

test('invoice uses billing interpretation of zero and decimal GST rates', () => {
  const items = [
    { name: 'Zero', price: 100, qty: 1, gstRate: 0 },
    { name: 'Decimal', price: 100, qty: 1, gstRate: 0.18 }
  ];
  const figures = invoice.computeInvoiceFigures({ items });
  assert.deepEqual(figures.rows.map(row => [row.gstPercent, row.lineTax]), [[0, 0], [18, 18]]);
  assert.deepEqual([figures.tax, figures.cgst, figures.sgst, figures.total], [18, 9, 9, 218]);
  assert.equal(pricing.computeTotals(items, '').tax, 18);
});

test('invoice sums individually rounded line taxes like billing', () => {
  const items = [
    { name: 'A', price: 0.03, qty: 1, gstRate: 18 },
    { name: 'B', price: 0.03, qty: 1, gstRate: 18 }
  ];
  const figures = invoice.computeInvoiceFigures({ items });
  assert.deepEqual(figures.rows.map(row => row.lineTax), [0.01, 0.01]);
  assert.deepEqual([figures.tax, figures.cgst, figures.sgst, figures.total], [0.02, 0.01, 0.01, 0.08]);
  assert.equal(pricing.computeTotals(items, '').tax, 0.02);
});

test('rendered invoice still warns when recomputed total differs from stored total', () => {
  const order = { id: 1, date: '01/01/2022', customer: 'Customer', total: 118,
    items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1 }] };
  const html = invoice.render(order);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹5\.00/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹105\.00/);
  assert.match(html, /Invoice computed total \(₹105\.00\) differs from Order Ledger recorded total \(₹118\.00\) by -₹13\.00/);
  assert.doesNotMatch(invoice.render({ ...order, total: 105 }), /Accountant Reconciliation Notice/);
});

test('CURRENT BEHAVIOUR: reconciliation flags a tax mismatch even when totals match and skips cancelled orders', () => {
  const item = { name: 'Item', price: 100, qty: 1, gstRate: 18 };
  const order = { id: 1, date: '01/01/2022', customer: 'Customer', items: [item],
    subtotal: 100, discount: 0, tax: 5, total: 118 };
  const result = reports.getGstReconciliation({ orders: [order, { ...order, id: 2, status: 'cancelled' }] });
  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 1);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual([result.rows[0].ledgerTax, result.rows[0].invoiceTax, result.rows[0].delta, result.rows[0].matched],
    [5, 18, 0, false]);
});
