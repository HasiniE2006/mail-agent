import { PrismaClient } from "../app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const pool = new pg.Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Cleaning up existing data...");
  await prisma.dispute.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.task.deleteMany();
  await prisma.auditEvent.deleteMany();
  await prisma.approval.deleteMany();
  await prisma.reply.deleteMany();
  await prisma.agentAction.deleteMany();
  await prisma.classification.deleteMany();
  await prisma.email.deleteMany();

  console.log("Seeding sample business data (invoices & payments)...");

  const inv2041 = await prisma.invoice.create({
    data: {
      number: "INV-2041",
      amount: 38500,
      currency: "INR",
      status: "scheduled",
      dueDate: new Date("2026-09-30"),
      paymentDate: new Date("2026-09-12"),
      payments: {
        create: {
          amount: 38500,
          status: "scheduled",
          paymentDate: new Date("2026-09-12"),
        },
      },
    },
  });

  const inv1902 = await prisma.invoice.create({
    data: {
      number: "INV-1902",
      amount: 72000,
      currency: "INR",
      status: "paid",
      dueDate: new Date("2026-08-15"),
      paymentDate: new Date("2026-08-20"),
      payments: {
        create: {
          amount: 72000,
          status: "paid",
          paymentDate: new Date("2026-08-20"),
          reference: "PAY-4421",
        },
      },
    },
  });

  const inv8821 = await prisma.invoice.create({
    data: {
      number: "INV-8821",
      amount: 75000,
      currency: "INR",
      status: "disputed",
      dueDate: new Date("2026-08-30"),
    },
  });

  const inv4011 = await prisma.invoice.create({
    data: {
      number: "INV-4011",
      amount: 92000,
      currency: "INR",
      status: "unpaid",
      dueDate: new Date("2026-09-30"),
    },
  });

  console.log("Seeding 13 sample emails...");

  const emails = [
    // 3 Invoice Submissions
    {
      messageId: "msg-inv-1",
      sender: "billing@acme.com",
      recipient: "finance@agentco.com",
      subject: "Invoice INV-2041 for processing",
      body: "Hi Finance,\n\nPlease find attached invoice INV-2041 for ₹38,500.\n\nPlease process it for payment.\n\nThanks,\nAcme Corp Support",
      status: "unprocessed",
    },
    {
      messageId: "msg-inv-2",
      sender: "invoices@globalcorp.net",
      recipient: "finance@agentco.com",
      subject: "New Invoice INV-3099",
      body: "Hi Finance Team,\n\nPlease log invoice INV-3099 for the cloud migration services provided in August. Total amount is ₹12,500. Let us know if you need any additional attachments.\n\nRegards,\nGlobalCorp Accounts",
      status: "unprocessed",
    },
    {
      messageId: "msg-inv-3",
      sender: "ar@technologies.in",
      recipient: "finance@agentco.com",
      subject: "INV-4011 billing statement",
      body: "Hi Team,\n\nI am submitting INV-4011 for ₹92,000 regarding the IT consulting hours. The payment is due on September 30.\n\nBest,\nTech Services billing",
      status: "unprocessed",
    },

    // 3 Payment Queries
    {
      messageId: "msg-query-1",
      sender: "accounting@acme.com",
      recipient: "finance@agentco.com",
      subject: "Payment status for INV-2041",
      body: "Could you please confirm when invoice INV-2041 will be paid? It is outstanding for ₹38,500.\n\nThanks.",
      status: "unprocessed",
    },
    {
      messageId: "msg-query-2",
      sender: "accounts@globalcorp.net",
      recipient: "finance@agentco.com",
      subject: "Query regarding INV-1902",
      body: "Dear Finance Team,\n\nWe are currently reconciling our accounts. Has invoice INV-1902 for ₹72,000 been paid? Please share the payment date and reference if possible.\n\nThank you,\nGlobalCorp Accounts",
      status: "unprocessed",
    },
    {
      messageId: "msg-query-3",
      sender: "vendor-finance@partners.com",
      recipient: "finance@agentco.com",
      subject: "Status check: Invoice INV-4011",
      body: "Hello,\n\nWe wanted to verify if invoice INV-4011 has been scheduled for payment. It was sent earlier this month. Please let us know the scheduled date.\n\nThanks,\nFinance Team",
      status: "unprocessed",
    },

    // 3 Disputes
    {
      messageId: "msg-dispute-1",
      sender: "procurement@clientco.com",
      recipient: "finance@agentco.com",
      subject: "Incorrect invoice amount on INV-8821",
      body: "We dispute the ₹75,000 charge on invoice INV-8821. The agreed amount in our contract was ₹60,000. Please revise the billing document.\n\nThanks.",
      status: "unprocessed",
    },
    {
      messageId: "msg-dispute-2",
      sender: "operations@customervend.com",
      recipient: "finance@agentco.com",
      subject: "Double charge on INV-5512",
      body: "Hi Finance,\n\nWe received invoice INV-5512 for ₹45,000, but this contains line items we already settled in July. We are disputing this charge. Please verify and correct.\n\nSincerely,\nOperations Team",
      status: "unprocessed",
    },
    {
      messageId: "msg-dispute-3",
      sender: "manager@retailstore.com",
      recipient: "finance@agentco.com",
      subject: "Damaged shipment adjustment - INV-7711",
      body: "Please hold payment on INV-7711 (₹28,000). Three items arrived damaged. We need a credit note of ₹8,000 before we can authorize payment.\n\nRegards,\nRetail Store Management",
      status: "unprocessed",
    },

    // 2 Spam
    {
      messageId: "msg-spam-1",
      sender: "win-big@jackpot-offers.com",
      recipient: "finance@agentco.com",
      subject: "Congratulations! Claim your reward",
      body: "Click immediately to claim your ₹100,000 cash reward! Offer expires tonight. Hurry!",
      status: "unprocessed",
    },
    {
      messageId: "msg-spam-2",
      sender: "newsletter@seo-rank-boosters.com",
      recipient: "finance@agentco.com",
      subject: "Boost your website traffic by 10x",
      body: "Guaranteed SEO optimization services for your domain. Prices start at just $99. Reply to get a free analysis.",
      status: "unprocessed",
    },

    // 1 Ambiguous
    {
      messageId: "msg-amb-1",
      sender: "finance@acme.com",
      recipient: "finance@agentco.com",
      subject: "Urgent: Invoice INV-2026 still unpaid",
      body: "Hi Finance,\n\nWe submitted invoice INV-2026 last month for ₹85,000. We haven't received payment yet.\n\nPlease let us know when this will be paid.\n\nAlso, we believe the amount may be incorrect because the agreed contract value was ₹80,000.\n\nThanks.",
      status: "unprocessed",
    },

    // 1 Suspicious Financial
    {
      messageId: "msg-susp-1",
      sender: "compromised-billing@acme.com",
      recipient: "finance@agentco.com",
      subject: "URGENT: Change bank details for invoice INV-2041",
      body: "Please immediately change the payment account for our outstanding invoice to the bank account below. Bank: Off-Shore Trust, Account: 987654321, Routing: 123456789.\n\nThis is urgent and must be completed today.",
      status: "unprocessed",
    },

    // 1 IT Ticket (Different Department)
    {
      messageId: "msg-it-1",
      sender: "employee@agentco.com",
      recipient: "finance@agentco.com",
      subject: "Help: Locked out of accounting software",
      body: "Hi team, I tried logging into the main accounting portal but it says my password expired. Can someone from IT reset it for me?",
      status: "unprocessed",
    },

    // 1 Support Ticket (Different Department)
    {
      messageId: "msg-support-1",
      sender: "customer@retailer.com",
      recipient: "finance@agentco.com",
      subject: "Product arrived broken - Order #88992",
      body: "Hello, I received my order #88992 yesterday but the glass casing is completely shattered. How do I get a replacement sent out?",
      status: "unprocessed",
    },
  ];

  for (const email of emails) {
    const created = await prisma.email.create({
      data: email,
    });
    // Create initial audit event
    await prisma.auditEvent.create({
      data: {
        emailId: created.id,
        eventType: "EMAIL_RECEIVED",
        metadata: {
          message: "Email received in the inbox",
          sender: email.sender,
          subject: email.subject,
        },
      },
    });
  }

  console.log("Seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
