// Native fetch is available globally in Node 18+

async function run() {
  const BASE_URL = 'http://127.0.0.1:5000/api';

  console.log('====================================================');
  console.log(' Creating 10 Dummy Ledgers for FIDS Accounting ERP');
  console.log('====================================================');

  const email = process.env.ERP_LOGIN_EMAIL || 'Admin@fids.local';
  const password = process.env.ERP_LOGIN_PASSWORD;
  if (!password) {
    throw new Error('Set ERP_LOGIN_PASSWORD environment variable before running this script.');
  }

  // 1. Authenticate as Super Admin
  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json();
  if (!loginJson.success || !loginJson.data?.token) {
    throw new Error('Authentication failed: ' + JSON.stringify(loginJson));
  }
  const token = loginJson.data.token;
  const authHeaders = {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
  console.log('✓ Successfully authenticated as Super Admin');

  // 2. Fetch Companies
  const compRes = await fetch(`${BASE_URL}/companies?limit=100`, { headers: authHeaders });
  const compJson = await compRes.json();
  const allCompanies = compJson.data?.companies || compJson.data || [];
  const activeCompanies = allCompanies.filter(c => c.status !== 'archived');

  console.log(`✓ Retrieved ${activeCompanies.length} active companies`);

  // Target the primary transaction testing company "mpwpcl pvt.Ltd" and also "ITE"
  const targetCompanies = activeCompanies.filter(c => 
    c.name.toLowerCase().includes('mpwpcl') || 
    c.name.toLowerCase() === 'ite' ||
    c.name.toLowerCase().includes('technosys') ||
    c.name.toLowerCase().includes('innonbim')
  );

  for (const company of targetCompanies) {
    console.log(`\n----------------------------------------------------`);
    console.log(` Processing Company: "${company.name}" (${company._id})`);
    console.log(`----------------------------------------------------`);

    // Fetch Accounting Groups for this company
    const groupsRes = await fetch(`${BASE_URL}/companies/${company._id}/accounting-groups?limit=100`, { headers: authHeaders });
    const groupsJson = await groupsRes.json();
    const groups = groupsJson.data?.groups || groupsJson.data || [];

    const findGroup = (names) => {
      for (const name of names) {
        const found = groups.find(g => g.name.toLowerCase() === name.toLowerCase());
        if (found) return found;
      }
      return null;
    };

    const bankGroup = findGroup(['Bank Accounts']);
    const cashGroup = findGroup(['Cash-in-Hand', 'Cash in Hand']);
    const debtorsGroup = findGroup(['Sundry Debtors', 'Debtors']);
    const creditorsGroup = findGroup(['Sundry Creditors', 'Creditors']);
    const salesGroup = findGroup(['Sales Accounts', 'Sales Account']);
    const expenseGroup = findGroup(['Indirect Expenses', 'Direct Expenses', 'Administrative Expenses']);

    if (!bankGroup || !cashGroup || !debtorsGroup || !creditorsGroup || !salesGroup || !expenseGroup) {
      console.error(`[Error] Missing essential accounting groups for company ${company.name}:`, {
        bankGroup: !!bankGroup,
        cashGroup: !!cashGroup,
        debtorsGroup: !!debtorsGroup,
        creditorsGroup: !!creditorsGroup,
        salesGroup: !!salesGroup,
        expenseGroup: !!expenseGroup,
      });
      continue;
    }

    // Fetch Existing Ledgers
    const ledgersRes = await fetch(`${BASE_URL}/companies/${company._id}/ledgers?limit=500`, { headers: authHeaders });
    const ledgersJson = await ledgersRes.json();
    const existingLedgers = ledgersJson.data?.ledgers || ledgersJson.data || [];
    const existingNames = new Set(existingLedgers.map(l => l.name.toLowerCase().trim()));

    console.log(`  Current ledgers count: ${existingLedgers.length}`);

    // Definition of the 10 Ledgers requested
    const targetLedgers = [
      {
        no: 1,
        name: 'SBI Current Account',
        code: 'BANK-001',
        groupId: bankGroup._id,
        groupName: bankGroup.name,
        accountType: 'Bank',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        bankingDetails: {
          bankName: 'State Bank of India',
          accountHolderName: 'SBI Current Account',
          bankAccountType: 'Current',
          accountNumber: '100098234567',
          ifscCode: 'SBIN0001234',
          branchName: 'Main Commercial Branch',
        },
      },
      {
        no: 2,
        name: 'HDFC Current Account',
        code: 'BANK-002',
        groupId: bankGroup._id,
        groupName: bankGroup.name,
        accountType: 'Bank',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        bankingDetails: {
          bankName: 'HDFC Bank',
          accountHolderName: 'HDFC Current Account',
          bankAccountType: 'Current',
          accountNumber: '50200012345678',
          ifscCode: 'HDFC0000456',
          branchName: 'Corporate Branch',
        },
      },
      {
        no: 3,
        name: 'ICICI Bank Account',
        code: 'BANK-003',
        groupId: bankGroup._id,
        groupName: bankGroup.name,
        accountType: 'Bank',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        bankingDetails: {
          bankName: 'ICICI Bank',
          accountHolderName: 'ICICI Bank Account',
          bankAccountType: 'Current',
          accountNumber: '001105001234',
          ifscCode: 'ICIC0000123',
          branchName: 'SME Branch',
        },
      },
      {
        no: 4,
        name: 'Cash',
        code: 'CASH-001',
        groupId: cashGroup._id,
        groupName: cashGroup.name,
        accountType: 'Cash',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        isSystem: true,
      },
      {
        no: 5,
        name: 'ABC Customer',
        code: 'CUST-001',
        groupId: debtorsGroup._id,
        groupName: debtorsGroup.name,
        accountType: 'Customer',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        mailingDetails: {
          name: 'ABC Customer Pvt Ltd',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          country: 'India',
        },
      },
      {
        no: 6,
        name: 'XYZ Customer',
        code: 'CUST-002',
        groupId: debtorsGroup._id,
        groupName: debtorsGroup.name,
        accountType: 'Customer',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        mailingDetails: {
          name: 'XYZ Customer Enterprises',
          city: 'Indore',
          state: 'Madhya Pradesh',
          country: 'India',
        },
      },
      {
        no: 7,
        name: 'ABC Supplier',
        code: 'VEND-001',
        groupId: creditorsGroup._id,
        groupName: creditorsGroup.name,
        accountType: 'Vendor',
        openingBalance: 0,
        openingBalanceType: 'Cr',
        mailingDetails: {
          name: 'ABC Supplier Corp',
          city: 'Mumbai',
          state: 'Maharashtra',
          country: 'India',
        },
      },
      {
        no: 8,
        name: 'XYZ Supplier',
        code: 'VEND-002',
        groupId: creditorsGroup._id,
        groupName: creditorsGroup.name,
        accountType: 'Vendor',
        openingBalance: 0,
        openingBalanceType: 'Cr',
        mailingDetails: {
          name: 'XYZ Supplier & Traders',
          city: 'Delhi',
          state: 'Delhi',
          country: 'India',
        },
      },
      {
        no: 9,
        name: 'Sales Account',
        code: 'SALE-001',
        groupId: salesGroup._id,
        groupName: salesGroup.name,
        accountType: 'General Ledger',
        openingBalance: 0,
        openingBalanceType: 'Cr',
      },
      {
        no: 10,
        name: 'Office Expenses',
        code: 'EXP-001',
        groupId: expenseGroup._id,
        groupName: expenseGroup.name,
        accountType: 'General Ledger',
        openingBalance: 0,
        openingBalanceType: 'Dr',
      },
    ];

    for (const item of targetLedgers) {
      const match = existingLedgers.find(l => l.name.toLowerCase().trim() === item.name.toLowerCase().trim());
      if (match) {
        console.log(`  [Exists] #${item.no}: "${item.name}" already exists (ID: ${match._id}, Code: ${match.code || 'None'}). Preserving existing record.`);
        // If code needs updating and is not system, update code
        if (!match.isSystem && match.code !== item.code) {
          const updateRes = await fetch(`${BASE_URL}/companies/${company._id}/ledgers/${match._id}`, {
            method: 'PUT',
            headers: authHeaders,
            body: JSON.stringify({
              code: item.code,
              accountType: item.accountType,
              group: item.groupId,
              isActive: true,
            }),
          });
          const updateJson = await updateRes.json();
          if (updateJson.success) {
            console.log(`    ↳ Updated code to "${item.code}" and accountType to "${item.accountType}".`);
          }
        }
        continue;
      }

      // Create new ledger via POST API
      const payload = {
        name: item.name,
        code: item.code,
        group: item.groupId,
        accountType: item.accountType,
        openingBalance: 0,
        openingBalanceType: item.openingBalanceType,
        isActive: true,
        bankingDetails: item.bankingDetails || {},
        mailingDetails: item.mailingDetails || {},
        description: `Testing dummy ledger for ${item.name}`,
      };

      const createRes = await fetch(`${BASE_URL}/companies/${company._id}/ledgers`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(payload),
      });

      const createJson = await createRes.json();
      if (createJson.success) {
        console.log(`  [Created] #${item.no}: "${item.name}" -> Code: ${item.code} | Group: ${item.groupName} | Type: ${item.accountType}`);
      } else {
        console.error(`  [Failed] #${item.no}: "${item.name}" ->`, createJson.error || createJson);
      }
    }
  }

  console.log('\n====================================================');
  console.log(' Finished Ledger Creation & Verification Workflow');
  console.log('====================================================');
}

run().catch(err => {
  console.error('Script failed:', err);
  process.exit(1);
});
