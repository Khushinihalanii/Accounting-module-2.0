import mongoose from 'mongoose';

async function runBillAllocationTests() {
  const BASE_URL = 'http://127.0.0.1:5000/api';

  console.log('====================================================');
  console.log(' Testing Master Prompt: Advance & Bill Allocation Flow');
  console.log('====================================================');

  const email = process.env.ERP_LOGIN_EMAIL || 'Admin@fids.local';
  const password = process.env.ERP_LOGIN_PASSWORD;
  if (!password) {
    throw new Error('Set ERP_LOGIN_PASSWORD environment variable before running this script.');
  }

  // 1. Authenticate
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  if (!loginJson.success || !loginJson.data?.token) {
    throw new Error('Login failed: ' + JSON.stringify(loginJson));
  }
  const token = loginJson.data.token;
  const companyId = '6aead20a1428b77eb9f7ef3c'; // mpwpcl pvt.Ltd
  const branchId = '6aead9fc1428b77eb9f7f0e8';  // itarsi (002)

  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Company-Id': companyId,
    'X-Branch-Id': branchId,
  };

  // Find a Customer ledger and a Vendor ledger
  const ledgersRes = await fetch(`${BASE_URL}/companies/${companyId}/ledgers?limit=200`, { headers });
  const ledgersJson = await ledgersRes.json();
  const allLedgers = ledgersJson.data?.ledgers || [];

  const customerLedger = allLedgers.find((l) =>
    (l.accountType || '').toLowerCase() === 'customer' ||
    (l.name || '').toLowerCase().includes('customer') ||
    (l.name || '').toLowerCase().includes('debtor')
  );

  const vendorLedger = allLedgers.find((l) =>
    (l.accountType || '').toLowerCase() === 'vendor' ||
    (l.name || '').toLowerCase().includes('vendor') ||
    (l.name || '').toLowerCase().includes('creditor') ||
    (l.name || '').toLowerCase().includes('supplier')
  );

  const cashLedger = allLedgers.find((l) => (l.name || '').toLowerCase().includes('cash'));
  const bankLedger = allLedgers.find((l) => (l.name || '').toLowerCase().includes('bank'));

  console.log('✓ Found Test Ledgers:');
  console.log(`  - Customer: ${customerLedger?.name} (${customerLedger?._id})`);
  console.log(`  - Vendor: ${vendorLedger?.name} (${vendorLedger?._id})`);
  console.log(`  - Cash: ${cashLedger?.name} (${cashLedger?._id})`);
  console.log(`  - Bank: ${bankLedger?.name} (${bankLedger?._id})`);

  // Find Voucher Types
  const vtRes = await fetch(`${BASE_URL}/companies/${companyId}/voucher-types`, { headers });
  const vtJson = await vtRes.json();
  const vTypes = vtJson.data?.voucherTypes || vtJson.data || [];

  const receiptType = vTypes.find((vt) => vt.category === 'Receipt') || vTypes[0];
  const paymentType = vTypes.find((vt) => vt.category === 'Payment') || vTypes[0];

  // 2. Test Party Bills & Advances API
  console.log('\n--- 1. Testing Party Bills & Advances API ---');
  const billsRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers/party-bills/${customerLedger._id}`, { headers });
  const billsJson = await billsRes.json();
  console.log(`[GET /party-bills] Status: ${billsRes.status}, Success: ${billsJson.success}`);
  if (!billsJson.success) {
    throw new Error('Failed to fetch party bills: ' + JSON.stringify(billsJson));
  }
  console.log(`✓ Open Bills count: ${billsJson.data?.openBills?.length || 0}`);
  console.log(`✓ Unadjusted Advances count: ${billsJson.data?.unadjustedAdvances?.length || 0}`);
  console.log(`✓ Net Outstanding: ₹${billsJson.data?.netOutstanding}`);

  // 3. Test On Account (FIFO) Advance Receipt
  console.log('\n--- 2. Testing Advance Receipt: On Account (FIFO) ---');
  const advReceiptNumRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers/next-number?voucherTypeId=${receiptType._id}&branchId=${branchId}&date=2026-11-25`, { headers });
  const advReceiptNumJson = await advReceiptNumRes.json();
  const advReceiptVoucherNum = advReceiptNumJson.data?.nextNumber || `CR-ADV-${Date.now().toString().slice(-4)}`;

  const advReceiptPayload = {
    voucherTypeId: receiptType._id,
    voucherNumber: advReceiptVoucherNum,
    date: '2026-11-25',
    referenceType: 'Advance Payment from Customer',
    docValue: 25000,
    party: customerLedger._id,
    allocationMethod: 'On Account (FIFO)',
    billAllocations: [],
    entries: [
      { ledger: bankLedger._id, type: 'Dr', amount: 25000 },
      { ledger: customerLedger._id, type: 'Cr', amount: 25000 },
    ],
    narration: 'Being advance payment received on account from customer for future orders',
  };

  const createAdvReceiptRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify(advReceiptPayload),
  });
  const createAdvReceiptJson = await createAdvReceiptRes.json();
  console.log(`[Advance Receipt Creation] Status: ${createAdvReceiptRes.status}`);
  if (!createAdvReceiptJson.success) {
    throw new Error('Failed to create Advance Receipt: ' + JSON.stringify(createAdvReceiptJson));
  }
  const createdAdvReceipt = createAdvReceiptJson.data?.voucher;
  console.log(`✓ Advance Receipt Voucher Created #${createdAdvReceipt.voucherNumber}:`);
  console.log(`  - Allocation Method: ${createdAdvReceipt.allocationMethod}`);
  console.log(`  - isAdvance: ${createdAdvReceipt.isAdvance}`);
  console.log(`  - advanceRemaining: ₹${createdAdvReceipt.advanceRemaining}`);
  console.log(`  - unallocatedAmount: ₹${createdAdvReceipt.unallocatedAmount}`);

  // 4. Test Auto (FIFO) Bank Payment
  console.log('\n--- 3. Testing Bank Payment: Auto (FIFO) ---');
  const payNumRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers/next-number?voucherTypeId=${paymentType._id}&branchId=${branchId}&date=2026-11-25`, { headers });
  const payNumJson = await payNumRes.json();
  const payVoucherNum = payNumJson.data?.nextNumber || `BP-FIFO-${Date.now().toString().slice(-4)}`;

  const autoFifoPayload = {
    voucherTypeId: paymentType._id,
    voucherNumber: payVoucherNum,
    date: '2026-11-25',
    referenceType: 'Direct Bank Payment',
    docValue: 12000,
    party: vendorLedger._id,
    bankAccount: bankLedger._id,
    instrumentNumber: 'NEFT-FIFO-9901',
    payFavour: vendorLedger.name,
    allocationMethod: 'Auto (FIFO)',
    entries: [
      { ledger: vendorLedger._id, type: 'Dr', amount: 12000 },
      { ledger: bankLedger._id, type: 'Cr', amount: 12000 },
    ],
    narration: 'Being payment made to vendor with Auto FIFO bill allocation',
  };

  const createFifoRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify(autoFifoPayload),
  });
  const createFifoJson = await createFifoRes.json();
  console.log(`[Auto FIFO Payment Creation] Status: ${createFifoRes.status}`);
  if (!createFifoJson.success) {
    throw new Error('Failed to create Auto FIFO Payment: ' + JSON.stringify(createFifoJson));
  }
  const createdFifo = createFifoJson.data?.voucher;
  console.log(`✓ Auto FIFO Payment Voucher Created #${createdFifo.voucherNumber}:`);
  console.log(`  - Allocation Method: ${createdFifo.allocationMethod}`);
  console.log(`  - Total Allocated: ₹${createdFifo.totalAllocated}`);
  console.log(`  - Unallocated (Advance): ₹${createdFifo.unallocatedAmount}`);
  console.log(`  - isAdvance: ${createdFifo.isAdvance}`);

  // 5. Test Bill-to-Bill Manual Allocation
  console.log('\n--- 4. Testing Cash Payment: Bill-to-Bill ---');
  const b2bNumRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers/next-number?voucherTypeId=${paymentType._id}&branchId=${branchId}&date=2026-11-25`, { headers });
  const b2bNumJson = await b2bNumRes.json();
  const b2bVoucherNum = b2bNumJson.data?.nextNumber || `CP-B2B-${Date.now().toString().slice(-4)}`;

  const b2bPayload = {
    voucherTypeId: paymentType._id,
    voucherNumber: b2bVoucherNum,
    date: '2026-11-25',
    referenceType: 'Direct Cash Payment',
    docValue: 5000,
    party: vendorLedger._id,
    allocationMethod: 'Bill-to-Bill',
    billAllocations: [
      {
        billReference: 'BILL-INV-2026-001',
        billDate: new Date('2026-11-10'),
        originalAmount: 8000,
        previousOutstanding: 8000,
        allocatedAmount: 5000,
        remainingOutstanding: 3000,
        isOpening: false,
      },
    ],
    entries: [
      { ledger: vendorLedger._id, type: 'Dr', amount: 5000 },
      { ledger: cashLedger._id, type: 'Cr', amount: 5000 },
    ],
    narration: 'Being partial cash settlement of BILL-INV-2026-001',
  };

  const createB2bRes = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify(b2bPayload),
  });
  const createB2bJson = await createB2bRes.json();
  console.log(`[Bill-to-Bill Creation] Status: ${createB2bRes.status}`);
  if (!createB2bJson.success) {
    throw new Error('Failed to create Bill-to-Bill Payment: ' + JSON.stringify(createB2bJson));
  }
  const createdB2b = createB2bJson.data?.voucher;
  console.log(`✓ Bill-to-Bill Voucher Created #${createdB2b.voucherNumber}:`);
  console.log(`  - Allocation Method: ${createdB2b.allocationMethod}`);
  console.log(`  - Allocations count: ${createdB2b.billAllocations?.length}`);
  console.log(`  - Bill Ref: ${createdB2b.billAllocations?.[0]?.billReference}`);
  console.log(`  - Allocated: ₹${createdB2b.billAllocations?.[0]?.allocatedAmount}`);
  console.log(`  - Total Allocated: ₹${createdB2b.totalAllocated}`);

  console.log('\n====================================================');
  console.log(' ALL ADVANCE & BILL ALLOCATION INTEGRATION TESTS PASSED!');
  console.log('====================================================');
}

runBillAllocationTests().catch((e) => {
  console.error('❌ Test failed:', e);
  process.exit(1);
});
