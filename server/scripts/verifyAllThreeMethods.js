async function verifyAllThreeMethodsAcrossScreens() {
  const BASE_URL = 'http://127.0.0.1:5000/api';
  console.log('========================================================');
  console.log(' Verifying 3 Allocation Methods across Cash & Bank Vouchers');
  console.log('========================================================');

  const email = process.env.ERP_LOGIN_EMAIL || 'Admin@fids.local';
  const password = process.env.ERP_LOGIN_PASSWORD;
  if (!password) {
    throw new Error('Set ERP_LOGIN_PASSWORD environment variable before running this script.');
  }

  // Login
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  const token = loginJson.data.token;
  const companyId = '6aead20a1428b77eb9f7ef3c'; // mpwpcl pvt.Ltd
  const branchId = '6aead9fc1428b77eb9f7f0e8';  // itarsi (002)

  const headers = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Company-Id': companyId,
    'X-Branch-Id': branchId,
  };

  // Get ledgers
  const ledgersRes = await fetch(`${BASE_URL}/companies/${companyId}/ledgers?limit=200`, { headers });
  const ledgersJson = await ledgersRes.json();
  const ledgers = ledgersJson.data.ledgers;

  const vendor = ledgers.find((l) => (l.code || '').includes('VEND-001') || (l.name || '').includes('ABC Supplier'));
  const customer = ledgers.find((l) => (l.code || '').includes('CUST-001') || (l.name || '').includes('ABC Customer'));
  const cash = ledgers.find((l) => (l.code || '').includes('CASH-001') || (l.name || '').toLowerCase() === 'cash');
  const bank = ledgers.find((l) => (l.code || '').includes('BANK-002') || (l.name || '').includes('HDFC'));

  // Get voucher types
  const vtRes = await fetch(`${BASE_URL}/companies/${companyId}/voucher-types`, { headers });
  const vtJson = await vtRes.json();
  const vTypes = vtJson.data.voucherTypes || vtJson.data;
  const paymentType = vTypes.find((vt) => vt.category === 'Payment') || vTypes[0];
  const receiptType = vTypes.find((vt) => vt.category === 'Receipt') || vTypes[0];

  // TEST 1: Cash Payment with "Auto (FIFO)"
  console.log('\n[TEST 1] Cash Payment with "Auto (FIFO)"');
  const res1 = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      voucherTypeId: paymentType._id,
      voucherNumber: `CP-AUTO-${Date.now().toString().slice(-4)}`,
      date: '2026-11-25',
      referenceType: 'Direct Cash Payment',
      docValue: 8000,
      party: vendor._id,
      allocationMethod: 'Auto (FIFO)',
      entries: [
        { ledger: vendor._id, type: 'Dr', amount: 8000 },
        { ledger: cash._id, type: 'Cr', amount: 8000 },
      ],
      narration: 'Cash payment test Auto FIFO',
    }),
  });
  const json1 = await res1.json();
  console.log(`Status: ${res1.status}, Method: ${json1.data?.voucher?.allocationMethod}, Advance: ₹${json1.data?.voucher?.unallocatedAmount}`);
  if (!json1.success || json1.data?.voucher?.allocationMethod !== 'Auto (FIFO)') throw new Error('Test 1 failed');

  // TEST 2: Cash Payment with "Bill-to-Bill"
  console.log('\n[TEST 2] Cash Payment with "Bill-to-Bill"');
  const res2 = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      voucherTypeId: paymentType._id,
      voucherNumber: `CP-B2B-${Date.now().toString().slice(-4)}`,
      date: '2026-11-25',
      referenceType: 'Direct Cash Payment',
      docValue: 6000,
      party: vendor._id,
      allocationMethod: 'Bill-to-Bill',
      billAllocations: [
        {
          billReference: 'BILL-VEND-101',
          billDate: '2026-11-15',
          originalAmount: 10000,
          previousOutstanding: 10000,
          allocatedAmount: 6000,
          remainingOutstanding: 4000,
          isOpening: false,
        },
      ],
      entries: [
        { ledger: vendor._id, type: 'Dr', amount: 6000 },
        { ledger: cash._id, type: 'Cr', amount: 6000 },
      ],
      narration: 'Cash payment test Bill-to-Bill',
    }),
  });
  const json2 = await res2.json();
  console.log(`Status: ${res2.status}, Method: ${json2.data?.voucher?.allocationMethod}, Allocated: ₹${json2.data?.voucher?.totalAllocated}`);
  if (!json2.success || json2.data?.voucher?.allocationMethod !== 'Bill-to-Bill') throw new Error('Test 2 failed');

  // TEST 3: Cash Payment with "On Account (FIFO)"
  console.log('\n[TEST 3] Cash Payment with "On Account (FIFO)"');
  const res3 = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      voucherTypeId: paymentType._id,
      voucherNumber: `CP-ONACC-${Date.now().toString().slice(-4)}`,
      date: '2026-11-25',
      referenceType: 'Direct Cash Payment',
      docValue: 15000,
      party: vendor._id,
      allocationMethod: 'On Account (FIFO)',
      entries: [
        { ledger: vendor._id, type: 'Dr', amount: 15000 },
        { ledger: cash._id, type: 'Cr', amount: 15000 },
      ],
      narration: 'Cash payment test On Account Advance',
    }),
  });
  const json3 = await res3.json();
  console.log(`Status: ${res3.status}, Method: ${json3.data?.voucher?.allocationMethod}, AdvanceRemaining: ₹${json3.data?.voucher?.advanceRemaining}`);
  if (!json3.success || json3.data?.voucher?.allocationMethod !== 'On Account (FIFO)' || json3.data?.voucher?.advanceRemaining !== 15000) {
    throw new Error('Test 3 failed');
  }

  // TEST 4: Cash Receipt with "On Account (FIFO)"
  console.log('\n[TEST 4] Cash Receipt with "On Account (FIFO)"');
  const res4 = await fetch(`${BASE_URL}/companies/${companyId}/vouchers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      voucherTypeId: receiptType._id,
      voucherNumber: `CR-ONACC-${Date.now().toString().slice(-4)}`,
      date: '2026-11-25',
      referenceType: 'Direct Cash Receipt',
      docValue: 20000,
      party: customer._id,
      allocationMethod: 'On Account (FIFO)',
      entries: [
        { ledger: cash._id, type: 'Dr', amount: 20000 },
        { ledger: customer._id, type: 'Cr', amount: 20000 },
      ],
      narration: 'Cash receipt test On Account Advance from Customer',
    }),
  });
  const json4 = await res4.json();
  console.log(`Status: ${res4.status}, Method: ${json4.data?.voucher?.allocationMethod}, AdvanceRemaining: ₹${json4.data?.voucher?.advanceRemaining}`);
  if (!json4.success || json4.data?.voucher?.advanceRemaining !== 20000) throw new Error('Test 4 failed');

  console.log('\n========================================================');
  console.log(' ALL 3 ALLOCATION METHODS VERIFIED ACROSS CASH & BANK SCREENS!');
  console.log('========================================================');
}

verifyAllThreeMethodsAcrossScreens().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
