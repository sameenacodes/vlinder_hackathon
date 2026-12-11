import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_ORDERS = [
  {
    orderCode: 'ORD001',
    orderDate: new Date('2026-12-01T09:30:00Z'),
    customerName: 'Aarav Mehta',
    customerReference: 'CUST-AARAV-01',
    expectedAmount: '500.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
  {
    orderCode: 'ORD002',
    orderDate: new Date('2026-12-01T14:00:00Z'),
    customerName: 'Priya Sharma',
    customerReference: 'CUST-PRIYA-02',
    expectedAmount: '1200.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
  {
    orderCode: 'ORD003',
    orderDate: new Date('2026-12-02T10:30:00Z'),
    customerName: 'Vikram Nair',
    customerReference: 'CUST-VIKRAM-03',
    expectedAmount: '750.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'BANK_TRANSFER',
  },
  {
    orderCode: 'ORD004',
    orderDate: new Date('2026-12-02T16:30:00Z'),
    customerName: 'Sneha Iyer',
    customerReference: 'CUST-SNEHA-04',
    expectedAmount: '900.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
  {
    orderCode: 'ORD005',
    orderDate: new Date('2026-12-03T09:40:00Z'),
    customerName: 'Rohan Verma',
    customerReference: 'CUST-ROHAN-05',
    expectedAmount: '400.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'CARD',
  },
  {
    orderCode: 'ORD006',
    orderDate: new Date('2026-12-03T13:00:00Z'),
    customerName: 'Kavita Joshi',
    customerReference: 'CUST-KAVITA-06',
    expectedAmount: '1500.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
  {
    orderCode: 'ORD007',
    orderDate: new Date('2026-12-04T11:20:00Z'),
    customerName: 'Arjun Kapoor',
    customerReference: 'CUST-ARJUN-07',
    expectedAmount: '600.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
  {
    orderCode: 'ORD008',
    orderDate: new Date('2026-12-04T15:10:00Z'),
    customerName: 'Neha Gupta',
    customerReference: 'CUST-NEHA-08',
    expectedAmount: '300.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'CASH',
  },
  {
    orderCode: 'ORD009',
    orderDate: new Date('2026-12-05T12:00:00Z'),
    customerName: 'Kiran Rao',
    customerReference: 'CUST-KIRAN-09',
    expectedAmount: '850.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'BANK_TRANSFER',
  },
  {
    orderCode: 'ORD010',
    orderDate: new Date('2026-12-05T17:45:00Z'),
    customerName: 'Deepak Desai',
    customerReference: 'CUST-DEEPAK-10',
    expectedAmount: '1000.00',
    paymentStatus: 'PENDING',
    paymentMethod: 'UPI',
  },
];

const DEMO_TRANSACTIONS = [
  {
    transactionCode: 'TXN001',
    transactionDate: new Date('2026-12-01T10:12:00Z'),
    referenceId: 'ORD001',
    amount: '500.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'aarav.mehta@okaxis',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN002',
    transactionDate: new Date('2026-12-01T14:25:00Z'),
    referenceId: 'ORD002',
    amount: '1200.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'priya.s@okicici',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN003',
    transactionDate: new Date('2026-12-02T11:05:00Z'),
    referenceId: 'ORD003',
    amount: '750.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'NEFT-VIKRAM-03',
    paymentMethod: 'NEFT',
  },
  {
    transactionCode: 'TXN004',
    transactionDate: new Date('2026-12-02T16:40:00Z'),
    referenceId: 'ORD004',
    amount: '900.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'sneha.iyer@ybl',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN005',
    transactionDate: new Date('2026-12-02T16:41:15Z'),
    referenceId: 'ORD004',
    amount: '900.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'sneha.iyer@ybl',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN006',
    transactionDate: new Date('2026-12-03T09:50:00Z'),
    referenceId: 'ORD005',
    amount: '350.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'ROHAN-CARD-4412',
    paymentMethod: 'CARD',
  },
  {
    transactionCode: 'TXN007',
    transactionDate: new Date('2026-12-03T13:10:00Z'),
    referenceId: 'ORD006',
    amount: '900.00',
    transactionType: 'CREDIT',
    paymentStatus: 'PARTIAL',
    payerReference: 'kavita.j@okhdfcbank',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN008',
    transactionDate: new Date('2026-12-03T18:22:00Z'),
    referenceId: 'ORD006',
    amount: '400.00',
    transactionType: 'CREDIT',
    paymentStatus: 'PARTIAL',
    payerReference: 'kavita.j@okhdfcbank',
    paymentMethod: 'UPI',
  },
  {
    transactionCode: 'TXN009',
    transactionDate: new Date('2026-12-05T12:15:00Z'),
    referenceId: null,
    amount: '850.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'CUST-KIRAN-09',
    paymentMethod: 'IMPS',
  },
  {
    transactionCode: 'TXN010',
    transactionDate: new Date('2026-12-06T15:00:00Z'),
    referenceId: 'BANK-UNK-9921',
    amount: '650.00',
    transactionType: 'CREDIT',
    paymentStatus: 'SUCCESS',
    payerReference: 'UNKNOWN-UPI-774',
    paymentMethod: 'UPI',
  },
];

async function main() {
  console.log('Seeding PaisaProof database (simulated demonstration data)...');

  const passwordHash = await bcrypt.hash('Demo@1234', 10);

  const owner = await prisma.user.upsert({
    where: { email: 'owner@paisaproof.demo' },
    update: {},
    create: {
      name: 'Rajesh Sharma',
      email: 'owner@paisaproof.demo',
      passwordHash,
    },
  });

  const accountant = await prisma.user.upsert({
    where: { email: 'accountant@paisaproof.demo' },
    update: {},
    create: {
      name: 'Ananya Kulkarni',
      email: 'accountant@paisaproof.demo',
      passwordHash,
    },
  });

  const admin = await prisma.user.upsert({
    where: { email: 'admin@paisaproof.demo' },
    update: {},
    create: {
      name: 'Siddharth Rao',
      email: 'admin@paisaproof.demo',
      passwordHash,
    },
  });

  const pharmaOwner = await prisma.user.upsert({
    where: { email: 'pharma@paisaproof.demo' },
    update: {},
    create: {
      name: 'Dr. Meenal Joshi',
      email: 'pharma@paisaproof.demo',
      passwordHash,
    },
  });

  let primaryBiz = await prisma.business.findFirst({
    where: { name: 'Sharma Retail & Supermart (Demo)' },
  });

  if (!primaryBiz) {
    primaryBiz = await prisma.business.create({
      data: {
        name: 'Sharma Retail & Supermart (Demo)',
        businessType: 'Supermarket & Retail',
        gstin: '27ABCDE1234F1Z5',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        isOnboarded: true,
        settings: {
          amountTolerance: 1.0,
          dateWindowDays: 3,
          duplicateWindowMinutes: 15,
          highConfidenceThreshold: 85,
          mediumConfidenceThreshold: 60,
          requireApprovalForResolution: true,
        },
      },
    });
  }

  for (const [user, role] of [
    [owner, 'OWNER'],
    [accountant, 'ACCOUNTANT'],
    [admin, 'ADMIN'],
  ]) {
    await prisma.businessMember.upsert({
      where: {
        businessId_userId: {
          businessId: primaryBiz.id,
          userId: user.id,
        },
      },
      update: { role },
      create: {
        businessId: primaryBiz.id,
        userId: user.id,
        role,
      },
    });
  }

  let pharmaBiz = await prisma.business.findFirst({
    where: { name: 'Metro Care Pharmacy (Demo)' },
  });

  if (!pharmaBiz) {
    pharmaBiz = await prisma.business.create({
      data: {
        name: 'Metro Care Pharmacy (Demo)',
        businessType: 'Pharmacy',
        gstin: '27XYZAB5678G1Z9',
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        isOnboarded: true,
        settings: {
          amountTolerance: 1.0,
          dateWindowDays: 3,
          duplicateWindowMinutes: 15,
          highConfidenceThreshold: 85,
          mediumConfidenceThreshold: 60,
          requireApprovalForResolution: true,
        },
      },
    });
  }

  await prisma.businessMember.upsert({
    where: {
      businessId_userId: {
        businessId: pharmaBiz.id,
        userId: pharmaOwner.id,
      },
    },
    update: { role: 'OWNER' },
    create: {
      businessId: pharmaBiz.id,
      userId: pharmaOwner.id,
      role: 'OWNER',
    },
  });

  const existingOrderCount = await prisma.order.count({ where: { businessId: primaryBiz.id } });
  if (existingOrderCount === 0) {
    const orderBatch = await prisma.importBatch.create({
      data: {
        businessId: primaryBiz.id,
        uploadedById: owner.id,
        type: 'ORDERS',
        fileName: 'simulated-demo-orders.csv',
        totalRows: DEMO_ORDERS.length,
        importedRows: DEMO_ORDERS.length,
        skippedRows: 0,
        invalidRows: 0,
        isSimulated: true,
      },
    });

    for (const o of DEMO_ORDERS) {
      await prisma.order.create({
        data: {
          businessId: primaryBiz.id,
          importBatchId: orderBatch.id,
          ...o,
          isSimulated: true,
        },
      });
    }
  }

  const existingTxnCount = await prisma.paymentTransaction.count({
    where: { businessId: primaryBiz.id },
  });
  if (existingTxnCount === 0) {
    const txnBatch = await prisma.importBatch.create({
      data: {
        businessId: primaryBiz.id,
        uploadedById: owner.id,
        type: 'TRANSACTIONS',
        fileName: 'simulated-demo-transactions.csv',
        totalRows: DEMO_TRANSACTIONS.length,
        importedRows: DEMO_TRANSACTIONS.length,
        skippedRows: 0,
        invalidRows: 0,
        isSimulated: true,
      },
    });

    for (const t of DEMO_TRANSACTIONS) {
      await prisma.paymentTransaction.create({
        data: {
          businessId: primaryBiz.id,
          importBatchId: txnBatch.id,
          ...t,
          isSimulated: true,
        },
      });
    }
  }

  const pharmaOrderCount = await prisma.order.count({ where: { businessId: pharmaBiz.id } });
  if (pharmaOrderCount === 0) {
    await prisma.order.create({
      data: {
        businessId: pharmaBiz.id,
        orderCode: 'PHM-101',
        orderDate: new Date('2026-12-05T10:00:00Z'),
        customerName: 'Suresh Menon',
        customerReference: 'PHM-CUST-101',
        expectedAmount: '2450.00',
        paymentStatus: 'PENDING',
        paymentMethod: 'CARD',
        isSimulated: true,
      },
    });
    await prisma.paymentTransaction.create({
      data: {
        businessId: pharmaBiz.id,
        transactionCode: 'PHM-TXN-101',
        transactionDate: new Date('2026-12-05T10:03:00Z'),
        referenceId: 'PHM-101',
        amount: '2450.00',
        transactionType: 'CREDIT',
        paymentStatus: 'SUCCESS',
        payerReference: 'VISA-9821',
        paymentMethod: 'CARD',
        isSimulated: true,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      businessId: primaryBiz.id,
      userId: owner.id,
      actorType: 'SYSTEM',
      action: 'DEMO_SEED_INITIALIZED',
      entityType: 'Business',
      entityId: primaryBiz.id,
      details: {
        note: 'Simulated 10-order / 10-transaction reconciliation dataset seeded.',
      },
    },
  });

  console.log('Seed completed successfully!');
  console.log('Demo accounts (password: Demo@1234):');
  console.log('  Owner:      owner@paisaproof.demo');
  console.log('  Accountant: accountant@paisaproof.demo');
  console.log('  Admin:      admin@paisaproof.demo');
  console.log('  Tenant 2:   pharma@paisaproof.demo');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
