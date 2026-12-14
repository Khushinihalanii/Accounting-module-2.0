// Native fetch in Node 18+

async function verify() {
  const BASE_URL = 'http://127.0.0.1:5000/api';

  console.log('====================================================');
  console.log(' Verifying 10 Test Ledgers in FIDS Accounting ERP');
  console.log('====================================================');

  const email = process.env.ERP_LOGIN_EMAIL || 'Admin@fids.local';
  const password = process.env.ERP_LOGIN_PASSWORD;
  if (!password) {
    throw new Error('Set ERP_LOGIN_PASSWORD environment variable before running this script.');
  }

  // Authenticate as Super Admin
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  const token = loginJson.data.token;
  const authHeaders = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  // Get Companies
  const compRes = await fetch(`${BASE_URL}/companies?limit=100`, { headers: authHeaders });
  const compJson = await compRes.json();
  const allCompanies = compJson.data?.companies || compJson.data || [];
  const targetCompanies = allCompanies.filter(c => 
    c.name.toLowerCase().includes('mpwpcl') || 
    c.name.toLowerCase() === 'ite'
  );

  const REQUIRED_LEDGERS = [
    { no: 1, name: 'SBI Current Account', expectedGroup: 'Bank Accounts', expectedCode: 'BANK-001', nature: 'Assets' },
    { no: 2, name: 'HDFC Current Account', expectedGroup: 'Bank Accounts', expectedCode: 'BANK-002', nature: 'Assets' },
    { no: 3, name: 'ICICI Bank Account', expectedGroup: 'Bank Accounts', expectedCode: 'BANK-003', nature: 'Assets' },
    { no: 4, name: 'Cash', expectedGroup: 'Cash-in-Hand', expectedCode: 'CASH', nature: 'Assets' },
    { no: 5, name: 'ABC Customer', expectedGroup: 'Sundry Debtors', expectedCode: 'CUST-001', nature: 'Assets' },
    { no: 6, name: 'XYZ Customer', expectedGroup: 'Sundry Debtors', expectedCode: 'CUST-002', nature: 'Assets' },
    { no: 7, name: 'ABC Supplier', expectedGroup: 'Sundry Creditors', expectedCode: 'VEND-001', nature: 'Liabilities' },
    { no: 8, name: 'XYZ Supplier', expectedGroup: 'Sundry Creditors', expectedCode: 'VEND-002', nature: 'Liabilities' },
    { no: 9, name: 'Sales Account', expectedGroup: 'Sales Accounts', expectedCode: 'SALE-001', nature: 'Income' },
    { no: 10, name: 'Office Expenses', expectedGroup: 'Indirect Expenses', expectedCode: 'EXP-001', nature: 'Expenses' },
  ];

  for (const company of targetCompanies) {
    console.log(`\n>>> Company: "${company.name}" (${company._id}) <<<`);

    // 1. Fetch Chart of Accounts
    const coaRes = await fetch(`${BASE_URL}/companies/${company._id}/ledgers/chart-of-accounts`, { headers: authHeaders });
    const coaJson = await coaRes.json();
    console.log(`  [Chart of Accounts API] Status: ${coaRes.status} | Success: ${coaJson.success}`);

    // 2. Fetch All Ledgers
    const ledgersRes = await fetch(`${BASE_URL}/companies/${company._id}/ledgers?limit=500`, { headers: authHeaders });
    const ledgersJson = await ledgersRes.json();
    const ledgers = ledgersJson.data?.ledgers || ledgersJson.data || [];

    console.log(`  Total Ledgers in Company: ${ledgers.length}`);

    let allPassed = true;
    const summary = [];

    for (const req of REQUIRED_LEDGERS) {
      const match = ledgers.find(l => l.name.toLowerCase().trim() === req.name.toLowerCase().trim());
      if (!match) {
        console.error(`  ❌ [MISSING] #${req.no}: ${req.name}`);
        allPassed = false;
        summary.push({ ...req, status: 'MISSING' });
        continue;
      }

      const grpName = match.group?.name || 'Unknown Group';
      const grpNature = match.group?.nature || 'Unknown Nature';
      const isGrpCorrect = grpName.toLowerCase().includes(req.expectedGroup.toLowerCase());
      const isActive = match.isActive === true;
      const openingBal = match.openingBalance || 0;

      const passed = isGrpCorrect && isActive && openingBal === 0;
      if (!passed) allPassed = false;

      console.log(`  ${passed ? '✓' : '⚠'} #${req.no}: ${match.name}`);
      console.log(`     ID: ${match._id} | Code: ${match.code || 'None'} | Type: ${match.accountType}`);
      console.log(`     Group: ${grpName} (${grpNature}) | Active: ${isActive} | Opening Bal: ₹${openingBal} (${match.openingBalanceType})`);

      summary.push({
        no: req.no,
        name: match.name,
        code: match.code,
        group: grpName,
        nature: grpNature,
        accountType: match.accountType,
        openingBalance: openingBal,
        isActive,
        id: match._id,
        status: passed ? 'VERIFIED' : 'NEEDS_ATTENTION',
      });
    }

    console.log(`\n  Result for ${company.name}: ${allPassed ? 'ALL 10 LEDGERS VERIFIED SUCCESSFULLY' : 'SOME CHECKS NEED ATTENTION'}`);
  }
}

verify().catch(console.error);
