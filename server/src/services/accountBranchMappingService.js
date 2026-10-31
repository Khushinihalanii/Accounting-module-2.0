import mongoose from 'mongoose';
import AccountBranchMapping from '../models/AccountBranchMapping.js';
import Division from '../models/Division.js';
import Zone from '../models/Zone.js';
import Branch from '../models/Branch.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';

export const DEFAULT_DIVISIONS = [
  { name: 'Head Office / Corporate', code: 'DIV-HQ', description: 'Corporate headquarters and governance' },
  { name: 'Operations & Logistics', code: 'DIV-OPS', description: 'Supply chain, storage and fleet operations' },
  { name: 'Sales & Marketing', code: 'DIV-SALES', description: 'Commercial client operations and distribution' },
  { name: 'Manufacturing & Plant', code: 'DIV-MFG', description: 'Production facilities and processing centers' },
  { name: 'General Division', code: 'DIV-GEN', description: 'General administration and support operations' },
];

export const DEFAULT_ZONES = [
  { name: 'North Zone', code: 'ZN-NORTH', description: 'Northern regional territory' },
  { name: 'South Zone', code: 'ZN-SOUTH', description: 'Southern regional territory' },
  { name: 'East Zone', code: 'ZN-EAST', description: 'Eastern regional territory' },
  { name: 'West Zone', code: 'ZN-WEST', description: 'Western regional territory' },
  { name: 'Central Zone', code: 'ZN-CENTRAL', description: 'Central regional territory' },
  { name: 'Corporate Zone', code: 'ZN-CORP', description: 'Centralized administrative territory' },
];

/**
 * Ensures standard default divisions exist for the company.
 */
export async function seedCompanyDefaultDivisions(companyId) {
  const count = await Division.countDocuments({ company: companyId });
  if (count > 0) return;

  for (const div of DEFAULT_DIVISIONS) {
    await Division.create({
      company: companyId,
      name: div.name,
      code: div.code,
      description: div.description,
      status: 'active',
    });
  }
}

/**
 * Ensures standard default zones exist for the company.
 */
export async function seedCompanyDefaultZones(companyId) {
  const count = await Zone.countDocuments({ company: companyId });
  if (count > 0) return;

  for (const z of DEFAULT_ZONES) {
    await Zone.create({
      company: companyId,
      name: z.name,
      code: z.code,
      description: z.description,
      status: 'active',
    });
  }
}

/**
 * Ensures a company has at least a primary Head Office branch and main branch for mapping.
 */
export async function seedCompanyDefaultBranches(companyId) {
  const count = await Branch.countDocuments({ company: companyId });
  if (count > 0) return;

  const comp = await Company.findById(companyId).lean();
  const compName = comp?.name || 'Company';
  const city = comp?.city || 'Corporate';
  const state = comp?.state || '';

  await Branch.create([
    {
      company: companyId,
      name: `${compName} - Head Office`,
      code: 'HO',
      city,
      state,
      country: 'India',
      isPrimary: true,
      isDefault: true,
      status: 'active',
    },
    {
      company: companyId,
      name: 'Branch Office - Main',
      code: 'BR-01',
      city,
      state,
      country: 'India',
      isPrimary: false,
      isDefault: false,
      status: 'active',
    },
  ]);
}

/**
 * Get all eligible branches for mapping based on company, division, and zone.
 * Also checks whether each branch already has an existing mapping for the target account.
 */
export async function getEligibleBranchesForScope(companyId, { divisionId, zoneId, accountId } = {}) {
  await seedCompanyDefaultDivisions(companyId);
  await seedCompanyDefaultZones(companyId);
  await seedCompanyDefaultBranches(companyId);

  const branchFilter = { company: companyId, status: 'active' };

  if (divisionId && mongoose.Types.ObjectId.isValid(divisionId)) {
    branchFilter.division = divisionId;
  }

  if (zoneId && mongoose.Types.ObjectId.isValid(zoneId)) {
    branchFilter.zone = zoneId;
  }

  let branches = await Branch.find(branchFilter)
    .select('name code city state isPrimary isDefault division zone')
    .sort({ name: 1 })
    .lean();

  // If no branch matched specific division/zone filter, return all active company branches
  if (branches.length === 0 && (divisionId || zoneId)) {
    branches = await Branch.find({ company: companyId, status: 'active' })
      .select('name code city state isPrimary isDefault division zone')
      .sort({ name: 1 })
      .lean();
  }

  // If an account is selected, annotate existing mapping status for each branch
  let existingMappings = [];
  if (accountId && mongoose.Types.ObjectId.isValid(accountId)) {
    existingMappings = await AccountBranchMapping.find({
      company: companyId,
      account: accountId,
    }).lean();
  }

  const mappingMap = new Map();
  for (const m of existingMappings) {
    mappingMap.set(m.branch.toString(), m);
  }

  return branches.map((b) => {
    const existing = mappingMap.get(b._id.toString());
    return {
      _id: b._id,
      branchId: b._id,
      name: b.name,
      code: b.code,
      city: b.city || '',
      state: b.state || '',
      isPrimary: Boolean(b.isPrimary),
      isMapped: !!existing,
      mappingId: existing ? existing._id : null,
      budget: existing ? existing.budget : 0,
      status: existing ? existing.status : 'active',
      budgetApplicableToAll: existing ? existing.budgetApplicableToAll : false,
    };
  });
}

/**
 * Calculate KPI summary statistics for Account Branch Mappings within a company.
 */
export async function calculateMappingStats(companyId) {
  const [total, active, distinctAccounts, distinctBranches, budgetAgg] = await Promise.all([
    AccountBranchMapping.countDocuments({ company: companyId }),
    AccountBranchMapping.countDocuments({ company: companyId, status: 'active' }),
    AccountBranchMapping.distinct('account', { company: companyId }),
    AccountBranchMapping.distinct('branch', { company: companyId }),
    AccountBranchMapping.aggregate([
      { $match: { company: new mongoose.Types.ObjectId(companyId) } },
      { $group: { _id: null, totalBudget: { $sum: '$budget' } } },
    ]),
  ]);

  const totalBudget = budgetAgg.length > 0 ? Math.round((budgetAgg[0].totalBudget || 0) * 100) / 100 : 0;

  return {
    total,
    active,
    inactive: total - active,
    totalBudget,
    mappedAccounts: distinctAccounts.length,
    mappedBranches: distinctBranches.length,
  };
}

