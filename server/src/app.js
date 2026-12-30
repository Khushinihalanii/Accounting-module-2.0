import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import {
  verifyDbReady,
  getDbReadinessInfo,
  waitForInFlightConnection,
  scheduleReconnect,
} from './config/db.js';
import { errorHandler } from './middleware/errorHandler.js';
import { errorResponse } from './utils/response.js';

// Route imports
import healthRoutes from './routes/health.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import roleRoutes from './routes/roles.js';
import companyRoutes from './routes/companies.js';
import groupRoutes from './routes/groups.js';
import branchRoutes from './routes/branches.js';
import transactionRoutes from './routes/transactions.js';
import accountingGroupRoutes from './routes/accountingGroups.js';
import ledgerRoutes from './routes/ledgers.js';
import voucherTypeRoutes from './routes/voucherTypes.js';
import voucherRoutes from './routes/vouchers.js';
import costCategoryRoutes from './routes/costCategories.js';
import costCentreRoutes from './routes/costCentres.js';
import accountBranchMappingRoutes from './routes/accountBranchMappings.js';
import tdsConfigurationRoutes from './routes/tdsConfigurations.js';
import serviceChargeOtherRoutes from './routes/serviceChargeOthers.js';
import budgetRoutes from './routes/budgets.js';
import interestRoutes from './routes/interest.js';
import outstandingRoutes from './routes/outstanding.js';
import bankingRoutes from './routes/banking.js';
import reportRoutes from './routes/reports.js';
import inventoryRoutes from './routes/inventory.js';
import inventoryVoucherRoutes from './routes/inventoryVouchers.js';
import voucherLinkRoutes from './routes/voucherLinks.js';
import branchVoucherNumberingRoutes from './routes/branchVoucherNumbering.js';
import vendorRoutes from './routes/vendors.js';
import branchGroupRoutes from './routes/branchGroups.js';
import customerRoutes from './routes/customers.js';
import contractorRoutes from './routes/contractors.js';
import transporterRoutes from './routes/transporters.js';
import agentRoutes from './routes/agents.js';
import employeeRoutes from './routes/employees.js';
import employeeFinancialProfileRoutes from './routes/employeeFinancialProfiles.js';
import paymentTermRoutes from './routes/paymentTerms.js';
import locationRoutes from './routes/locations.js';
import departmentRoutes from './routes/departments.js';
import gstConfigurationRoutes from './routes/gstConfigurations.js';
import billAllocationRoutes from './routes/billAllocations.js';
import serviceOrderRecordRoutes from './routes/serviceOrderRecords.js';
import operationalBatchRoutes from './routes/operationalBatches.js';
import breederRoutes from './routes/breeder.js';
import hatcheryRoutes from './routes/hatchery.js';
import receivableInvoiceRoutes from './routes/receivableInvoices.js';
import vendorBillRoutes from './routes/vendorBills.js';
import systemSettingsRoutes from './routes/systemSettings.js';
import fpoRoutes from './routes/fpos.js';
import fpoBranchMappingRoutes from './routes/fpoBranchMappings.js';
import villageRoutes from './routes/villages.js';
import villageMasterRoutes from './routes/villageMasters.js';
import serviceProviderRoutes from './routes/serviceProviders.js';
import sundryDebtorRoutes from './routes/sundryDebtors.js';
import sundryCreditorRoutes from './routes/sundryCreditors.js';
import broilerRoutes from './routes/broiler.js';

const app = express();

// Trust reverse proxy headers (Render / Vercel) so rate limiters and cookies work reliably
if (process.env.RENDER || process.env.VERCEL || env.nodeEnv === 'production') {
  app.set('trust proxy', 1);
}

// Security headers
app.use(helmet());

// CORS configuration (configured frontend origin(s) in production + localhost only outside production)
const allowedOrigins = Array.from(
  new Set(
    [
      ...(Array.isArray(env.clientOrigins) ? env.clientOrigins : [env.clientOrigin]),
      ...(env.nodeEnv !== 'production'
        ? [
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'http://localhost:5174',
            'http://127.0.0.1:5174',
          ]
        : []),
    ]
      .map((o) => String(o || '').trim().replace(/\/+$/, ''))
      .filter(Boolean)
  )
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }
      const normalizedOrigin = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }
      const corsErr = new Error(`CORS origin ${origin} not allowed by policy.`);
      corsErr.statusCode = 403;
      corsErr.code = 'CORS_NOT_ALLOWED';
      return callback(corsErr);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Branch-Id', 'X-Company-Id', 'X-Active-Role-Context'],
    exposedHeaders: ['Content-Disposition'],
  })
);

// Body parsers with safe size limits
app.use(express.json({ limit: '3mb' }));
app.use(express.urlencoded({ extended: true, limit: '3mb' }));
app.use(cookieParser(env.sessionSecret));

// Strip MongoDB operator keys ($...) and prototype-pollution keys from untrusted request payloads
function stripUnsafeKeys(target) {
  if (!target || typeof target !== 'object') return;
  if (Array.isArray(target)) {
    for (const item of target) stripUnsafeKeys(item);
    return;
  }
  for (const key of Object.keys(target)) {
    if (key.startsWith('$') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete target[key];
      continue;
    }
    stripUnsafeKeys(target[key]);
  }
}

app.use((req, _res, next) => {
  stripUnsafeKeys(req.body);
  stripUnsafeKeys(req.query);
  stripUnsafeKeys(req.params);
  next();
});

// Basic global rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // One office shares a single internet address, so this has to cover all of its users together.
  // Login and setup keep their own much stricter limiter.
  max: 10000,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP, please try again after 15 minutes.',
    },
  },
});
app.use('/api', apiLimiter);

// Database readiness gate middleware: prevents auth and ERP routes from running on disconnected/stale DB state
app.use('/api', async (req, res, next) => {
  if (req.path === '/health' || req.path === '/health/db') {
    return next();
  }

  let isReady = await verifyDbReady({ activePing: false });

  if (!isReady) {
    const info = getDbReadinessInfo();

    // If a connection handshake is currently active (and not already rejected for IP whitelist / auth), wait briefly
    if (info.isConnecting && info.lastErrorCategory !== 'ATLAS_IP_NOT_WHITELISTED' && info.lastErrorCategory !== 'AUTH_FAILED') {
      isReady = await waitForInFlightConnection(1500);
    } else if (!info.explicitDisconnect && !info.isConnecting) {
      scheduleReconnect();
    }
  }

  if (!isReady) {
    const latestInfo = getDbReadinessInfo();
    const isHandshakeActive =
      latestInfo.isConnecting &&
      latestInfo.lastErrorCategory !== 'ATLAS_IP_NOT_WHITELISTED' &&
      latestInfo.lastErrorCategory !== 'AUTH_FAILED';

    const code = isHandshakeActive
      ? 'DB_CONNECTING'
      : latestInfo.lastErrorCategory || 'DATABASE_UNAVAILABLE';

    const message = isHandshakeActive
      ? 'Database connection is still establishing. Please retry in a few moments.'
      : latestInfo.lastErrorMessage ||
        'Database connection is temporarily unavailable. Automatic reconnection is in progress.';

    res.setHeader('Retry-After', '5');
    return res.status(503).json({
      success: false,
      error: {
        code,
        message,
        details: {
          databaseStatus: latestInfo.status,
          category: latestInfo.lastErrorCategory || null,
          reconnectAttempts: latestInfo.reconnectAttempts,
          retryable: latestInfo.lastErrorCategory !== 'ATLAS_IP_NOT_WHITELISTED' && latestInfo.lastErrorCategory !== 'AUTH_FAILED',
        },
      },
    });
  }

  next();
});

// Mount modular API routes
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/branches', branchRoutes);
app.use('/api/branch-groups', branchGroupRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/companies/:companyId/accounting-groups', accountingGroupRoutes);
app.use('/api/companies/:companyId/ledgers', ledgerRoutes);
app.use('/api/companies/:companyId/voucher-types', voucherTypeRoutes);
app.use('/api/companies/:companyId/vouchers', voucherRoutes);
app.use('/api/companies/:companyId/cost-categories', costCategoryRoutes);
app.use('/api/companies/:companyId/cost-centres', costCentreRoutes);
app.use('/api/companies/:companyId/account-branch-mappings', accountBranchMappingRoutes);
app.use('/api/companies/:companyId/tds-configurations', tdsConfigurationRoutes);
app.use('/api/companies/:companyId/service-charges-others', serviceChargeOtherRoutes);
app.use('/api/companies/:companyId/budgets', budgetRoutes);
app.use('/api/companies/:companyId/interest', interestRoutes);
app.use('/api/companies/:companyId/outstanding', outstandingRoutes);
app.use('/api/companies/:companyId/banking', bankingRoutes);
app.use('/api/companies/:companyId/branch-voucher-numbering', branchVoucherNumberingRoutes);
app.use('/api/cost-categories', costCategoryRoutes);
app.use('/api/cost-centres', costCentreRoutes);
app.use('/api/companies/:companyId/reports', reportRoutes);
app.use('/api/companies/:companyId/inventory', inventoryRoutes);
app.use('/api/companies/:companyId/inventory-vouchers', inventoryVoucherRoutes);
app.use('/api/companies/:companyId/voucher-links', voucherLinkRoutes);
app.use('/api/companies/:companyId/vendors', vendorRoutes);
app.use('/api/vendors', vendorRoutes);
app.use('/api/companies/:companyId/customers', customerRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/companies/:companyId/contractors', contractorRoutes);
app.use('/api/contractors', contractorRoutes);
app.use('/api/companies/:companyId/transporters', transporterRoutes);
app.use('/api/transporters', transporterRoutes);
app.use('/api/companies/:companyId/agents', agentRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/companies/:companyId/employees', employeeRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/companies/:companyId/employee-financial-profiles', employeeFinancialProfileRoutes);
app.use('/api/employee-financial-profiles', employeeFinancialProfileRoutes);
app.use('/api/companies/:companyId/payment-terms', paymentTermRoutes);
app.use('/api/payment-terms', paymentTermRoutes);
app.use('/api/companies/:companyId/locations', locationRoutes);
app.use('/api/locations', locationRoutes);
app.use('/api/companies/:companyId/departments', departmentRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/companies/:companyId/gst-configurations', gstConfigurationRoutes);
app.use('/api/gst-configurations', gstConfigurationRoutes);
app.use('/api/companies/:companyId/bill-allocations', billAllocationRoutes);
app.use('/api/bill-allocations', billAllocationRoutes);
app.use('/api/companies/:companyId/service-order-records', serviceOrderRecordRoutes);
app.use('/api/service-order-records', serviceOrderRecordRoutes);
app.use('/api/companies/:companyId/operational-batches', operationalBatchRoutes);
app.use('/api/companies/:companyId/breeder', breederRoutes);
app.use('/api/companies/:companyId/hatchery', hatcheryRoutes);
app.use('/api/companies/:companyId/receivable-invoices', receivableInvoiceRoutes);
app.use('/api/receivable-invoices', receivableInvoiceRoutes);
app.use('/api/companies/:companyId/vendor-bills', vendorBillRoutes);
app.use('/api/vendor-bills', vendorBillRoutes);
app.use('/api/system-settings', systemSettingsRoutes);
app.use('/api/fpos', fpoRoutes);
app.use('/api/fpo-branch-mappings', fpoBranchMappingRoutes);
app.use('/api/villages', villageRoutes);
app.use('/api/village-masters', villageMasterRoutes);
app.use('/api/companies/:companyId/service-providers', serviceProviderRoutes);
app.use('/api/companies/:companyId/sundry-debtors', sundryDebtorRoutes);
app.use('/api/companies/:companyId/sundry-creditors', sundryCreditorRoutes);
app.use('/api/companies/:companyId/broiler', broilerRoutes);

// 404 handler for unmatched routes
app.use((req, res) => {
  const pathOnly = String(req.originalUrl || '').split('?')[0].slice(0, 120);
  return errorResponse(res, `Route not found: ${req.method} ${pathOnly}`, 'NOT_FOUND', 404);
});

// Centralized error handler
app.use(errorHandler);

export default app;
