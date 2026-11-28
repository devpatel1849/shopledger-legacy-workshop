const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');

test('invoice matches billed total and GST breakdown for an HSN item', () => {
  const order = {
    id: 1, date: '01/01/2022', customer: 'Customer', coupon: '',
    items: [{ id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 }],
    subtotal: 640, discount: 0, tax: 32, total: 672
  };
  const result = invoice.computeInvoiceFigures(order);
  assert.deepEqual([result.subtotal, result.discount, result.tax, result.cgst, result.sgst, result.total],
    [640, 0, 32, 16, 16, 672]);
  assert.deepEqual([result.rows[0].gstPercent, result.rows[0].lineTax], [5, 32]);
  const html = invoice.render(order);
  assert.match(html, /Invoice Total<\/td><td class="r">₹672\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
